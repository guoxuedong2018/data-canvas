import { BASE_AGGREGATIONS, SELECT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const singleSelectFieldType: FieldTypeSpec<string> = {
  type: 'single-select',
  label: 'Single Select',
  category: 'input',
  defaultComponentType: 'select',
  canvasSize: { w: 8, h: 3 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: true,
  hasOptions: true,
  filterInputType: 'select',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: SELECT_FILTER_OPERATORS,
  parse: toStringValue,
  serialize: toStringValue,
  format: toStringValue,
  validate(value, config) {
    const str = toStringValue(value).trim();
    if (!str) return VALID;
    const options = config?.options;
    if (options && options.length > 0 && !options.includes(str)) {
      return { valid: false, message: `选项 "${str}" 不在允许列表中` };
    }
    return VALID;
  },
  compare: compareText,
  exportValue: toStringValue,
  migrateValue(value, toType) {
    if (toType === 'multi-select') {
      const str = toStringValue(value).trim();
      return str ? JSON.stringify([str]) : '';
    }
    return value;
  },
};
