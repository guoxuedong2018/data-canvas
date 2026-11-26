// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  cellData: { findFirst: vi.fn() },
  row: { findUnique: vi.fn() },
  view: { findFirst: vi.fn() },
  field: { findMany: vi.fn() },
}));
vi.mock('../../src/lib/prisma', () => ({ prisma: database }));
vi.mock('../../src/lib/auth', () => ({ checkProjectAccess: vi.fn() }));

import { isCommittedRelay } from '../../server/websocket-data';

beforeEach(() => vi.resetAllMocks());

it('checks both row and field project ownership and rejects forged values', async () => {
  database.cellData.findFirst.mockResolvedValue({ value: 'saved', metadata: null });
  const payload = { rowId: 'row', fieldId: 'field', value: 'forged' };
  expect(await isCommittedRelay('cell-update', payload, 'project')).toBe(false);
  expect(database.cellData.findFirst).toHaveBeenCalledWith({
    where: { rowId: 'row', fieldId: 'field', row: { projectId: 'project' }, field: { projectId: 'project' } },
    select: { value: true, metadata: true },
  });
  expect(await isCommittedRelay('cell-update', { ...payload, value: 'saved' }, 'project')).toBe(true);
});

it('preserves structured cell values and committed markdown highlights', async () => {
  database.cellData.findFirst.mockResolvedValue({ value: '["one","two"]', metadata: { highlights: ['mark'] } });
  expect(
    await isCommittedRelay('cell-update', { rowId: 'row', fieldId: 'field', value: ['one', 'two'] }, 'project'),
  ).toBe(true);
  expect(
    await isCommittedRelay('cell-update', { rowId: 'row', fieldId: 'field__highlights', value: '["mark"]' }, 'project'),
  ).toBe(true);
  expect(
    await isCommittedRelay(
      'cell-update',
      { rowId: 'row', fieldId: 'field__highlights', value: '["forged"]' },
      'project',
    ),
  ).toBe(false);
});

it('does not relay cell updates for deleted or foreign records', async () => {
  database.cellData.findFirst.mockResolvedValue(null);
  expect(await isCommittedRelay('cell-update', { rowId: 'row', fieldId: 'field', value: '' }, 'project')).toBe(false);
});

it('only relays row add/delete notifications that match database state', async () => {
  database.row.findUnique.mockResolvedValue({ projectId: 'project' });
  expect(await isCommittedRelay('row-update', { action: 'add', rowId: 'row' }, 'project')).toBe(true);
  expect(await isCommittedRelay('row-update', { action: 'delete', rowId: 'row' }, 'project')).toBe(false);
  database.row.findUnique.mockResolvedValue({ projectId: 'foreign' });
  expect(await isCommittedRelay('row-update', { action: 'add', rowId: 'row' }, 'project')).toBe(false);
  database.row.findUnique.mockResolvedValue(null);
  expect(await isCommittedRelay('row-update', { action: 'delete', rowId: 'row' }, 'project')).toBe(true);
});

it('checks persisted view visibility and field order before forwarding incremental UI changes', async () => {
  database.view.findFirst.mockResolvedValue({ visibleFields: ['one'] });
  const view = { action: 'update-view', viewId: 'view', visibleFields: ['one'] };
  expect(await isCommittedRelay('project-update', view, 'project')).toBe(true);
  expect(await isCommittedRelay('project-update', { ...view, visibleFields: ['forged'] }, 'project')).toBe(false);
  database.field.findMany.mockResolvedValue([{ id: 'one' }, { id: 'two' }]);
  expect(
    await isCommittedRelay('project-update', { action: 'reorder-fields', fieldIds: ['one', 'two'] }, 'project'),
  ).toBe(true);
  expect(
    await isCommittedRelay('project-update', { action: 'reorder-fields', fieldIds: ['two', 'one'] }, 'project'),
  ).toBe(false);
});
