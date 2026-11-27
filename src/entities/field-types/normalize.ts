import type { FieldType } from '@/types';

/** 16 canonical field types supported across Build, Review, Visualize, OpenAPI, and Agent tools. */
export const CANONICAL_FIELD_TYPES = [
  'text',
  'url',
  'image',
  'images',
  'video',
  'audio',
  'iframe',
  'html',
  'markdown',
  'json',
  'single-select',
  'multi-select',
  'number',
  'attachment',
  'assignee',
  'button',
] as const satisfies readonly FieldType[];

const CANONICAL_SET = new Set<string>(CANONICAL_FIELD_TYPES);

/** Legacy / OpenAPI compatibility aliases. Aliases never enter the registry directly. */
const FIELD_TYPE_ALIASES: Record<string, FieldType> = {
  select: 'single-select',
  multi_select: 'multi-select',
  multiselect: 'multi-select',
  file: 'attachment',
};

export function isCanonicalFieldType(value: string): value is FieldType {
  return CANONICAL_SET.has(value);
}

/** Normalizes aliases and unknown/empty inputs into a canonical FieldType. */
export function normalizeFieldType(input: string | undefined | null): FieldType {
  if (!input) return 'text';
  const trimmed = input.trim();
  if (isCanonicalFieldType(trimmed)) return trimmed;
  return FIELD_TYPE_ALIASES[trimmed] ?? 'text';
}
