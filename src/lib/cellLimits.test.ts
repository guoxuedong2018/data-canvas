import { describe, expect, it } from 'vitest';
import {
  CELL_LENGTH_WARNING_THRESHOLD,
  MAX_CELL_LENGTH,
  formatCharCount,
  getLengthStatus,
  isNearLimit,
  isOverLimit,
  truncateToLimit,
} from './cellLimits';

// Characterization tests: they record today's behaviour so 02 can move this code
// without changing what callers see.
describe('cellLimits', () => {
  const atLimit = 'a'.repeat(MAX_CELL_LENGTH);

  it('treats empty input as within the limit', () => {
    for (const value of [null, undefined, '']) {
      expect(isOverLimit(value)).toBe(false);
      expect(isNearLimit(value)).toBe(false);
      expect(getLengthStatus(value)).toBe('normal');
    }
  });

  it('puts the boundary exactly at MAX_CELL_LENGTH, not one below', () => {
    expect(isOverLimit(atLimit)).toBe(false);
    expect(isOverLimit(`${atLimit}a`)).toBe(true);
    expect(getLengthStatus(atLimit)).toBe('warning');
    expect(getLengthStatus(`${atLimit}a`)).toBe('error');
  });

  it('reports "near the limit" only between the warning threshold and the limit', () => {
    expect(isNearLimit('a'.repeat(CELL_LENGTH_WARNING_THRESHOLD))).toBe(false);
    expect(isNearLimit('a'.repeat(CELL_LENGTH_WARNING_THRESHOLD + 1))).toBe(true);
    expect(isNearLimit(`${atLimit}a`)).toBe(false);
  });

  it('truncates to the limit and reports how much was dropped', () => {
    expect(truncateToLimit(null)).toEqual({ value: '', truncated: false, originalLength: 0, truncatedLength: 0 });
    expect(truncateToLimit('abc')).toEqual({ value: 'abc', truncated: false, originalLength: 3, truncatedLength: 0 });

    const over = `${atLimit}${'b'.repeat(5)}`;
    const result = truncateToLimit(over);
    expect(result.value).toHaveLength(MAX_CELL_LENGTH);
    expect(result).toMatchObject({ truncated: true, originalLength: MAX_CELL_LENGTH + 5, truncatedLength: 5 });
  });

  it('formats counts below 1000 exactly and above it in thousands', () => {
    expect(formatCharCount(0)).toBe('0');
    expect(formatCharCount(999)).toBe('999');
    expect(formatCharCount(1000)).toBe('1.0k');
    expect(formatCharCount(32767)).toBe('32.8k');
  });
});
