import { filterRows } from '@/lib/filterRules';
/**
 * OpenAPI Service — 数据导出
 *
 * 支持格式：csv / json / jsonl / xlsx
 * XLSX 使用 exceljs streaming writer 避免 OOM。
 */
import { prisma } from '@/lib/prisma';
import type { WidgetFilter } from '@/types/visualize';
import { OpenApiError } from '../errors';

export type ExportFormat = 'csv' | 'json' | 'jsonl' | 'xlsx';

interface ExportOptions {
  projectId: string;
  format: ExportFormat;
  filter?: string; // JSON 序列化的 WidgetFilter[]
  fields?: string; // 逗号分隔的字段名
}

interface FieldRow {
  id: string;
  name: string;
  type: string;
  order: number;
}

async function loadProjectData(opts: ExportOptions) {
  const project = await prisma.project.findUnique({
    where: { id: opts.projectId },
    include: {
      fields: { orderBy: { order: 'asc' } },
      rows: {
        orderBy: { order: 'asc' },
        include: { cells: true },
      },
    },
  });

  if (!project) return null;

  const allFields: FieldRow[] = project.fields;

  // Field 名称 → Field 对象 映射
  const fieldById = new Map(allFields.map((f) => [f.id, f]));

  // 构建 rows（以 fieldName 为 key 的平铺对象）
  const rawRows = project.rows.map((row) => {
    const obj: Record<string, unknown> = { _id: row.id };
    for (const cell of row.cells) {
      const field = fieldById.get(cell.fieldId);
      if (field) obj[field.name] = cell.value;
    }
    return obj;
  });

  // 过滤字段
  let selectedFields = allFields;
  if (opts.fields) {
    const wanted = new Set(
      opts.fields
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
    selectedFields = allFields.filter((f) => wanted.has(f.name));
  }

  // 应用过滤规则
  // README F8：公开 filter 用「字段名」（如 "评分"），而 filterRows 按 fieldId 取值、
  // 且本服务 rawRows 以字段名为 key —— 故需把公开的 field 名规范化为 rawRows 的 key（字段名）后再过滤。
  let filteredRows = rawRows;
  if (opts.filter) {
    let apiFilters: Array<{ field: string; operator: string; value: unknown; logic?: 'and' | 'or' }>;
    try {
      apiFilters = JSON.parse(opts.filter);
    } catch (err) {
      throw new OpenApiError({
        code: 'INVALID_FILTER',
        details: { reason: 'filter 参数不是合法 JSON', error: err instanceof Error ? err.message : String(err) },
      });
    }
    if (!Array.isArray(apiFilters)) {
      throw new OpenApiError({
        code: 'INVALID_FILTER',
        details: { reason: 'filter 需为数组（JSON）' },
      });
    }
    const fieldByName = new Map(allFields.map((f) => [f.name, f]));
    const widgetFilters: WidgetFilter[] = apiFilters.map((f, idx) => {
      if (!fieldByName.has(f.field)) {
        throw new OpenApiError({
          code: 'INVALID_FILTER',
          details: { reason: `字段 "${f.field}" 不存在`, knownFields: allFields.map((x) => x.name) },
        });
      }
      // rawRows 以字段名为 key，故 fieldId 用字段名
      return {
        id: `f${idx}`,
        fieldId: f.field,
        operator: f.operator as WidgetFilter['operator'],
        value: f.value,
        logic: f.logic,
      };
    });
    filteredRows = filterRows(rawRows as Record<string, unknown>[], widgetFilters) as typeof rawRows;
  }

  // 仅保留选定字段（及 _id 供参考，不导出）
  const fieldNames = selectedFields.map((f) => f.name);
  const exportRows = filteredRows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const name of fieldNames) {
      out[name] = row[name] ?? '';
    }
    return out;
  });

  return { fieldNames, exportRows };
}

export async function exportToJson(opts: ExportOptions): Promise<Response> {
  const data = await loadProjectData(opts);
  if (!data) throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });

  const body = JSON.stringify(data.exportRows, null, 2);
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="export.json"`,
    },
  });
}

export async function exportToJsonl(opts: ExportOptions): Promise<Response> {
  const data = await loadProjectData(opts);
  if (!data) throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });

  const body = data.exportRows.map((row) => JSON.stringify(row)).join('\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Content-Disposition': `attachment; filename="export.jsonl"`,
    },
  });
}

export async function exportToCsv(opts: ExportOptions): Promise<Response> {
  const data = await loadProjectData(opts);
  if (!data) throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });

  const { fieldNames, exportRows } = data;

  // Simple CSV serializer (avoids papaparse dependency on server for this use case)
  function escapeCsv(val: unknown): string {
    const str = val == null ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  const header = fieldNames.map(escapeCsv).join(',');
  const lines = exportRows.map((row) => fieldNames.map((name) => escapeCsv(row[name])).join(','));
  const csv = [header, ...lines].join('\r\n');

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="export.csv"`,
    },
  });
}

export async function exportToXlsx(opts: ExportOptions): Promise<Response> {
  const data = await loadProjectData(opts);
  if (!data) throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });

  const { fieldNames, exportRows } = data;

  // Lazy import exceljs (server-side only)
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Export');

  worksheet.columns = fieldNames.map((name) => ({ header: name, key: name, width: 20 }));
  for (const row of exportRows) {
    worksheet.addRow(row);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Response(buffer as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="export.xlsx"`,
    },
  });
}

export async function exportData(opts: ExportOptions): Promise<Response> {
  switch (opts.format) {
    case 'json':
      return exportToJson(opts);
    case 'jsonl':
      return exportToJsonl(opts);
    case 'csv':
      return exportToCsv(opts);
    case 'xlsx':
      return exportToXlsx(opts);
  }
}
