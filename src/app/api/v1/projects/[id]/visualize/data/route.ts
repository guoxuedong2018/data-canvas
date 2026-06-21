/**
 * GET /api/v1/projects/:id/visualize/data — 单个 Widget 的聚合数据
 *
 * Phase 1 仅支持基础图表类型（kpi / bar / line / pie / table）。
 */
import { NextResponse } from 'next/server';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { WidgetDataQuerySchema } from '@/lib/openapi/schemas/visualize';
import { prisma } from '@/lib/prisma';
import { OpenApiError } from '@/lib/openapi/errors';
import { computeAggregation } from '@/lib/aggregation';
import { flattenVisualizeConfig, makeWidgetKey } from '@/lib/openapi/services/visualize.service';
import type { FieldDefinition, DataRow } from '@/types';
import type { WidgetFilter } from '@/types/visualize';
import { z } from 'zod';

const SUPPORTED_BASIC_TYPES = new Set(['kpi', 'bar', 'line', 'pie', 'table']);

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/projects/{id}/visualize/data',
  summary: 'Widget 聚合数据',
  auth: 'apiKey',
  requiredRole: 'viewer',
  query: WidgetDataQuerySchema,
  response: z.unknown(),
  handler: async ({ params, query }) => {
    const { widgetId, tabId } = query as z.infer<typeof WidgetDataQuerySchema>;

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

    const { widgets, inheritedFilters } = flattenVisualizeConfig(project.visualizeConfig);
    // 多 Tab 看板下可能存在同 widgetId 的副本（手工拷贝 / 模板复用）；优先按 tabId+widgetId 复合定位，
    // 未传 tabId 时回退到首个匹配以保持向后兼容（Round 5 Item 3）
    const widget = tabId
      ? widgets.find(w => w.id === widgetId && w.tabId === tabId)
      : widgets.find(w => w.id === widgetId);

    if (!widget) {
      throw new OpenApiError({
        code: 'WIDGET_NOT_FOUND',
        details: tabId ? { widgetId, tabId } : { widgetId },
      });
    }

    if (!SUPPORTED_BASIC_TYPES.has(widget.type)) {
      throw new OpenApiError({
        code: 'UNSUPPORTED_WIDGET_TYPE',
        details: {
          widgetId,
          type: widget.type,
          supported: Array.from(SUPPORTED_BASIC_TYPES),
          webUiPath: `/${params.id}`,
          hint: '在 Web UI 项目页面切换到「分析」Tab 即可查看',
        },
      });
    }

    // 构建行数据（以 fieldId 为 key，与 aggregation.ts 兼容）
    const rows: DataRow[] = project.rows.map((row) => {
      const obj: DataRow = { id: row.id };
      for (const cell of row.cells) {
        obj[cell.fieldId] = cell.value;
      }
      return obj;
    });

    // 与 Web UI WidgetRenderer 同构：合并 widget.config.filters + Tab/容器继承筛选
    // 详见 src/components/visualize/WidgetRenderer.tsx 的 mergedFilters
    const ownFilters = (widget.config?.filters ?? []) as WidgetFilter[];
    const inherited = inheritedFilters[makeWidgetKey(widget.tabId, widget.id)] ?? [];
    const mergedConfig = inherited.length > 0
      ? { ...widget.config, filters: [...ownFilters, ...inherited] }
      : widget.config;

    const aggregatedData = computeAggregation(
      rows,
      project.fields as unknown as FieldDefinition[],
      mergedConfig,
    );

    return NextResponse.json({
      success: true,
      data: {
        widgetId,
        type: widget.type,
        title: widget.title ?? '',
        data: aggregatedData,
      },
    });
  },
});
