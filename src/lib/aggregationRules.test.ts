import { describe, expect, it } from 'vitest';
import { extractPrefix, generateAutoPrefixRules, isValidRule, matchRule } from './aggregationRules';

describe('extractPrefix', () => {
  it('keeps everything before the first delimiter', () => {
    expect(extractPrefix('gpt4-turbo-0125')).toBe('gpt4');
    expect(extractPrefix('a_b', '_')).toBe('a');
  });

  it('returns the value unchanged when the delimiter is missing or leads', () => {
    expect(extractPrefix('single')).toBe('single');
    expect(extractPrefix('-leading')).toBe('-leading');
  });
});

describe('generateAutoPrefixRules', () => {
  it('groups shared prefixes into prefix rules and keeps lone exact values', () => {
    const rules = generateAutoPrefixRules(['gpt4-a', 'gpt4-b', 'claude']);
    expect(rules.map((r) => [r.label, r.type])).toEqual([
      ['claude', 'exact'],
      ['gpt4', 'prefix'],
    ]);
    expect(rules.find((r) => r.label === 'gpt4')?.values).toEqual(['gpt4-a', 'gpt4-b']);
  });
});

describe('matchRule', () => {
  it('trims the value before comparing', () => {
    expect(matchRule('  gpt4-a  ', { label: 'x', type: 'exact', values: ['gpt4-a'] })).toBe(true);
  });

  it('is case-insensitive unless the rule asks otherwise', () => {
    const prefix = { label: 'x', type: 'prefix' as const, pattern: 'GPT4-' };
    expect(matchRule('gpt4-a', prefix)).toBe(true);
    expect(matchRule('gpt4-a', { ...prefix, caseSensitive: true })).toBe(false);
  });

  it('treats a pipe in a contains pattern as several keywords', () => {
    const rule = { label: 'x', type: 'contains' as const, pattern: 'turbo | mini' };
    expect(matchRule('gpt4-mini', rule)).toBe(true);
    expect(matchRule('gpt4-large', rule)).toBe(false);
  });

  it('matches the string "0" but not an empty value', () => {
    const rule = { label: 'x', type: 'exact' as const, values: ['0'] };
    expect(matchRule('0', rule)).toBe(true);
    expect(matchRule('', rule)).toBe(false);
  });
});

describe('isValidRule', () => {
  it('requires a label, and a pattern for pattern-based types', () => {
    expect(isValidRule({ label: '', type: 'prefix', pattern: 'a' })).toBe(false);
    expect(isValidRule({ label: 'a', type: 'prefix', pattern: '' })).toBe(false);
    expect(isValidRule({ label: 'a', type: 'prefix', pattern: 'a' })).toBe(true);
  });
});
