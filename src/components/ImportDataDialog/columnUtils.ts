/**
 * 列选择算法（多数据源共用：本地文件 / 后续扩展的远程表格 Provider）
 *
 * 规则：
 *  - header 非空 → 使用 header 名称
 *  - header 空但该列下方有数据 → 用占位名 `列N`（N 为 1-based 列号）
 *  - header 空且整列全空 → 跳过
 *
 * 返回的 colIndex 是原始 raw row 的下标，用于按 header 顺序从未压缩 raw row 中正确取值，
 * 避免空 header 列被跳过后产生数据错位。
 */

function isNonEmptyCellValue(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim() !== '';
  return true;
}

export function selectEffectiveColumns(
  headerRow: unknown[],
  dataRows: unknown[][],
): { colIndex: number; name: string }[] {
  let maxCols = headerRow.length;
  for (const r of dataRows) if (r.length > maxCols) maxCols = r.length;

  const result: { colIndex: number; name: string }[] = [];
  for (let c = 0; c < maxCols; c++) {
    const rawHeader = headerRow[c];
    const headerStr = rawHeader == null ? '' : String(rawHeader).trim();
    if (headerStr) {
      result.push({ colIndex: c, name: headerStr });
      continue;
    }
    const hasData = dataRows.some((row) => isNonEmptyCellValue(row[c]));
    if (hasData) result.push({ colIndex: c, name: `列${c + 1}` });
  }
  return result;
}
