#!/usr/bin/env node
/**
 * One-time, idempotent helper to migrate legacy plaintext passwords in "User"."password"
 * to bcrypt (cost 12). Defaults to dry-run (report only); pass --apply to write.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." node scripts/rehash-plaintext-passwords.mjs
 *   DATABASE_URL="postgresql://..." node scripts/rehash-plaintext-passwords.mjs --apply
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 12;
const apply = process.argv.includes('--apply');
const databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  console.error('Error: DATABASE_URL must be explicitly provided in the environment.');
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(databaseUrl);
} catch {
  console.error('Error: DATABASE_URL is not a valid URL.');
  process.exit(1);
}

console.log(
  `[rehash] Target database: host=${parsed.hostname}:${parsed.port || '5432'} db=${parsed.pathname.replace(/^\//, '')} mode=${apply ? 'APPLY' : 'DRY-RUN'}`,
);

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

try {
  const users = await prisma.user.findMany({
    where: { NOT: { password: { startsWith: '$2' } } },
    select: { id: true, email: true, isAdmin: true, password: true },
    orderBy: { createdAt: 'asc' },
  });

  if (users.length === 0) {
    console.log('[rehash] No plaintext passwords found. Nothing to do.');
    process.exit(0);
  }

  console.log(`[rehash] Found ${users.length} account(s) with non-bcrypt passwords:`);
  for (const user of users) {
    const seedWarn = user.id.startsWith('test-user-') ? ' [SEED ACCOUNT - PUBLIC PASSWORD, REVIEW/REMOVE IN PROD]' : '';
    console.log(`  - id=${user.id} email=${user.email} isAdmin=${user.isAdmin}${seedWarn}`);
  }

  if (!apply) {
    console.log('[rehash] Dry-run complete. Re-run with --apply to rehash these accounts.');
    process.exit(0);
  }

  let updated = 0;
  let skipped = 0;
  for (const user of users) {
    const hashed = await bcrypt.hash(user.password, BCRYPT_ROUNDS);
    // CAS guard: skip if user changed password concurrently during script execution.
    const res = await prisma.user.updateMany({
      where: { id: user.id, password: user.password },
      data: { password: hashed },
    });
    if (res.count === 1) updated++;
    else skipped++;
  }

  console.log(`[rehash] Completed: updated=${updated}, skipped=${skipped}`);
} finally {
  await prisma.$disconnect();
}
