/**
 * The permission matrix (DC_P2_02 D1, approved 2026-09-24). The operations core enforces
 * it on every write; client selectors read the same table, so the two cannot disagree.
 * A system administrator counts as an owner.
 */

export type ProjectRole = 'owner' | 'editor' | 'viewer';

export type ProjectAction =
  | 'project.read'
  | 'cell.write'
  | 'row.insert'
  | 'row.delete'
  | 'import.append'
  | 'field.add'
  | 'field.update'
  | 'field.delete'
  | 'field.reorder'
  | 'import.replace'
  | 'history.restore'
  | 'project.update'
  | 'view.update'
  | 'project.status'
  | 'member.manage';

const RANK: Record<ProjectRole, number> = { viewer: 0, editor: 1, owner: 2 };

/** The least role that may perform each action. */
export const MINIMUM_ROLE: Record<ProjectAction, ProjectRole> = {
  'project.read': 'viewer',
  'cell.write': 'editor',
  'row.insert': 'editor',
  'row.delete': 'editor',
  'import.append': 'editor',
  'field.add': 'owner',
  'field.update': 'editor',
  'field.delete': 'owner',
  'field.reorder': 'owner',
  'import.replace': 'owner',
  'history.restore': 'owner',
  // Not named in D1; these keep the rules the routes already had
  'project.update': 'editor',
  'view.update': 'editor',
  'project.status': 'owner',
  'member.manage': 'owner',
};

export function roleAllows(role: ProjectRole | null | undefined, action: ProjectAction): boolean {
  return role != null && RANK[role] >= RANK[MINIMUM_ROLE[action]];
}

/** Normalizes a stored membership role (and the legacy 'admin') to a project role. */
export function toProjectRole(role: string | null | undefined): ProjectRole | null {
  if (role === 'owner' || role === 'admin') return 'owner';
  if (role === 'editor') return 'editor';
  if (role === 'viewer') return 'viewer';
  return null;
}

export interface PersistentLockRef {
  lockType: string;
  targetId: string;
  createdBy: string;
}

export function lockCovers(lock: PersistentLockRef, rowId: string, fieldId: string): boolean {
  switch (lock.lockType) {
    case 'row':
      return lock.targetId === rowId;
    case 'column':
      return lock.targetId === fieldId;
    case 'cell':
      return lock.targetId === `${rowId}:${fieldId}`;
    default:
      return false;
  }
}

/**
 * Whether persistent locks keep the user from writing the cell: some lock covers it and
 * none of the covering locks is the user's own (the rule the Build view has always used).
 */
export function cellLockedFor(locks: PersistentLockRef[], rowId: string, fieldId: string, userId: string): boolean {
  const covering = locks.filter((lock) => lockCovers(lock, rowId, fieldId));
  return covering.length > 0 && !covering.some((lock) => lock.createdBy === userId);
}
