/**
 * 筛选规则模块 - 统一管理所有筛选逻辑
 *
 * 架构说明：
 * ├── evaluateFilter(row, filter)    // 单条件判断：判断一行数据是否满足单个筛选条件
 * ├── applyFilters(row, filters)     // 多条件判断：判断一行数据是否满足所有筛选条件组合（AND/OR）
 * └── filterRows(rows, filters)      // 主入口函数：筛选数据数组，返回满足条件的行 ⭐
 *
 * 使用示例：
 * ```ts
 * import { filterRows } from '@/lib/filterRules';
 * const filteredData = filterRows(currentProject.data, tableFilters);
 * ```
 *
 * 调用关系：
 * - TableView.tsx       -> filterRows()
 * - ExportDataDialog.tsx -> filterRows()
 * - aggregation.ts      -> filterRows()
 * - FilterPopover.tsx   -> getFilterInputType(), getOperatorLabel()
 *
 * 注意事项：
 * - 新增筛选逻辑请在此文件中修改，保持单一数据源
 * - AND/OR 优先级：先按 AND 分组，再用 OR 连接各组
 */

import type { DataRow, FieldDefinition } from '@/types';
import type { WidgetFilter } from '@/types/visualize';

export type FilterInputType = 'select' | 'input' | 'number';

/**
 * 决定筛选值的输入控件类型
 * 规则：
 * 1. 数字类型 -> number
 * 2. 选项类型 -> select
 * 3. 文本类型：
 *    - 如果所有值的最大长度 <= 30 且 唯一值数量 <= 100 -> select
 *    - 否则 -> input
 * 4. 其他 -> input
 */
export function getFilterInputType(field: FieldDefinition, rows: DataRow[]): FilterInputType {
  if (!field) return 'input';

  if (field.type === 'number') return 'number';
  if (field.type === 'single-select' || field.type === 'multi-select' || field.type === 'assignee') return 'select';

  if (field.type === 'text') {
    const uniqueValues = new Set<string>();
    let isShort = true;

    // 检查数据特征
    for (const row of rows) {
      const val = row[field.id];
      if (typeof val === 'string' && val) {
        uniqueValues.add(val);
        // 长度超过30个字符（汉字或字母都算1个长度）
        if (val.length > 30) {
          isShort = false;
          break;
        }
      }
    }

    // 如果值都比较短，且枚举数量可控，则使用下拉选择
    if (isShort && uniqueValues.size <= 100) {
      return 'select';
    }
  }

  return 'input';
}

/**
 * 评估单个筛选条件是否匹配数据行
 *
 * 支持的操作符：
 * - eq/ne: 等于/不等于（字符串比较，忽略大小写）
 * - gt/lt/gte/lte: 大于/小于/大于等于/小于等于（数值比较）
 * - contains/not_contains: 包含/不包含（支持多选值匹配）
 * - is_empty/is_not_empty: 为空/不为空（无需比较值）
 * - array_count_*: 选项个数筛选（针对多选字段）
 *
 * @param row - 数据行对象
 * @param filter - 筛选条件
 * @returns 是否匹配
 *
 * @example
 * // 基础筛选
 * evaluateFilter(row, { fieldId: 'status', operator: 'eq', value: 'done' })
 *
 * // 为空检查
 * evaluateFilter(row, { fieldId: 'name', operator: 'is_not_empty', value: '' })
 *
 * // 多选字段选项个数筛选
 * evaluateFilter(row, { fieldId: 'tags', operator: 'array_count_gte', value: 2 })
 */
