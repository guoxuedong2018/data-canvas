import { describe, expect, it } from 'vitest';
import { sanitizeHtml, sanitizeStrict, sanitizeUrl, stripHtml } from './sanitize';

describe('sanitizeUrl', () => {
  it('drops the protocols that can execute', () => {
    for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
      expect(sanitizeUrl(url)).toBe('');
    }
  });

  it('keeps allowed protocols, relative paths and anchors as they are', () => {
    for (const url of ['https://example.com', 'mailto:a@b.c', '/local/path', '#anchor']) {
      expect(sanitizeUrl(url)).toBe(url);
    }
  });

  it('assumes https for a bare host', () => {
    expect(sanitizeUrl('example.com/a')).toBe('https://example.com/a');
  });

  it('returns an empty string for empty input', () => {
    expect(sanitizeUrl(null)).toBe('');
    expect(sanitizeUrl('')).toBe('');
  });
});

describe('sanitizeHtml', () => {
  it('removes scripts and inline event handlers but keeps ordinary markup', () => {
    const cleaned = sanitizeHtml('<p>ok</p><script>alert(1)</script><img src=x onerror="alert(1)">');
    expect(cleaned).toContain('<p>ok</p>');
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('onerror');
  });

  it('keeps only text in strict mode', () => {
    expect(stripHtml('<b>bold</b> text')).toBe('bold text');
    expect(sanitizeStrict('<b>bold</b>')).not.toContain('<b>');
  });
});
