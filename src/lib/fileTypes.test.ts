import { describe, expect, it } from 'vitest';
import type { AttachmentItem } from './fileTypes';
import {
  canPreviewFile,
  detectFileCategory,
  formatFileSize,
  parseAttachmentValue,
  serializeAttachmentValue,
} from './fileTypes';

describe('detectFileCategory', () => {
  it('classifies by extension and ignores query and hash', () => {
    expect(detectFileCategory('photo.PNG')).toBe('image');
    expect(detectFileCategory('https://cdn.example.com/a/b.mp4?sig=x#t=3')).toBe('video');
    expect(detectFileCategory('report.pdf')).toBe('pdf');
  });

  it('falls back to unknown when there is no usable extension', () => {
    expect(detectFileCategory('README')).toBe('unknown');
  });
});

describe('canPreviewFile', () => {
  it('allows only the four previewable categories', () => {
    expect(canPreviewFile('a.png')).toBe(true);
    expect(canPreviewFile('a.mp3')).toBe(true);
    expect(canPreviewFile('a.pdf')).toBe(true);
    expect(canPreviewFile('a.zip')).toBe(false);
  });
});

describe('formatFileSize', () => {
  it('uses whole bytes and one decimal above 1 KB', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(999)).toBe('999 B');
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(1024 * 1024 * 2.5)).toBe('2.5 MB');
  });
});

describe('attachment values', () => {
  const item: AttachmentItem = {
    url: 'https://example.com/a.png',
    name: 'a.png',
    size: 1024,
    type: 'image/png',
    uploadedAt: '2026-09-01T00:00:00.000Z',
  };

  it('reads both a JSON array and a single JSON object', () => {
    expect(parseAttachmentValue(JSON.stringify([item]))).toEqual([item]);
    expect(parseAttachmentValue(JSON.stringify(item))).toEqual([item]);
  });

  it('returns an empty list for blank, malformed or shapeless values', () => {
    expect(parseAttachmentValue('')).toEqual([]);
    expect(parseAttachmentValue('not json')).toEqual([]);
    expect(parseAttachmentValue(JSON.stringify({ nope: 1 }))).toEqual([]);
  });

  it('writes a bare object for single-value fields and an array for multiple', () => {
    expect(serializeAttachmentValue([], true)).toBe('');
    expect(serializeAttachmentValue([item], false)).toBe(JSON.stringify(item));
    expect(serializeAttachmentValue([item], true)).toBe(JSON.stringify([item]));
  });

  it('round-trips through parse and serialize', () => {
    expect(parseAttachmentValue(serializeAttachmentValue([item], false))).toEqual([item]);
  });
});