export function evaluateFilter(row: Record<string, unknown>, filter: WidgetFilter): boolean {
  const value = row[filter.fieldId];
  const filterValue = filter.value;

  // ========== 为空/不为空 操作符 ==========
  // 这些操作符不需要比较值，直接判断字段是否有值
  if (filter.operator === 'is_empty') {
    return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
  }
  if (filter.operator === 'is_not_empty') {
    return value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);
  }

  // ========== 选项个数筛选（针对多选字段） ==========
  // 用于筛选多选字段中选中选项的数量
  if (
    filter.operator === 'array_count_eq' ||
    filter.operator === 'array_count_gt' ||
    filter.operator === 'array_count_lt' ||
    filter.operator === 'array_count_gte' ||
    filter.operator === 'array_count_lte'
  ) {
    let arrayLength = 0;

    if (Array.isArray(value)) {
      arrayLength = value.length;
    } else if (typeof value === 'string' && value) {
      // 尝试解析 JSON 数组或逗号分隔的字符串
      try {
        const parsed = JSON.parse(value);
        arrayLength = Array.isArray(parsed) ? parsed.length : 1;
      } catch {
        // 不是 JSON，尝试按逗号分隔
        arrayLength = value.includes(',') ? value.split(',').filter((v) => v.trim()).length : 1;
      }
    } else if (value) {
      arrayLength = 1;
    }

    const targetCount = Number(filterValue) || 0;
    switch (filter.operator) {
      case 'array_count_eq':
        return arrayLength === targetCount;
      case 'array_count_gt':
        return arrayLength > targetCount;
      case 'array_count_lt':
        return arrayLength < targetCount;
      case 'array_count_gte':
        return arrayLength >= targetCount;
      case 'array_count_lte':
        return arrayLength <= targetCount;
    }
  }

  // ========== 常规比较操作符 ==========
  // 处理空值情况
  if (value === undefined || value === null || value === '') {
    // 对于 ne（不等于）操作符，空值不等于任何非空的筛选值
    if (filter.operator === 'ne') {
      return filterValue !== undefined && filterValue !== null && filterValue !== '';
    }
    // 其他操作符，空值不匹配
    return false;
  }

  const strValue = String(value).toLowerCase();

  // 处理多选值的包含/不包含（filterValue 为数组时）
  if (Array.isArray(filterValue)) {
    if (filter.operator === 'contains') {
      return filterValue.some((v) => strValue.includes(String(v).toLowerCase()));
    }
    if (filter.operator === 'not_contains') {
      return !filterValue.some((v) => strValue.includes(String(v).toLowerCase()));
    }
  }

  const strFilterValue = String(filterValue).toLowerCase();

  switch (filter.operator) {
    case 'eq':
      return strValue === strFilterValue;
    case 'ne':
      return strValue !== strFilterValue;
    case 'contains':
      return strValue.includes(strFilterValue);
    case 'not_contains':
      return !strValue.includes(strFilterValue);
    case 'gt':
      return Number(value) > Number(filterValue);
    case 'lt':
      return Number(value) < Number(filterValue);
    case 'gte':
      return Number(value) >= Number(filterValue);
    case 'lte':
      return Number(value) <= Number(filterValue);
    default:
      return true;
  }
}

/**
 * 对数据行应用多个筛选条件
 *
 * 逻辑优先级：AND 优先于 OR
 * 例如：A OR B AND C 等价于 A OR (B AND C)
 *
 * 实现方式：将条件按 OR 分组，每组内用 AND 连接，组间用 OR 连接
 *
 * @param row - 数据行对象
 * @param filters - 筛选条件数组
 * @returns 是否匹配条件
 *
 * @example
 * const filters = [
 *   { fieldId: 'status', operator: 'eq', value: 'active' },
 *   { fieldId: 'score', operator: 'gte', value: 80, logic: 'and' },
 *   { fieldId: 'name', operator: 'eq', value: 'test', logic: 'or' }
 * ];
 * // 等价于: (status=active AND score>=80) OR (name=test)
 * applyFilters(row, filters)
 */
export function applyFilters(row: Record<string, unknown>, filters: WidgetFilter[]): boolean {
  if (filters.length === 0) return true;

  // 将条件按 OR 分割成多个 AND 组
  // 每遇到一个 logic='or' 的条件，就开始一个新的组
  const andGroups: WidgetFilter[][] = [];
  let currentGroup: WidgetFilter[] = [];

  filters.forEach((filter, index) => {
    if (index === 0) {
      // 第一个条件直接加入当前组
      currentGroup.push(filter);
    } else if (filter.logic === 'or') {
      // 遇到 OR，保存当前组，开始新组
      if (currentGroup.length > 0) {
        andGroups.push(currentGroup);
      }
      currentGroup = [filter];
    } else {
      // AND 逻辑，继续加入当前组
      currentGroup.push(filter);
    }
  });

  // 保存最后一个组
  if (currentGroup.length > 0) {
    andGroups.push(currentGroup);
  }

  // 组内用 AND 连接（所有条件都要满足）
  // 组间用 OR 连接（任一组满足即可）
  return andGroups.some((group) => group.every((filter) => evaluateFilter(row, filter)));
}

/**
 * 筛选数据行（多行版本）
 *
 * 这是最常用的筛选入口，直接筛选数据数组
 *
 * @param rows - 数据行数组
 * @param filters - 筛选条件数组
 * @returns 筛选后的数据行数组
 *
 * @example
 * const filteredData = filterRows(currentProject.data, tableFilters);
 */
export function filterRows<T extends Record<string, unknown>>(rows: T[], filters: WidgetFilter[]): T[] {
  if (filters.length === 0) return rows;
  return rows.filter((row) => applyFilters(row, filters));
}
