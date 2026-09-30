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

export const ACCOUNTS = {
  ownerA: { id: 'seed-user-a', email: 'gates-a@test.local', name: 'Gates A', password: 'gates-pw-a' },
  editorB: { id: 'seed-user-b', email: 'gates-b@test.local', name: 'Gates B', password: 'gates-pw-b' },
  viewerC: { id: 'seed-user-c', email: 'gates-c@test.local', name: 'Gates C', password: 'gates-pw-c' },
} as const;

export const DEMO_PROJECT_ID = 'seed-project-demo';
/** One project per end-to-end flow, so parallel workers never touch the same rows. */
export const FLOW_PROJECT_IDS = ['edit', 'import', 'review', 'viz', 'collab', 'defects'] as const;
export const PERF_PROJECT_ID = 'seed-project-perf';

function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, '').split('?')[0];
}

/**
 * A local SVG avatar keeps screenshots and accessible names independent of the
 * network: the seeded avatar used to point at api.dicebear.com.
 */
function avatarFor(name: string): string {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='#0891b2'/><text x='32' y='40' font-size='24' text-anchor='middle' fill='#fff' font-family='sans-serif'>${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_FIELDS = [
  { key: 'name', name: '名称', type: 'text', componentType: 'input' },
  { key: 'amount', name: '金额', type: 'number', componentType: 'input' },
  { key: 'status', name: '状态', type: 'select', componentType: 'select', config: { options: ['待审', '已审'] } },
  // markdown-editor is what the app gives a new Markdown field (AddFieldDialog, FieldConfigPanel)
  { key: 'note', name: '说明', type: 'markdown', componentType: 'markdown-editor' },
  { key: 'image', name: '图片', type: 'image', componentType: 'image' },
] as const;

const DEMO_ROWS = ['甲', '乙', '丙'].map((label, index) => ({
  name: `样例 ${label}`,
  amount: String(100 + index * 10),
  status: index % 2 === 0 ? '待审' : '已审',
  note: `**${label}** 的说明`,
  image: '',
}));

/** Creates a project with the demo fields and rows; owner A, editor B, viewer C. */
async function createDemoLikeProject(
  prisma: PrismaClient,
  id: string,
  name: string,
  owners: { a: string; b: string; c: string },
) {
  await prisma.project.create({
    data: {
      id,
      name,
      isCollaborative: true,
      ownerId: owners.a,
      members: {
        create: [
          { userId: owners.a, role: 'owner' },
          { userId: owners.b, role: 'editor' },
          { userId: owners.c, role: 'viewer' },
        ],
      },
      fields: {
        create: DEMO_FIELDS.map((field, order) => ({
          id: `${id}-field-${field.key}`,
          name: field.name,
          type: field.type,
          componentType: field.componentType,
          order,
          ...('config' in field ? { config: field.config } : {}),
        })),
      },
    },
  });
  for (const [index, values] of DEMO_ROWS.entries()) {
    const row = await prisma.row.create({ data: { id: `${id}-row-${index + 1}`, projectId: id, order: index } });
    await prisma.cellData.createMany({
      data: DEMO_FIELDS.map((field) => ({
        rowId: row.id,
        fieldId: `${id}-field-${field.key}`,
        value: values[field.key],
      })),
    });
  }
}

/** mulberry32, identical to 00's .doveloop/scripts/lib/stats.mjs prng. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required.');
  const name = databaseName(url);
  if (name === DEV_DATABASE) {
    throw new Error(
      `Refusing to seed the development database "${DEV_DATABASE}". Point DATABASE_URL at data_canvas_e2e.`,
    );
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
            avatar: avatarFor(account.name),
          },
        }),
      ),
    );
    const [ownerA, editorB, viewerC] = users;

    // --- demo project (visual baselines) and one project per flow -------------
    const owners = { a: ownerA.id, b: editorB.id, c: viewerC.id };
    await createDemoLikeProject(prisma, DEMO_PROJECT_ID, '门禁演示项目', owners);
    for (const flow of FLOW_PROJECT_IDS) {
      await createDemoLikeProject(prisma, `seed-project-${flow}`, `门禁-${flow}`, owners);
    }

    // --- performance project: 00's dataset, value for value ---------------------
    // Same field plan, value formats and PRNG sequence as 00's
    // .doveloop/scripts/collect-engineering-baseline.mjs (datasetCsv), so the numbers
    // the performance gate measures stay comparable with 00's baseline.
    const perfFields = [
      ...Array.from({ length: 40 }, (_, i) => ({ type: 'text', componentType: 'input', index: i + 1 })),
      ...Array.from({ length: 12 }, (_, i) => ({ type: 'number', componentType: 'input', index: 41 + i })),
      ...Array.from({ length: 4 }, (_, i) => ({ type: 'url', componentType: 'input', index: 53 + i })),
      ...Array.from({ length: 4 }, (_, i) => ({ type: 'markdown', componentType: 'markdown', index: 57 + i })),
    ].map((f, order) => ({
      id: `seed-perf-field-${order}`,
      name: `F${String(f.index).padStart(2, '0')}`,
      type: f.type,
      componentType: f.componentType,
      order,
    }));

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

    const WORDS = ['数据', '画布', '审核', '标注', '样本', '规则', '批次', '字段', '记录', '结果', '质检', '清洗'];
    const random = mulberry32(PERF_SEED);
    for (let r = 1; r <= PERF_ROWS; r++) {
      const row = await prisma.row.create({ data: { projectId: PERF_PROJECT_ID, order: r - 1 } });
      await prisma.cellData.createMany({
        data: perfFields.map((field) => {
          const tag = `R${String(r).padStart(3, '0')}-${field.name}`;
          const word = () => WORDS[Math.floor(random() * WORDS.length)];
          const value =
            field.type === 'number'
              ? String(Math.round(random() * 100000) / 100)
              : field.type === 'url'
                ? `https://example.com/${tag.toLowerCase()}`
                : field.type === 'markdown'
                  ? `**${tag}** ${word()}`
                  : `${tag} ${word()}${word()}`;
          return { rowId: row.id, fieldId: field.id, value };
        }),
      });
    }

    const rowCount = await prisma.row.count();
    const projectCount = await prisma.project.count();
    console.log(`[seed] database ${name}: ${users.length} users, ${projectCount} projects, ${rowCount} rows`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('[seed]', error instanceof Error ? error.message : error);
  process.exit(1);
});
