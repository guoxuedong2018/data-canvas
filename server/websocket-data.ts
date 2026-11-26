import { checkProjectAccess } from '../src/lib/auth';
import { serializeCellValue } from '../src/lib/operations/values';
import { prisma } from '../src/lib/prisma';

export { checkProjectAccess };

/** Socket events are notifications of committed changes, never an alternate write API. */
export async function isCommittedRelay(type: string, payload: Record<string, unknown>, projectId: string) {
  if (type === 'cell-update') {
    const rowId = payload.rowId as string;
    const fieldId = payload.fieldId as string;
    const highlights = fieldId.endsWith('__highlights');
    const actualFieldId = highlights ? fieldId.slice(0, -'__highlights'.length) : fieldId;
    const cell = await prisma.cellData.findFirst({
      where: { rowId, fieldId: actualFieldId, row: { projectId }, field: { projectId } },
      select: { value: true, metadata: true },
    });
    if (!cell) return false;
    const metadata = cell.metadata as { highlights?: unknown } | null;
    const stored = highlights ? (metadata?.highlights ? JSON.stringify(metadata.highlights) : '') : cell.value;
    return stored === serializeCellValue(payload.value);
  }
  if (type === 'row-update') {
    if (payload.action === 'reorder') return true;
    if (typeof payload.rowId !== 'string') return false;
    const row = await prisma.row.findUnique({ where: { id: payload.rowId }, select: { projectId: true } });
    return payload.action === 'add' ? row?.projectId === projectId : payload.action === 'delete' && !row;
  }
  if (type === 'project-update') {
    if (payload.action === 'update-view' && typeof payload.viewId === 'string') {
      const view = await prisma.view.findFirst({
        where: { id: payload.viewId, projectId },
        select: { visibleFields: true },
      });
      return (
        !!view &&
        (payload.visibleFields === undefined ||
          JSON.stringify(view.visibleFields) === JSON.stringify(payload.visibleFields))
      );
    }
    if (payload.action === 'reorder-fields') {
      const fields = await prisma.field.findMany({
        where: { projectId },
        orderBy: { order: 'asc' },
        select: { id: true },
      });
      return JSON.stringify(fields.map((field) => field.id)) === JSON.stringify(payload.fieldIds);
    }
    // Other field events only request an authorized reload; no client field object is relayed.
    return ['add-field', 'update-field', 'delete-field'].includes(String(payload.action));
  }
  return false;
}
