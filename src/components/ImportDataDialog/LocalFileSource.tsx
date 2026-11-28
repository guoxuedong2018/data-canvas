'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DEFAULT_MAX_IMPORT_ROWS } from '@/lib/constants/import';
import { notify } from '@/lib/notify';
import type { ParsedSheetCell, ParsedWorkbookSheet } from '@/lib/spreadsheetParser';
import { parseSpreadsheetFile } from '@/lib/uploadClient';
import { deduplicateFieldNames } from '@/lib/utils';
import type { DataRow, FieldDefinition, FieldType } from '@/types';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { selectEffectiveColumns } from './columnUtils';
import type { ParsedImportData, SheetSummary } from './types';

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

function detectUrlFieldType(columnValues: ParsedSheetCell[]): boolean {
  if (columnValues.length === 0) return false;
  if (columnValues.some((v) => v.isHyperlink)) return true;
  const nonEmptyValues = columnValues.filter((v) => v.value.trim() !== '');
  if (nonEmptyValues.length === 0) return false;
  const urlPattern = /^(https?:\/\/|www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i;
  const urlCount = nonEmptyValues.filter((v) => urlPattern.test(v.value)).length;
  return urlCount / nonEmptyValues.length > 0.6;
}

function parseCSV(rawText: string): string[][] {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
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
    } else if (char === '"') {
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
  if (currentCell || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((cell) => cell !== '')) result.push(currentRow);
  }
  return result;
}

function buildFieldsAndRows(
  headers: string[],
  columnIndexes: number[],
  parsedData: ParsedSheetCell[][],
  rawRows: unknown[][],
): { fields: FieldDefinition[]; rows: DataRow[] } {
  const columnDataMap = new Map<number, ParsedSheetCell[]>();
  for (const row of parsedData) {
    for (let idx = 0; idx < headers.length; idx++) {
      let bucket = columnDataMap.get(idx);
      if (!bucket) {
        bucket = [];
        columnDataMap.set(idx, bucket);
      }
      const srcCol = columnIndexes[idx];
      const cell = row[srcCol];
      if (cell) bucket.push(cell);
    }
  }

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
    for (let idx = 0; idx < headers.length; idx++) {
      const fieldId = fields[idx].id;
      const srcCol = columnIndexes[idx];
      const rawValue = (row as unknown[])[srcCol];
      dataRow[fieldId] = safeStringify(rawValue);
    }
    return dataRow;
  });

  return { fields, rows };
}

export { safeStringify };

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
  const workbookRef = useRef<ParsedWorkbookSheet[] | null>(null);
  const fileNameRef = useRef('');
  const fileGenerationRef = useRef(0);
  const [parsing, setParsing] = useState(false);

  const loadSheet = useCallback(
    (sheetIndexOrName: string) => {
      const sheets = workbookRef.current;
      if (!sheets) return;

      const idx = Number(sheetIndexOrName);
      const sheet =
        (!Number.isNaN(idx) ? sheets[idx] : undefined) ?? sheets.find((item) => item.name === sheetIndexOrName);
      if (!sheet || sheet.rows.length === 0) {
        onError('工作表为空');
        return;
      }

      const parsedData = sheet.rows;
      const jsonData = parsedData.map((row) => row.map((cell) => cell.value));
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
      loadSheet(selectedSheetId);
    }
  }, [selectedSheetId, loadSheet]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    workbookRef.current = null;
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
            for (let idx = 0; idx < headers.length; idx++) {
              const fieldId = fields[idx].id;
              const srcCol = columnIndexes[idx];
              dataRow[fieldId] = String(row[srcCol] ?? '').trim();
            }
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
      void (async () => {
        try {
          const parsedSheets = await parseSpreadsheetFile(file);
          if (isStale()) return;
          workbookRef.current = parsedSheets;

          const summaries: SheetSummary[] = parsedSheets.map((sheet, idx) => ({
            id: String(idx),
            name: sheet.name,
            rowCount: sheet.rowCount,
            columnCount: sheet.columnCount,
            willTruncate: sheet.rowCount > DEFAULT_MAX_IMPORT_ROWS,
          }));

          onSheetsDetected(summaries);
          if (summaries.length === 1) {
            loadSheet('0');
          }
        } catch (error) {
          if (isStale()) return;
          console.error('Error parsing Excel:', error);
          onError(error instanceof Error ? error.message : '读取 Excel 文件失败，请确保文件格式正确');
        } finally {
          if (!isStale()) setParsing(false);
        }
      })();
    }
  };

  return (
    <div className="space-y-2 min-w-0">
      <label className="text-sm font-medium">数据文件</label>
      <Input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.csv"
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
      <p className="text-xs text-gray-500">支持 .xlsx、.csv 格式</p>
    </div>
  );
}
