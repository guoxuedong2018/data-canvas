import { randomUUID } from 'node:crypto';
/**
 * OpenAPI Service — 数据导入
 *
 * 支持格式：csv / json / jsonl / xlsx
 * 模式：append（追加） / upsert（按 keyFields 去重） / replace（替换字段集合与全部数据行）
 *
 * 安全约束：
 * - 文件 ≤ 50MB（调用方在 handler 层校验）
 * - 行数 ≤ ApiKey.maxImportRows
 * - mode=upsert 必须提供非空 keyFields
 * - 同 keyFields 多行 → AMBIGUOUS_KEY
 * - mode=replace 会保存导入前历史快照，再以文件表头同步字段集合并重建全部数据行
 *
 * 写入经 operations 核心（DC_P2_02）：一次导入一个事务，导入前的项目存为历史快照，
 * 完成后发布 data-imported 通知已打开的页面。
 */
import type { ContentRow } from '@/lib/contracts/imports';
import { apiKeyContext, importProject, mergeRows } from '@/lib/operations';
import { prisma } from '@/lib/prisma';
import { OpenApiError } from '../errors';
import { viaCore } from './core';

const MAX_FILE_SIZE_BYTES = 300 * 1024 * 1024; // 300MB

export type ImportMode = 'append' | 'upsert' | 'replace';

export interface ImportResult {
  imported: number;
  inserted: number;
  updated: number;
  skipped: number;
  fieldsCreated: string[]; // P1-1: 本次新建的字段名列表
  deletedRows: number;
  deletedFields: number;
  errors: Array<{ row: number; message: string }>;
  errorsTruncated: boolean;
  totalErrors: number;
  historyEntryId?: string;
}

interface ParsedRow {
  index: number; // 1-based row number (skipping header)
  data: Record<string, string>;
}

function assertUniqueHeaders(headers: string[]): void {
  if (headers.length === 0) {
    throw new OpenApiError({
      code: 'INVALID_PARAMS',
      details: '导入文件必须包含至少一个字段',
    });
  }

  const blankHeaders = headers.filter((header) => header.trim().length === 0);
  if (blankHeaders.length > 0) {
    throw new OpenApiError({
      code: 'INVALID_PARAMS',
      details: '导入文件不能包含空字段名',
    });
  }

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const header of headers) {
    if (seen.has(header)) duplicates.add(header);
    seen.add(header);
  }
  if (duplicates.size > 0) {
    throw new OpenApiError({
      code: 'INVALID_PARAMS',
      details: { duplicateHeaders: Array.from(duplicates) },
    });
  }
}

// ============== File parsers ==============

async function parseCsv(buffer: Uint8Array): Promise<{ headers: string[]; rows: ParsedRow[] }> {
  const Papa = (await import('papaparse')).default;
  const text = Buffer.from(buffer).toString('utf-8');
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h: string) => h.trim(),
  });

  const headers: string[] = result.meta.fields ?? [];
  const rows: ParsedRow[] = (result.data as Record<string, string>[]).map((row, i) => ({
    index: i + 1,
    data: row,
  }));

  return { headers, rows };
}

