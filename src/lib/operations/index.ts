/**
 * The operations core (DC_P2_02): the only server-side writer of project data. Each
 * operation authorizes the actor, checks that every id belongs to the project, respects
 * persistent locks, writes in one transaction (cell versions increase by one per write)
 * and publishes an event stamped with the actor and operation id after it commits.
 * Server only; components must not import it (enforced by arch-boundaries).
 */
export { authorize, resolveRole } from './authorize';
export { readCellMetadata, writeCellMetadata, writeCells } from './cells';
export type { Actor, OperationContext, OperationSource } from './context';
export { operationId, userContext } from './context';
export { OperationError, forbidden, invalid, notFound, unauthorized } from './errors';
export { errorResponse, parseBody, requestContext, requireUser } from './http';
export { serializeCellValue } from './values';
