import { NUMBER_FILTER_OPERATORS, NUMERIC_AGGREGATIONS, VALID, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

function parseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export const numberFieldType: FieldTypeSpec<number | null> = {
  type: 'number',
  label: 'Number',
  category: 'input',
  defaultComponentType: 'number-input',
  canvasSize: { w: 8, h: 3 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'number',
  aggregations: NUMERIC_AGGREGATIONS,
  filterOperators: NUMBER_FILTER_OPERATORS,
  parse: parseNumber,
  serialize(value) {
    if (value === null || value === undefined || value === '') return '';
    return String(value);
  },
  format(value) {
    const parsed = parseNumber(value);
    return parsed === null ? toStringValue(value) : String(parsed);
  },
  validate(value) {
    if (value === null || value === undefined || value === '') return VALID;
    if (parseNumber(value) !== null) return VALID;
    return { valid: false, message: '请输入有效数字' };
  },
  compare(a, b) {
    const na = parseNumber(a);
    const nb = parseNumber(b);
    if (na === null && nb === null) return 0;
    if (na === null) return -1;
    if (nb === null) return 1;
    return na - nb;
  },
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
