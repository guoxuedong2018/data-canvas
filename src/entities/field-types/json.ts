import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const jsonFieldType: FieldTypeSpec<unknown> = {
  type: 'json',
  label: 'JSON',
  category: 'input',
  defaultComponentType: 'json-editor',
  canvasSize: { w: 6, h: 12 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: TEXT_FILTER_OPERATORS,
  parse(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'object') return raw;
    const str = String(raw).trim();
    if (!str) return null;
    try {
      return JSON.parse(str);
    } catch {
      return str;
    }
  },
  serialize: toStringValue,
  format: toStringValue,
  validate(value) {
    const str = toStringValue(value).trim();
    if (!str) return VALID;
    try {
      JSON.parse(str);
      return VALID;
    } catch {
      return { valid: false, message: 'JSON 格式不正确' };
    }
  },
  compare: compareText,
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
