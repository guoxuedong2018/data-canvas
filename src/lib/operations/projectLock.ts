import type { Prisma } from '@prisma/client';

/**
 * Operations that change row or field order first update the project row, which holds
 * its lock until commit: they run one at a time per project, and the same update moves
 * `updatedAt`, which the rows ETag is built from.
 */
export async function lockProject(tx: Prisma.TransactionClient, projectId: string): Promise<void> {
  await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() }, select: { id: true } });
}
