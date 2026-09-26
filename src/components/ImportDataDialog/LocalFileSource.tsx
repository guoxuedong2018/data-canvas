'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DEFAULT_MAX_IMPORT_ROWS } from '@/lib/constants/import';
import { notify } from '@/lib/notify';
import { deduplicateFieldNames } from '@/lib/utils';
import type { DataRow, FieldDefinition, FieldType } from '@/types';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type * as XLSXTypes from 'xlsx';
import { selectEffectiveColumns } from './columnUtils';
import type { ParsedImportData, SheetSummary } from './types';

// xlsx is about 860 KB; it loads the first time a spreadsheet file is read.
let xlsxModule: typeof XLSXTypes | null = null;
async function loadXlsx(): Promise<typeof XLSXTypes> {
  xlsxModule ??= await import('xlsx');
  return xlsxModule;
}

interface ParsedCellValue {
  value: string;
  isHyperlink: boolean;
}

function safeStringify(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) {
    try {
      return val.toISOString();
    } catch {
      return '';
    }
  }
  if (typeof val === 'object') {
    try {
      const obj = val as Record<string, unknown>;
      if (
        'Target' in obj &&
        typeof obj.Target === 'string' &&
        Object.keys(obj).length <= 2 &&
        (!('Tooltip' in obj) || typeof obj.Tooltip === 'string' || obj.Tooltip === undefined)
      ) {
        return obj.Target;
      }
      const str = String(val);
      if (str && str !== '[object Object]') return str;
      return JSON.stringify(val);
    } catch {
      return '';
    }
  }
  try {
    return String(val);
  } catch {
    return '';
  }
}

function parseSheetJSCellValue(
  cellValue: unknown,
  hyperlink?: { Target?: string; Tooltip?: string; Ref?: string },
): ParsedCellValue {
  try {
    if (cellValue === null || cellValue === undefined) {
      return { value: '', isHyperlink: false };
    }

    let displayText = '';

    if (typeof cellValue === 'object' && cellValue !== null && !Array.isArray(cellValue)) {
      const cell = cellValue as Record<string, unknown>;
      const isSheetJSCell = 't' in cell || 'v' in cell || 'w' in cell;

      if (isSheetJSCell) {
        if (cell.w !== undefined && typeof cell.w === 'string') {
          displayText = cell.w;
        } else if (cell.v !== undefined) {
          if (typeof cell.v === 'string') {
            displayText = cell.v;
          } else if (typeof cell.v === 'number' || typeof cell.v === 'boolean') {
            displayText = String(cell.v);
          } else if (Array.isArray(cell.v)) {
            displayText = JSON.stringify(cell.v);
          } else if (typeof cell.v === 'object' && cell.v !== null) {
            const vObj = cell.v as Record<string, unknown>;
            if ('richText' in vObj && Array.isArray(vObj.richText)) {
              displayText = (vObj.richText as Array<{ text?: string }>).map((rt) => rt.text || '').join('');
            } else {
              displayText = JSON.stringify(cell.v);
            }
          } else {
            displayText = String(cell.v);
          }
        }
      } else {
        displayText = JSON.stringify(cellValue);
      }
    } else if (Array.isArray(cellValue)) {
      displayText = JSON.stringify(cellValue);
    } else {
      displayText = safeStringify(cellValue);
    }

    const hasHyperlink =
      !!hyperlink?.Target ||
      (typeof cellValue === 'object' && cellValue !== null && 'l' in (cellValue as Record<string, unknown>));

    return { value: displayText, isHyperlink: hasHyperlink };
  } catch (error) {
    console.warn('SheetJS cell value parsing error:', error, cellValue);
    return { value: '', isHyperlink: false };
  }
}

function detectUrlFieldType(columnValues: ParsedCellValue[]): boolean {
  if (columnValues.length === 0) return false;
  const hasHyperlinks = columnValues.some((v) => v.isHyperlink);
  if (hasHyperlinks) return true;
  const nonEmptyValues = columnValues.filter((v) => v.value.trim() !== '');
  if (nonEmptyValues.length === 0) return false;
  const urlPattern = /^(https?:\/\/|www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i;
  const urlCount = nonEmptyValues.filter((v) => urlPattern.test(v.value)).length;
  return urlCount / nonEmptyValues.length > 0.6;
}

function parseCSV(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  const result: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];
    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentCell);
        currentCell = '';
      } else if (char === '\r') {
        if (nextChar === '\n') i++;
        currentRow.push(currentCell);
        if (currentRow.length > 0 && currentRow.some((cell) => cell !== '')) result.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else if (char === '\n') {
        currentRow.push(currentCell);
        if (currentRow.length > 0 && currentRow.some((cell) => cell !== '')) result.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
  }
  if (currentCell || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((cell) => cell !== '')) result.push(currentRow);
  }
  return result;
}

