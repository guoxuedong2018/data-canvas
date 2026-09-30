import type { ContentField, ContentRow } from '@/lib/contracts/imports';
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { foreignReference, invalid } from './errors';
import { fieldData } from './fields';
import { serializeCellValue } from './values';

type Tx = Prisma.TransactionClient;

const CHUNK = 5000;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const cellKey = (rowId: string, fieldId: string) => `${rowId}\u0000${fieldId}`;

export interface CellValue {
  rowId: string;
  fieldId: string;
  value: string;
}

/** Creates cells at version 1; cells that exist already are left alone. */
export async function createCells(tx: Tx, cells: CellValue[]): Promise<void> {
  for (const batch of chunks(cells)) {
    await tx.cellData.createMany({ data: batch.map((c) => ({ ...c, version: 1 })), skipDuplicates: true });
  }
}

/** Sets existing cells' values, each version increased by one. */
export async function updateCellValues(tx: Tx, cells: CellValue[]): Promise<void> {
  for (const batch of chunks(cells)) {
    await tx.$executeRaw`
      UPDATE "CellData" AS c SET value = u.val, version = c.version + 1, "updatedAt" = now()
      FROM unnest(
        ${batch.map((u) => u.rowId)}::text[],
        ${batch.map((u) => u.fieldId)}::text[],
        ${batch.map((u) => u.value)}::text[]
      ) AS u(rid, fid, val)
      WHERE c."rowId" = u.rid AND c."fieldId" = u.fid`;
  }
}

/**
 * Writes values into cells that may or may not exist: missing cells are created, cells
 * whose value differs are updated (version + 1), equal ones are left untouched.
 */
export async function writeCellValues(tx: Tx, cells: CellValue[]): Promise<void> {
  const current = new Map<string, string>();
  const rowIds = [...new Set(cells.map((c) => c.rowId))];
  const fieldIds = [...new Set(cells.map((c) => c.fieldId))];
  for (const ids of chunks(rowIds)) {
    const found = await tx.cellData.findMany({
      where: { rowId: { in: ids }, fieldId: { in: fieldIds } },
      select: { rowId: true, fieldId: true, value: true },
    });
    for (const c of found) current.set(cellKey(c.rowId, c.fieldId), c.value);
  }
  const existing = (c: CellValue) => current.get(cellKey(c.rowId, c.fieldId));
  await createCells(
    tx,
    cells.filter((c) => existing(c) === undefined),
  );
  await updateCellValues(
    tx,
    cells.filter((c) => existing(c) !== undefined && existing(c) !== c.value),
  );
}

/** Columns of a new field: the given properties over the usual defaults. */
export function newFieldData(f: ContentField, projectId: string, order: number): Prisma.FieldCreateManyInput {
  return {
    id: f.id,
    projectId,
    name: f.name,
    type: f.type ?? 'text',
    componentType: f.componentType ?? 'input',
    width: f.width || 200,
    isPinned: f.isPinned ?? false,
    config: (f.config ?? undefined) as Prisma.InputJsonValue | undefined,
    layoutX: f.layout?.x ?? 0,
    layoutY: f.layout?.y ?? 0,
    layoutW: f.layout?.w ?? 4,
    layoutH: f.layout?.h ?? 4,
    order,
  };
}

/** Refuses target ids that are unique within the target but belong to another project. */
export async function assertContentIds(projectId: string, fields: ContentField[], rows: ContentRow[]): Promise<void> {
  const fieldIds = fields.map((f) => f.id);
  const rowIds = rows.map((r) => r.id);
  if (new Set(fieldIds).size !== fieldIds.length) throw invalid('Duplicate field ids');
  if (new Set(rowIds).size !== rowIds.length) throw invalid('Duplicate row ids');
  const foreign: string[] = [];
  for (const ids of chunks(fieldIds)) {
    const found = await prisma.field.findMany({
      where: { id: { in: ids }, NOT: { projectId } },
      select: { id: true },
    });
    foreign.push(...found.map((f) => f.id));
  }
  for (const ids of chunks(rowIds)) {
    const found = await prisma.row.findMany({ where: { id: { in: ids }, NOT: { projectId } }, select: { id: true } });
    foreign.push(...found.map((r) => r.id));
  }
  if (foreign.length > 0) throw foreignReference(foreign.slice(0, 100));
}

