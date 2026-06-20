/**
 * Visualize service — 把多 Tab 看板配置扁平化为 OpenAPI 友好的形态。
 *
 * Web UI 的 visualizeConfig 存储为 MultiTabDashboardConfig（{ activeTab, tabs: [{id, widgets, layout, globalFilters}] }）。
 * OpenAPI 调用方关心的是"项目里有哪些 widget"，因此这里把所有 Tab 的 widgets 合并到一个列表，
 * 每个 widget 附带 tabId 标识来源；layouts 按 tabId 分组保留，避免不同 Tab 的网格坐标互相冲突。
 *
 * 同时计算每个 widget 的"继承筛选"（Tab 级 globalFilters + 父容器级 containerFilters），
 * 让 OpenAPI `/visualize/data` 在聚合时能与 Web UI 的 WidgetRenderer 行为一致（Round 3 Item 2）。
 *
 * 多 Tab 场景下两个 Tab 可能存在同 widgetId 的子项（手工拷贝、模板复用等）；为此 inheritedFilters
 * 使用 `${tabId}:${widgetId}` 复合键，避免后写覆盖前写导致筛选错乱（Round 5 Item 3）。
 *
 * 兼容旧顶层结构 `{ widgets, layout }`：归到一个隐式 tab `'default'` 下。
 */
import type { Widget, WidgetFilter, LayoutItem, DashboardTab, MultiTabDashboardConfig } from '@/types/visualize';

export interface FlatWidget extends Widget {
  /** widget 所属的 Tab ID（多 Tab 看板时） */
  tabId: string;
}

export interface FlatVisualizeConfig {
  widgets: FlatWidget[];
  /** 按 tabId 分组的布局，键为 tabId，值为该 Tab 的 LayoutItem 列表 */
  layouts: Record<string, LayoutItem[]>;
  /**
   * 每个 widget 的继承筛选条件（Tab globalFilters + 父容器 containerFilters）。
   * 键为 `${tabId}:${widgetId}` 复合键，避免不同 Tab 同 widgetId 互相覆盖。
   * 不包括 widget.config.filters 自身，由消费方自行合并，保持与 Web UI WidgetRenderer 同构。
   */
  inheritedFilters: Record<string, WidgetFilter[]>;
}

/** 复合键格式：`${tabId}:${widgetId}`，用于 inheritedFilters 查表与跨 Tab 解歧。 */
export function makeWidgetKey(tabId: string, widgetId: string): string {
  return `${tabId}:${widgetId}`;
}

function isMultiTabConfig(config: unknown): config is MultiTabDashboardConfig {
  return (
    typeof config === 'object' &&
    config !== null &&
    Array.isArray((config as { tabs?: unknown }).tabs)
  );
}

function buildInheritedFilters(
  tabId: string,
  widgets: Widget[],
  globalFilters: WidgetFilter[] | undefined,
  out: Record<string, WidgetFilter[]>,
): void {
  // 容器：containerWidgetIds → containerFilters
  const containerFilterMap = new Map<string, WidgetFilter[]>();
  for (const w of widgets) {
    if (w.type === 'container' && Array.isArray(w.config?.containerWidgetIds)) {
      const cf = (w.config?.containerFilters ?? []) as WidgetFilter[];
      if (cf.length > 0) {
        for (const childId of w.config!.containerWidgetIds!) {
          containerFilterMap.set(childId, cf);
        }
      }
    }
  }
  const baseGlobals = globalFilters ?? [];
  for (const w of widgets) {
    const merged: WidgetFilter[] = [];
    if (baseGlobals.length > 0) merged.push(...baseGlobals);
    const cf = containerFilterMap.get(w.id);
    if (cf && cf.length > 0) merged.push(...cf);
    if (merged.length > 0) out[makeWidgetKey(tabId, w.id)] = merged;
  }
}

export function flattenVisualizeConfig(config: unknown): FlatVisualizeConfig {
  if (!config || typeof config !== 'object') {
    return { widgets: [], layouts: {}, inheritedFilters: {} };
  }

  if (isMultiTabConfig(config)) {
    const widgets: FlatWidget[] = [];
    const layouts: Record<string, LayoutItem[]> = {};
    const inheritedFilters: Record<string, WidgetFilter[]> = {};
    for (const tab of (config.tabs ?? []) as DashboardTab[]) {
      const tabWidgets = tab.widgets ?? [];
      for (const w of tabWidgets) {
        widgets.push({ ...w, tabId: tab.id });
      }
      layouts[tab.id] = (tab.layout ?? []) as LayoutItem[];
      buildInheritedFilters(tab.id, tabWidgets, tab.globalFilters, inheritedFilters);
    }
    return { widgets, layouts, inheritedFilters };
  }

  // 兼容历史顶层结构 { widgets, layout, globalFilters? }
  const legacy = config as { widgets?: Widget[]; layout?: LayoutItem[]; globalFilters?: WidgetFilter[] };
  const legacyWidgets = legacy.widgets ?? [];
  const widgets: FlatWidget[] = legacyWidgets.map(w => ({ ...w, tabId: 'default' }));
  const inheritedFilters: Record<string, WidgetFilter[]> = {};
  buildInheritedFilters('default', legacyWidgets, legacy.globalFilters, inheritedFilters);
  return {
    widgets,
    layouts: { default: legacy.layout ?? [] },
    inheritedFilters,
  };
}
