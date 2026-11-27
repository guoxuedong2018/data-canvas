import { describe, expect, it } from 'vitest';
import { CANVAS_WIDGET_REGISTRY } from './canvas';
import {
  ALL_FIELD_TYPE_SPECS,
  CANONICAL_FIELD_TYPES,
  FIELD_TYPE_REGISTRY,
  formatCellForExport,
  getDefaultComponentType,
  getFieldTypeSpec,
  getFieldTypesByCategory,
  getRecommendedCanvasSize,
  isCanonicalFieldType,
  migrateFieldValue,
  normalizeFieldType,
  serializeFieldValue,
} from './index';
import { TABLE_FIELD_REGISTRY } from './table';

describe('field-types canonical registry (02 Stage B / T3)', () => {
  it('registers exactly the 16 canonical field types with complete domain, table, and canvas bindings', () => {
    expect(CANONICAL_FIELD_TYPES).toHaveLength(16);
    expect(Object.keys(FIELD_TYPE_REGISTRY)).toHaveLength(16);
    expect(Object.keys(TABLE_FIELD_REGISTRY)).toHaveLength(16);
    expect(Object.keys(CANVAS_WIDGET_REGISTRY)).toHaveLength(16);
    expect(ALL_FIELD_TYPE_SPECS).toHaveLength(16);

    for (const type of CANONICAL_FIELD_TYPES) {
      const spec = FIELD_TYPE_REGISTRY[type];
      expect(spec.type).toBe(type);
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.aggregations.length).toBeGreaterThan(0);
      expect(spec.filterOperators.length).toBeGreaterThan(0);
      expect(spec.canvasSize.w).toBeGreaterThan(0);
      expect(spec.canvasSize.h).toBeGreaterThan(0);
      expect(TABLE_FIELD_REGISTRY[type].Cell).toBeDefined();
      expect(typeof CANVAS_WIDGET_REGISTRY[type]).toBe('function');
    }
  });

  it('normalizes legacy/OpenAPI aliases without adding aliases into the registry', () => {
    expect(normalizeFieldType('select')).toBe('single-select');
    expect(normalizeFieldType('multi_select')).toBe('multi-select');
    expect(normalizeFieldType('multiselect')).toBe('multi-select');
    expect(normalizeFieldType('file')).toBe('attachment');
    expect(normalizeFieldType(undefined)).toBe('text');
    expect(normalizeFieldType('unknown-type')).toBe('text');
    expect(isCanonicalFieldType('select')).toBe(false);
    expect(isCanonicalFieldType('single-select')).toBe(true);
  });

  it('partitions types cleanly across display, input, and action categories', () => {
    expect(getFieldTypesByCategory('display')).toHaveLength(8);
    expect(getFieldTypesByCategory('input')).toHaveLength(7);
    expect(getFieldTypesByCategory('action')).toHaveLength(1);
  });

  it.each(CANONICAL_FIELD_TYPES)('exercises every domain capability for %s without throwing', (type) => {
    const spec = getFieldTypeSpec(type);
    expect(() => spec.parse('')).not.toThrow();
    expect(() => spec.parse(null)).not.toThrow();
    expect(spec.serialize(null)).toBe('');
    expect(spec.serialize(undefined)).toBe('');
    expect(typeof spec.format('')).toBe('string');
    expect(spec.validate('')).toEqual({ valid: true });
    expect(typeof spec.compare('a', 'b')).toBe('number');
    expect(typeof spec.exportValue('sample')).toBe('string');
    expect(spec.migrateValue('sample', type)).toBe('sample');
  });

  it('handles number parsing, validation, comparison, and numeric aggregations', () => {
    const spec = getFieldTypeSpec('number');
    expect(spec.parse('42.5')).toBe(42.5);
    expect(spec.parse('not-a-number')).toBeNull();
    expect(spec.validate('12.3')).toEqual({ valid: true });
    expect(spec.validate('abc').valid).toBe(false);
    expect(spec.compare('2', '10')).toBeLessThan(0);
    expect(spec.aggregations).toContain('sum');
    expect(spec.aggregations).toContain('avg');
    expect(spec.filterOperators).toContain('gte');
  });

  it('handles url parsing, validation, and migration to text', () => {
    const spec = getFieldTypeSpec('url');
    const jsonLink = JSON.stringify({ text: 'Example', url: 'https://example.com' });
    expect(spec.parse(jsonLink)).toEqual({ text: 'Example', url: 'https://example.com' });
    expect(spec.format(jsonLink)).toBe('https://example.com');
    expect(spec.validate('https://example.com')).toEqual({ valid: true });
    expect(spec.validate('javascript:alert(1)').valid).toBe(false);
    expect(migrateFieldValue('url', 'text', jsonLink)).toBe('https://example.com');
  });

  it('handles single-select and multi-select parsing, serialization, validation, and migration', () => {
    const single = getFieldTypeSpec('single-select');
    const multi = getFieldTypeSpec('multi-select');

    expect(single.validate('A', { options: ['A', 'B'] })).toEqual({ valid: true });
    expect(single.validate('C', { options: ['A', 'B'] }).valid).toBe(false);
    expect(migrateFieldValue('single-select', 'multi-select', 'A')).toBe('["A"]');

    expect(multi.parse('["A","B"]')).toEqual(['A', 'B']);
    expect(multi.parse('A, B')).toEqual(['A', 'B']);
    expect(serializeFieldValue('multi-select', ['A', 'B'])).toBe('["A","B"]');
    expect(multi.validate(['A', 'C'], { options: ['A', 'B'] }).valid).toBe(false);
    expect(migrateFieldValue('multi-select', 'single-select', '["A","B"]')).toBe('A');
    expect(multi.filterOperators).toContain('array_count_gte');
  });

  it('handles json validation, assignee export mapping, default componentType, and canvas sizes', () => {
    const json = getFieldTypeSpec('json');
    expect(json.validate('{"ok":true}')).toEqual({ valid: true });
    expect(json.validate('{bad').valid).toBe(false);

    const members = new Map([['u1', 'Alice']]);
    expect(formatCellForExport('assignee', 'u1', { memberNames: members })).toBe('Alice');
    expect(formatCellForExport('assignee', 'unknown', { memberNames: members })).toBe('unknown');

    expect(getDefaultComponentType('number')).toBe('number-input');
    expect(getDefaultComponentType('select')).toBe('select');
    expect(getRecommendedCanvasSize({ type: 'text', componentType: 'input' })).toEqual({ w: 4, h: 2 });
    expect(getRecommendedCanvasSize({ type: 'markdown', componentType: 'markdown-editor' })).toEqual({ w: 6, h: 12 });
  });
});
