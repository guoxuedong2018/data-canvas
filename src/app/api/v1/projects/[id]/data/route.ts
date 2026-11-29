import { filterRows } from '@/lib/filterRules';
import { OpenApiError } from '@/lib/openapi/errors';
import { DataQuerySchema } from '@/lib/openapi/schemas/data';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { prisma } from '@/lib/prisma';
import type { WidgetFilter } from '@/types/visualize';
/**
 * GET /api/v1/projects/:id/data — 数据查询（filter / sort / fields）
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';

// 导入 schemas 以确保 OpenAPI registry 注册
import '@/lib/openapi/schemas/data';

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/projects/{id}/data',
  summary: '查询项目数据',
  auth: 'apiKey',
  requiredRole: 'viewer',
  query: DataQuerySchema,
  response: z.unknown(),
  handler: async ({ params, query }) => {
    const { filter, sort, fields: fieldsParam } = query as z.infer<typeof DataQuerySchema>;

    const project = await prisma.project.findUnique({
      where: { id: params.id },
      include: {
        fields: { orderBy: { order: 'asc' } },
        rows: {
          orderBy: { order: 'asc' },
          include: { cells: true },
        },
      },
    });

    if (!project) {
      throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
    }

    const fieldById = new Map(project.fields.map((f) => [f.id, f]));
    const fieldByName = new Map(project.fields.map((f) => [f.name, f]));

    // 构建工作行：byName 用于最终输出辅助；cells 用于最终输出
    type WorkingRow = {
      id: string;
      order: number;
      cells: Record<string, { value: string; version: number }>;
      byId: Record<string, unknown>;
    };

    const workingRows: WorkingRow[] = project.rows.map((row) => {
      const byId: Record<string, unknown> = {};
      const cells: Record<string, { value: string; version: number }> = {};
      for (const cell of row.cells) {
        const field = fieldById.get(cell.fieldId);
        if (field) {
          byId[cell.fieldId] = cell.value;
          cells[cell.fieldId] = { value: cell.value, version: cell.version };
        }
      }
      return { id: row.id, order: row.order, cells, byId };
    });

    // 应用过滤
    // README F8：调用方传字段名（如 "评分"），filterRules 内部按 fieldId 匹配 —— 此处做 name→id 转换
    let filteredRows = workingRows;
    if (filter) {
      let apiFilters: Array<{ field: string; operator: string; value: unknown; logic?: 'and' | 'or' }>;
      try {
        apiFilters = JSON.parse(filter);
        if (!Array.isArray(apiFilters)) throw new Error('filter must be JSON array');
      } catch {
        throw new OpenApiError({ code: 'INVALID_FILTER', details: { filter } });
      }

      const widgetFilters: WidgetFilter[] = apiFilters.map((f, idx) => {
        const field = fieldByName.get(f.field);
        if (!field) {
          throw new OpenApiError({
            code: 'INVALID_FILTER',
            details: { reason: `字段 "${f.field}" 不存在`, knownFields: project.fields.map((x) => x.name) },
          });
        }
        return {
          id: `api-${idx}`,
          fieldId: field.id,
          operator: f.operator as WidgetFilter['operator'],
          value: f.value,
          logic: f.logic,
        };
      });

      const byIdRows = workingRows.map((r) => r.byId);
      const filteredByIdSet = new Set(filterRows(byIdRows as Record<string, unknown>[], widgetFilters));
      filteredRows = workingRows.filter((r) => filteredByIdSet.has(r.byId));
    }

    // 应用排序（README F8：支持简洁字符串格式 "字段:asc/desc" 或 JSON 数组）
    if (sort) {
      const sortRules: Array<{ field: string; direction: 'asc' | 'desc' }> = [];
      const trimmed = sort.trim();
      if (trimmed.startsWith('[')) {
        // JSON 数组格式（向后兼容）
        try {
          const parsed = JSON.parse(trimmed);
          if (!Array.isArray(parsed)) throw new Error('sort must be JSON array');
          for (const r of parsed) {
            if (typeof r?.field !== 'string' || (r.direction !== 'asc' && r.direction !== 'desc')) {
              throw new Error('invalid sort rule');
            }
            sortRules.push({ field: r.field, direction: r.direction });
          }
        } catch {
          throw new OpenApiError({
            code: 'INVALID_PARAMS',
            details: { sort, hint: 'JSON 数组应为 [{"field":"<name>","direction":"asc|desc"}]' },
          });
        }
      } else {
        // 简洁字符串格式：逗号分隔多条规则，每条 "字段:asc/desc" 或 "-字段"(desc) / "字段"(asc)
        for (const rawRule of trimmed
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean)) {
          let field: string;
          let direction: 'asc' | 'desc';
          if (rawRule.includes(':')) {
            const colonIdx = rawRule.lastIndexOf(':');
            field = rawRule.slice(0, colonIdx).trim();
            const dir = rawRule
              .slice(colonIdx + 1)
              .trim()
              .toLowerCase();
            if (dir !== 'asc' && dir !== 'desc') {
              throw new OpenApiError({
                code: 'INVALID_PARAMS',
                details: { sort, hint: 'direction 必须是 asc 或 desc' },
              });
            }
            direction = dir;
          } else if (rawRule.startsWith('-')) {
            field = rawRule.slice(1).trim();
            direction = 'desc';
          } else {
            field = rawRule;
            direction = 'asc';
          }
          if (!field) {
            throw new OpenApiError({ code: 'INVALID_PARAMS', details: { sort, hint: '排序字段名不能为空' } });
          }
          sortRules.push({ field, direction });
        }
      }

      for (const rule of [...sortRules].reverse()) {
        const field = fieldByName.get(rule.field);
        if (!field) {
          throw new OpenApiError({
            code: 'INVALID_PARAMS',
            details: { sort, reason: `字段 "${rule.field}" 不存在`, knownFields: project.fields.map((x) => x.name) },
          });
        }
        const fid = field.id;
        filteredRows.sort((a, b) => {
          const av = a.byId[fid] ?? '';
          const bv = b.byId[fid] ?? '';
          const aNum = Number(av);
          const bNum = Number(bv);
          const cmp =
            !Number.isNaN(aNum) && !Number.isNaN(bNum) && av !== '' && bv !== ''
              ? aNum - bNum
              : String(av).localeCompare(String(bv), 'zh-CN');
          return rule.direction === 'desc' ? -cmp : cmp;
        });
      }
    }

    // 字段裁剪
    let selectedFields = project.fields;
    if (fieldsParam) {
      const wanted = new Set(
        fieldsParam
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean),
      );
      selectedFields = project.fields.filter((f) => wanted.has(f.name));
    }
    const selectedFieldIds = new Set(selectedFields.map((f) => f.id));

    // 构建符合 API_REFERENCE §4.1 的嵌套输出
    const exportRows = filteredRows.map((row) => ({
      id: row.id,
      order: row.order,
      cells: Object.fromEntries(
        Object.entries(row.cells)
          .filter(([fieldId]) => selectedFieldIds.has(fieldId))
          .map(([fieldId, cell]) => [fieldId, { value: cell.value, version: cell.version }]),
      ),
    }));

    return NextResponse.json({
      success: true,
      data: {
        fields: selectedFields.map((f) => ({ id: f.id, name: f.name, type: f.type })),
        rows: exportRows,
        total: exportRows.length,
      },
    });
  },
});
