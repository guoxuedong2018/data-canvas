import type { ComponentType, FieldDefinition, FieldType } from '@/types';
import type { AggregationType, FilterOperator } from '@/types/visualize';

export type FieldTypeCategory = 'display' | 'input' | 'action';

export type FilterInputType = 'select' | 'input' | 'number';

export type FieldValidationResult = { valid: true } | { valid: false; message: string };

export interface FieldFormatContext {
  memberNames?: Map<string, string>;
}

export interface CanvasSize {
  w: number;
  h: number;
}

export interface FieldTypeSpec<T = unknown> {
  readonly type: FieldType;
  readonly label: string;
  readonly category: FieldTypeCategory;
  readonly defaultComponentType: ComponentType;
  readonly canvasSize: CanvasSize;
  readonly isEditableInCanvas: boolean;
  readonly isEditableInTable: boolean;
  readonly needsCellUpdateCallback: boolean;
  readonly hasOptions: boolean;
  readonly filterInputType: FilterInputType;
  readonly aggregations: readonly AggregationType[];
  readonly filterOperators: readonly FilterOperator[];
  parse(raw: unknown): T;
  serialize(value: unknown): string;
  format(value: unknown, ctx?: FieldFormatContext): string;
  validate(value: unknown, config?: FieldDefinition['config']): FieldValidationResult;
  compare(a: unknown, b: unknown): number;
  exportValue(value: unknown, ctx?: FieldFormatContext): string;
  migrateValue(value: unknown, toType: FieldType): unknown;
}
