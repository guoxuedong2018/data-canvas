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
import { useAppStore } from '@/lib/store';
import * as XLSX from 'xlsx';
import type { FieldDefinition, DataRow } from '@/types';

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingDataRef = useRef<{ fields: FieldDefinition[]; rows: DataRow[] } | null>(null);
  const { addHistoryEntry } = useAppStore();

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        // Get first sheet
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        // Convert to JSON
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as unknown[][];

        if (jsonData.length === 0) {
          alert('Excel file is empty');
          return;
        }

        // Extract headers (first row)
        const headers = (jsonData[0] as string[]).filter(h => h);

        // Create fields from headers
        const fields: FieldDefinition[] = headers.map((header, index) => ({
          id: `field-${Date.now()}-${index}`,
          name: String(header),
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

        // Create rows from data (skip header row)
        const rows: DataRow[] = jsonData.slice(1).map((row, rowIndex) => {
          const dataRow: DataRow = {
            id: `row-${Date.now()}-${rowIndex}`
          };

          headers.forEach((header, colIndex) => {
            const fieldId = fields[colIndex].id;
            const cellValue = String((row as unknown[])[colIndex] || '');
            dataRow[fieldId] = cellValue;
          });

          return dataRow;
        });

        // Store parsed data
        pendingDataRef.current = { fields, rows };

        // Set preview
        setPreviewData({
          headers,
          rowCount: rows.length
        });
      } catch (error) {
        console.error('Error parsing Excel file:', error);
        alert('Error reading Excel file. Please make sure it is a valid Excel file.');
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const handleImport = () => {
    if (!pendingDataRef.current) {
      return;
    }

    // 先记录历史（在数据变更之前）
    addHistoryEntry('import_data', `导入 ${fileName} (${pendingDataRef.current.rows.length} 行)`);

    onImport({
      fields: pendingDataRef.current.fields,
      rows: pendingDataRef.current.rows
    });

    // Reset state
    setOpen(false);
    setFileName('');
    setPreviewData(null);
    pendingDataRef.current = null;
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
            Import Data
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Excel Data</DialogTitle>
          <DialogDescription>
            Upload an Excel file to import data. The first row will be used as column headers.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current Project Info */}
          {currentProjectName && (
            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
              <div className="text-sm font-medium text-blue-900">
                Importing to: {currentProjectName}
              </div>
              <div className="text-xs text-blue-700 mt-1">
                This will replace all existing data in this project
              </div>
            </div>
          )}

          {/* File Upload */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Excel File</label>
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
                {fileName || 'Choose Excel File'}
              </Button>
            </div>
          </div>

          {/* Preview */}
          {previewData && (
            <div className="p-4 bg-gray-50 rounded-lg space-y-2">
              <div className="text-sm font-medium">Preview</div>
              <div className="text-xs text-gray-600 space-y-1">
                <div>Columns: {previewData.headers.length}</div>
                <div>Rows: {previewData.rowCount}</div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {previewData.headers.slice(0, 5).map((header, i) => (
                    <span key={i} className="px-2 py-1 bg-white rounded text-xs border">
                      {header}
                    </span>
                  ))}
                  {previewData.headers.length > 5 && (
                    <span className="px-2 py-1 text-xs text-gray-500">
                      +{previewData.headers.length - 5} more
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleImport}
            disabled={!previewData}
          >
            Import Data
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
