import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const htmlFieldType: FieldTypeSpec<string> = {
  type: 'html',
  label: 'HTML',
  category: 'display',
  defaultComponentType: 'html-viewer',
  canvasSize: { w: 8, h: 24 },
  isEditableInCanvas: false,
  isEditableInTable: true,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: TEXT_FILTER_OPERATORS,
  parse: toStringValue,
  serialize: toStringValue,
  format: toStringValue,
  validate: () => VALID,
  compare: compareText,
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