function buildFieldsAndRows(
  headers: string[],
  columnIndexes: number[],
  parsedData: ParsedCellValue[][],
  rawRows: unknown[][],
): { fields: FieldDefinition[]; rows: DataRow[] } {
  const columnDataMap = new Map<number, ParsedCellValue[]>();
  parsedData.forEach((row) => {
    headers.forEach((_, idx) => {
      if (!columnDataMap.has(idx)) columnDataMap.set(idx, []);
      const srcCol = columnIndexes[idx];
      const cell = row[srcCol];
      if (cell) columnDataMap.get(idx)!.push(cell);
    });
  });

  const fields: FieldDefinition[] = headers.map((header, index) => {
    const columnValues = columnDataMap.get(index) || [];
    const isUrlField = detectUrlFieldType(columnValues);
    const fieldType: FieldType = isUrlField ? 'url' : 'text';
    const componentType = isUrlField ? 'input' : 'textarea';
    return {
      id: `field-${Date.now()}-${index}`,
      name: header,
      type: fieldType,
      componentType,
      config: { tool: 'user-input', reasoningEffort: 'Low', aiCitations: false, prompt: '' },
      layout: { x: (index * 4) % 12, y: Math.floor((index * 4) / 12) * 4, w: 4, h: 4 },
    };
  });

  const rows: DataRow[] = rawRows.map((row, rowIndex) => {
    const dataRow: DataRow = { id: `row-${Date.now()}-${rowIndex}` };
    headers.forEach((_header, idx) => {
      const fieldId = fields[idx].id;
      const srcCol = columnIndexes[idx];
      const rawValue = (row as unknown[])[srcCol];
      dataRow[fieldId] = safeStringify(rawValue);
    });
    return dataRow;
  });

  return { fields, rows };
}

// ---- Exported utilities for keepFieldConfig mode ----

export { safeStringify };

// ---- Component ----

interface LocalFileSourceProps {
  onSheetsDetected: (sheets: SheetSummary[]) => void;
  onDataParsed: (data: ParsedImportData) => void;
  onRawRowsReady: (rawRows: unknown[][]) => void;
  onError: (message: string) => void;
  selectedSheetId: string | null;
}

