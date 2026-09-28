import type { DataRow, FieldDefinition } from '@/types';

export interface SheetSummary {
  id: string;
  name: string;
  rowCount?: number;
  columnCount?: number;
  willTruncate?: boolean;
}

export interface ParsedImportData {
  fields: FieldDefinition[];
  rows: DataRow[];
  headers: string[];
  rowCount: number;
  truncated: boolean;
  originalRowCount?: number;
  /** 每个 header 对应在 raw row 中的原始列索引；用于按 header 顺序从未压缩 raw row 中正确取值（避免空 header 列被跳过后的错位）。 */
  columnIndexes?: number[];
}
