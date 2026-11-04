import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CollaborationManager } from '@/lib/collaborationManager';

// Hidden grading test for the eval task queued-message-wrong-project: room messages
// queued while a join waits for its token belong to the project they were queued in.
// After a switch they are not sent to the new project, and they do not survive sign-out.

const tokenRequests: Array<{ projectId: string; resolve: (v: { token: string; expiresIn: number }) => void }> = [];

vi.mock('@/lib/api', () => ({
  realtimeApi: {
    getToken: (projectId: string) =>
      new Promise<{ token: string; expiresIn: number }>((resolve) => tokenRequests.push({ projectId, resolve })),
  },
}));

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  sent: Array<{ type: string; payload: Record<string, unknown> }> = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = FakeSocket.CLOSED;
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
}

const jwt = () => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.s`;
const settle = () => new Promise((r) => setTimeout(r, 0));
const token = { token: 'project-token', expiresIn: 60 };
let manager: CollaborationManager | null = null;

async function createManager(): Promise<CollaborationManager> {
  vi.resetModules();
  const { CollaborationManager } = await import('@/lib/collaborationManager');
  manager = new CollaborationManager();
  return manager;
}

beforeEach(() => {
  FakeSocket.instances = [];
  tokenRequests.length = 0;
  vi.stubGlobal('WebSocket', FakeSocket);
  localStorage.setItem('data_canvas_token', jwt());
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  manager?.endSession();
  manager = null;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('切换项目前排队的单元格消息，不会在加入新项目后发给新项目', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'pA');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  ws.open();
  m.broadcastCellUpdate('r1', 'f1', 'A 项目的内容');
  m.switchProject('pB');
  expect(tokenRequests.map((r) => r.projectId)).toEqual(['pA', 'pB']);

  tokenRequests[1].resolve(token);
  tokenRequests[0].resolve(token);
  await settle();
  expect(ws.sent.filter((s) => s.type === 'join').map((s) => s.payload.projectId)).toEqual(['pB']);
  expect(ws.sent.filter((s) => s.type === 'cell-update')).toEqual([]);
});

test('对照：新项目自己排队的消息在加入后照常发出', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'pA');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  ws.open();
  m.switchProject('pB');
  m.broadcastCellUpdate('r2', 'f2', 'B 项目的内容');
  tokenRequests[1].resolve(token);
  await settle();
  const types = ws.sent.map((s) => s.type);
  expect(types.indexOf('cell-update')).toBeGreaterThan(types.indexOf('join'));
  expect(ws.sent.find((s) => s.type === 'cell-update')?.payload).toMatchObject({ value: 'B 项目的内容' });
});

test('退出登录后，上一个账号排队的消息不会由下一个账号发出', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'pA');
  (FakeSocket.instances.at(-1) as FakeSocket).open();
  m.broadcastCellUpdate('r1', 'f1', '用户一的内容');
  m.endSession();

  m.startSession('u2', '用户二', undefined, 'pA');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  ws.open();
  tokenRequests.at(-1)?.resolve(token);
  await settle();
  expect(ws.sent.filter((s) => s.type === 'join').map((s) => s.payload.userId)).toEqual(['u2']);
  expect(ws.sent.filter((s) => s.type === 'cell-update')).toEqual([]);
});