export function LocalFileSource({
  onSheetsDetected,
  onDataParsed,
  onRawRowsReady,
  onError,
  selectedSheetId,
}: LocalFileSourceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSXTypes.WorkBook | null>(null);
  const fileNameRef = useRef('');
  // 文件选择代号：每次 handleFileSelect +1；FileReader 回调若发现自己已不是当前代号则直接丢弃。
  // 防止用户连续切换文件时，慢的旧 reader 在新 reader 之后才完成，覆盖新文件解析结果（Round 5 Item 2）
  const fileGenerationRef = useRef(0);
  const [parsing, setParsing] = useState(false);

  const loadSheet = useCallback(
    (sheetName: string) => {
      const workbook = workbookRef.current;
      const XLSX = xlsxModule; // loaded before any workbook exists
      if (!workbook || !XLSX) return;

      const worksheet = workbook.Sheets[sheetName];
      if (!worksheet) {
        onError('工作表为空');
        return;
      }

      const hyperlinkMap = new Map<string, { Target?: string; Tooltip?: string }>();
      const hyperlinks = worksheet['!hyperlinks'] as
        | Array<{ ref: string; Target?: string; Tooltip?: string }>
        | undefined;
      if (hyperlinks && Array.isArray(hyperlinks)) {
        hyperlinks.forEach((link) => {
          if (link.ref && link.Target) hyperlinkMap.set(link.ref, { Target: link.Target, Tooltip: link.Tooltip });
        });
      }
      Object.keys(worksheet).forEach((cellRef) => {
        if (cellRef.startsWith('!')) return;
        const cell = worksheet[cellRef] as { l?: { Target?: string; Tooltip?: string } };
        if (cell?.l?.Target) hyperlinkMap.set(cellRef, { Target: cell.l.Target, Tooltip: cell.l.Tooltip });
      });

      const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
      const parsedData: ParsedCellValue[][] = [];
      const jsonData: unknown[][] = [];

      for (let rowNum = range.s.r; rowNum <= range.e.r; rowNum++) {
        const parsedRow: ParsedCellValue[] = [];
        const rowData: unknown[] = [];
        for (let colNum = range.s.c; colNum <= range.e.c; colNum++) {
          const cellRef = XLSX.utils.encode_cell({ r: rowNum, c: colNum });
          const cell = worksheet[cellRef];
          const hyperlink = hyperlinkMap.get(cellRef);
          const parsed = parseSheetJSCellValue(cell, hyperlink);
          parsedRow.push(parsed);
          rowData.push(parsed.value);
        }
        parsedData.push(parsedRow);
        jsonData.push(rowData);
      }

      if (jsonData.length === 0) {
        onError('工作表为空');
        return;
      }

      const dataRows = parsedData.slice(1);
      const rawRows = jsonData.slice(1);

      const effective = selectEffectiveColumns(jsonData[0] as unknown[], rawRows);
      const rawHeaders = effective.map((e) => e.name);
      const columnIndexes = effective.map((e) => e.colIndex);
      const { uniqueNames: headers, renamedFields } = deduplicateFieldNames(rawHeaders);
      if (renamedFields.size > 0) {
        const renamedList = Array.from(renamedFields.entries())
          .map(([old, newName]) => `"${old}" → "${newName}"`)
          .join('、');
        notify.info(`已自动重命名重复字段：${renamedList}`);
      }

      const { fields, rows } = buildFieldsAndRows(headers, columnIndexes, dataRows, rawRows);

      const truncated = rows.length > DEFAULT_MAX_IMPORT_ROWS;
      const finalRows = truncated ? rows.slice(0, DEFAULT_MAX_IMPORT_ROWS) : rows;

      onRawRowsReady(rawRows);
      onDataParsed({
        fields,
        rows: finalRows,
        headers,
        rowCount: finalRows.length,
        truncated,
        originalRowCount: rows.length,
        columnIndexes,
      });
    },
    [onDataParsed, onRawRowsReady, onError],
  );

  useEffect(() => {
    if (selectedSheetId && workbookRef.current) {
      const sheetName = workbookRef.current.SheetNames[Number(selectedSheetId)] ?? selectedSheetId;
      loadSheet(sheetName);
    }
  }, [selectedSheetId, loadSheet]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    // 重置上一份文件遗留的 workbook 引用，避免 CSV 解析后 selectedSheetId useEffect
    // 误用旧 Excel workbook 覆盖结果（Round 3 Item 1）
    workbookRef.current = null;
    // 代号 +1，旧 reader 的 onload/onerror 触发时如果代号已变就丢弃（Round 5 Item 2）
    fileGenerationRef.current += 1;
    const myGeneration = fileGenerationRef.current;
    const isStale = () => fileGenerationRef.current !== myGeneration;
    fileNameRef.current = file.name;
    setParsing(true);
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    if (fileExtension === 'csv') {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (isStale()) return;
        try {
          const text = e.target?.result as string;
          const jsonData = parseCSV(text);
          if (jsonData.length === 0) {
            onError('CSV 文件为空');
            return;
          }

          const dataRowsRaw = jsonData.slice(1);
          const effective = selectEffectiveColumns(jsonData[0], dataRowsRaw);
          const rawHeaders = effective.map((e) => e.name);
          const columnIndexes = effective.map((e) => e.colIndex);
          const { uniqueNames: headers, renamedFields } = deduplicateFieldNames(rawHeaders);
          if (renamedFields.size > 0) {
            const renamedList = Array.from(renamedFields.entries())
              .map(([old, newName]) => `"${old}" → "${newName}"`)
              .join('、');
            notify.info(`已自动重命名重复字段：${renamedList}`);
          }

          const fields: FieldDefinition[] = headers.map((header, index) => ({
            id: `field-${Date.now()}-${index}`,
            name: header,
            type: 'text' as FieldType,
            componentType: 'textarea',
            config: { tool: 'user-input', reasoningEffort: 'Low', aiCitations: false, prompt: '' },
            layout: { x: (index * 4) % 12, y: Math.floor((index * 4) / 12) * 4, w: 4, h: 4 },
          }));

          const rows: DataRow[] = dataRowsRaw.map((row, rowIndex) => {
            const dataRow: DataRow = { id: `row-${Date.now()}-${rowIndex}` };
            headers.forEach((_, idx) => {
              const fieldId = fields[idx].id;
              const srcCol = columnIndexes[idx];
              dataRow[fieldId] = String(row[srcCol] ?? '').trim();
            });
            return dataRow;
          });

          const truncated = rows.length > DEFAULT_MAX_IMPORT_ROWS;
          const finalRows = truncated ? rows.slice(0, DEFAULT_MAX_IMPORT_ROWS) : rows;

          onRawRowsReady(dataRowsRaw);
          onSheetsDetected([{ id: '0', name: file.name }]);
          onDataParsed({
            fields,
            rows: finalRows,
            headers,
            rowCount: finalRows.length,
            truncated,
            originalRowCount: rows.length,
            columnIndexes,
          });
        } catch (error) {
          if (isStale()) return;
          console.error('Error parsing CSV:', error);
          onError('读取 CSV 文件失败，请确保文件格式正确');
        } finally {
          if (!isStale()) setParsing(false);
        }
      };
      // Round 7 Finding 2：读取失败 / 被浏览器中止时也要恢复 parsing 状态，否则 UI 卡死
      reader.onerror = () => {
        if (isStale()) return;
        console.error('CSV FileReader error:', reader.error);
        onError('读取 CSV 文件失败，请确保文件可访问');
        setParsing(false);
      };
      reader.onabort = () => {
        if (isStale()) return;
        onError('CSV 文件读取已中断');
        setParsing(false);
      };
      reader.readAsText(file, 'UTF-8');
    } else {
      const reader = new FileReader();
      reader.onload = async (e) => {
        if (isStale()) return;
        try {
          const arrayBuffer = e.target?.result as ArrayBuffer;
          const data = new Uint8Array(arrayBuffer);
          const XLSX = await loadXlsx();
          if (isStale()) return;
          const workbook = XLSX.read(data, {
            type: 'array',
            cellStyles: false,
            cellFormula: false,
            cellDates: true,
          });

          workbookRef.current = workbook;

          const sheets: SheetSummary[] = workbook.SheetNames.map((name, idx) => {
            const ws = workbook.Sheets[name];
            let rowCount = 0;
            let columnCount = 0;
            if (ws?.['!ref']) {
              const r = XLSX.utils.decode_range(ws['!ref']);
              rowCount = Math.max(0, r.e.r - r.s.r); // exclude header
              columnCount = r.e.c - r.s.c + 1;
            }
            return {
              id: String(idx),
              name,
              rowCount,
              columnCount,
              willTruncate: rowCount > DEFAULT_MAX_IMPORT_ROWS,
            };
          });

          onSheetsDetected(sheets);

          if (sheets.length === 1) {
            loadSheet(workbook.SheetNames[0]);
          }
        } catch (error) {
          if (isStale()) return;
          console.error('Error parsing Excel:', error);
          onError('读取 Excel 文件失败，请确保文件格式正确');
        } finally {
          if (!isStale()) setParsing(false);
        }
      };
      // Round 7 Finding 2：同 CSS 路径，error/abort 也要释放 parsing
      reader.onerror = () => {
        if (isStale()) return;
        console.error('Excel FileReader error:', reader.error);
        onError('读取 Excel 文件失败，请确保文件可访问');
        setParsing(false);
      };
      reader.onabort = () => {
        if (isStale()) return;
        onError('Excel 文件读取已中断');
        setParsing(false);
      };
      reader.readAsArrayBuffer(file);
    }
  };

  return (
    <div className="space-y-2 min-w-0">
      <label className="text-sm font-medium">数据文件</label>
      <Input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileSelect}
        className="hidden"
        id="local-file-upload"
      />
      {fileNameRef.current ? (
        <div className="flex items-center gap-2 px-3 py-2 border rounded-md bg-gray-50 min-w-0">
          {parsing ? (
            <Loader2 className="w-4 h-4 shrink-0 text-gray-500 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-4 h-4 shrink-0 text-gray-500" />
          )}
          <span className="truncate flex-1 min-w-0 text-sm" title={fileNameRef.current}>
            {fileNameRef.current}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 h-7 px-2 text-xs"
            onClick={() => fileInputRef.current?.click()}
            disabled={parsing}
          >
            更换
          </Button>
        </div>
      ) : (
        <Button variant="outline" className="w-full" onClick={() => fileInputRef.current?.click()} disabled={parsing}>
          {parsing ? (
            <Loader2 className="w-4 h-4 mr-2 shrink-0 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-4 h-4 mr-2 shrink-0" />
          )}
          选择 Excel 或 CSV 文件
        </Button>
      )}
      <p className="text-xs text-gray-500">支持 .xlsx、.xls、.csv 格式</p>
    </div>
  );
}
