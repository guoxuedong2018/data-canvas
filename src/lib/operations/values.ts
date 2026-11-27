import { serializeFieldValue } from '@/entities/field-types';

/**
 * A cell value as stored: null and undefined become empty, structured values become JSON,
 * everything else its string form. When a fieldType is supplied, serialization delegates
 * to the canonical field-type registry.
 */
export function serializeCellValue(value: unknown, fieldType?: string): string {
  if (fieldType) return serializeFieldValue(fieldType, value);
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
