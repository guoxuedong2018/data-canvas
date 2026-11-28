export interface ParsedSheetCell {
  value: string;
  isHyperlink: boolean;
}

export interface ParsedWorkbookSheet {
  name: string;
  rows: ParsedSheetCell[][];
  rowCount: number;
  columnCount: number;
}

function formatScalarOrObject(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? '' : raw.toISOString();
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((part) => part.text ?? '').join('');
    }
    if ('error' in obj && typeof obj.error === 'string') {
      return '';
    }
    if ('text' in obj) {
      return formatScalarOrObject(obj.text);
    }
    try {
      return JSON.stringify(raw);
    } catch {
      return '';
    }
  }
  return String(raw);
}

export function extractExcelCellValue(rawValue: unknown, cellHyperlink?: string | null): ParsedSheetCell {
  if (rawValue === null || rawValue === undefined) {
    return { value: '', isHyperlink: Boolean(cellHyperlink) };
  }

  if (typeof rawValue === 'object' && !(rawValue instanceof Date) && !Array.isArray(rawValue)) {
    const obj = rawValue as Record<string, unknown>;
    if ('hyperlink' in obj && typeof obj.hyperlink === 'string') {
      const display = 'text' in obj && obj.text !== undefined ? formatScalarOrObject(obj.text) : obj.hyperlink;
      return { value: display || obj.hyperlink, isHyperlink: true };
    }
    if ('formula' in obj || 'sharedFormula' in obj) {
      return {
        value: formatScalarOrObject(obj.result),
        isHyperlink: Boolean(cellHyperlink),
      };
    }
  }

  return {
    value: formatScalarOrObject(rawValue),
    isHyperlink: Boolean(cellHyperlink),
  };
}

/**
 * Parses an `.xlsx` workbook buffer on the server using `exceljs` so spreadsheet
 * libraries never enter the browser bundle.
 */
export async function parseXlsxWorkbook(input: ArrayBuffer | Uint8Array): Promise<ParsedWorkbookSheet[]> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer =
    input instanceof Uint8Array
      ? (input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer)
      : input;

  await workbook.xlsx.load(arrayBuffer);

  return workbook.worksheets.map((worksheet) => {
    let minRow = Number.POSITIVE_INFINITY;
    let maxRow = 0;
    let minCol = Number.POSITIVE_INFINITY;
    let maxCol = 0;

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      row.eachCell({ includeEmpty: false }, (_cell, colNumber) => {
        if (rowNumber < minRow) minRow = rowNumber;
        if (rowNumber > maxRow) maxRow = rowNumber;
        if (colNumber < minCol) minCol = colNumber;
        if (colNumber > maxCol) maxCol = colNumber;
      });
    });

    if (maxRow === 0 || maxCol === 0 || !Number.isFinite(minRow) || !Number.isFinite(minCol)) {
      return { name: worksheet.name, rows: [], rowCount: 0, columnCount: 0 };
    }

    const rows: ParsedSheetCell[][] = [];
    for (let r = minRow; r <= maxRow; r++) {
      const row = worksheet.getRow(r);
      const parsedRow: ParsedSheetCell[] = [];
      for (let c = minCol; c <= maxCol; c++) {
        const cell = row.getCell(c);
        parsedRow.push(extractExcelCellValue(cell.value, cell.hyperlink));
      }
      rows.push(parsedRow);
    }

    return {
      name: worksheet.name,
      rows,
      rowCount: Math.max(0, rows.length - 1),
      columnCount: maxCol - minCol + 1,
    };
  });
}
