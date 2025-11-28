/**
 * 聚合计算引擎
 * 基于 rows 数据进行实时统计
 */

import type { DataRow, FieldDefinition } from '../types';
import type { WidgetConfig, AggregatedData, AggregatedValue, AggregationType, WidgetFilter } from '../types/visualize';

/**
 * 获取字段值（处理嵌套和类型转换）
 */
function getFieldValue(row: DataRow, fieldId: string): unknown {
  return row[fieldId];
}

/**
 * 将值转换为数字
 */
function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = parseFloat(value);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * 检查单个过滤条件
 */
function checkFilter(row: DataRow, filter: WidgetFilter): boolean {
  const value = getFieldValue(row, filter.fieldId);
  const filterValue = filter.value;
  
  switch (filter.operator) {
    case 'eq':
      // eslint-disable-next-line eqeqeq
      return value == filterValue;
    case 'ne':
      // eslint-disable-next-line eqeqeq
      return value != filterValue;
    case 'gt':
      return toNumber(value) > toNumber(filterValue);
    case 'lt':
      return toNumber(value) < toNumber(filterValue);
    case 'gte':
      return toNumber(value) >= toNumber(filterValue);
    case 'lte':
      return toNumber(value) <= toNumber(filterValue);
    case 'contains':
      return String(value).toLowerCase().includes(String(filterValue).toLowerCase());
    case 'not_contains':
      return !String(value).toLowerCase().includes(String(filterValue).toLowerCase());
    default:
      return true;
  }
}

/**
 * 将值转换为字符串标签
 */
export function toLabel(value: unknown): string {
  if (value === null || value === undefined) return '(空)';
  if (typeof value === 'string') return value || '(空)';
  if (Array.isArray(value)) return value.join(', ') || '(空)';
  return String(value);
}

/**
 * 应用过滤条件
 */
export function applyFilters(rows: DataRow[], config: WidgetConfig): DataRow[] {
  if (!config.filters || config.filters.length === 0) return rows;
  
  return rows.filter(row => {
    let result = true;
    
    for (let i = 0; i < config.filters!.length; i++) {
      const filter = config.filters![i];
      const isMatch = checkFilter(row, filter);
      
      if (i === 0) {
        result = isMatch;
      } else {
        if (filter.logic === 'or') {
          result = result || isMatch;
        } else {
          result = result && isMatch;
        }
      }
    }
    
    return result;
  });
}

/**
 * 按字段分组
 */
function groupByField(rows: DataRow[], fieldId: string): Map<string, DataRow[]> {
  const groups = new Map<string, DataRow[]>();
  
  for (const row of rows) {
    const key = toLabel(getFieldValue(row, fieldId));
    const group = groups.get(key) || [];
    group.push(row);
    groups.set(key, group);
  }
  
  return groups;
}

/**
 * 计算单个分组的聚合值
 */
function computeGroupAggregation(
  rows: DataRow[],
  fieldId: string,
  aggregation: AggregationType
): number {
  if (rows.length === 0) return 0;
  
  switch (aggregation) {
    case 'count':
      return rows.length;
      
    case 'distinct':
      const uniqueValues = new Set(rows.map(row => toLabel(getFieldValue(row, fieldId))));
      return uniqueValues.size;
      
    case 'sum':
      return rows.reduce((sum, row) => sum + toNumber(getFieldValue(row, fieldId)), 0);
      
    case 'avg':
      const total = rows.reduce((sum, row) => sum + toNumber(getFieldValue(row, fieldId)), 0);
      return rows.length > 0 ? total / rows.length : 0;
      
    case 'min':
      const minValues = rows.map(row => toNumber(getFieldValue(row, fieldId)));
      return Math.min(...minValues);
      
    case 'max':
      const maxValues = rows.map(row => toNumber(getFieldValue(row, fieldId)));
      return Math.max(...maxValues);
      
    default:
      return rows.length;
  }
}

/**
 * 默认颜色方案
 */
const DEFAULT_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', 
  '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16',
  '#6366f1', '#14b8a6', '#eab308', '#f97316',
];

/**
 * 主聚合计算函数
 */
export function computeAggregation(
  rows: DataRow[],
  fields: FieldDefinition[],
  config: WidgetConfig
): AggregatedData {
  // 1. 应用过滤条件
  const filteredRows = applyFilters(rows, config);
  
  // 2. 如果没有分组字段，返回总计
  if (!config.groupByFieldId) {
    const total = computeGroupAggregation(filteredRows, config.fieldId, config.aggregation);
    return {
      total,
      values: [{ label: '总计', value: total, color: DEFAULT_COLORS[0] }]
    };
  }
  
  // 3. 按分组字段分组
  const groups = groupByField(filteredRows, config.groupByFieldId);
  
  // 4. 计算每个分组的聚合值
  const values: AggregatedValue[] = [];
  let colorIndex = 0;
  let grandTotal = 0;
  
  for (const [label, groupRows] of groups) {
    const value = computeGroupAggregation(groupRows, config.fieldId, config.aggregation);
    grandTotal += value;
    values.push({
      label,
      value,
      color: DEFAULT_COLORS[colorIndex % DEFAULT_COLORS.length]
    });
    colorIndex++;
  }
  
  // 5. 按值排序（降序）
  values.sort((a, b) => b.value - a.value);
  
  return {
    total: grandTotal,
    values
  };
}

/**
 * 格式化数字显示
 */
export function formatNumber(value: number, options?: {
  decimals?: number;
  prefix?: string;
  suffix?: string;
}): string {
  const { decimals = 0, prefix = '', suffix = '' } = options || {};
  
  // 处理大数字
  if (value >= 1000000) {
    return `${prefix}${(value / 1000000).toFixed(1)}M${suffix}`;
  }
  if (value >= 1000) {
    return `${prefix}${(value / 1000).toFixed(1)}K${suffix}`;
  }
  
  return `${prefix}${value.toFixed(decimals)}${suffix}`;
}

/**
 * 获取字段的所有唯一值（用于过滤器下拉选项）
 */
export function getUniqueFieldValues(rows: DataRow[], fieldId: string): string[] {
  const values = new Set<string>();
  
  for (const row of rows) {
    const value = getFieldValue(row, fieldId);
    if (Array.isArray(value)) {
      value.forEach(v => values.add(toLabel(v)));
    } else {
      values.add(toLabel(value));
    }
  }
  
  return Array.from(values).sort();
}

/**
 * 获取字段类型是否适合数值聚合
 */
export function isNumericAggregationValid(
  field: FieldDefinition | undefined,
  aggregation: AggregationType
): boolean {
  if (!field) return false;
  
  // count 和 distinct 对所有字段类型都有效
  if (aggregation === 'count' || aggregation === 'distinct') return true;
  
  // sum, avg, min, max 只对数字类型有效
  return field.type === 'number';
}

/**
 * 获取聚合类型的显示名称
 */
export function getAggregationLabel(aggregation: AggregationType): string {
  const labels: Record<AggregationType, string> = {
    count: '计数',
    distinct: '去重计数',
    sum: '求和',
    avg: '平均值',
    min: '最小值',
    max: '最大值',
  };
  return labels[aggregation] || aggregation;
}
