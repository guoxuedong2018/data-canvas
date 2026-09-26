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
 * import 是 Phase 1 唯一写入通道，执行后复用现有项目刷新事件通知已打开页面。
 */
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { OpenApiError } from '../errors';

const MAX_FILE_SIZE_BYTES = 300 * 1024 * 1024; // 300MB
const MAX_ERROR_ROWS = 100;
const HISTORY_SNAPSHOT_SIZE_THRESHOLD = 100000;
const HISTORY_SNAPSHOT_PREVIEW_ROWS = 1000;
const ROW_BATCH_SIZE = 500;
const CELL_BATCH_SIZE = 5000;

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

const snapshotFieldSelect = {
  id: true,
  name: true,
  type: true,
  componentType: true,
  width: true,
  isPinned: true,
  config: true,
  layoutX: true,
  layoutY: true,
  layoutW: true,
  layoutH: true,
  order: true,
} satisfies Prisma.FieldSelect;

const snapshotRowSelect = {
  id: true,
  cells: {
    select: {
      fieldId: true,
      value: true,
    },
  },
} satisfies Prisma.RowSelect;

type ImportDbClient = Pick<
  Prisma.TransactionClient,
  'field' | 'row' | 'cellData' | 'view' | 'historyEntry' | 'project'
>;

type SnapshotFieldRecord = Prisma.FieldGetPayload<{ select: typeof snapshotFieldSelect }>;
type SnapshotRowRecord = Prisma.RowGetPayload<{ select: typeof snapshotRowSelect }>;

interface HistorySnapshotField {
  id: string;
  name: string;
  type: string;
  componentType: string;
  width: number;
  isPinned: boolean;
  config?: Prisma.JsonValue;
  layout: { x: number; y: number; w: number; h: number };
}

interface HistorySnapshotRow {
  id: string;
  [fieldId: string]: string;
}

