import { BASE_AGGREGATIONS, TEXT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const videoFieldType: FieldTypeSpec<string> = {
  type: 'video',
  label: 'Video',
  category: 'display',
  defaultComponentType: 'video-player',
  canvasSize: { w: 12, h: 6 },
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
