'use client';

import { useState, useRef } from 'react';
import { Upload, FileSpreadsheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useAppStore } from '@/lib/store';
import { deduplicateFieldNames } from '@/lib/utils';
import { notify } from '@/lib/notify';
import * as XLSX from 'xlsx';
import type { FieldDefinition, DataRow, FieldType } from '@/types';

/**
 * 解析后的单元格值结构
 * - 普通文本：直接返回字符串
 * - 超链接：返回 { text: string, url: string } 对象
 */
interface ParsedCellValue {
  value: string;
  isHyperlink: boolean;
  text?: string;
  url?: string;
}

/**
 * 安全地将任意值转换为字符串
 * 处理各种边缘情况避免崩溃，特别是 SheetJS 超链接对象
 */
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
  // 对象类型处理
  if (typeof val === 'object') {
    try {
      const obj = val as Record<string, unknown>;
      
      // 只处理 SheetJS 超链接特定格式: { Target: '...', Tooltip?: '...' }
      // 这种格式是 SheetJS 内部解析超链接时产生的，不是用户数据
      if ('Target' in obj && typeof obj.Target === 'string' && 
          (Object.keys(obj).length <= 2) && 
          (!('Tooltip' in obj) || typeof obj.Tooltip === 'string' || obj.Tooltip === undefined)) {
        return obj.Target;
      }
      
      // 检查是否有 toString 方法且不是默认的 [object Object]
      const str = String(val);
      if (str && str !== '[object Object]') {
        return str;
      }
      // 其他对象正常 JSON 序列化（保留用户存储的 JSON 内容）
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

/**
 * 解析 SheetJS 单元格值，正确处理超链接
 * 
 * SheetJS 格式说明：
 * - 普通单元格: { t: 's', v: 'text', w: 'text' }
 * - 数字单元格: { t: 'n', v: 123 }
 * - 超链接需要从 worksheet['!hyperlinks'] 单独获取
 * 
 * @param cellValue - 单元格值（可能是原始值或 SheetJS Cell 对象）
 * @param hyperlink - 从 worksheet['!hyperlinks'] 获取的超链接信息（可选）
 */
function parseSheetJSCellValue(
  cellValue: unknown, 
  hyperlink?: { Target?: string; Tooltip?: string; Ref?: string }
): ParsedCellValue {
  // 整个函数用 try-catch 包裹，确保任何异常都不会导致崩溃
  try {
    // 空值处理
    if (cellValue === null || cellValue === undefined) {
      return { value: '', isHyperlink: false };
    }

    // 所见即所得：只提取 Excel 中显示的文本内容
    let displayText = '';
    
    // SheetJS Cell 对象格式: { t: type, v: value, w: formatted, l: hyperlink }
    if (typeof cellValue === 'object' && cellValue !== null && !Array.isArray(cellValue)) {
      const cell = cellValue as Record<string, unknown>;
      
      // 检查是否是 SheetJS Cell 格式（有 t, v, w 等属性）
      const isSheetJSCell = 't' in cell || 'v' in cell || 'w' in cell;
      
      if (isSheetJSCell) {
        // 优先使用格式化后的显示值 (w)，这就是 Excel 中用户看到的内容
        if (cell.w !== undefined && typeof cell.w === 'string') {
          displayText = cell.w;
        } else if (cell.v !== undefined) {
          // 其次使用原始值 (v)
          if (typeof cell.v === 'string') {
            displayText = cell.v;
          } else if (typeof cell.v === 'number' || typeof cell.v === 'boolean') {
            displayText = String(cell.v);
          } else if (Array.isArray(cell.v)) {
            // v 是数组时，JSON 序列化
            displayText = JSON.stringify(cell.v);
          } else if (typeof cell.v === 'object' && cell.v !== null) {
            // v 是对象时（富文本等），尝试提取文本
            const vObj = cell.v as Record<string, unknown>;
            if ('richText' in vObj && Array.isArray(vObj.richText)) {
              displayText = (vObj.richText as Array<{ text?: string }>)
                .map(rt => rt.text || '')
                .join('');
            } else {
              // 兜底：JSON 序列化
              displayText = JSON.stringify(cell.v);
            }
          } else {
            // 其他类型（如 Symbol 等），尝试转字符串
            displayText = String(cell.v);
          }
        }
      } else {
        // 非 SheetJS Cell 格式的对象（可能是用户的 JSON 数据），直接 JSON 序列化
        displayText = JSON.stringify(cellValue);
      }
    } else if (Array.isArray(cellValue)) {
      // 数组类型，JSON 序列化
      displayText = JSON.stringify(cellValue);
    } else {
      // 非对象类型，直接转字符串
      displayText = safeStringify(cellValue);
    }

    // 标记是否有超链接（用于字段类型检测），但值始终是显示文本
    const hasHyperlink = !!(hyperlink?.Target) || 
      (typeof cellValue === 'object' && cellValue !== null && 
       'l' in (cellValue as Record<string, unknown>));

    return { value: displayText, isHyperlink: hasHyperlink };
    
  } catch (error) {
    // 任何解析错误都返回空值，不要让应用崩溃
    console.warn('SheetJS cell value parsing error:', error, cellValue);
    return { value: '', isHyperlink: false };
  }
}

/**
 * 检测一列数据是否应该被识别为 URL 类型
 * 条件：列中有超链接，或者大部分值是有效的 URL 格式
 */
function detectUrlFieldType(columnValues: ParsedCellValue[]): boolean {
  if (columnValues.length === 0) return false;
  
  // 如果有任何超链接数据，识别为 URL 类型
  const hasHyperlinks = columnValues.some(v => v.isHyperlink);
  if (hasHyperlinks) return true;
  
  // 检查是否大部分值是 URL 格式
  const nonEmptyValues = columnValues.filter(v => v.value.trim() !== '');
  if (nonEmptyValues.length === 0) return false;
  
  const urlPattern = /^(https?:\/\/|www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i;
  const urlCount = nonEmptyValues.filter(v => urlPattern.test(v.value)).length;
  
  // 超过 60% 的非空值是 URL 格式，识别为 URL 类型
  return urlCount / nonEmptyValues.length > 0.6;
}

/**
 * 解析 CSV 文本内容
 * 支持：
 * - 逗号分隔
 * - 双引号包裹的字段（支持字段内包含逗号、换行）
 * - 自动检测 UTF-8 BOM
 */
function parseCSV(text: string): string[][] {
  // 移除 UTF-8 BOM
  if (text.charCodeAt(0) === 0xFEFF) {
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
          // 转义的双引号
          currentCell += '"';
          i++;
        } else {
          // 结束引用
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
        // 处理 Windows 换行符 \r\n
        if (nextChar === '\n') {
          i++;
        }
        currentRow.push(currentCell);
        if (currentRow.length > 0 && currentRow.some(cell => cell !== '')) {
          result.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else if (char === '\n') {
        currentRow.push(currentCell);
        if (currentRow.length > 0 && currentRow.some(cell => cell !== '')) {
          result.push(currentRow);
        }
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
  }
  
  // 处理最后一行
  if (currentCell || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some(cell => cell !== '')) {
      result.push(currentRow);
    }
  }
  
  return result;
}

interface ImportDataDialogProps {
  onImport: (data: { fields: FieldDefinition[]; rows: DataRow[] }) => void;
  trigger?: React.ReactNode;
  disabled?: boolean;
  currentProjectName?: string;
}

export function ImportDataDialog({ onImport, trigger, disabled, currentProjectName }: ImportDataDialogProps) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [previewData, setPreviewData] = useState<{ headers: string[]; rowCount: number } | null>(null);
  const [keepFieldConfig, setKeepFieldConfig] = useState(false); // 保留字段配置
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingDataRef = useRef<{ fields: FieldDefinition[]; rows: DataRow[] } | null>(null);
  const rawRowsRef = useRef<unknown[][] | null>(null); // 保存原始行数据
  const { addHistoryEntry, currentProject } = useAppStore();

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    if (fileExtension === 'csv') {
      // CSV 文件处理
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const text = e.target?.result as string;
          const jsonData = parseCSV(text);

          if (jsonData.length === 0) {
            alert('CSV 文件为空');
            return;
          }

          // 提取表头（第一行）
          const rawHeaders = jsonData[0].filter(h => h).map(h => String(h).trim());
          
          // 字段名去重处理
          const { uniqueNames: headers, renamedFields } = deduplicateFieldNames(rawHeaders);
          if (renamedFields.size > 0) {
            const renamedList = Array.from(renamedFields.entries())
              .map(([old, newName]) => `"${old}" → "${newName}"`)
              .join('、');
            notify.info(`已自动重命名重复字段：${renamedList}`);
          }

          // 从表头创建字段
          const fields: FieldDefinition[] = headers.map((header, index) => ({
            id: `field-${Date.now()}-${index}`,
            name: header,
            type: 'text',
            componentType: 'textarea',
            config: {
              tool: 'user-input',
              reasoningEffort: 'Low',
              aiCitations: false,
              prompt: ''
            },
            layout: {
              x: (index * 4) % 12,
              y: Math.floor((index * 4) / 12) * 4,
              w: 4,
              h: 4
            }
          }));

          // 从数据创建行（跳过表头行）
          const rows: DataRow[] = jsonData.slice(1).map((row, rowIndex) => {
            const dataRow: DataRow = {
              id: `row-${Date.now()}-${rowIndex}`
            };

            headers.forEach((header, colIndex) => {
              const fieldId = fields[colIndex].id;
              const cellValue = String(row[colIndex] || '').trim();
              dataRow[fieldId] = cellValue;
            });

            return dataRow;
          });

          // 存储解析的数据
          pendingDataRef.current = { fields, rows };
          rawRowsRef.current = jsonData.slice(1);

          // 设置预览（使用去重后的字段名）
          setPreviewData({
            headers,
            rowCount: rows.length
          });
        } catch (error) {
          console.error('Error parsing CSV file:', error);
          alert('读取 CSV 文件失败，请确保文件格式正确。');
        }
      };
      reader.readAsText(file, 'UTF-8');
    } else {
      // Excel 文件处理 (.xlsx, .xls) - 使用 SheetJS
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const arrayBuffer = e.target?.result as ArrayBuffer;
          
          // 使用 SheetJS 读取 Excel 文件
          const data = new Uint8Array(arrayBuffer);
          const workbook = XLSX.read(data, { 
            type: 'array',
            cellStyles: false,  // 不解析样式，提高性能
            cellFormula: false, // 不解析公式，只要值
            cellDates: true,    // 保留日期格式化文本 (cell.w)
          });
          
          // 获取第一个工作表
          const sheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          
          if (!worksheet) {
            alert('Excel 文件为空');
            return;
          }
          
          // 获取超链接映射 (SheetJS 存储超链接在 worksheet['!hyperlinks'] 或单元格的 l 属性)
          const hyperlinkMap = new Map<string, { Target?: string; Tooltip?: string }>();
          
          // 检查 worksheet['!hyperlinks'] (较新版本的 SheetJS)
          const hyperlinks = worksheet['!hyperlinks'] as Array<{ ref: string; Target?: string; Tooltip?: string }> | undefined;
          if (hyperlinks && Array.isArray(hyperlinks)) {
            hyperlinks.forEach(link => {
              if (link.ref && link.Target) {
                hyperlinkMap.set(link.ref, { Target: link.Target, Tooltip: link.Tooltip });
              }
            });
          }
          
          // 同时检查每个单元格的 l 属性（超链接）
          Object.keys(worksheet).forEach(cellRef => {
            if (cellRef.startsWith('!')) return; // 跳过元数据字段
            const cell = worksheet[cellRef] as { l?: { Target?: string; Tooltip?: string } };
            if (cell?.l?.Target) {
              hyperlinkMap.set(cellRef, { Target: cell.l.Target, Tooltip: cell.l.Tooltip });
            }
          });
          
          // 获取工作表范围
          const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
          
          // 解析数据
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
            alert('Excel 文件为空');
            return;
          }

          // Extract headers (first row) and deduplicate field names
          const rawHeaders = (jsonData[0] as string[]).filter(h => h).map(h => String(h).trim());
          
          // 字段名去重处理
          const { uniqueNames: headers, renamedFields } = deduplicateFieldNames(rawHeaders);
          if (renamedFields.size > 0) {
            const renamedList = Array.from(renamedFields.entries())
              .map(([old, newName]) => `"${old}" → "${newName}"`)
              .join('、');
            notify.info(`已自动重命名重复字段：${renamedList}`);
          }
          
          // 分析每列数据以确定字段类型
          // 收集每列的数据（跳过表头行）
          const columnDataMap = new Map<number, ParsedCellValue[]>();
          parsedData.slice(1).forEach(row => {
            headers.forEach((_, colIndex) => {
              if (!columnDataMap.has(colIndex)) {
                columnDataMap.set(colIndex, []);
              }
              if (row[colIndex]) {
                columnDataMap.get(colIndex)!.push(row[colIndex]);
              }
            });
          });

          // Create fields from headers with auto-detected types
          const fields: FieldDefinition[] = headers.map((header, index) => {
            const columnValues = columnDataMap.get(index) || [];
            const isUrlField = detectUrlFieldType(columnValues);
            
            // 根据检测结果设置字段类型
            const fieldType: FieldType = isUrlField ? 'url' : 'text';
            const componentType = isUrlField ? 'input' : 'textarea';
            
            return {
              id: `field-${Date.now()}-${index}`,
              name: header,
              type: fieldType,
              componentType: componentType,
              config: {
                tool: 'user-input',
                reasoningEffort: 'Low',
                aiCitations: false,
                prompt: ''
              },
              layout: {
                x: (index * 4) % 12,
                y: Math.floor((index * 4) / 12) * 4,
                w: 4,
                h: 4
              }
            };
          });

          // Create rows from data (skip header row)
          const rows: DataRow[] = jsonData.slice(1).map((row, rowIndex) => {
            const dataRow: DataRow = {
              id: `row-${Date.now()}-${rowIndex}`
            };

            headers.forEach((_header, colIndex) => {
              const fieldId = fields[colIndex].id;
              const rawValue = (row as unknown[])[colIndex];
              // 安全转换：对象需要 JSON 序列化，避免 [object Object]
              const cellValue = safeStringify(rawValue);
              dataRow[fieldId] = cellValue;
            });

            return dataRow;
          });

          // Store parsed data
          pendingDataRef.current = { fields, rows };
          rawRowsRef.current = jsonData.slice(1);

          // Set preview（使用去重后的字段名）
          setPreviewData({
            headers,
            rowCount: rows.length
          });
        } catch (error) {
          console.error('Error parsing Excel file:', error);
          alert('读取 Excel 文件失败，请确保文件格式正确。');
        }
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const handleImport = () => {
    if (!pendingDataRef.current) {
      return;
    }

    let finalFields: FieldDefinition[];
    let finalRows: DataRow[];

    if (keepFieldConfig && currentProject?.fields?.length) {
      // 保留现有字段配置，按字段名称匹配数据
      finalFields = currentProject.fields;
      
      // Excel 表头
      const excelHeaders = previewData?.headers || [];
      
      // 建立字段名到字段ID的映射
      const fieldNameToId = new Map<string, string>();
      finalFields.forEach(f => {
        fieldNameToId.set(f.name.toLowerCase().trim(), f.id);
      });
      
      // 重新生成行数据，使用现有字段ID
      finalRows = (rawRowsRef.current || []).map((row, rowIndex) => {
        const dataRow: DataRow = {
          id: `row-${Date.now()}-${rowIndex}`
        };
        
        excelHeaders.forEach((header, colIndex) => {
          const fieldId = fieldNameToId.get(header.toLowerCase().trim());
          if (fieldId) {
            const rawValue = (row as unknown[])[colIndex];
            // 安全转换：对象需要 JSON 序列化，避免 [object Object]
            const cellValue = safeStringify(rawValue);
            dataRow[fieldId] = cellValue;
          }
        });
        
        return dataRow;
      });
    } else {
      // 使用新生成的字段
      finalFields = pendingDataRef.current.fields;
      finalRows = pendingDataRef.current.rows;
    }

    // 先记录历史（在数据变更之前）
    addHistoryEntry('import_data', `导入 ${fileName} (${finalRows.length} 行)`);

    onImport({
      fields: finalFields,
      rows: finalRows
    });

    // Reset state
    setOpen(false);
    setFileName('');
    setPreviewData(null);
    setKeepFieldConfig(false);
    pendingDataRef.current = null;
    rawRowsRef.current = null;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2" disabled={disabled}>
            <Upload className="w-4 h-4" />
            导入数据
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>导入数据</DialogTitle>
          <DialogDescription>
            上传 Excel (.xlsx/.xls) 或 CSV 文件导入数据。第一行将作为列标题。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current Project Info */}
          {currentProjectName && (
            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
              <div className="text-sm font-medium text-blue-900">
                导入到：{currentProjectName}
              </div>
              <div className="text-xs text-blue-700 mt-1">
                这将替换项目中的所有现有数据
              </div>
            </div>
          )}

          {/* 保留字段配置选项 */}
          {(currentProject?.fields?.length ?? 0) > 0 && previewData && (
            <div className="flex items-center justify-between p-3 bg-amber-50 rounded-lg border border-amber-200">
              <div>
                <div className="text-sm font-medium text-amber-900">保留现有字段配置</div>
                <div className="text-xs text-amber-700 mt-0.5">
                  仅导入数据行，保留已配置的字段属性（按字段名匹配）
                </div>
              </div>
              <Switch
                checked={keepFieldConfig}
                onCheckedChange={setKeepFieldConfig}
              />
            </div>
          )}

          {/* File Upload */}
          <div className="space-y-2">
            <label className="text-sm font-medium">数据文件</label>
            <div className="flex gap-2">
              <Input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileSelect}
                className="hidden"
                id="excel-upload"
              />
              <Button
                variant="outline"
                className="w-full"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileSpreadsheet className="w-4 h-4 mr-2" />
                {fileName || '选择 Excel 或 CSV 文件'}
              </Button>
            </div>
            <p className="text-xs text-gray-500">支持 .xlsx、.xls、.csv 格式</p>
          </div>

          {/* Preview */}
          {previewData && (
            <div className="p-4 bg-gray-50 rounded-lg space-y-2">
              <div className="text-sm font-medium">预览</div>
              <div className="text-xs text-gray-600 space-y-1">
                <div>列数：{previewData.headers.length}</div>
                <div>行数：{previewData.rowCount}</div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {previewData.headers.slice(0, 5).map((header, i) => (
                    <span key={i} className="px-2 py-1 bg-white rounded text-xs border">
                      {header}
                    </span>
                  ))}
                  {previewData.headers.length > 5 && (
                    <span className="px-2 py-1 text-xs text-gray-500">
                      还有 {previewData.headers.length - 5} 列
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button
            onClick={handleImport}
            disabled={!previewData}
          >
            导入数据
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
