/**
 * Seed data for the gates (DC_P2_01_QUALITY_GATES, F1/T5).
 *
 *   DATABASE_URL=postgresql://…/data_canvas_e2e npx tsx prisma/seed.ts
 *
 * Writes a deterministic fixture set: three accounts, a small demo project that
 * exercises the field types the smoke flows touch, and a 300x60 project that the
 * performance run measures with the same shape 00 used.
 *
 * It refuses to run against the development database. Every run truncates first, so
 * the flows never inherit state from the previous one.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const DEV_DATABASE = 'data_canvas';
const PERF_SEED = 20260915; // the dataset seed 00 measured with
const PERF_ROWS = 300;
const PERF_FIELDS = { text: 40, number: 12, url: 4, markdown: 4 };

export const ACCOUNTS = {
  ownerA: { id: 'seed-user-a', email: 'gates-a@test.local', name: 'Gates A', password: 'gates-pw-a' },
  editorB: { id: 'seed-user-b', email: 'gates-b@test.local', name: 'Gates B', password: 'gates-pw-b' },
  viewerC: { id: 'seed-user-c', email: 'gates-c@test.local', name: 'Gates C', password: 'gates-pw-c' },
} as const;

export const DEMO_PROJECT_ID = 'seed-project-demo';
export const PERF_PROJECT_ID = 'seed-project-perf';

function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, '').split('?')[0];
}

/** Deterministic generator so two runs produce byte-identical rows. */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required.');
  const name = databaseName(url);
  if (name === DEV_DATABASE) {
    throw new Error(`Refusing to seed the development database "${DEV_DATABASE}". Point DATABASE_URL at data_canvas_e2e.`);
  }

  const prisma = new PrismaClient();
  try {
    // Cascades from Project and User clear fields, rows, cells, members and history.
    await prisma.project.deleteMany({});
    await prisma.user.deleteMany({});

    const users = await Promise.all(
      Object.values(ACCOUNTS).map(async (account) =>
        prisma.user.create({
          data: {
            id: account.id,
            email: account.email,
            name: account.name,
            password: await bcrypt.hash(account.password, 10),
            avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${account.id}`,
          },
        })),
    );
    const [ownerA, editorB, viewerC] = users;

    // --- demo project: one field of each type the smoke flows touch ----------
    const demo = await prisma.project.create({
      data: {
        id: DEMO_PROJECT_ID,
        name: '门禁演示项目',
        isCollaborative: true,
        ownerId: ownerA.id,
        members: {
          create: [
            { userId: ownerA.id, role: 'owner' },
            { userId: editorB.id, role: 'editor' },
            { userId: viewerC.id, role: 'viewer' },
          ],
        },
        fields: {
          create: [
            { id: 'seed-field-name', name: '名称', type: 'text', componentType: 'input', order: 0 },
            { id: 'seed-field-amount', name: '金额', type: 'number', componentType: 'input', order: 1 },
            { id: 'seed-field-status', name: '状态', type: 'select', componentType: 'select', order: 2,
              config: { options: ['待审', '已审'] } },
            { id: 'seed-field-note', name: '说明', type: 'markdown', componentType: 'markdown', order: 3 },
            { id: 'seed-field-image', name: '图片', type: 'image', componentType: 'image', order: 4 },
          ],
        },
      },
      include: { fields: true },
    });

    const demoRows = ['甲', '乙', '丙'];
    for (const [index, label] of demoRows.entries()) {
      const row = await prisma.row.create({ data: { id: `seed-row-${index + 1}`, projectId: demo.id, order: index } });
      const values: Record<string, string> = {
        'seed-field-name': `样例 ${label}`,
        'seed-field-amount': String(100 + index * 10),
        'seed-field-status': index % 2 === 0 ? '待审' : '已审',
        'seed-field-note': `**${label}** 的说明`,
        'seed-field-image': '',
      };
      await prisma.cellData.createMany({
        data: demo.fields.map((field) => ({ rowId: row.id, fieldId: field.id, value: values[field.id] ?? '' })),
      });
    }

    // --- performance project: the 300x60 shape 00 measured -------------------
    const perfFields: { id: string; name: string; type: string; componentType: string; order: number }[] = [];
    let order = 0;
    const push = (type: string, componentType: string, count: number, prefix: string) => {
      for (let i = 1; i <= count; i++) {
        perfFields.push({
          id: `seed-perf-field-${order}`, name: `${prefix}${String(i).padStart(2, '0')}`,
          type, componentType, order: order++,
        });
      }
    };
    push('text', 'input', PERF_FIELDS.text, 'F');
    push('number', 'input', PERF_FIELDS.number, 'N');
    push('url', 'input', PERF_FIELDS.url, 'U');
    push('markdown', 'markdown', PERF_FIELDS.markdown, 'M');

    await prisma.project.create({
      data: {
        id: PERF_PROJECT_ID,
        name: `phase2-baseline-${PERF_ROWS}x${perfFields.length}`,
        isCollaborative: false,
        ownerId: ownerA.id,
        members: { create: [{ userId: ownerA.id, role: 'owner' }] },
        fields: { create: perfFields },
      },
    });

    const random = makeRandom(PERF_SEED);
    for (let r = 0; r < PERF_ROWS; r++) {
      const row = await prisma.row.create({ data: { projectId: PERF_PROJECT_ID, order: r } });
      await prisma.cellData.createMany({
        data: perfFields.map((field) => {
          const n = Math.floor(random() * 100000);
          const value =
            field.type === 'number' ? String(n) :
            field.type === 'url' ? `https://example.com/${n}` :
            field.type === 'markdown' ? `**${field.name}** ${n}` :
            `${field.name}-${n}`;
          return { rowId: row.id, fieldId: field.id, value };
        }),
      });
    }

    const rowCount = await prisma.row.count();
    console.log(`[seed] database ${name}: ${users.length} users, 2 projects, ${rowCount} rows`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('[seed]', error instanceof Error ? error.message : error);
  process.exit(1);
});
