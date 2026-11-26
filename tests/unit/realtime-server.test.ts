// @vitest-environment node
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({
  access: vi.fn(),
  committed: vi.fn(),
  roles: new Map<string, string>(),
}));
vi.mock('../../server/websocket-data', () => ({
  checkProjectAccess: data.access,
  isCommittedRelay: data.committed,
}));

vi.mock('ws', async () => {
  const { EventEmitter } = await import('node:events');
  class Socket extends EventEmitter {
    static OPEN = 1;
    readyState = 1;
    send = vi.fn();
    close = vi.fn(() => {
      this.readyState = 3;
      this.emit('close');
    });
    terminate = this.close;
  }
  class Server extends EventEmitter {
    clients = new Set<Socket>();
    handleUpgrade = vi.fn();
  }
  return { WebSocket: Socket, WebSocketServer: Server };
});

import { WebSocket } from 'ws';
import { attachCollaborationServer } from '../../server/collaboration-server';
import { CellLockStore } from '../../server/websocket-locks';
import { revokeToken } from '../../src/lib/auth';

const secret = 'realtime-unit-test-secret';
function token(userId: string, projectId?: string, role = 'editor') {
  return jwt.sign(projectId ? { userId, projectId, role, type: 'realtime' } : { userId, type: 'access' }, secret, {
    algorithm: 'HS256',
    issuer: 'data-canvas',
    audience: projectId ? 'data-canvas-realtime' : 'data-canvas-client',
    expiresIn: 120,
  });
}