async function parseJsonOrJsonl(buffer: Uint8Array, ext: string): Promise<{ headers: string[]; rows: ParsedRow[] }> {
  const text = Buffer.from(buffer).toString('utf-8').trim();
  if (!text) {
    return { headers: [], rows: [] };
  }

  // 按行解析 JSONL；返回 null 表示某行不是合法 JSON
  const tryParseJsonl = (): Record<string, unknown>[] | null => {
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const out: Record<string, unknown>[] = [];
    for (const line of lines) {
      try {
        out.push(JSON.parse(line));
      } catch {
        return null;
      }
    }
    return out;
  };

  let parsed: Record<string, unknown>[];

  try {
    // .jsonl / .ndjson 扩展名强制按行解析，避免首行 "{" 被误判为单 JSON 对象
    if (ext === 'jsonl' || ext === 'ndjson') {
      const jsonl = tryParseJsonl();
      if (!jsonl) {
        throw new OpenApiError({ code: 'INVALID_FILE_CONTENT', details: 'JSONL 每行必须是合法 JSON 对象' });
      }
      parsed = jsonl;
    } else if (text.startsWith('[')) {
      const arr = JSON.parse(text);
      if (!Array.isArray(arr)) {
        throw new OpenApiError({ code: 'INVALID_FILE_CONTENT', details: 'JSON 顶层必须是数组' });
      }
      parsed = arr;
    } else if (text.startsWith('{')) {
      // .json 但首字符是 "{"：优先按单对象解析；失败则降级 JSONL（兼容文件错用扩展名）
      try {
        const obj = JSON.parse(text);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
          throw new OpenApiError({ code: 'INVALID_FILE_CONTENT', details: 'JSON 对象格式无效' });
        }
        parsed = [obj as Record<string, unknown>];
      } catch (singleObjErr) {
        const jsonl = tryParseJsonl();
        if (!jsonl) {
          throw singleObjErr;
        }
        parsed = jsonl;
      }
    } else {
      const jsonl = tryParseJsonl();
      if (!jsonl) {
        throw new OpenApiError({ code: 'INVALID_FILE_CONTENT', details: 'JSONL 每行必须是合法 JSON 对象' });
      }
      parsed = jsonl;
    }
  } catch (err) {
    if (err instanceof OpenApiError) throw err;
    throw new OpenApiError({
      code: 'INVALID_FILE_CONTENT',
      details: err instanceof Error ? err.message : 'JSON/JSONL 解析失败',
    });
  }

  if (!Array.isArray(parsed) || parsed.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) {
    throw new OpenApiError({ code: 'INVALID_FILE_CONTENT', details: 'JSON/JSONL 每行必须是对象' });
  }

  const headerSet = new Set<string>();
  const rows: ParsedRow[] = parsed.map((obj, i) => {
    const data: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === '_id') continue; // 跳过内部 ID 字段
      headerSet.add(k);
      data[k] = v == null ? '' : String(v);
    }
    return { index: i + 1, data };
  });

  return { headers: Array.from(headerSet), rows };
}

async function parseXlsx(buffer: Uint8Array): Promise<{ headers: string[]; rows: ParsedRow[] }> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  // ExcelJS 的 .load 类型签名在 v4 中要求 ArrayBuffer，但运行时同时接受 Buffer/Uint8Array
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  await workbook.xlsx.load(ab);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) return { headers: [], rows: [] };

  const allRows = worksheet.getSheetValues() as (string | null | undefined)[][];
  // First non-null row is header
  const headerRow = allRows.find((r) => r && r.some(Boolean));
  if (!headerRow) return { headers: [], rows: [] };

  const headers: string[] = Array.from({ length: Math.max(0, headerRow.length - 1) }, (_, index) => {
    const header = headerRow[index + 1]; // ExcelJS uses 1-based row values
    return header == null ? '' : String(header).trim();
  });

  const rows: ParsedRow[] = [];
  let rowIdx = 0;
  for (let i = allRows.indexOf(headerRow) + 1; i < allRows.length; i++) {
    const r = allRows[i];
    if (!r) continue;
    const data: Record<string, string> = {};
    headers.forEach((h, hi) => {
      const cellVal = r[hi + 1]; // +1 for ExcelJS 1-based + header offset
      data[h] = cellVal == null ? '' : String(cellVal);
    });
    rows.push({ index: ++rowIdx, data });
  }

  return { headers, rows };
}

// ============== Main import function ==============

