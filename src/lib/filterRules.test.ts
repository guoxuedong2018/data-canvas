import { describe, expect, it } from 'vitest';
import { applyFilters, evaluateFilter, filterRows } from './filterRules';
import type { WidgetFilter } from '@/types/visualize';

const f = (filter: Partial<WidgetFilter>) => filter as WidgetFilter;

describe('evaluateFilter', () => {
  it('treats undefined, null, empty string and empty array as empty', () => {
    for (const value of [undefined, null, '', [] as unknown]) {
      expect(evaluateFilter({ a: value }, f({ fieldId: 'a', operator: 'is_empty' }))).toBe(true);
      expect(evaluateFilter({ a: value }, f({ fieldId: 'a', operator: 'is_not_empty' }))).toBe(false);
    }
    expect(evaluateFilter({ a: 0 }, f({ fieldId: 'a', operator: 'is_not_empty' }))).toBe(true);
  });

  it('counts multi-select options from arrays, JSON strings and comma lists', () => {
    const count = (value: unknown) =>
      evaluateFilter({ a: value }, f({ fieldId: 'a', operator: 'array_count_eq', value: 2 }));
    expect(count(['x', 'y'])).toBe(true);
    expect(count('["x","y"]')).toBe(true);
    expect(count('x,y')).toBe(true);
    expect(count('x')).toBe(false);
  });
});

describe('applyFilters', () => {
  const row = { status: 'active', score: 90, name: 'test' };

  it('keeps every row when there is no filter', () => {
    expect(applyFilters(row, [])).toBe(true);
  });

  it('groups by AND and splits a new group at every OR, so (A AND B) OR C', () => {
    const filters = [
      f({ fieldId: 'status', operator: 'eq', value: 'archived' }),
      f({ fieldId: 'score', operator: 'gte', value: 80, logic: 'and' }),
      f({ fieldId: 'name', operator: 'eq', value: 'test', logic: 'or' }),
    ];
    // the first group fails on status, the OR group matches on name
    expect(applyFilters(row, filters)).toBe(true);

    const allFail = [...filters.slice(0, 2), f({ fieldId: 'name', operator: 'eq', value: 'other', logic: 'or' })];
    expect(applyFilters(row, allFail)).toBe(false);
  });
});

describe('filterRows', () => {
  it('returns the same array instance when there is nothing to filter', () => {
    const rows = [{ a: 1 }];
    expect(filterRows(rows, [])).toBe(rows);
  });

  it('keeps only matching rows', () => {
    const rows = [{ a: 1 }, { a: 2 }, { a: 3 }];
    expect(filterRows(rows, [f({ fieldId: 'a', operator: 'gte', value: 2 })])).toEqual([{ a: 2 }, { a: 3 }]);
  });
});
