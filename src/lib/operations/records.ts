import type { DataRow, FieldDefinition } from '@/types';
import type { Field } from '@prisma/client';

/**
 * Maps stored records to the shapes clients and history snapshots use, so every
 * snapshot the server writes looks like the ones the client used to send.
 */

export function toFieldDefinition(f: Field): FieldDefinition {
  return {
    id: f.id,
    name: f.name,
    type: f.type as FieldDefinition['type'],
    componentType: f.componentType as FieldDefinition['componentType'],
    width: f.width,
    isPinned: f.isPinned,
    config: (f.config as FieldDefinition['config']) ?? undefined,
    layout: { x: f.layoutX, y: f.layoutY, w: f.layoutW, h: f.layoutH },
  };
}

/** A row as `GET /rows` returns it: values by field id, highlights as `<fieldId>__highlights`. */
export function toDataRow(rowId: string, cells: Array<{ fieldId: string; value: string; metadata: unknown }>): DataRow {
  const row: DataRow = { id: rowId };
  for (const cell of cells) {
    row[cell.fieldId] = cell.value;
    const highlights = (cell.metadata as { highlights?: unknown } | null)?.highlights;
    if (highlights) row[`${cell.fieldId}__highlights`] = JSON.stringify(highlights);
  }
  return row;
}
