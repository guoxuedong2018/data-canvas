import { getAuthenticatedUserId } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { ZodError, type z } from 'zod';
import { type OperationContext, type OperationSource, userContext } from './context';
import { OperationError, invalid, unauthorized } from './errors';

/**
 * What an internal route does around a core call: authenticate, parse the input against
 * its contract, build the operation context, and map core errors to HTTP answers.
 */

export function requireUser(request: Request): string {
  const userId = getAuthenticatedUserId(request);
  if (!userId) throw unauthorized();
  return userId;
}

export function requestContext(request: Request, projectId: string, source: OperationSource = 'ui'): OperationContext {
  return userContext(requireUser(request), projectId, { opId: request.headers.get('x-op-id'), source });
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw invalid('Request body is not valid JSON');
  }
  return schema.parse(body);
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof OperationError) {
    return NextResponse.json({ error: error.message, code: error.code, ...error.details }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'Invalid request',
        code: 'invalid',
        issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
      { status: 400 },
    );
  }
  console.error('[operations] unexpected error', error);
  return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal error' }, { status: 500 });
}