export interface ContentChanges {
  fieldsCreated: number;
  fieldsDeleted: number;
  rowsCreated: number;
  rowsDeleted: number;
  cellsChanged: number;
}

/**
 * Makes the project's fields and rows equal to the target, row by row. Rows and fields in
 * both stay (ids, versions, metadata and workflow jobs untouched); a changed cell takes
 * the new value and its version increases; rows and fields missing from the target are
 * deleted, new ones created, and the order follows the target. Every view then shows the
 * target fields. Run inside the operation's transaction, after `assertContentIds`.
 */
export async function applyContent(
  tx: Tx,
  projectId: string,
  target: { fields: ContentField[]; rows: ContentRow[] },
  opts: { resetViewFilters?: boolean } = {},
): Promise<ContentChanges> {
  const fieldIds = target.fields.map((f) => f.id);

  const existingFields = new Set(
    (await tx.field.findMany({ where: { projectId }, select: { id: true } })).map((f) => f.id),
  );
  const doomedFields = [...existingFields].filter((id) => !fieldIds.includes(id));
  if (doomedFields.length > 0) await tx.field.deleteMany({ where: { projectId, id: { in: doomedFields } } });
  for (const [order, f] of target.fields.entries()) {
    if (existingFields.has(f.id)) {
      const { id: _, ...properties } = f;
      await tx.field.update({ where: { id: f.id }, data: { ...fieldData(properties), order } });
    } else {
      await tx.field.create({ data: newFieldData(f, projectId, order) });
    }
  }

  const existingRows = await tx.row.findMany({ where: { projectId }, select: { id: true, order: true } });
  const wanted = new Map(target.rows.map((r, i) => [r.id, i]));
  const kept = new Map(existingRows.filter((r) => wanted.has(r.id)).map((r) => [r.id, r.order]));
  const doomedRows = existingRows.filter((r) => !wanted.has(r.id)).map((r) => r.id);
  for (const ids of chunks(doomedRows)) await tx.row.deleteMany({ where: { projectId, id: { in: ids } } });

  const created = target.rows.flatMap((r, order) => (kept.has(r.id) ? [] : [{ id: r.id, projectId, order }]));
  for (const batch of chunks(created)) await tx.row.createMany({ data: batch });
  const moved = [...kept].flatMap(([id, order]) => (wanted.get(id) === order ? [] : [{ id, order: wanted.get(id) }]));
  for (const batch of chunks(moved)) {
    await tx.$executeRaw`
      UPDATE "Row" AS r SET "order" = u.ord
      FROM unnest(${batch.map((m) => m.id)}::text[], ${batch.map((m) => m.order)}::int[]) AS u(id, ord)
      WHERE r.id = u.id`;
  }

  const current = new Map<string, string>();
  for (const ids of chunks([...kept.keys()])) {
    const cells = await tx.cellData.findMany({
      where: { rowId: { in: ids }, fieldId: { in: fieldIds } },
      select: { rowId: true, fieldId: true, value: true },
    });
    for (const c of cells) current.set(cellKey(c.rowId, c.fieldId), c.value);
  }
  const creates: CellValue[] = [];
  const updates: CellValue[] = [];
  for (const row of target.rows) {
    for (const fieldId of fieldIds) {
      const raw = row[fieldId];
      const existing = current.get(cellKey(row.id, fieldId));
      if (existing === undefined) {
        if (raw !== undefined) creates.push({ rowId: row.id, fieldId, value: serializeCellValue(raw) });
        continue;
      }
      const value = raw === undefined ? '' : serializeCellValue(raw);
      if (value !== existing) updates.push({ rowId: row.id, fieldId, value });
    }
  }
  await createCells(tx, creates);
  await updateCellValues(tx, updates);

  await tx.view.updateMany({
    where: { projectId },
    data: {
      visibleFields: fieldIds,
      ...(opts.resetViewFilters ? { sortBy: null, filterBy: Prisma.JsonNull } : {}),
    },
  });

  return {
    fieldsCreated: target.fields.filter((f) => !existingFields.has(f.id)).length,
    fieldsDeleted: doomedFields.length,
    rowsCreated: created.length,
    rowsDeleted: doomedRows.length,
    cellsChanged: creates.length + updates.length,
  };
}
