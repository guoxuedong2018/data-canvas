import { z } from 'zod';
import { FieldProperties } from './fields';

/**
 * Shared contracts for importing into a project and restoring history. The client parses
 * the file (D2); the server compares the result with the project row by row.
 */

export const ContentField = FieldProperties.partial().extend({
  id: z.string().min(1).max(128),
  name: FieldProperties.shape.name,
});
export type ContentField = z.infer<typeof ContentField>;

/** A row as the Build view holds it: `id` plus values by field id. Other keys are ignored. */
export const ContentRow = z.looseObject({ id: z.string().min(1).max(128) });
export type ContentRow = z.infer<typeof ContentRow>;

/** Replaces the project's fields and rows with the imported ones (owner). */
export const ImportRequest = z.object({
  fields: z.array(ContentField).min(1).max(1000),
  rows: z.array(ContentRow).max(200_000),
});
export type ImportRequest = z.infer<typeof ImportRequest>;

export const ImportResponse = z.object({
  success: z.literal(true),
  rowCount: z.number().int(),
  fieldCount: z.number().int(),
});
export type ImportResponse = z.infer<typeof ImportResponse>;

/** `rollback` returns to a full snapshot; `recover` brings back deleted rows or a deleted field. */
export const RestoreResponse = z.object({ success: z.literal(true), kind: z.enum(['rollback', 'recover']) });
export type RestoreResponse = z.infer<typeof RestoreResponse>;
