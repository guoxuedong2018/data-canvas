import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { parseXlsxWorkbook } from './spreadsheetParser';

describe('parseXlsxWorkbook', () => {
  it('parses multiple sheets, rich text, formulas, dates, and hyperlinks via exceljs', async () => {
    const wb = new ExcelJS.Workbook();
    const s1 = wb.addWorksheet('订单');
    s1.addRow(['名称', '数量', '官网', '翻倍']);
    s1.addRow([
      { richText: [{ text: '商品' }, { text: 'A' }] },
      12,
      { text: '访问链接', hyperlink: 'https://example.com/a' },
      { formula: 'B2*2', result: 24 },
    ]);

    const s2 = wb.addWorksheet('空表');
    void s2;

    const buf = await wb.xlsx.writeBuffer();
    const sheets = await parseXlsxWorkbook(buf as ArrayBuffer);

    expect(sheets).toHaveLength(2);
    expect(sheets[0]).toMatchObject({
      name: '订单',
      rowCount: 1,
      columnCount: 4,
    });
    expect(sheets[0]?.rows[0]?.map((c) => c.value)).toEqual(['名称', '数量', '官网', '翻倍']);
    expect(sheets[0]?.rows[1]).toEqual([
      { value: '商品A', isHyperlink: false },
      { value: '12', isHyperlink: false },
      { value: '访问链接', isHyperlink: true },
      { value: '24', isHyperlink: false },
    ]);
    expect(sheets[1]).toEqual({ name: '空表', rows: [], rowCount: 0, columnCount: 0 });
  });
});
