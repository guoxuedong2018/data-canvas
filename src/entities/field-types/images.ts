import {
  BASE_AGGREGATIONS,
  TEXT_FILTER_OPERATORS,
  VALID,
  compareText,
  parseStringArray,
  toStringValue,
} from './shared';
import type { FieldTypeSpec } from './types';

export const imagesFieldType: FieldTypeSpec<string[]> = {
  type: 'images',
  label: 'Image Gallery',
  category: 'display',
  defaultComponentType: 'image-gallery',
  canvasSize: { w: 12, h: 6 },
  isEditableInCanvas: false,
  isEditableInTable: true,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: TEXT_FILTER_OPERATORS,
  parse: parseStringArray,
  serialize(value) {
    if (Array.isArray(value)) return JSON.stringify(value);
    return toStringValue(value);
  },
  format: (value) => parseStringArray(value).join(', '),
  validate: () => VALID,
  compare: compareText,
  exportValue: toStringValue,
  migrateValue: (value) => value,
};
