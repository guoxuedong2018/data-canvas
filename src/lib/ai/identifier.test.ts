import { describe, expect, it } from 'vitest';
import { toSafeIdentifier, uniqueIdentifier } from './identifier';

describe('toSafeIdentifier', () => {
  it('falls back to "var" for empty or unusable input', () => {
    expect(toSafeIdentifier('')).toBe('var');
    expect(toSafeIdentifier('___')).toBe('var');
    expect(toSafeIdentifier('123')).toBe('var');
  });

  it('lowercases and replaces every non-word character with a single underscore', () => {
    expect(toSafeIdentifier('Model Score (v2)')).toBe('model_score_v2');
    expect(toSafeIdentifier('a--b__c')).toBe('a_b_c');
  });

  it('strips leading digits and underscores and trailing underscores', () => {
    expect(toSafeIdentifier('2nd_try')).toBe('nd_try');
    expect(toSafeIdentifier('_wrapped_')).toBe('wrapped');
  });

  it('turns Chinese field names into pinyin', () => {
    expect(toSafeIdentifier('净含量')).toBe('jing_han_liang');
  });

  it('keeps long names short and stable', () => {
    const long = toSafeIdentifier('这是一个非常非常长的中文字段名称用来触发截断逻辑');
    expect(long.length).toBeLessThanOrEqual(40);
    expect(toSafeIdentifier('这是一个非常非常长的中文字段名称用来触发截断逻辑')).toBe(long);
  });
});

describe('uniqueIdentifier', () => {
  it('returns the base name when it is free', () => {
    expect(uniqueIdentifier('score', new Set())).toBe('score');
  });

  it('appends the first free number starting at 2', () => {
    expect(uniqueIdentifier('score', new Set(['score']))).toBe('score2');
    expect(uniqueIdentifier('score', new Set(['score', 'score2', 'score3']))).toBe('score4');
  });
});
