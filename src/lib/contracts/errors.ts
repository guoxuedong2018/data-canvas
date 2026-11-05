import type { z } from 'zod';

/**
 * A response that does not match its shared contract. The client raises it instead of
 * passing an unexpected shape on; feature error boundaries show it with a retry.
 */
export class ContractError extends Error {
  constructor(
    readonly schema: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(
      `Response does not match contract ${schema}: ${issues.map((i) => `${i.path.join('.') || '(root)'} ${i.message}`).join('; ')}`,
    );
    this.name = 'ContractError';
  }
}

/** Error body every internal route returns; `code` is stable, `message` is for people. */
export interface ErrorBody {
  error: string;
  code?: string;
  issues?: Array<{ path: string; message: string }>;
}
