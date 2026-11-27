import { BASE_AGGREGATIONS, SELECT_FILTER_OPERATORS, VALID, compareText, toStringValue } from './shared';
import type { FieldTypeSpec } from './types';

export const assigneeFieldType: FieldTypeSpec<string> = {
  type: 'assignee',
  label: 'Assignee',
  category: 'input',
  defaultComponentType: 'assignee-select',
  canvasSize: { w: 8, h: 3 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: true,
  hasOptions: false,
  filterInputType: 'select',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: SELECT_FILTER_OPERATORS,
  parse: toStringValue,
  serialize: toStringValue,
  format(value, ctx) {
    const id = toStringValue(value);
    if (!id) return '';
    return ctx?.memberNames?.get(id) ?? id;
  },
  validate: () => VALID,
  compare: compareText,
  exportValue(value, ctx) {
    const id = toStringValue(value);
    if (!id) return '';
    return ctx?.memberNames?.get(id) ?? id;
  },
  migrateValue: (value) => value,
};
