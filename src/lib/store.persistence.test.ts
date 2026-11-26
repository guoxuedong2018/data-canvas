import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../types';

const calls = vi.hoisted(() => ({
  saveView: vi.fn(),
  addField: vi.fn(),
  updateField: vi.fn(),
  deleteField: vi.fn(),
  addRows: vi.fn(),
  deleteRows: vi.fn(),
  project: vi.fn(),
  row: vi.fn(),
}));
vi.mock('./api', () => ({
  cellApi: {},
  fieldApi: { add: calls.addField, update: calls.updateField, delete: calls.deleteField },
  historyApi: {},
  lockApi: {},
  memberApi: {},
  projectApi: {},
  rowApi: { add: calls.addRows, delete: calls.deleteRows },
  tokenManager: {},
  userApi: {},
  viewApi: { updateVisibleFields: calls.saveView },
}));
vi.mock('./collaborationManager', () => ({
  collaborationManager: { broadcastProjectUpdate: calls.project, broadcastRowUpdate: calls.row },
}));
vi.mock('./notify', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { useAppStore } from './store';

beforeEach(() => {
  vi.clearAllMocks();
  const project: Project = {
    id: 'project',
    name: 'Project',
    owner: 'owner',
    currentView: 'view',
    fields: [{ id: 'field', name: 'Field', type: 'text', componentType: 'input' }],
    views: [{ id: 'view', name: 'View', visibleFields: ['field'] }],
    data: [{ id: 'row', field: 'saved' }],
  };
  useAppStore.setState({
    currentProject: project,
    projects: [project],
    currentProjectId: project.id,
    currentUser: { id: 'owner', name: 'Owner', email: 'owner@test.local' },
    rowsPagination: { nextCursor: null, hasMore: false, total: 1, isLoadingMore: false },
  });
});

const mutations = [
  {
    name: 'add field',
    run: () => useAppStore.getState().addField({ id: 'field-2', name: 'F2', type: 'text', componentType: 'input' }),
    save: calls.addField,
    broadcast: calls.project,
  },
  {
    name: 'update field',
    run: () => useAppStore.getState().updateFieldDefinition('field', { name: 'Renamed' }),
    save: calls.updateField,
    broadcast: calls.project,
  },
  {
    name: 'delete field',
    run: () => useAppStore.getState().deleteField('field'),
    save: calls.deleteField,
    broadcast: calls.project,
  },
  {
    name: 'toggle visibility',
    run: () => useAppStore.getState().toggleFieldVisibility('field'),
    save: calls.saveView,
    broadcast: calls.project,
  },
  {
    name: 'set visibility',
    run: () => useAppStore.getState().setFieldsVisibility([]),
    save: calls.saveView,
    broadcast: calls.project,
  },
  { name: 'add row', run: () => useAppStore.getState().addRow(), save: calls.addRows, broadcast: calls.row },
  { name: 'add rows', run: () => useAppStore.getState().addRows(2), save: calls.addRows, broadcast: calls.row },
  {
    name: 'insert row',
    run: () => useAppStore.getState().addRowAfter('row'),
    save: calls.addRows,
    broadcast: calls.row,
  },
  {
    name: 'delete row',
    run: () => useAppStore.getState().deleteRow('row'),
    save: calls.deleteRows,
    broadcast: calls.row,
  },
  {
    name: 'delete rows',
    run: () => useAppStore.getState().deleteRows(['row']),
    save: calls.deleteRows,
    broadcast: calls.row,
  },
];

describe.each(mutations)('$name', ({ run, save, broadcast }) => {
  it('keeps the optimistic UI responsive but sends remote notifications only after persistence', async () => {
    let complete = () => {};
    save.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
    );
    const changing = run();
    expect(save).toHaveBeenCalledOnce();
    expect(broadcast).not.toHaveBeenCalled();
    complete();
    await changing;
    await Promise.resolve();
    expect(broadcast).toHaveBeenCalled();
  });

  it('does not tell collaborators that a rejected write was saved', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    save.mockRejectedValueOnce(new Error('save failed'));
    await run();
    await Promise.resolve();
    expect(broadcast).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
