// @vitest-environment node
import type { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const events = vi.hoisted(() => ({
  authenticated: vi.fn(),
  access: vi.fn(),
  verify: vi.fn(),
  subscribe: vi.fn(),
  listener: null as null | ((event: { type: string; payload?: unknown }) => void),
}));
vi.mock('../../src/lib/auth', () => ({
  getAuthenticatedUserId: events.authenticated,
  checkProjectAccess: events.access,
  verifyRealtimeToken: events.verify,
}));
vi.mock('../../src/lib/serverEvents', () => ({ projectEventBus: { subscribe: events.subscribe } }));
import { GET } from '../../src/app/api/projects/[id]/events/route';

beforeEach(() => {
  vi.clearAllMocks();
  events.authenticated.mockReturnValue('member');
  events.access.mockResolvedValue({ hasAccess: true });
  events.subscribe.mockImplementation((_project: string, listener: typeof events.listener) => {
    events.listener = listener;
    return vi.fn();
  });
});

const get = (url = 'http://localhost/api/projects/project/events') =>
  GET(new Request(url) as NextRequest, { params: Promise.resolve({ id: 'project' }) });

async function stream() {
  const response = await get();
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing SSE response body');
  await reader.read(); // connected
  await reader.read(); // retry directive
  return reader;
}

it('never treats a query-string userId as authentication', async () => {
  events.authenticated.mockReturnValue(null);
  expect((await get('http://localhost/api/projects/project/events?userId=owner')).status).toBe(401);
  expect(events.subscribe).not.toHaveBeenCalled();
});

it('rejects users removed after their short-lived project token was issued', async () => {
  events.verify.mockReturnValue({ userId: 'removed' });
  events.access.mockResolvedValue({ hasAccess: false });
  expect((await get('http://localhost/api/projects/project/events?token=old-token')).status).toBe(403);
});

it('checks current membership before delivery and closes revoked streams without sending new values', async () => {
  const reader = await stream();
  events.access.mockResolvedValue({ hasAccess: false });
  events.listener?.({ type: 'cell-updated', payload: { value: 'private' } });
  expect(await reader.read()).toMatchObject({ done: true });
  await reader.cancel();
});

it('preserves the order of authorized content events', async () => {
  const reader = await stream();
  events.listener?.({ type: 'first', payload: { value: 'one' } });
  events.listener?.({ type: 'second', payload: { value: 'two' } });
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toContain('"first"');
  expect(decoder.decode((await reader.read()).value)).toContain('"second"');
  await reader.cancel();
});
