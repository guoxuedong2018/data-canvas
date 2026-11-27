import { BASE_AGGREGATIONS, EMPTY_ONLY_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const attachmentFieldType: FieldTypeSpec<unknown[]> = {
  type: 'attachment',
  label: 'Attachment',
  category: 'input',
  defaultComponentType: 'attachment-uploader',
  canvasSize: { w: 8, h: 8 },
  isEditableInCanvas: false,
  isEditableInTable: false,
  needsCellUpdateCallback: true,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: EMPTY_ONLY_FILTER_OPERATORS,
  parse(raw) {
    if (Array.isArray(raw)) return raw;
    const str = toStringValue(raw).trim();
    if (!str) return [];
    try {
      const parsed: unknown = JSON.parse(str);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [str];
    }
  },
  serialize: toStringValue,
  format: toStringValue,
  validate: () => VALID,
  compare: compareText,
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
