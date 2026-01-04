/**
 * 聚合规则引擎
 * 支持多种匹配方式：精确匹配、前缀、后缀、包含、正则、数值范围、自动前缀
 * 用于 Aggregation Table 等组件的行聚合
 */

import type { AggregationRule, AggregationRuleType } from '@/types/visualize';

/**
 * 根据分隔符提取前缀
 * @param value 原始值
 * @param delimiter 分隔符
 * @returns 前缀（分隔符前的部分），如果没有分隔符则返回原值
 */
export function extractPrefix(value: string, delimiter: string = '-'): string {
  const index = value.indexOf(delimiter);
  return index > 0 ? value.substring(0, index) : value;
}

/**
 * 根据字段选项值自动生成前缀聚合规则
 * @param values 所有选项值
 * @param delimiter 分隔符
 * @returns 自动生成的聚合规则列表
 */
export function generateAutoPrefixRules(values: string[], delimiter: string = '-'): AggregationRule[] {
  // 按前缀分组
  const prefixGroups = new Map<string, string[]>();
  
  for (const value of values) {
    const prefix = extractPrefix(value, delimiter);
    if (!prefixGroups.has(prefix)) {
      prefixGroups.set(prefix, []);
    }
    prefixGroups.get(prefix)!.push(value);
  }
  
  // 生成规则
  const rules: AggregationRule[] = [];
  for (const [prefix, groupValues] of prefixGroups) {
    // 只有当前缀下有多个值，或者值本身与前缀不同时才创建聚合规则
    if (groupValues.length > 1 || (groupValues.length === 1 && groupValues[0] !== prefix)) {
      rules.push({
        label: prefix,
        type: 'prefix',
        pattern: prefix + delimiter,
        values: groupValues,
      });
    } else {
      // 单个值且与前缀相同，保持原样
      rules.push({
        label: prefix,
        type: 'exact',
        values: groupValues,
      });
    }
  }
  
  // 按标签排序
  rules.sort((a, b) => a.label.localeCompare(b.label));
  
  return rules;
}

/**
 * 检查值是否匹配规则
 */
export function matchRule(value: string, rule: AggregationRule): boolean {
  if (!value && value !== '0') return false;
  
  // 去除前后空白（防御性处理）
  const trimmedValue = value.trim();
  const normalizedValue = rule.caseSensitive ? trimmedValue : trimmedValue.toLowerCase();
  const normalizedPattern = rule.caseSensitive 
    ? rule.pattern?.trim()
    : rule.pattern?.trim()?.toLowerCase();

  switch (rule.type) {
    case 'exact':
      // 精确匹配：值在列表中（同样去除空白）
      return rule.values?.some(v => v.trim() === trimmedValue) ?? false;
      
    case 'prefix':
      // 前缀匹配
      return normalizedPattern ? normalizedValue.startsWith(normalizedPattern) : false;
      
    case 'suffix':
      // 后缀匹配
      return normalizedPattern ? normalizedValue.endsWith(normalizedPattern) : false;
      
    case 'contains':
      // 包含关键词（支持多个关键词，用 | 分隔）
      if (!normalizedPattern) return false;
      const keywords = normalizedPattern.split('|').map(k => k.trim()).filter(Boolean);
      return keywords.some(keyword => normalizedValue.includes(keyword));
      
    case 'regex':
      // 正则表达式
      try {
        const flags = rule.caseSensitive ? '' : 'i';
        return new RegExp(rule.pattern || '', flags).test(value);
      } catch {
        return false;
      }
      
    case 'range':
      // 数值范围
      const num = parseFloat(value);
      if (isNaN(num)) return false;
      const { min, max } = rule.range || {};
      if (min !== undefined && num < min) return false;
      if (max !== undefined && num > max) return false;
      return true;
    
    case 'auto-prefix':
      // 自动前缀：检查值的前缀是否与规则标签匹配
      const delimiter = rule.delimiter || '-';
      const valuePrefix = extractPrefix(value, delimiter);
      return valuePrefix === rule.label;
      
    default:
      return false;
  }
}

