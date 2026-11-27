import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const audioFieldType: FieldTypeSpec<string> = {
  type: 'audio',
  label: 'Audio',
  category: 'display',
  defaultComponentType: 'audio-player',
  canvasSize: { w: 8, h: 4 },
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
