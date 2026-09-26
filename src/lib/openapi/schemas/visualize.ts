import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
/**
 * OpenAPI Schemas — 看板配置 + 聚合数据端点
 */
import { z } from 'zod';
import { registry } from '../registry';
import { ErrorSchema, successResponse } from './common';

extendZodWithOpenApi(z);

// ============== Schema ==============

const BasicWidgetTypeSchema = z.enum(['kpi', 'bar', 'line', 'pie', 'table']).openapi({
  description: 'Phase 1 仅支持基础图表类型；高级类型返回 UNSUPPORTED_WIDGET_TYPE',
});

// react-grid-layout 单项布局；与 src/types/visualize.ts 的 LayoutItem 对齐
const LayoutItemSchema = z
  .object({
    i: z.string().openapi({ description: 'Widget ID（与 widgets[].id 对应）' }),
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
    minW: z.number().optional(),
    minH: z.number().optional(),
  })
  .openapi({ description: 'Grid 单项布局（react-grid-layout 格式）' });

export const WidgetSchema = z
  .object({
    id: z.string().openapi({ example: 'w1' }),
    tabId: z.string().openapi({
      example: 'business',
      description: 'Widget 所属的看板 Tab ID（多 Tab 看板时区分来源；旧顶层结构归为 "default"）',
    }),
    type: z.string().openapi({ example: 'bar', description: 'Widget 类型' }),
    title: z.string().openapi({ example: '各模型评分对比' }),
    config: z
      .record(z.string(), z.unknown())
      .openapi({ description: 'Widget 具体配置（与 Web UI 同构，结构随 widget.type 变化，调用方需按类型解析）' }),
  })
  .openapi({ description: 'Widget \u4fe1\u606f' });

export const VisualizeConfigSchema = successResponse(
  z.object({
    widgets: z.array(WidgetSchema).openapi({ description: '所有 Tab 合并后的 Widget 列表，每项含 tabId 标识来源' }),
    layouts: z
      .record(z.string(), z.array(LayoutItemSchema))
      .openapi({ description: '按 tabId 分组的布局，键为 Tab ID，值为该 Tab 的 grid-layout 数组' }),
  }),
);

export const WidgetDataQuerySchema = z.object({
  widgetId: z.string().openapi({ description: 'Widget ID（来自 GET /visualize 的 widgets[].id）' }),
  tabId: z.string().optional().openapi({
    description:
      '所属 Tab ID（来自 GET /visualize 的 widgets[].tabId）。多 Tab 看板下可能存在同 widgetId 的副本，传入 tabId 可精确定位；不传则取首个匹配。',
    example: 'business',
  }),
});

export const WidgetDataSchema = successResponse(
  z.object({
    widgetId: z.string(),
    type: BasicWidgetTypeSchema,
    title: z.string(),
    data: z.unknown().openapi({
      description:
        '聚合结果，格式与 widgetType 有关（kpi: number/string, bar/line/pie: {labels, datasets}, table: 行数组）',
    }),
  }),
);

// ============== OpenAPI 注册 ==============

registry.registerPath({
  method: 'get',
  path: '/projects/{id}/visualize',
  tags: ['Visualize'],
  summary: '获取看板配置',
  description: '只读。看板配置编辑仍通过 Web UI 操作。',
  request: {
    params: z.object({ id: z.string() }),
  },
  responses: {
    200: {
      description: '看板配置',
      content: { 'application/json': { schema: VisualizeConfigSchema } },
    },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/projects/{id}/visualize/data',
  tags: ['Visualize'],
  summary: '获取单个 Widget 的聚合数据',
  description:
    'Phase 1 仅支持基础图表 widget（kpi / bar / line / pie / table）。高级类型返回 `UNSUPPORTED_WIDGET_TYPE`。',
  request: {
    params: z.object({ id: z.string() }),
    query: WidgetDataQuerySchema,
  },
  responses: {
    200: {
      description: 'Widget 聚合数据',
      content: { 'application/json': { schema: WidgetDataSchema } },
    },
    400: { description: 'Widget 类型不支持', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目或 Widget 不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});