async function send(socket: WebSocket, type: string, payload: Record<string, unknown>) {
  socket.emit('message', Buffer.from(JSON.stringify({ type, payload })));
  await vi.advanceTimersByTimeAsync(0);
}
function messages(socket: WebSocket): Array<{ type: string; payload: Record<string, unknown> }> {
  return vi.mocked(socket.send).mock.calls.flatMap(([data]) => {
    const message = JSON.parse(String(data));
    return message.type === 'batch' ? message.payload.messages : [message];
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('JWT_SECRET', secret);
  data.roles.clear();
  data.committed.mockResolvedValue(true);
  data.access.mockImplementation(async (userId: string, projectId: string) => ({
    hasAccess: true,
    role: data.roles.get(`${userId}:${projectId}`) || 'editor',
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe.each([undefined, '/ws'])('shared collaboration protocol at %s', (path) => {
  let server: ReturnType<typeof createServer>;
  let wss: ReturnType<typeof attachCollaborationServer>;

  beforeEach(() => {
    server = createServer();
    wss = attachCollaborationServer(server, path);
  });
  afterEach(() => wss.emit('close'));

  function connect(userId: string) {
    const socket = new WebSocket('ws://localhost');
    wss.emit('connection', socket, {
      headers: { 'sec-websocket-protocol': `auth,${token(userId)}` },
      url: path || '/',
    });
    return socket;
  }
  async function join(socket: WebSocket, userId: string, role = 'editor', projectId = 'project') {
    data.roles.set(`${userId}:${projectId}`, role);
    await send(socket, 'join', { userId, userName: userId, projectId, projectToken: token(userId, projectId, role) });
  }

  it('authenticates the browser subprotocol and requires a token bound to both user and project', async () => {
    const socket = connect('editor');
    await send(socket, 'join', { userId: 'editor', projectId: 'project' });
    expect(messages(socket).at(-1)?.payload.code).toBe('PROJECT_TOKEN_REQUIRED');
    await send(socket, 'join', {
      userId: 'editor',
      projectId: 'project',
      projectToken: token('editor', 'other-project'),
    });
    expect(messages(socket).at(-1)?.payload.code).toBe('PROJECT_TOKEN_INVALID');
    await send(socket, 'join', { userId: 'editor', projectId: 'project', projectToken: token('owner', 'project') });
    expect(messages(socket).at(-1)?.payload.code).toBe('PROJECT_TOKEN_INVALID');
    await join(socket, 'editor');
    expect(messages(socket).at(-1)).toMatchObject({ type: 'users-update', payload: { users: [{ userId: 'editor' }] } });
  });

  it('keeps a failed join in its original room and never broadcasts to another project', async () => {
    const a = connect('a');
    const b = connect('b');
    const outsider = connect('outsider');
    await join(a, 'a');
    await join(b, 'b');
    await join(outsider, 'outsider', 'owner', 'other-project');
    await send(outsider, 'join', {
      userId: 'outsider',
      projectId: 'project',
      projectToken: token('outsider', 'other-project'),
    });
    await send(a, 'cell-update', {
      rowId: 'row',
      fieldId: 'field',
      value: 'saved',
      projectId: 'other-project',
      userId: 'spoofed',
      arbitrary: true,
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(messages(b).at(-1)).toEqual({
      type: 'cell-update',
      payload: { rowId: 'row', fieldId: 'field', value: 'saved', projectId: 'project', userId: 'a', userName: 'a' },
    });
    expect(messages(outsider).some((m) => m.type === 'cell-update')).toBe(false);
  });

  it('uses current project roles to reject viewer writes and edit locks while retaining read access', async () => {
    const owner = connect('owner');
    const viewer = connect('viewer');
    await join(owner, 'owner', 'owner');
    await join(viewer, 'viewer', 'viewer');
    for (const type of ['cell-update', 'row-update', 'project-update']) {
      await send(viewer, type, { rowId: 'row', fieldId: 'field', value: 'forged', action: 'delete', role: 'owner' });
    }
    await send(viewer, 'cell-lock-request', { rowId: 'row', fieldId: 'field' });
    await vi.advanceTimersByTimeAsync(50);
    expect(messages(viewer).at(-1)).toMatchObject({ type: 'cell-lock-response', payload: { granted: false } });
    expect(messages(owner).every((m) => m.type === 'users-update')).toBe(true);
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'visible' });
    await vi.advanceTimersByTimeAsync(50);
    expect(messages(viewer).at(-1)?.payload.value).toBe('visible');
  });

  it('preserves edit locks, heartbeats, and batched updates for existing clients', async () => {
    const a = connect('a');
    const b = connect('b');
    await join(a, 'a');
    await join(b, 'b');
    await send(a, 'cell-lock-request', { rowId: 'row', fieldId: 'field' });
    expect(messages(a).at(-1)).toMatchObject({ type: 'cell-lock-response', payload: { granted: true } });
    expect(messages(b).at(-1)?.type).toBe('cell-lock-acquired');
    await send(b, 'cell-lock-request', { rowId: 'row', fieldId: 'field' });
    expect(messages(b).at(-1)).toMatchObject({
      type: 'cell-lock-response',
      payload: { granted: false, reason: 'already_locked' },
    });
    await send(a, 'cell-lock-release', { rowId: 'row', fieldId: 'field' });
    expect(messages(b).at(-1)?.type).toBe('cell-lock-released');
    await send(a, 'heartbeat', {});
    expect(messages(a).at(-1)?.type).toBe('heartbeat-ack');
    await send(a, 'row-update', { action: 'add', rowId: 'new-row' });
    await send(a, 'project-update', { action: 'update-view', viewId: 'view', visibleFields: ['field'] });
    await vi.advanceTimersByTimeAsync(50);
    expect(
      messages(b)
        .slice(-2)
        .map((m) => m.type),
    ).toEqual(['row-update', 'project-update']);
  });

  it('closes revoked members before sending new content and refuses their old join tokens', async () => {
    const owner = connect('owner');
    const removed = connect('removed');
    await join(owner, 'owner', 'owner');
    await join(removed, 'removed');
    data.access.mockImplementation(async (userId: string) => ({ hasAccess: userId !== 'removed', role: 'owner' }));
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'private' });
    await vi.advanceTimersByTimeAsync(50);
    expect(removed.close).toHaveBeenCalledWith(1008, 'Project access revoked');
    expect(messages(removed).some((message) => message.type === 'cell-update')).toBe(false);
    const reconnect = connect('removed');
    await send(reconnect, 'join', {
      userId: 'removed',
      projectId: 'project',
      projectToken: token('removed', 'project'),
    });
    expect(messages(reconnect).at(-1)?.payload.code).toBe('PROJECT_ACCESS_DENIED');
  });

  it('honors role demotion and never relays a client value that was not committed', async () => {
    const owner = connect('owner');
    const editor = connect('editor');
    await join(owner, 'owner', 'owner');
    await join(editor, 'editor');
    data.roles.set('editor:project', 'viewer');
    await send(editor, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'forged' });
    data.committed.mockResolvedValueOnce(false);
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'never-saved' });
    await vi.advanceTimersByTimeAsync(50);
    expect(messages(owner).every((message) => message.type === 'users-update')).toBe(true);
    expect(messages(editor).every((message) => message.type === 'users-update')).toBe(true);
  });

  it('keeps A then B delivery order when the first membership query is slower than the next', async () => {
    const owner = connect('owner');
    const recipient = connect('recipient');
    await join(owner, 'owner', 'owner');
    await join(recipient, 'recipient');
    let releaseFirst = () => {};
    let checks = 0;
    data.access.mockImplementation((userId: string) => {
      if (userId === 'recipient' && ++checks === 1) {
        return new Promise((resolve) => {
          releaseFirst = () => resolve({ hasAccess: true, role: 'editor' });
        });
      }
      return Promise.resolve({ hasAccess: true, role: 'editor' });
    });
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'A' });
    await vi.advanceTimersByTimeAsync(50);
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'B' });
    await vi.advanceTimersByTimeAsync(50);
    expect(checks).toBe(1);
    expect(messages(recipient).some((message) => message.type === 'cell-update')).toBe(false);
    releaseFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(checks).toBe(2);
    expect(
      messages(recipient)
        .filter((message) => message.type === 'cell-update')
        .map((message) => message.payload.value),
    ).toEqual(['A', 'B']);
  });

  it('drops a delivery if its recipient switches projects while authorization is pending', async () => {
    const owner = connect('owner');
    const recipient = connect('recipient');
    await join(owner, 'owner', 'owner');
    await join(recipient, 'recipient');
    let release = () => {};
    let delayed = false;
    data.access.mockImplementation((userId: string, projectId: string) => {
      if (userId === 'recipient' && projectId === 'project' && !delayed) {
        delayed = true;
        return new Promise((resolve) => {
          release = () => resolve({ hasAccess: true, role: 'editor' });
        });
      }
      return Promise.resolve({ hasAccess: true, role: 'editor' });
    });
    await send(owner, 'cell-update', { rowId: 'row', fieldId: 'field', value: 'old-project' });
    await vi.advanceTimersByTimeAsync(50);
    expect(delayed).toBe(true);
    await join(recipient, 'recipient', 'editor', 'new-project');
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(messages(recipient).some((message) => message.type === 'cell-update')).toBe(false);
  });

  it('rejects revoked access tokens and isolates per-tab locks for the same user', async () => {
    const revokedToken = token('revoked-user');
    revokeToken(revokedToken);
    const rejected = new WebSocket('ws://localhost');
    wss.emit('connection', rejected, {
      headers: { 'sec-websocket-protocol': `auth,${revokedToken}` },
      url: path || '/',
    });
    expect(rejected.close).toHaveBeenCalledWith(1008, 'Invalid or expired token');

    const tab1 = connect('a');
    const tab2 = connect('a');
    const other = connect('b');
    await join(tab1, 'a');
    await join(tab2, 'a');
    await join(other, 'b');
    await send(tab1, 'cell-lock-request', { rowId: 'row', fieldId: 'field' });
    tab2.close();
    await vi.advanceTimersByTimeAsync(0);
    await send(other, 'cell-lock-request', { rowId: 'row', fieldId: 'field' });
    expect(messages(other).at(-1)).toMatchObject({
      type: 'cell-lock-response',
      payload: { granted: false, reason: 'already_locked' },
    });
  });

  it('rejects malformed events and leaves unrelated upgrade paths to Next.js', async () => {
    const socket = connect('a');
    await join(socket, 'a');
    socket.emit('message', Buffer.from('null'));
    await send(socket, 'cell-update', { rowId: { id: 'row' }, fieldId: 'field' });
    await vi.advanceTimersByTimeAsync(50);
    expect(messages(socket).at(-1)?.type).toBe('users-update');
    if (path) {
      server.emit('upgrade', { url: '/_next/webpack-hmr' }, {}, Buffer.alloc(0));
      expect(wss.handleUpgrade).not.toHaveBeenCalled();
    }
  });
});

it('expires locks for project IDs containing colons without broadcasting into the wrong project', () => {
  const release = vi.fn();
  const locks = new CellLockStore(release);
  locks.requestCellLock('project:one', 'row', 'field', 'a', 'A');
  vi.advanceTimersByTime(30_000);
  locks.expire(Date.now());
  expect(release).toHaveBeenCalledWith('project:one', expect.objectContaining({ rowId: 'row' }));
});
