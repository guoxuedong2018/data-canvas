import {
  BASE_AGGREGATIONS,
  MULTI_SELECT_FILTER_OPERATORS,
  VALID,
  compareText,
  parseStringArray,
  toStringValue,
} from './shared';
import type { FieldTypeSpec } from './types';

export const multiSelectFieldType: FieldTypeSpec<string[]> = {
  type: 'multi-select',
  label: 'Multi Select',
  category: 'input',
  defaultComponentType: 'multi-select',
  canvasSize: { w: 8, h: 3 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: true,
  hasOptions: true,
  filterInputType: 'select',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: MULTI_SELECT_FILTER_OPERATORS,
  parse: parseStringArray,
  serialize(value) {
    if (Array.isArray(value)) return JSON.stringify(value);
    return toStringValue(value);
  },
  format: (value) => parseStringArray(value).join(', '),
  validate(value, config) {
    const items = parseStringArray(value);
    if (items.length === 0) return VALID;
    const options = config?.options;
    if (options && options.length > 0) {
      const invalid = items.find((item) => !options.includes(item));
      if (invalid) return { valid: false, message: `选项 "${invalid}" 不在允许列表中` };
    }
    return VALID;
  },
  compare: (a, b) => compareText(parseStringArray(a).join(', '), parseStringArray(b).join(', ')),
  exportValue: toStringValue,
  migrateValue(value, toType) {
    if (toType === 'single-select') {
      return parseStringArray(value)[0] ?? '';
    }
    return value;
  },
};
