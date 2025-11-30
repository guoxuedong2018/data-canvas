import type { FieldDefinition, DataRow } from '@/types';

export type FilterInputType = 'select' | 'input' | 'number';

/**
 * 决定筛选值的输入控件类型
 * 规则：
 * 1. 数字类型 -> number
 * 2. 选项类型 -> select
 * 3. 文本类型：
 *    - 如果所有值的最大长度 <= 10 且 唯一值数量 <= 50 -> select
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
        // 长度超过10个字符（汉字或字母都算1个长度）
        if (val.length > 10) {
          isShort = false;
          break; 
        }
      }
    }
    
    // 如果值都比较短，且枚举数量可控，则使用下拉选择
    if (isShort && uniqueValues.size <= 50) {
      return 'select';
    }
  }

  return 'input';
}
