/**
 * API v1 services write through the operations core (DC_P2_02); this turns the core's
 * errors into v1 error codes, so v1 requests and responses stay as published.
 */
import { OperationError } from '@/lib/operations';
import { OpenApiError } from '../errors';

function toOpenApiError(error: OperationError): OpenApiError {
  const details = error.details;
  switch (error.code) {
    case 'unauthorized':
      return new OpenApiError({ code: 'UNAUTHORIZED' });
    case 'forbidden':
    case 'foreign_reference':
      return new OpenApiError({ code: 'FORBIDDEN', details });
    case 'not_found':
      if (details?.email) {
        return new OpenApiError({
          code: 'USER_NOT_FOUND',
          details: { email: details.email, hint: '该邮箱尚未注册，请该用户先注册账号' },
        });
      }
      return new OpenApiError({ code: 'NOT_FOUND', message: error.message });
    case 'invalid':
      return new OpenApiError({ code: 'INVALID_PARAMS', message: error.message, details });
    case 'locked':
    case 'version_conflict':
      return new OpenApiError({ code: 'CONFLICT', message: error.message, details });
  }
}

/** Runs a core operation and reports its errors with v1 codes. */
export async function viaCore<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw error instanceof OperationError ? toOpenApiError(error) : error;
  }
}
