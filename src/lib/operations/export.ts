import { formatCellForExport } from '@/entities/field-types';
import prisma from '@/lib/prisma';
import { authorize } from './authorize';
import type { OperationContext } from './context';

/**
 * Exports are generated on the server (D2): the Build view's export and API v1's xlsx
 * format share the workbook writer, so exceljs never reaches the browser.
 */

export interface ExportTable {
  headers: string[];
  rows: string[][];
}

/**
 * The project's fields and rows (all, or the given ids) in project order, with values as
 * the Build view shows them: assignee ids become member names.
 */
export async function readExportTable(ctx: OperationContext, rowIds?: string[]): Promise<ExportTable> {
  await authorize(ctx, 'project.read');
  const [fields, rows, members] = await Promise.all([
    prisma.field.findMany({ where: { projectId: ctx.projectId }, orderBy: { order: 'asc' } }),
    prisma.row.findMany({
      where: { projectId: ctx.projectId, ...(rowIds ? { id: { in: rowIds } } : {}) },
      orderBy: { order: 'asc' },
      select: { cells: { select: { fieldId: true, value: true } } },
    }),
    prisma.projectMember.findMany({
      where: { projectId: ctx.projectId },
      select: { userId: true, user: { select: { name: true } } },
    }),
  ]);
  const memberName = new Map(members.map((m) => [m.userId, m.user.name]));
  return {
    headers: fields.map((f) => f.name),
    rows: rows.map((row) => {
      const values = new Map(row.cells.map((c) => [c.fieldId, c.value]));
      return fields.map((f) => formatCellForExport(f.type, values.get(f.id) ?? '', { memberNames: memberName }));
    }),
  };
}

/** Display width of a value: CJK characters count twice. */
const displayWidth = (text: string) => [...text].reduce((w, ch) => w + (/[一-龥]/.test(ch) ? 2 : 1), 0);

/** An xlsx workbook with a bold header row and columns sized to their content (at most 50). */
export async function writeXlsx(table: ExportTable, sheetName = 'Data'): Promise<Buffer> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.addRow(table.headers);
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E0E0' } };
  for (const row of table.rows) sheet.addRow(row);
  table.headers.forEach((name, i) => {
    const widest = table.rows.reduce((w, row) => Math.max(w, displayWidth(row[i] ?? '')), displayWidth(name));
    sheet.getColumn(i + 1).width = Math.min(Math.max(widest, 10) + 2, 50);
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
