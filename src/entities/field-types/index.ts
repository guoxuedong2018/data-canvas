import type { ComponentType, FieldDefinition, FieldType } from '@/types';
import { assigneeFieldType } from './assignee';
import { attachmentFieldType } from './attachment';
import { audioFieldType } from './audio';
import { buttonFieldType } from './button';
import { htmlFieldType } from './html';
import { iframeFieldType } from './iframe';
import { imageFieldType } from './image';
import { imagesFieldType } from './images';
import { jsonFieldType } from './json';
import { markdownFieldType } from './markdown';
import { multiSelectFieldType } from './multi-select';
import { CANONICAL_FIELD_TYPES, isCanonicalFieldType, normalizeFieldType } from './normalize';
import { numberFieldType } from './number';
import { extractUrlFromLinkValue } from './shared';
import { singleSelectFieldType } from './single-select';
import { textFieldType } from './text';
import type { CanvasSize, FieldFormatContext, FieldTypeCategory, FieldTypeSpec } from './types';
import { urlFieldType } from './url';
import { videoFieldType } from './video';

export { CANONICAL_FIELD_TYPES, extractUrlFromLinkValue, isCanonicalFieldType, normalizeFieldType };
export type {
  CanvasSize,
  FieldFormatContext,
  FieldTypeCategory,
  FieldTypeSpec,
  FieldValidationResult,
  FilterInputType,
} from './types';

/** Authoritative domain registry keyed by the 16 canonical FieldTypes. */
export const FIELD_TYPE_REGISTRY: Record<FieldType, FieldTypeSpec> = {
  text: textFieldType,
  url: urlFieldType,
  image: imageFieldType,
  images: imagesFieldType,
  video: videoFieldType,
  audio: audioFieldType,
  iframe: iframeFieldType,
  html: htmlFieldType,
  markdown: markdownFieldType,
  json: jsonFieldType,
  'single-select': singleSelectFieldType,
  'multi-select': multiSelectFieldType,
  number: numberFieldType,
  attachment: attachmentFieldType,
  assignee: assigneeFieldType,
  button: buttonFieldType,
};

export const ALL_FIELD_TYPE_SPECS: readonly FieldTypeSpec[] = CANONICAL_FIELD_TYPES.map(
  (type) => FIELD_TYPE_REGISTRY[type],
);

export function getFieldTypeSpec(type: string | undefined | null): FieldTypeSpec {
  return FIELD_TYPE_REGISTRY[normalizeFieldType(type)];
}

export function getFieldTypesByCategory(category: FieldTypeCategory): FieldTypeSpec[] {
  return ALL_FIELD_TYPE_SPECS.filter((spec) => spec.category === category);
}

export function getDefaultComponentType(type: string | undefined | null): ComponentType {
  return getFieldTypeSpec(type).defaultComponentType;
}

export function getRecommendedCanvasSize(field: Pick<FieldDefinition, 'type' | 'componentType'>): CanvasSize {
  if (field.type === 'text' && field.componentType === 'input') {
    return { w: 4, h: 2 };
  }
  return getFieldTypeSpec(field.type).canvasSize;
}

export function serializeFieldValue(type: string | undefined | null, value: unknown): string {
  return getFieldTypeSpec(type).serialize(value);
}

export function formatCellForExport(type: string | undefined | null, value: unknown, ctx?: FieldFormatContext): string {
  return getFieldTypeSpec(type).exportValue(value, ctx);
}

export function migrateFieldValue(fromType: FieldType, toType: FieldType, value: unknown): unknown {
  return FIELD_TYPE_REGISTRY[fromType].migrateValue(value, toType);
}
