import { broadcastViaWS } from '@/lib/serverEvents';
import type { OperationContext } from './context';

/**
 * Publishes a project event after the write has committed, stamped with the actor and
 * the operation id. Existing event names and payload fields stay as they were; 02 only
 * adds `actorId`, `opId` and versions. A failed publish is logged and never undoes the
 * write (compensation belongs to 03).
 */
export function publish(ctx: OperationContext, type: string, payload: Record<string, unknown> = {}): void {
  try {
    broadcastViaWS(ctx.projectId, type, { ...payload, actorId: ctx.actor.id, opId: ctx.opId });
  } catch (error) {
    console.error(`[operations] publishing ${type} failed`, error);
  }
}
