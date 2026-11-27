'use client';

import { AssigneeCell } from '@/components/TableViewV2/cells/AssigneeCell';
import { AttachmentCell } from '@/components/TableViewV2/cells/AttachmentCell';
import { ButtonCell } from '@/components/TableViewV2/cells/ButtonCell';
import { MediaCell } from '@/components/TableViewV2/cells/MediaCell';
import { MultiSelectCell } from '@/components/TableViewV2/cells/MultiSelectCell';
import { NumberCell } from '@/components/TableViewV2/cells/NumberCell';
import { SelectCell } from '@/components/TableViewV2/cells/SelectCell';
import { TextCell } from '@/components/TableViewV2/cells/TextCell';
import { UrlCell } from '@/components/TableViewV2/cells/UrlCell';
import { AssigneeEditor } from '@/components/TableViewV2/editors/AssigneeEditor';
import { NumberEditor } from '@/components/TableViewV2/editors/NumberEditor';
import { SelectEditor } from '@/components/TableViewV2/editors/SelectEditor';
import { TagsEditor } from '@/components/TableViewV2/editors/TagsEditor';
import { TextEditor } from '@/components/TableViewV2/editors/TextEditor';
import { withCellLock } from '@/components/TableViewV2/editors/withCellLock';
import type { FieldType } from '@/types';
/**
 * TableViewV2 cell renderer & editor registry keyed by canonical FieldType.
 * Kept separate from the pure domain index so server routes never pull React/UI code.
 */
import type { ComponentType } from 'react';
import { normalizeFieldType } from './normalize';

const LockedTextEditor = withCellLock(TextEditor);
const LockedSelectEditor = withCellLock(SelectEditor);
const LockedTagsEditor = withCellLock(TagsEditor);
const LockedNumberEditor = withCellLock(NumberEditor);
const LockedAssigneeEditor = withCellLock(AssigneeEditor);

export interface TableFieldBinding {
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous cell/editor prop shapes across field types
  Cell: ComponentType<any>;
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous editor prop shapes across field types
  Editor?: ComponentType<any>;
}

export const TABLE_FIELD_REGISTRY: Record<FieldType, TableFieldBinding> = {
  text: { Cell: TextCell, Editor: LockedTextEditor },
  url: { Cell: UrlCell, Editor: LockedTextEditor },
  image: { Cell: MediaCell, Editor: LockedTextEditor },
  images: { Cell: TextCell, Editor: LockedTextEditor },
  video: { Cell: MediaCell, Editor: LockedTextEditor },
  audio: { Cell: TextCell, Editor: LockedTextEditor },
  iframe: { Cell: MediaCell },
  html: { Cell: TextCell, Editor: LockedTextEditor },
  markdown: { Cell: TextCell, Editor: LockedTextEditor },
  json: { Cell: TextCell, Editor: LockedTextEditor },
  'single-select': { Cell: SelectCell, Editor: LockedSelectEditor },
  'multi-select': { Cell: MultiSelectCell, Editor: LockedTagsEditor },
  number: { Cell: NumberCell, Editor: LockedNumberEditor },
  attachment: { Cell: AttachmentCell },
  assignee: { Cell: AssigneeCell, Editor: LockedAssigneeEditor },
  button: { Cell: ButtonCell },
};

export function getTableFieldBinding(type: string | undefined | null): TableFieldBinding {
  return TABLE_FIELD_REGISTRY[normalizeFieldType(type)];
}
