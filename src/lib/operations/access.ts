import { authorize } from './authorize';
import type { OperationContext } from './context';
import { OperationError } from './errors';

/**
 * Read access for the hot read path (the rows download), remembered for 10 seconds per
 * user and project. Member changes in the core forget it at once in this process; other
 * processes see them within the 10 seconds.
 */

const TTL_MS = 10_000;
const remembered = new Map<string, { allowed: boolean; expireAt: number }>();

function remember(key: string, allowed: boolean): void {
  if (remembered.size > 5000) {
    const now = Date.now();
    for (const [k, v] of remembered) if (v.expireAt < now) remembered.delete(k);
    if (remembered.size > 4000) remembered.clear();
  }
  remembered.set(key, { allowed, expireAt: Date.now() + TTL_MS });
}

export async function authorizeRead(ctx: OperationContext): Promise<void> {
  const key = `${ctx.projectId}:${ctx.actor.id}`;
  const hit = remembered.get(key);
  if (hit && hit.expireAt > Date.now()) {
    if (hit.allowed) return;
    throw new OperationError('forbidden', 'Access denied');
  }
  try {
    await authorize(ctx, 'project.read');
    remember(key, true);
  } catch (error) {
    if (error instanceof OperationError && error.code === 'forbidden') remember(key, false);
    throw error;
  }
}

/** Forgets remembered access for one member of the project, or for all of them. */
export function invalidateAccess(projectId: string, userId?: string): void {
  if (userId) {
    remembered.delete(`${projectId}:${userId}`);
    return;
  }
  for (const key of remembered.keys()) if (key.startsWith(`${projectId}:`)) remembered.delete(key);
}
