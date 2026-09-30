import { ExportRequest } from '@/lib/contracts/exports';
import { errorResponse, parseBody, readExportTable, requestContext, writeXlsx } from '@/lib/operations';
import type { NextRequest } from 'next/server';

// Exports the project, or the rows the Build view shows, as an xlsx workbook (D2).
// POST because the Build view sends the ids of the rows its filters leave.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { rowIds } = await parseBody(request, ExportRequest);
    const workbook = await writeXlsx(await readExportTable(ctx, rowIds));
    return new Response(new Uint8Array(workbook), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="export.xlsx"',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
