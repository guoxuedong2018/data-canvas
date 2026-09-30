import { randomUUID } from 'node:crypto';

/**
 * Who performs an operation and on what. Every write in the core runs with one of these,
 * so the actor and the source travel with the change (04 stores them as change sets).
 */
export type ActorKind = 'user' | 'apiKey';

/** Where a write comes from: the app, API v1, AI and Python field execution, or workflows. */
export type OperationSource = 'ui' | 'api-v1' | 'execute' | 'workflow';

export interface Actor {
  kind: ActorKind;
  /** The user; for an API key, the user who owns the key. */
  id: string;
}

export interface OperationContext {
  actor: Actor;
  projectId: string;
  /** Identifies one logical operation; events carry it so a client can drop its own echo. */
  opId: string;
  source: OperationSource;
}

const OP_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** A client may name its operation (header `x-op-id`); anything malformed gets a fresh id. */
export function operationId(requested?: string | null): string {
  return requested && OP_ID.test(requested) ? requested : randomUUID();
}

export function userContext(
  userId: string,
  projectId: string,
  opts: { opId?: string | null; source?: OperationSource } = {},
): OperationContext {
  return {
    actor: { kind: 'user', id: userId },
    projectId,
    opId: operationId(opts.opId),
    source: opts.source ?? 'ui',
  };
}

/** An API v1 call: the actor is the user who owns the key. */
export function apiKeyContext(
  userId: string,
  projectId: string,
  opts: { opId?: string | null } = {},
): OperationContext {
  return { actor: { kind: 'apiKey', id: userId }, projectId, opId: operationId(opts.opId), source: 'api-v1' };
}