export async function importData(opts: {
  projectId: string;
  fileBuffer: Uint8Array;
  fileName: string;
  mode: ImportMode;
  keyFields?: string[]; // upsert 模式的 key 字段名
  maxRows: number;
  createFields?: boolean; // P1-1: 是否允许自动建新字段（默认 true）
  userId?: string; // Key 的所有者；写入以此用户执行，缺失时拒绝
}): Promise<ImportResult> {
  const { projectId, fileBuffer, fileName, mode, keyFields, maxRows, createFields = true, userId } = opts;

  // 文件大小
  if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
    throw new OpenApiError({ code: 'FILE_TOO_LARGE' });
  }

  // upsert 校验
  if (mode === 'upsert' && (!keyFields || keyFields.length === 0)) {
    throw new OpenApiError({ code: 'UPSERT_KEY_FIELDS_REQUIRED' });
  }

  // 解析文件
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  let headers: string[];
  let rows: ParsedRow[];

  if (ext === 'csv') {
    ({ headers, rows } = await parseCsv(fileBuffer));
  } else if (ext === 'xlsx' || ext === 'xls') {
    ({ headers, rows } = await parseXlsx(fileBuffer));
  } else if (ext === 'json' || ext === 'jsonl' || ext === 'ndjson') {
    ({ headers, rows } = await parseJsonOrJsonl(fileBuffer, ext));
  } else {
    throw new OpenApiError({
      code: 'UNSUPPORTED_FILE_FORMAT',
      details: { fileName, extension: ext || '(none)' },
    });
  }

  assertUniqueHeaders(headers);

  // 行数上限
  if (rows.length > maxRows) {
    throw new OpenApiError({
      code: 'IMPORT_ROW_LIMIT',
      details: { maxRows, actual: rows.length },
    });
  }

  // upsert 模式：keyFields 必须同时命中"项目已有字段"与"导入文件表头"。
  // 必须前置于歧义检测：否则 keyFields 缺列时所有行的 join 结果都是空串，会先抛 AMBIGUOUS_KEY
  // 误导调用方误以为是数据重复，而真正原因是缺列（Round 7 Finding 1）。
  // 这里需要 fieldMap，提到 try 块前；该 prisma 查询无副作用，可早执行。
  if (mode === 'upsert' && keyFields && keyFields.length > 0) {
    const existingFieldsForValidation = await prisma.field.findMany({
      where: { projectId },
      select: { name: true },
    });
    const projectFieldNames = new Set(existingFieldsForValidation.map((f) => f.name));
    const headerSet = new Set(headers);
    const missingInProject = keyFields.filter((k) => !projectFieldNames.has(k));
    const missingInFile = keyFields.filter((k) => !headerSet.has(k));
    if (missingInProject.length > 0 || missingInFile.length > 0) {
      const reasons: string[] = [];
      if (missingInProject.length > 0) reasons.push(`项目内不存在：${missingInProject.join('、')}`);
      if (missingInFile.length > 0) reasons.push(`导入文件表头缺失：${missingInFile.join('、')}`);
      throw new OpenApiError({
        code: 'INVALID_PARAMS',
        message: `keyFields 不可用 — ${reasons.join('；')}`,
        details: {
          missingInProject,
          missingInFile,
          hint: 'keyFields 必须既在项目字段中存在、又出现在导入文件的表头中；否则匹配阶段无法读出主键值，会退化为 append',
        },
      });
    }
  }

  // upsert 歧义检测（同 keyFields 值组合在文件内出现 >1 次）；前置校验已确保 keyFields 都在 headers 中
  if (mode === 'upsert' && keyFields && keyFields.length > 0) {
    const seen = new Map<string, number>();
    for (const row of rows) {
      const keyVal = keyFields.map((k) => row.data[k] ?? '').join('\x00');
      if (seen.has(keyVal)) {
        throw new OpenApiError({
          code: 'AMBIGUOUS_KEY',
          details: {
            keyFields,
            conflictRows: [seen.get(keyVal), row.index],
          },
        });
      }
      seen.set(keyVal, row.index);
    }
  }

  if (!userId) throw new OpenApiError({ code: 'UNAUTHORIZED' });
  const ctx = apiKeyContext(userId, projectId);

  if (mode === 'replace') {
    // Columns keep the project field of the same name (its id, type and settings); a later
    // field with a repeated name, and fields no column names, are deleted
    const existing = await prisma.field.findMany({
      where: { projectId },
      orderBy: { order: 'asc' },
      select: { id: true, name: true },
    });
    const idOf = new Map<string, string>();
    for (const f of existing) if (!idOf.has(f.name)) idOf.set(f.name, f.id);
    const fields = headers.map((name) => ({ id: idOf.get(name) ?? randomUUID(), name }));
    const replaced = await viaCore(() =>
      importProject(
        ctx,
        {
          fields,
          rows: rows.map((row) => {
            const target: ContentRow = { id: randomUUID() };
            headers.forEach((h, i) => {
              target[fields[i].id] = row.data[h] ?? '';
            });
            return target;
          }),
        },
        { label: `API 导入替换: ${rows.length} 行`, resetViewFilters: true },
      ),
    );
    return {
      imported: rows.length,
      inserted: rows.length,
      updated: 0,
      skipped: 0,
      fieldsCreated: headers.filter((h) => !idOf.has(h)),
      deletedRows: replaced.rowsDeleted,
      deletedFields: replaced.fieldsDeleted,
      errors: [],
      errorsTruncated: false,
      totalErrors: 0,
      historyEntryId: replaced.historyEntryId,
    };
  }

  const merged = await viaCore(() =>
    mergeRows(ctx, {
      mode,
      columns: headers,
      rows: rows.map((row) => row.data),
      keyColumns: keyFields,
      createFields,
      label: `API 导入数据: ${mode} ${rows.length} 行`,
    }),
  );
  return {
    imported: rows.length,
    inserted: merged.inserted,
    updated: merged.updated,
    skipped: 0,
    fieldsCreated: merged.fieldsCreated,
    deletedRows: 0,
    deletedFields: 0,
    errors: [],
    errorsTruncated: false,
    totalErrors: 0,
    historyEntryId: merged.historyEntryId,
  };
}