interface HistorySnapshot {
  type: 'full_snapshot';
  fields: HistorySnapshotField[];
  data: HistorySnapshotRow[];
  _truncated?: boolean;
  _originalRowCount?: number;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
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

function formatSnapshotFields(fields: SnapshotFieldRecord[]): HistorySnapshotField[] {
  return fields.map((field) => ({
    id: field.id,
    name: field.name,
    type: field.type,
    componentType: field.componentType,
    width: field.width,
    isPinned: Boolean(field.isPinned),
    config: field.config ?? undefined,
    layout: {
      x: field.layoutX,
      y: field.layoutY,
      w: field.layoutW,
      h: field.layoutH,
    },
  }));
}

function formatSnapshotRows(rows: SnapshotRowRecord[]): HistorySnapshotRow[] {
  return rows.map((row) => {
    const rowData: HistorySnapshotRow = { id: row.id };
    for (const cell of row.cells) {
      rowData[cell.fieldId] = cell.value;
    }
    return rowData;
  });
}

async function buildProjectHistorySnapshot(projectId: string, db: ImportDbClient): Promise<HistorySnapshot> {
  const fields = await db.field.findMany({
    where: { projectId },
    select: snapshotFieldSelect,
    orderBy: { order: 'asc' },
  });
  const rowCount = await db.row.count({ where: { projectId } });
  const totalCells = fields.length * rowCount;
  const shouldTruncate = totalCells > HISTORY_SNAPSHOT_SIZE_THRESHOLD;
  const rows = await db.row.findMany({
    where: { projectId },
    orderBy: { order: 'asc' },
    ...(shouldTruncate ? { take: HISTORY_SNAPSHOT_PREVIEW_ROWS } : {}),
    select: snapshotRowSelect,
  });

  return {
    type: 'full_snapshot',
    fields: formatSnapshotFields(fields),
    data: formatSnapshotRows(rows),
    ...(shouldTruncate ? { _truncated: true, _originalRowCount: rowCount } : {}),
  };
}

async function pruneOldHistoryEntries(projectId: string, db: ImportDbClient): Promise<void> {
  const oldEntries = await db.historyEntry.findMany({
    where: { projectId },
    orderBy: { timestamp: 'desc' },
    skip: 100,
    select: { id: true },
  });

  if (oldEntries.length > 0) {
    await db.historyEntry.deleteMany({
      where: { id: { in: oldEntries.map((entry) => entry.id) } },
    });
  }
}

async function createImportHistoryEntry(params: {
  projectId: string;
  userId: string;
  mode: ImportMode;
  rowCount: number;
  db: ImportDbClient;
  onCreated?: (id: string) => void;
}): Promise<string> {
  const { projectId, userId, mode, rowCount, db, onCreated } = params;
  const snapshot = await buildProjectHistorySnapshot(projectId, db);
  const actionLabel = mode === 'replace' ? `API 导入替换: ${rowCount} 行` : `API 导入数据: ${mode} ${rowCount} 行`;

  const entry = await db.historyEntry.create({
    data: {
      projectId,
      userId,
      actionType: 'batch_update',
      actionLabel,
      snapshot: snapshot as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });

  onCreated?.(entry.id);

  await pruneOldHistoryEntries(projectId, db);
  return entry.id;
}

async function createRowsWithCells(params: {
  projectId: string;
  headers: string[];
  rows: ParsedRow[];
  fieldMap: Map<string, string>;
  db: ImportDbClient;
  baseOrder?: number;
}): Promise<void> {
  const { projectId, headers, rows, fieldMap, db, baseOrder = 0 } = params;
  const rowData = rows.map((_, index) => ({
    id: randomUUID(),
    projectId,
    order: baseOrder + index,
  }));

  for (const batch of chunkArray(rowData, ROW_BATCH_SIZE)) {
    await db.row.createMany({ data: batch });
  }

  const cellData: Array<{ rowId: string; fieldId: string; value: string }> = [];
  rows.forEach((row, rowIndex) => {
    const rowId = rowData[rowIndex].id;
    for (const header of headers) {
      const fieldId = fieldMap.get(header);
      if (!fieldId) continue;
      cellData.push({
        rowId,
        fieldId,
        value: row.data[header] ?? '',
      });
    }
  });

  for (const batch of chunkArray(cellData, CELL_BATCH_SIZE)) {
    await db.cellData.createMany({ data: batch, skipDuplicates: true });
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

// ============== Field ensurer — 自动建 text 字段（仅 createFields=true 时调用）==============

async function ensureFields(
  projectId: string,
  headers: string[],
  existingFields: Map<string, string>, // name → id
  onFieldCreated?: () => void,
): Promise<{ fieldMap: Map<string, string>; fieldsCreated: string[] }> {
  const result = new Map(existingFields);
  const fieldsCreated: string[] = [];
  let maxOrder = 0;
  for (const field of await prisma.field.findMany({
    where: { projectId },
    select: { order: true },
  })) {
    if (field.order > maxOrder) maxOrder = field.order;
  }

  for (const header of headers) {
    if (!result.has(header)) {
      const newField = await prisma.field.create({
        data: {
          name: header,
          type: 'text',
          order: ++maxOrder,
          projectId,
        },
      });
      result.set(header, newField.id);
      fieldsCreated.push(header);
      onFieldCreated?.();
    }
  }

  // 新字段必须追加到所有 View.visibleFields，否则前端按 visibleFieldIds 过滤后列不渲染（v0.8.24）
  if (fieldsCreated.length > 0) {
    const newFieldIds = fieldsCreated.map((name) => result.get(name)!);
    const views = await prisma.view.findMany({
      where: { projectId },
      select: { id: true, visibleFields: true },
    });
    for (const view of views) {
      const existing = (view.visibleFields ?? []) as string[];
      const toAppend = newFieldIds.filter((fid) => !existing.includes(fid));
      if (toAppend.length > 0) {
        await prisma.view.update({
          where: { id: view.id },
          data: { visibleFields: [...existing, ...toAppend] },
        });
        onFieldCreated?.();
      }
    }
  }

  return { fieldMap: result, fieldsCreated };
}

async function syncFieldsForReplace(
  projectId: string,
  headers: string[],
  db: ImportDbClient,
): Promise<{
  fieldMap: Map<string, string>;
  fieldsCreated: string[];
  deletedFields: number;
  orderedFieldIds: string[];
}> {
  const existingFields = await db.field.findMany({
    where: { projectId },
    select: { id: true, name: true, order: true },
    orderBy: { order: 'asc' },
  });
  const headerSet = new Set(headers);
  const existingByName = new Map<string, { id: string; name: string; order: number }>();
  const duplicateExistingFieldIds: string[] = [];

  for (const field of existingFields) {
    if (existingByName.has(field.name)) {
      duplicateExistingFieldIds.push(field.id);
    } else {
      existingByName.set(field.name, field);
    }
  }

  const deletedFieldIds = [
    ...existingFields.filter((field) => !headerSet.has(field.name)).map((field) => field.id),
    ...duplicateExistingFieldIds,
  ];

  if (deletedFieldIds.length > 0) {
    await db.field.deleteMany({
      where: {
        projectId,
        id: { in: deletedFieldIds },
      },
    });
  }

  const fieldMap = new Map<string, string>();
  const fieldsCreated: string[] = [];
  const orderedFieldIds: string[] = [];

  for (const [order, header] of headers.entries()) {
    const existing = existingByName.get(header);
    if (existing && !deletedFieldIds.includes(existing.id)) {
      await db.field.update({
        where: { id: existing.id },
        data: { order },
      });
      fieldMap.set(header, existing.id);
      orderedFieldIds.push(existing.id);
      continue;
    }

    const created = await db.field.create({
      data: {
        name: header,
        type: 'text',
        order,
        projectId,
      },
      select: { id: true },
    });
    fieldMap.set(header, created.id);
    orderedFieldIds.push(created.id);
    fieldsCreated.push(header);
  }

  return {
    fieldMap,
    fieldsCreated,
    deletedFields: deletedFieldIds.length,
    orderedFieldIds,
  };
}

async function replaceProjectData(params: {
  projectId: string;
  headers: string[];
  rows: ParsedRow[];
  userId?: string;
}): Promise<Pick<ImportResult, 'fieldsCreated' | 'deletedRows' | 'deletedFields' | 'historyEntryId'>> {
  const { projectId, headers, rows, userId } = params;

  return prisma.$transaction(
    async (tx) => {
      const historyEntryId = userId
        ? await createImportHistoryEntry({ projectId, userId, mode: 'replace', rowCount: rows.length, db: tx })
        : undefined;

      const deletedRows = await tx.row.count({ where: { projectId } });
      await tx.row.deleteMany({ where: { projectId } });

      const { fieldMap, fieldsCreated, deletedFields, orderedFieldIds } = await syncFieldsForReplace(
        projectId,
        headers,
        tx,
      );

      await createRowsWithCells({
        projectId,
        headers,
        rows,
        fieldMap,
        db: tx,
      });

      await tx.view.updateMany({
        where: { projectId },
        data: {
          visibleFields: orderedFieldIds,
          sortBy: null,
          filterBy: Prisma.JsonNull,
        },
      });

      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });

      return {
        fieldsCreated,
        deletedRows,
        deletedFields,
        historyEntryId,
      };
    },
    {
      maxWait: 30000,
      timeout: 120000,
    },
  );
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
  userId?: string; // 记录导入历史用；Open API apiKey 模式必传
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

  if (mode === 'replace') {
    const replaced = await replaceProjectData({ projectId, headers, rows, userId });
    return {
      imported: rows.length,
      inserted: rows.length,
      updated: 0,
      skipped: 0,
      fieldsCreated: replaced.fieldsCreated,
      deletedRows: replaced.deletedRows,
      deletedFields: replaced.deletedFields,
      errors: [],
      errorsTruncated: false,
      totalErrors: 0,
      historyEntryId: replaced.historyEntryId,
    };
  }

  // Round 8：append/upsert 模式自 history 创建起就产生不可逆副作用；
  // 之后任何阶段抛错都不能让 importData rethrow（否则 route 会释放 reservation → 重试重复写入 history/字段/行）。
  // 改为捕获后返回 partial 结果：route 视为业务成功（reservation 进入 completed），客户端拿到错误明细，按需用新 Key 修正后重试剩余数据。
  let historyEntryId: string | undefined;
  let sideEffectsCommitted = false;
  try {
    // 加载现有字段供 ensureFields / 行写入复用；keyFields 校验已在 try 外前置完成（Round 7 Finding 1）
    const existingFieldsArr = await prisma.field.findMany({
      where: { projectId },
      select: { id: true, name: true },
    });
    let fieldMap = new Map(existingFieldsArr.map((f) => [f.name, f.id]));

    historyEntryId = userId
      ? await createImportHistoryEntry({
          projectId,
          userId,
          mode,
          rowCount: rows.length,
          db: prisma,
          onCreated: (id) => {
            historyEntryId = id;
            sideEffectsCommitted = true;
          },
        })
      : undefined;

    // 自动建字段（仅 text 类型；createFields=false 时跳过，仅使用已有字段）
    let fieldsCreated: string[] = [];
    if (createFields) {
      const ensured = await ensureFields(projectId, headers, fieldMap, () => {
        sideEffectsCommitted = true;
      });
      fieldMap = ensured.fieldMap;
      fieldsCreated = ensured.fieldsCreated;
    }

    // 执行导入
    const errors: Array<{ row: number; message: string }> = [];
    let inserted = 0;
    let updated = 0;
    const skipped = 0;
    let totalErrors = 0;

    // Row.order 为 Int：用单调递增的整数 order（从当前最大值之后续接），
    // 避免分数值（Date.now()+Math.random()）写入整型列时被运行时拒绝。
    const lastRow = await prisma.row.findFirst({
      where: { projectId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    let nextOrder = (lastRow?.order ?? -1) + 1;

    for (const row of rows) {
      try {
        if (mode === 'append') {
          // 新建行
          const newRow = await prisma.row.create({
            data: {
              projectId,
              order: nextOrder++, // approximate ordering
            },
          });
          sideEffectsCommitted = true;
          const cellsData = headers
            .filter((h) => fieldMap.has(h))
            .map((h) => ({
              rowId: newRow.id,
              fieldId: fieldMap.get(h)!,
              value: row.data[h] ?? '',
            }));
          if (cellsData.length > 0) {
            await prisma.cellData.createMany({ data: cellsData, skipDuplicates: true });
          }
          inserted++;
        } else {
          // upsert: 按 keyFields 查找匹配行（keyFields 已在循环外校验，此处必然全部命中）
          const keyFieldIds = (keyFields ?? []).map((k) => fieldMap.get(k)!).filter(Boolean);

          // 查找符合 keyFields 条件的现有行
          let matchedRowId: string | null = null;
          if (keyFieldIds.length > 0) {
            const cells = await prisma.cellData.findMany({
              where: {
                fieldId: { in: keyFieldIds },
                row: { projectId },
              },
              select: { rowId: true, fieldId: true, value: true },
            });

            // 按 rowId 分组
            const rowCellMap = new Map<string, Record<string, string>>();
            for (const cell of cells) {
              if (!rowCellMap.has(cell.rowId)) rowCellMap.set(cell.rowId, {});
              rowCellMap.get(cell.rowId)![cell.fieldId] = cell.value;
            }

            for (const [rowId, cellValues] of rowCellMap) {
              const matches = keyFieldIds.every((fid) => {
                const kName = headers.find((h) => fieldMap.get(h) === fid);
                return kName && cellValues[fid] === (row.data[kName] ?? '');
              });
              if (matches) {
                matchedRowId = rowId;
                break;
              }
            }
          }

          if (matchedRowId) {
            // 更新现有行
            for (const h of headers) {
              const fieldId = fieldMap.get(h);
              if (!fieldId) continue;
              await prisma.cellData.upsert({
                where: { rowId_fieldId: { rowId: matchedRowId, fieldId } },
                create: { rowId: matchedRowId, fieldId, value: row.data[h] ?? '' },
                update: { value: row.data[h] ?? '' },
              });
              sideEffectsCommitted = true;
            }
            updated++;
          } else {
            // 插入新行
            const newRow = await prisma.row.create({
              data: { projectId, order: nextOrder++ },
            });
            sideEffectsCommitted = true;
            const cellsData = headers
              .filter((h) => fieldMap.has(h))
              .map((h) => ({
                rowId: newRow.id,
                fieldId: fieldMap.get(h)!,
                value: row.data[h] ?? '',
              }));
            if (cellsData.length > 0) {
              await prisma.cellData.createMany({ data: cellsData, skipDuplicates: true });
            }
            inserted++;
          }
        }
      } catch (err) {
        totalErrors++;
        if (errors.length < MAX_ERROR_ROWS) {
          errors.push({
            row: row.index,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // append/upsert 写入后同步 Project.updatedAt，使依赖该字段的 rows ETag / 缓存能及时刷新（Round 3 Item 3）。
    // 即便文件只有表头（rows=0）但因 createFields 自动建了字段，也需要 bump（Round 5 Item 4）
    if (inserted > 0 || updated > 0 || fieldsCreated.length > 0) {
      await prisma.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });
    }

    return {
      imported: rows.length,
      inserted,
      updated,
      skipped,
      fieldsCreated,
      deletedRows: 0,
      deletedFields: 0,
      errors,
      errorsTruncated: totalErrors > MAX_ERROR_ROWS,
      totalErrors,
      historyEntryId,
    };
  } catch (err) {
    // 若副作用已提交（history / 字段 / 行 任一阶段已落库），不再 rethrow：
    // 让 route 把 reservation 标记为 completed，避免重试再次产生副作用造成重复
    if (!sideEffectsCommitted) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error(
      '[openapi] importData aborted after side-effects committed; returning partial result to lock idempotency',
      {
        projectId,
        mode,
        historyEntryId,
        error: err,
      },
    );
    return {
      imported: 0,
      inserted: 0,
      updated: 0,
      skipped: 0,
      fieldsCreated: [],
      deletedRows: 0,
      deletedFields: 0,
      errors: [{ row: -1, message: `导入中断（部分数据可能已写入）：${message}` }],
      errorsTruncated: false,
      totalErrors: 1,
      historyEntryId,
    };
  }
}
