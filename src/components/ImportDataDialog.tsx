'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import { notify } from '@/lib/notify';
import type { FieldDefinition, DataRow } from '@/types';
import { LocalFileSource, safeStringify } from './ImportDataDialog/LocalFileSource';
import { SheetPicker } from './ImportDataDialog/SheetPicker';
import type { SheetSummary, ParsedImportData } from './ImportDataDialog/types';

interface ImportDataDialogProps {
  onImport: (data: { fields: FieldDefinition[]; rows: DataRow[] }) => void | Promise<void>;
  trigger?: React.ReactNode;
  disabled?: boolean;
  currentProjectName?: string;
}

export function ImportDataDialog({ onImport, trigger, disabled, currentProjectName }: ImportDataDialogProps) {
  const [open, setOpen] = useState(false);
  const [sheets, setSheets] = useState<SheetSummary[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const [parsedData, setParsedData] = useState<ParsedImportData | null>(null);
  const [keepFieldConfig, setKeepFieldConfig] = useState(false);
  const [importing, setImporting] = useState(false);

  const rawRowsRef = useRef<unknown[][] | null>(null);
  const { addHistoryEntry, currentProject } = useAppStore();

  const importDialogOpen = useAppStore(state => state.importDialogOpen);
  const setImportDialogOpen = useAppStore(state => state.setImportDialogOpen);
  useEffect(() => {
    if (importDialogOpen) {
      setOpen(true);
      setImportDialogOpen(false);
    }
  }, [importDialogOpen, setImportDialogOpen]);

  const resetState = useCallback(() => {
    setSheets([]);
    setSelectedSheetId(null);
    setParsedData(null);
    setKeepFieldConfig(false);
    rawRowsRef.current = null;
  }, []);

  const handleSheetsDetected = useCallback((detected: SheetSummary[]) => {
    setSheets(detected);
    if (detected.length === 1) {
      setSelectedSheetId(detected[0].id);
    } else {
      setSelectedSheetId(null);
      setParsedData(null);
    }
  }, []);

  const handleDataParsed = useCallback((data: ParsedImportData) => {
    setParsedData(data);
  }, []);

  const handleRawRowsReady = useCallback((rawRows: unknown[][]) => {
    rawRowsRef.current = rawRows;
  }, []);

  const handleError = useCallback((message: string) => {
    notify.error(message);
  }, []);

  const handleSheetSelect = (sheetId: string) => {
    setSelectedSheetId(sheetId);
    setParsedData(null);
  };

  const handleImport = async () => {
    if (!parsedData) return;

    let finalFields: FieldDefinition[];
    let finalRows: DataRow[];

    if (keepFieldConfig && currentProject?.fields?.length) {
      finalFields = currentProject.fields;
      const headers = parsedData.headers;
      const fieldNameToId = new Map<string, string>();
      finalFields.forEach(f => {
        fieldNameToId.set(f.name.toLowerCase().trim(), f.id);
      });

      if (rawRowsRef.current) {
        const columnIndexes = parsedData.columnIndexes;
        finalRows = rawRowsRef.current.map((row, rowIndex) => {
          const dataRow: DataRow = { id: `row-${Date.now()}-${rowIndex}` };
          headers.forEach((header, idx) => {
            const fieldId = fieldNameToId.get(header.toLowerCase().trim());
            if (fieldId) {
              const srcCol = columnIndexes ? columnIndexes[idx] : idx;
              const rawValue = (row as unknown[])[srcCol];
              dataRow[fieldId] = safeStringify(rawValue);
            }
          });
          return dataRow;
        });
      } else {
        finalRows = parsedData.rows.map((row, rowIndex) => {
          const dataRow: DataRow = { id: `row-${Date.now()}-${rowIndex}` };
          headers.forEach((header) => {
            const fieldId = fieldNameToId.get(header.toLowerCase().trim());
            if (fieldId) {
              const srcField = parsedData.fields.find(f => f.name.toLowerCase().trim() === header.toLowerCase().trim());
              if (srcField) {
                dataRow[fieldId] = row[srcField.id] ?? '';
              }
            }
          });
          return dataRow;
        });
      }
    } else {
      finalFields = parsedData.fields;
      finalRows = parsedData.rows;
    }

    setImporting(true);
    try {
      addHistoryEntry('import_data', `导入数据 (${finalRows.length} 行)`);
      await onImport({ fields: finalFields, rows: finalRows });
      setOpen(false);
      resetState();
    } catch {
      // store already shows notify.error; keep dialog open for retry
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetState(); }}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2" disabled={disabled}>
            <Upload className="w-4 h-4" />
            导入数据
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="min-w-0">
          <DialogTitle>导入数据</DialogTitle>
          <DialogDescription>
            上传 CSV 或 Excel 文件以导入数据，第一行将作为列标题。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4 min-w-0">
          {currentProjectName && (
            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-amber-700">目标项目</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-200 text-amber-900 text-xs font-semibold max-w-[220px] truncate">
                      {currentProjectName}
                    </span>
                  </div>
                  <div className="text-xs text-amber-700 mt-1.5">
                    导入将替换该项目所有现有数据，操作不可撤销
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="min-w-0">
            <LocalFileSource
              onSheetsDetected={handleSheetsDetected}
              onDataParsed={handleDataParsed}
              onRawRowsReady={handleRawRowsReady}
              onError={handleError}
              selectedSheetId={selectedSheetId}
            />
          </div>

          <SheetPicker
            sheets={sheets}
            selectedId={selectedSheetId}
            onChange={handleSheetSelect}
            disabled={importing}
          />

          {parsedData?.truncated && (
            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
              <div className="text-xs text-amber-700">
                原表共 {(parsedData.originalRowCount ?? 0).toLocaleString()} 行，将导入前 {parsedData.rowCount.toLocaleString()} 行
              </div>
            </div>
          )}

          {(currentProject?.fields?.length ?? 0) > 0 && parsedData && (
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

          {parsedData && (
            <div className="p-4 bg-gray-50 rounded-lg space-y-2">
              <div className="text-sm font-medium">预览</div>
              <div className="text-xs text-gray-600 space-y-1">
                <div>列数：{parsedData.headers.length}</div>
                <div>行数：{parsedData.rowCount.toLocaleString()}</div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {parsedData.headers.slice(0, 5).map((header, i) => (
                    <span key={i} className="px-2 py-1 bg-white rounded text-xs border">
                      {header}
                    </span>
                  ))}
                  {parsedData.headers.length > 5 && (
                    <span className="px-2 py-1 text-xs text-gray-500">
                      还有 {parsedData.headers.length - 5} 列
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
            disabled={!parsedData || importing}
          >
            {importing ? '导入中...' : '导入数据'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
