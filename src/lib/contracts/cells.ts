import { z } from 'zod';

/**
 * Shared contracts for cell writes (client and server). A cell value is stored as a
 * string; structured values (arrays, objects) arrive as JSON and are serialized once, by
 * the operations core.
 */

export const CellValueInput = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.unknown()),
  z.record(z.string(), z.unknown()),
]);

/** One cell write. `expectedVersion` is the version the writer last saw; 0 means "no cell yet". */
export const CellWrite = z.object({
  rowId: z.string().min(1),
  fieldId: z.string().min(1),
  value: CellValueInput.optional(),
  expectedVersion: z.number().int().min(0).optional(),
});
export type CellWrite = z.infer<typeof CellWrite>;

export const CellBatchWriteRequest = z.object({
  updates: z.array(CellWrite).min(1).max(5000),
});
export type CellBatchWriteRequest = z.infer<typeof CellBatchWriteRequest>;

export const CellMetadataWriteRequest = z.object({
  rowId: z.string().min(1),
  fieldId: z.string().min(1),
  metadata: z.record(z.string(), z.unknown()),
});
export type CellMetadataWriteRequest = z.infer<typeof CellMetadataWriteRequest>;

export const WrittenCell = z.object({
  rowId: z.string(),
  fieldId: z.string(),
  value: z.string(),
  version: z.number().int(),
});
export type WrittenCell = z.infer<typeof WrittenCell>;

/** Single write: the written cell, or `skipped` when its row or field was deleted meanwhile. */
export const CellWriteResponse = z.union([
  z.object({ success: z.literal(true), skipped: z.literal(true) }),
  z.object({ success: z.literal(true), cell: WrittenCell }),
]);
export type CellWriteResponse = z.infer<typeof CellWriteResponse>;

export const CellBatchWriteResponse = z.object({
  success: z.literal(true),
  updated: z.number().int(),
  skipped: z.number().int(),
  cells: z.array(WrittenCell),
});
export type CellBatchWriteResponse = z.infer<typeof CellBatchWriteResponse>;

export const CellMetadataWriteResponse = z.object({
  success: z.literal(true),
  metadata: z.record(z.string(), z.unknown()),
});
export type CellMetadataWriteResponse = z.infer<typeof CellMetadataWriteResponse>;

/** 409 body: what is in the cell now, so the writer can show it and offer to overwrite. */
export const CellConflict = z.object({
  rowId: z.string(),
  fieldId: z.string(),
  currentValue: z.string(),
  currentVersion: z.number().int(),
  updatedAt: z.string().nullable(),
});
export type CellConflict = z.infer<typeof CellConflict>;

export const CellConflictResponse = z.object({
  error: z.string(),
  code: z.literal('version_conflict'),
  conflicts: z.array(CellConflict),
});
export type CellConflictResponse = z.infer<typeof CellConflictResponse>;