/**
 * 将值列表按规则聚合
 * @param values 所有原始值
 * @param rules 聚合规则列表
 * @returns Map<聚合标签, 原始值列表>
 */
export function aggregateByRules(
  values: string[],
  rules: AggregationRule[]
): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const matched = new Set<string>();
  
  // 按优先级排序规则（数字越小优先级越高）
  const sortedRules = [...rules].sort((a, b) => 
    (a.priority ?? 100) - (b.priority ?? 100)
  );
  
  // 应用每条规则
  for (const rule of sortedRules) {
    let matchedValues: string[] = [];
    
    // 对于精确匹配，直接使用规则配置的 values（即使某些值不在 sourceFieldOptions 中）
    // 这确保了聚合行包含用户选择的所有值
    if (rule.type === 'exact' && rule.values && rule.values.length > 0) {
      matchedValues = [...rule.values];
      // 标记已匹配的值（防止被其他规则重复匹配）
      for (const v of rule.values) {
        matched.add(v);
      }
    } else {
      // 对于其他类型的规则，遍历所有值进行匹配
      for (const value of values) {
        if (!matched.has(value) && matchRule(value, rule)) {
          matchedValues.push(value);
          matched.add(value);
        }
      }
    }
    
    if (matchedValues.length > 0) {
      result.set(rule.label, matchedValues);
    }
  }
  
  // 未匹配的值保持独立（每个值作为一个独立行）
  for (const value of values) {
    if (!matched.has(value)) {
      result.set(value, [value]);
    }
  }
  
  return result;
}

/**
 * 从旧格式规则转换为新格式
 * 兼容旧的 { label, values } 格式
 */
export function convertLegacyRules(
  legacyRules: Array<{ label: string; values: string[] }>
): AggregationRule[] {
  return legacyRules.map(rule => ({
    label: rule.label,
    type: 'exact' as AggregationRuleType,
    values: rule.values,
  }));
}

/**
 * 获取规则类型的显示名称
 */
export function getRuleTypeLabel(type: AggregationRuleType): string {
  const labels: Record<AggregationRuleType, string> = {
    exact: '精确匹配',
    prefix: '前缀匹配',
    suffix: '后缀匹配',
    contains: '包含关键词',
    regex: '正则表达式',
    range: '数值范围',
    'auto-prefix': '自动前缀聚合',
  };
  return labels[type] || type;
}

/**
 * 获取规则类型的占位符提示
 */
export function getRuleTypePlaceholder(type: AggregationRuleType): string {
  const placeholders: Record<AggregationRuleType, string> = {
    exact: '选择要聚合的值',
    prefix: '如: 正向_ (匹配所有以"正向_"开头的值)',
    suffix: '如: _好评 (匹配所有以"_好评"结尾的值)',
    contains: '如: 好|优|准确 (用|分隔多个关键词)',
    regex: '如: ^(好|优).* (正则表达式)',
    range: '设置数值范围',
    'auto-prefix': '自动根据分隔符分组',
  };
  return placeholders[type] || '';
}

/**
 * 创建默认规则
 */
export function createDefaultRule(): AggregationRule {
  return {
    label: '',
    type: 'exact',
    values: [],
  };
}

/**
 * 验证规则是否有效
 */
export function isValidRule(rule: AggregationRule): boolean {
  if (!rule.label.trim()) return false;
  
  switch (rule.type) {
    case 'exact':
      return (rule.values?.length ?? 0) > 0;
    case 'prefix':
    case 'suffix':
    case 'contains':
    case 'regex':
      return !!rule.pattern?.trim();
    case 'range':
      return rule.range?.min !== undefined || rule.range?.max !== undefined;
    default:
      return false;
  }
}
