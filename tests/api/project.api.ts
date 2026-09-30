import { type APIRequestContext, expect, test } from '@playwright/test';
import { ACCOUNTS } from '../e2e/fixtures';
import { type TestProject, fileContext, makeProject } from './helpers';

// Views, status and members through the operations core (DC_P2_02 T4, T5).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'project', 1);
  other = await makeProject(ctx, 'project-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

const base = () => `/projects/${p.id}`;

test('视图：编辑者可设置可见字段，查看者不能；别的项目的字段与视图被拒绝', async () => {
  const viewId = (await p.owner.get(base())).body.views[0].id as string;
  const set = await p.editor.patch(`${base()}/views`, { viewId, visibleFields: [p.fieldId] });
  expect(set.status).toBe(200);
  expect(set.body.view).toMatchObject({ id: viewId, visibleFields: [p.fieldId] });

  expect((await p.viewer.patch(`${base()}/views`, { viewId, visibleFields: [] })).status).toBe(403);
  const foreignField = await p.owner.patch(`${base()}/views`, { viewId, visibleFields: [other.fieldId] });
  expect(foreignField.status).toBe(403);
  const otherView = (await other.owner.get(`/projects/${other.id}`)).body.views[0].id as string;
  const foreignView = await p.owner.patch(`${base()}/views`, { viewId: otherView, visibleFields: [] });
  expect(foreignView.status).toBe(403);
  expect((await p.owner.patch(`${base()}/views`, { viewId: 'missing-view', visibleFields: [] })).status).toBe(404);
});

test('状态：只有 owner 能切换；重复设置不再写入；切换记入历史', async () => {
  expect((await p.editor.patch(`${base()}/status`, { status: 'completed' })).status).toBe(403);

  const done = await p.owner.patch(`${base()}/status`, { status: 'completed' });
  expect(done.status).toBe(200);
  expect(done.body).toMatchObject({ status: 'completed', completedBy: p.owner.userId });
  const again = await p.owner.patch(`${base()}/status`, { status: 'completed' });
  expect(again.body.completedAt).toBe(done.body.completedAt);

  const history = await p.owner.get(`${base()}/history?limit=1`);
  expect(history.body.items[0]).toMatchObject({ actionType: 'status_changed', actionLabel: '项目标记为已完成' });

  const reopened = await p.owner.patch(`${base()}/status`, { status: 'active' });
  expect(reopened.body).toEqual({ status: 'active', completedAt: null, completedBy: null });
  expect((await p.owner.patch(`${base()}/status`, { status: 'archived' })).status).toBe(400);
});

test('成员：owner 增删改；重复、未注册、非法角色被拒绝；只有 owner 能管理', async () => {
  const email = ACCOUNTS.editorB.email;
  const added = await other.owner.post(`/projects/${other.id}/members`, { userEmail: email, role: 'viewer' });
  expect(added.status).toBe(201);
  expect(added.body).toMatchObject({ userId: other.editor.userId, role: 'viewer', user: { email } });

  const members = `/projects/${other.id}/members`;
  expect((await other.owner.post(members, { userEmail: email, role: 'viewer' })).status).toBe(400);
  expect((await other.owner.post(members, { userEmail: 'nobody@test.local' })).status).toBe(404);
  expect((await other.owner.post(members, { userEmail: ACCOUNTS.viewerC.email, role: 'admin' })).status).toBe(400);
  expect((await other.editor.post(members, { userEmail: ACCOUNTS.viewerC.email })).status).toBe(403);

  const promoted = await other.owner.patch(members, { memberId: other.editor.userId, role: 'editor' });
  expect(promoted.status).toBe(200);
  expect(promoted.body.role).toBe('editor');
  expect((await other.owner.patch(members, { memberId: other.owner.userId, role: 'viewer' })).status).toBe(400);
  expect((await other.owner.delete(`${members}?memberId=${other.owner.userId}`)).status).toBe(400);

  const removed = await other.owner.delete(`${members}?memberId=${other.editor.userId}`);
  expect(removed.status).toBe(200);
  expect((await other.owner.delete(`${members}?memberId=${other.editor.userId}`)).status).toBe(404);
});

test('移除成员后立即失去读取权限（访问缓存随成员变更失效）', async () => {
  const rows = `/projects/${p.id}/rows`;
  expect((await p.viewer.get(rows)).status).toBe(200);
  const removed = await p.owner.delete(`${base()}/members?memberId=${p.viewer.userId}`);
  expect(removed.status).toBe(200);
  expect((await p.viewer.get(rows)).status).toBe(403);
});
