/**
 * A cell value as stored: null and undefined become empty, structured values become JSON,
 * everything else its string form. The one serialization every write path uses (the
 * batch route used to turn arrays into "a,b"); 02's field-type registry refines it per type.
 */
export function serializeCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
