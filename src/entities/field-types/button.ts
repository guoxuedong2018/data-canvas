import { BASE_AGGREGATIONS, EMPTY_ONLY_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const buttonFieldType: FieldTypeSpec<string> = {
  type: 'button',
  label: 'Button（工作流）',
  category: 'action',
  defaultComponentType: 'button-trigger',
  canvasSize: { w: 8, h: 3 },
  isEditableInCanvas: false,
  isEditableInTable: false,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: EMPTY_ONLY_FILTER_OPERATORS,
  parse: toStringValue,
  serialize: toStringValue,
  format: toStringValue,
  validate: () => VALID,
  compare: compareText,
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
