import {
  BASE_AGGREGATIONS,
  TEXT_FILTER_OPERATORS,
  VALID,
  compareText,
  extractUrlFromLinkValue,
  toStringValue,
} from './shared';
import type { FieldTypeSpec } from './types';

export interface UrlValue {
  url: string;
  text?: string;
}

export const urlFieldType: FieldTypeSpec<UrlValue> = {
  type: 'url',
  label: 'URL',
  category: 'display',
  defaultComponentType: 'input',
  canvasSize: { w: 4, h: 2 },
  isEditableInCanvas: true,
  isEditableInTable: true,
  needsCellUpdateCallback: false,
  hasOptions: false,
  filterInputType: 'input',
  aggregations: BASE_AGGREGATIONS,
  filterOperators: TEXT_FILTER_OPERATORS,
  parse(raw) {
    const str = toStringValue(raw).trim();
    if (!str) return { url: '' };
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        const parsed = JSON.parse(str) as { url?: unknown; text?: unknown };
        if (typeof parsed.url === 'string') {
          return { url: parsed.url, ...(typeof parsed.text === 'string' ? { text: parsed.text } : {}) };
        }
      } catch {
        // Treat as raw URL text
      }
    }
    return { url: str };
  },
  serialize: toStringValue,
  format: extractUrlFromLinkValue,
  validate(value) {
    const url = extractUrlFromLinkValue(value).trim();
    if (!url) return VALID;
    if (/^(https?:\/\/|\/)/i.test(url)) return VALID;
    return { valid: false, message: 'URL 需以 http://、https:// 或 / 开头' };
  },
  compare: (a, b) => compareText(extractUrlFromLinkValue(a), extractUrlFromLinkValue(b)),
  exportValue: toStringValue,
  migrateValue(value, toType) {
    if (toType === 'url') return value;
    if (typeof value === 'string' && value.startsWith('{')) {
      return extractUrlFromLinkValue(value);
    }
    return value;
  },
};
