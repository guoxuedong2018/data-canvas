import { describe, expect, it } from 'vitest';
import {
  annotationMatchesPrefix,
  extractPrefixFromModelField,
  getAllCategories,
  getCategoryDisplayName,
} from './utils';

describe('extractPrefixFromModelField', () => {
  it('takes the part before the first underscore when it is long enough', () => {
    expect(extractPrefixFromModelField('True_Response')).toBe('True');
    expect(extractPrefixFromModelField('GPT4_Answer')).toBe('GPT4');
  });

  it('falls back to the first four characters', () => {
    expect(extractPrefixFromModelField('Model')).toBe('Mode');
    expect(extractPrefixFromModelField('ab')).toBe('ab');
    // a one-character head is too short to count as a prefix
    expect(extractPrefixFromModelField('a_Response')).toBe('a_Re');
  });
});

describe('annotationMatchesPrefix', () => {
  it('matches on the prefix or on the first underscore segment, ignoring case', () => {
    expect(annotationMatchesPrefix('True_Score', 'True')).toBe(true);
    expect(annotationMatchesPrefix('true_score', 'True')).toBe(true);
    expect(annotationMatchesPrefix('GPT4_Rating', 'True')).toBe(false);
  });
});

describe('field categories', () => {
  it('names every category it lists', () => {
    const categories = getAllCategories();
    expect(categories.length).toBeGreaterThan(0);
    for (const category of categories) {
      expect(getCategoryDisplayName(category)).toBeTruthy();
    }
  });
});
