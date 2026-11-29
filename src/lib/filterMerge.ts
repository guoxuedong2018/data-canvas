/**
 * 筛选条件合并逻辑
 * 用于将容器级筛选与 Widget 自身筛选合并
 */

import type { WidgetFilter } from '@/types/visualize';

/**
 * 合并容器筛选和 Widget 自身筛选
 * 策略：容器筛选在前 + Widget 筛选在后，全部用 AND 连接
 *
 * @param containerFilters 容器级筛选条件
 * @param widgetFilters Widget 自身筛选条件
 * @returns 合并后的筛选条件数组
 */
export function mergeFilters(
  containerFilters: WidgetFilter[] | undefined,
  widgetFilters: WidgetFilter[] | undefined,
): WidgetFilter[] {
  const result: WidgetFilter[] = [];

  // 容器筛选（第一个条件不设置 logic，后续用 AND）
  if (containerFilters?.length) {
    result.push(
      ...containerFilters.map((f, i) => ({
        ...f,
        logic: i === 0 ? undefined : ('and' as const),
      })),
    );
  }

  // Widget 筛选（全部 AND 连接到容器筛选后面）
  if (widgetFilters?.length) {
    result.push(
      ...widgetFilters.map((f, i) => ({
        ...f,
        // 如果容器筛选存在，Widget 筛选全部用 AND 连接
        // 如果容器筛选不存在，第一个 Widget 筛选不设置 logic
        logic: result.length > 0 || i > 0 ? ('and' as const) : undefined,
      })),
    );
  }

  return result;
}

/**
 * 检查 Widget 是否属于某个容器
 */
export function isWidgetInContainer(
  widgetId: string,
  _containerId: string,
  containerWidgetIds: string[] | undefined,
): boolean {
  return containerWidgetIds?.includes(widgetId) ?? false;
}
