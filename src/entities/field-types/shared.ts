import type { AggregationType, FilterOperator } from '@/types/visualize';
import type { FieldValidationResult } from './types';

export const BASE_AGGREGATIONS: readonly AggregationType[] = ['count', 'distinct'];
export const NUMERIC_AGGREGATIONS: readonly AggregationType[] = ['count', 'distinct', 'sum', 'avg', 'min', 'max'];

export const TEXT_FILTER_OPERATORS: readonly FilterOperator[] = [
  'eq',
  'ne',
  'contains',
  'not_contains',
  'is_empty',
  'is_not_empty',
];

export const NUMBER_FILTER_OPERATORS: readonly FilterOperator[] = [
  'eq',
  'ne',
  'gt',
  'lt',
  'gte',
  'lte',
  'is_empty',
  'is_not_empty',
];

export const SELECT_FILTER_OPERATORS: readonly FilterOperator[] = [
  'eq',
  'ne',
  'contains',
  'not_contains',
  'is_empty',
  'is_not_empty',
];

export const MULTI_SELECT_FILTER_OPERATORS: readonly FilterOperator[] = [
  'contains',
  'not_contains',
  'array_count_eq',
  'array_count_gt',
  'array_count_lt',
  'array_count_gte',
  'array_count_lte',
  'is_empty',
  'is_not_empty',
];

export const EMPTY_ONLY_FILTER_OPERATORS: readonly FilterOperator[] = ['is_empty', 'is_not_empty'];

export const VALID: FieldValidationResult = { valid: true };

export function toStringValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function compareText(a: unknown, b: unknown): number {
  return toStringValue(a).localeCompare(toStringValue(b), 'zh-CN');
}

export function parseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => toStringValue(item).trim()).filter(Boolean);
  }
  const str = toStringValue(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => toStringValue(item).trim()).filter(Boolean);
      }
    } catch {
      // Fall through to comma splitting
    }
  }
  return str
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Extracts raw URL string from URL cells stored either as plain URLs or `{"text":"...","url":"..."}`.
 */
export function extractUrlFromLinkValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const strValue = toStringValue(value);
  if (!strValue) return '';
  if (strValue.startsWith('{') && strValue.endsWith('}')) {
    try {
      const parsed = JSON.parse(strValue) as { url?: unknown; text?: unknown };
      if (typeof parsed.url === 'string') return parsed.url;
      if (typeof parsed.text === 'string') return parsed.text;
    } catch {
      // Preserve original string if not valid JSON
    }
  }
  return strValue;
}
