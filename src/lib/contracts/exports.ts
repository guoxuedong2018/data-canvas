import { z } from 'zod';

/** The Build view exports the rows it shows (after its filters), in project order. */
export const ExportRequest = z.object({
  rowIds: z.array(z.string().min(1)).max(200_000).optional(),
});
export type ExportRequest = z.infer<typeof ExportRequest>;
