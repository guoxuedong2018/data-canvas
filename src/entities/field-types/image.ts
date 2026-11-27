import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const imageFieldType: FieldTypeSpec<string> = {
  type: 'image',
  label: 'Image',
  category: 'display',
  defaultComponentType: 'image-viewer',
  canvasSize: { w: 8, h: 6 },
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
