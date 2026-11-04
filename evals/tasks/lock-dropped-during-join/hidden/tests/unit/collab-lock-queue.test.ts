import type { CollaborationManager } from '@/lib/collaborationManager';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// Hidden grading test for the eval task lock-dropped-during-join: lock requests and
// releases made before the join goes out (socket still connecting, or the project token
// still on its way) are queued and sent right after the join.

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
  types() {
    return this.sent.map((m) => m.type);
  }
}

const jwt = () => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.s`;
const settle = () => new Promise((r) => setTimeout(r, 0));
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

test('等待项目令牌时发出的锁请求与释放，在 join 之后立即发出', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'p1');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  ws.open();
  expect(tokenRequests.map((r) => r.projectId)).toEqual(['p1']);

  void m.requestCellLock('r1', 'f1');
  m.releaseCellLock('r2', 'f2');
  expect(ws.types()).not.toContain('cell-lock-request');

  tokenRequests[0].resolve({ token: 'project-token', expiresIn: 60 });
  await settle();
  const types = ws.types();
  const join = types.indexOf('join');
  expect(join).toBeGreaterThanOrEqual(0);
  expect(types.indexOf('cell-lock-request')).toBeGreaterThan(join);
  expect(types.indexOf('cell-lock-release')).toBeGreaterThan(join);
  expect(ws.sent.find((s) => s.type === 'cell-lock-request')?.payload).toMatchObject({
    projectId: 'p1',
    rowId: 'r1',
    fieldId: 'f1',
    userId: 'u1',
  });
});

test('连接还没建立时发出的锁请求，连接并 join 之后发出', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'p1');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  void m.requestCellLock('r3', 'f3');
  ws.open();
  tokenRequests[0].resolve({ token: 'project-token', expiresIn: 60 });
  await settle();
  const types = ws.types();
  expect(types.indexOf('cell-lock-request')).toBeGreaterThan(types.indexOf('join'));
});

test('对照：join 之后的锁请求直接发出', async () => {
  const m = await createManager();
  m.startSession('u1', '用户一', undefined, 'p1');
  const ws = FakeSocket.instances.at(-1) as FakeSocket;
  ws.open();
  tokenRequests[0].resolve({ token: 'project-token', expiresIn: 60 });
  await settle();
  void m.requestCellLock('r4', 'f4');
  expect(ws.types().at(-1)).toBe('cell-lock-request');
});
