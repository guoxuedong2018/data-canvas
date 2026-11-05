/**
 * Errors the operations core raises. Each carries the HTTP status an internal route
 * answers with and a stable code; `details` is returned to the caller as is.
 */
export type OperationErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'foreign_reference'
  | 'locked'
  | 'version_conflict';

const STATUS: Record<OperationErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  foreign_reference: 403,
  locked: 423,
  version_conflict: 409,
};

export class OperationError extends Error {
  readonly status: number;

  constructor(
    readonly code: OperationErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'OperationError';
    this.status = STATUS[code];
  }
}

export const unauthorized = () => new OperationError('unauthorized', 'Unauthorized');
export const forbidden = (message = 'Access denied') => new OperationError('forbidden', message);
export const notFound = (message = 'Not found') => new OperationError('not_found', message);
export const invalid = (message: string, details?: Record<string, unknown>) =>
  new OperationError('invalid', message, details);
export const foreignReference = (ids: string[]) =>
  new OperationError('foreign_reference', 'A referenced row or field belongs to another project', { ids });
