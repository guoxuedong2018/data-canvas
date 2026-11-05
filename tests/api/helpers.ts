import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, request as playwrightRequest } from '@playwright/test';
import { ACCOUNTS } from '../e2e/fixtures';

// API contract helpers (DC_P2_02). Every test file builds its own project through the
// API and deletes it afterwards, so the seeded data and the visual baselines stay as
// they are and the files can run in parallel.

type Account = (typeof ACCOUNTS)[keyof typeof ACCOUNTS];

/** Response bodies in these tests are read field by field; the contracts are what the tests assert. */
// biome-ignore lint/suspicious/noExplicitAny: loosely typed JSON is the point of a contract test helper
type Json = any;

export interface Reply<T = Json> {
  status: number;
  body: T;
}

/** One signed-in user talking to the internal API. */
export class Client {
  constructor(
    private readonly request: APIRequestContext,
    private readonly token: string,
    readonly userId: string,
  ) {}

  static async signIn(request: APIRequestContext, account: Account): Promise<Client> {
    const res = await request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
    expect(res.ok(), `sign in as ${account.email}`).toBeTruthy();
    const body = await res.json();
    return new Client(request, body.accessToken, body.id);
  }

  private async send<T>(
    method: string,
    path: string,
    data?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply<T>> {
    const res = await this.request.fetch(`/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, ...headers },
      data: data === undefined ? undefined : data,
    });
    const text = await res.text();
    return { status: res.status(), body: (text ? JSON.parse(text) : {}) as T };
  }

  /** A binary download (an exported workbook): the status and the body as bytes. */
  async download(path: string, data?: unknown): Promise<{ status: number; type: string; body: Buffer }> {
    const res = await this.request.fetch(`/api${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      data,
    });
    return { status: res.status(), type: res.headers()['content-type'] ?? '', body: await res.body() };
  }

  /** A streamed POST (text/event-stream) read to its end: the status and the `data:` events. */
  async stream(path: string, data?: unknown): Promise<{ status: number; events: Json[] }> {
    const res = await this.request.fetch(`/api${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      data,
    });
    const events = (await res.text())
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)));
    return { status: res.status(), events };
  }

  /**
   * Subscribes to a project's events (`GET /projects/:id/events`) and resolves once the
   * subscription is live; `events` fills as they arrive, in order, until `close`. Uses
   * fetch, because a request context reads a response only to its end.
   */
  async listen(baseURL: string, projectId: string): Promise<{ events: Json[]; close: () => Promise<void> }> {
    const abort = new AbortController();
    const res = await fetch(new URL(`/api/projects/${projectId}/events`, baseURL), {
      headers: { Authorization: `Bearer ${this.token}` },
      signal: abort.signal,
    });
    expect(res.status, 'subscribe to project events').toBe(200);
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    const events: Json[] = [];
    const reading = (async () => {
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6)));
        }
      } catch {
        // closed by abort
      }
    })();
    // The route subscribes before it sends `connected`
    await expect.poll(() => events.some((e) => e.type === 'connected')).toBe(true);
    return {
      events,
      close: async () => {
        abort.abort();
        await reading;
      },
    };
  }

  get<T = Json>(path: string) {
    return this.send<T>('GET', path);
  }
  post<T = Json>(path: string, data?: unknown, headers?: Record<string, string>) {
    return this.send<T>('POST', path, data, headers);
  }
  patch<T = Json>(path: string, data?: unknown, headers?: Record<string, string>) {
    return this.send<T>('PATCH', path, data, headers);
  }
  put<T = Json>(path: string, data?: unknown) {
    return this.send<T>('PUT', path, data);
  }
  delete<T = Json>(path: string, data?: unknown) {
    return this.send<T>('DELETE', path, data);
  }
}

/**
 * A request context that lives for a whole file: the per-test `request` fixture cannot be
 * used from beforeAll. Dispose it in afterAll.
 */
export function fileContext(baseURL: string | undefined): Promise<APIRequestContext> {
  return playwrightRequest.newContext({ baseURL });
}

interface Clients {
  owner: Client;
  editor: Client;
  viewer: Client;
}

const signedIn = new WeakMap<APIRequestContext, Promise<Clients>>();

/**
 * A, B and C signed in once per request context. One after another: the login limiter
 * allows five attempts a minute per client and a success resets it, so concurrent
 * sign-ins from parallel files would trip it.
 */
function signInAll(request: APIRequestContext): Promise<Clients> {
  let clients = signedIn.get(request);
  if (!clients) {
    clients = (async () => ({
      owner: await Client.signIn(request, ACCOUNTS.ownerA),
      editor: await Client.signIn(request, ACCOUNTS.editorB),
      viewer: await Client.signIn(request, ACCOUNTS.viewerC),
    }))();
    signedIn.set(request, clients);
  }
  return clients;
}

export interface TestProject {
  id: string;
  fieldId: string;
  rowIds: string[];
  owner: Client;
  editor: Client;
  viewer: Client;
  remove: () => Promise<void>;
}

/**
 * A project owned by A with one text field and `rows` rows; B joins as editor and C as
 * viewer unless `members` is false (then both are outsiders).
 */
export async function makeProject(
  request: APIRequestContext,
  name: string,
  rows = 2,
  { members = true }: { members?: boolean } = {},
): Promise<TestProject> {
  const { owner, editor, viewer } = await signInAll(request);
  const created = await owner.post('/projects', { name: `api-${name}-${Date.now()}` });
  expect(created.status, 'create project').toBe(201);
  const id = created.body.id as string;
  const fieldId = created.body.fields[0].id as string;
  for (const [account, role] of members
    ? ([
        [ACCOUNTS.editorB, 'editor'],
        [ACCOUNTS.viewerC, 'viewer'],
      ] as const)
    : []) {
    const added = await owner.post(`/projects/${id}/members`, { userEmail: account.email, role });
    expect(added.status, `add ${role}`).toBeLessThan(300);
  }
  const rowIds: string[] = [];
  let afterRowId: string | undefined;
  for (let i = 0; i < rows; i++) {
    const rowId = `apirow-${randomUUID()}`;
    const added = await owner.post(`/projects/${id}/rows`, { rowId, cells: [], afterRowId });
    expect(added.status, 'add row').toBe(200);
    rowIds.push(rowId);
    afterRowId = rowId;
  }
  return {
    id,
    fieldId,
    rowIds,
    owner,
    editor,
    viewer,
    remove: async () => void (await owner.delete(`/projects/${id}`)),
  };
}
