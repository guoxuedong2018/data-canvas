import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const iframeFieldType: FieldTypeSpec<string> = {
  type: 'iframe',
  label: 'iFrame',
  category: 'display',
  defaultComponentType: 'iframe-embed',
  canvasSize: { w: 6, h: 24 },
  isEditableInCanvas: false,
  isEditableInTable: false,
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
