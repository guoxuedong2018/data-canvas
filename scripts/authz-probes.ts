/**
 * 授权探针：SSE / WebSocket join / 单格写入 / 上传 的成员与角色校验
 *
 * 仓库还没有测试框架，这个脚本用真实的 HTTP / SSE / WebSocket 请求验证：
 *   非成员与 viewer 被拒绝，editor 照常可用。
 *
 * 用法（只对隔离的测试库实例运行，不要指向开发库或生产环境）:
 *   APP_URL=http://127.0.0.1:3100 WS_URL=ws://127.0.0.1:3101 npx tsx scripts/authz-probes.ts
 *
 * 前提：三个已存在的测试账号（默认 a@test.com / b@test.com / c@test.com，密码 123456），
 * 可用 PROBE_OWNER / PROBE_EDITOR / PROBE_OUTSIDER / PROBE_PASSWORD 覆盖。
 * 角色安排：owner 建项目 P；editor 是 P 的 editor；outsider 先是非成员，随后被加为 viewer，最后被移除。
 * 脚本只操作自己创建的两个临时项目，结束时删除。
 */

import WebSocket from 'ws';

const APP_URL = process.env.APP_URL;
const WS_URL = process.env.WS_URL;
const PASSWORD = process.env.PROBE_PASSWORD || '123456';
const ACCOUNTS = {
  owner: process.env.PROBE_OWNER || 'a@test.com',
  editor: process.env.PROBE_EDITOR || 'b@test.com',
  outsider: process.env.PROBE_OUTSIDER || 'c@test.com',
};

if (!APP_URL || !WS_URL) {
  console.error('APP_URL and WS_URL are required, e.g. APP_URL=http://127.0.0.1:3100 WS_URL=ws://127.0.0.1:3101');
  process.exit(2);
}

// ============== 结果记录 ==============

let currentSection = '';
const failures: string[] = [];
let passed = 0;

function section(title: string) {
  currentSection = title;
  console.log(`\n== ${title}`);
}

function check(name: string, ok: boolean, actual: string) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}  →  ${actual}`);
  if (ok) passed++;
  else failures.push(`${currentSection}: ${name} (${actual})`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ============== HTTP ==============

interface ApiResult {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

async function api(method: string, path: string, token?: string, body?: unknown): Promise<ApiResult> {
  const res = await fetch(`${APP_URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function login(email: string): Promise<{ id: string; token: string }> {
  const { status, json } = await api('POST', '/api/auth/login', undefined, { email, password: PASSWORD });
  if (status !== 200 || !json?.accessToken) throw new Error(`login failed for ${email}: ${status}`);
  return { id: json.id, token: json.accessToken };
}

async function upload(token: string, projectId?: string): Promise<ApiResult> {
  const form = new FormData();
  form.append('file', new Blob(['authz probe'], { type: 'text/plain' }), 'authz-probe.txt');
  if (projectId) form.append('projectId', projectId);
  const res = await fetch(`${APP_URL}/api/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function cellValue(token: string, projectId: string, rowId: string, fieldId: string): Promise<unknown> {
  // 行数据由分页接口返回：{ rows: [{ id, [fieldId]: value }], ... }
  const { json } = await api('GET', `/api/projects/${projectId}/rows?limit=50`, token);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json?.rows?.find((r: any) => r.id === rowId)?.[fieldId];
}

// ============== SSE ==============

interface SseHandle {
  status: number;
  waitFor: (type: string, ms: number) => Promise<unknown | null>;
  waitForEnd: (ms: number) => Promise<boolean>;
  close: () => void;
}

async function openSse(path: string, headers: Record<string, string> = {}): Promise<SseHandle> {
  const abort = new AbortController();
  const res = await fetch(`${APP_URL}${path}`, { headers, signal: abort.signal });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const events: any[] = [];
  let ended = false;

  if (res.status === 200 && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            if (frame.startsWith('data: ')) {
              try {
                events.push(JSON.parse(frame.slice(6)));
              } catch {}
            }
          }
        }
      } catch {}
      ended = true;
    })();
  } else {
    ended = true;
    await res.body?.cancel().catch(() => {});
  }

  const poll = async <T>(read: () => T | null, ms: number): Promise<T | null> => {
    const deadline = Date.now() + ms;
    for (;;) {
      const found = read();
      if (found !== null) return found;
      if (Date.now() > deadline) return null;
      await sleep(50);
    }
  };

  return {
    status: res.status,
    waitFor: (type, ms) => poll(() => events.find((e) => e?.type === type) ?? null, ms),
    waitForEnd: async (ms) => (await poll(() => (ended ? true : null), ms)) === true,
    close: () => abort.abort(),
  };
}

// ============== WebSocket ==============

interface WsHandle {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  waitFor: (match: (msg: any) => boolean, ms: number) => Promise<any | null>;
  send: (type: string, payload: Record<string, unknown>) => void;
  isOpen: () => boolean;
  close: () => void;
}

function openWs(accessToken: string): Promise<WsHandle> {
  return new Promise((resolve, reject) => {
    // 浏览器通过 Sec-WebSocket-Protocol 传 token；这里用服务端同样支持的 query 回退方式
    const ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(accessToken)}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const messages: any[] = [];
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        // 批量消息展开，便于匹配
        if (msg?.type === 'batch' && Array.isArray(msg.payload?.messages)) messages.push(...msg.payload.messages);
        else messages.push(msg);
      } catch {}
    });
    ws.on('error', reject);
    ws.on('open', () =>
      resolve({
        waitFor: async (match, ms) => {
          const deadline = Date.now() + ms;
          for (;;) {
            const found = messages.find(match);
            if (found) return found;
            if (Date.now() > deadline) return null;
            await sleep(50);
          }
        },
        send: (type, payload) => ws.send(JSON.stringify({ type, payload })),
        isOpen: () => ws.readyState === WebSocket.OPEN,
        close: () => ws.close(),
      }),
    );
  });
}

// ============== 探针 ==============

async function main() {
  console.log(`APP_URL=${APP_URL}  WS_URL=${WS_URL}`);

  const owner = await login(ACCOUNTS.owner);
  const editor = await login(ACCOUNTS.editor);
  const outsider = await login(ACCOUNTS.outsider);

  const createdProjects: Array<{ id: string; token: string }> = [];

  try {
    // ---- 准备：项目 P（owner 所有，editor 为 editor）与项目 Q（outsider 所有，提供"别的项目"的行与字段）
    const p = await api('POST', '/api/projects', owner.token, { name: `authz-probe-P-${Date.now()}` });
    if (p.status !== 201) throw new Error(`create project P failed: ${p.status}`);
    const P = p.json.id as string;
    createdProjects.push({ id: P, token: owner.token });
    const pField = p.json.fields[0].id as string;
    const pRow = `probe-row-p-${Date.now()}`;
    await api('POST', `/api/projects/${P}/rows`, owner.token, {
      rowId: pRow,
      cells: [{ fieldId: pField, value: 'original' }],
    });
    const added = await api('POST', `/api/projects/${P}/members`, owner.token, {
      userEmail: ACCOUNTS.editor,
      role: 'editor',
    });
    if (added.status >= 300) throw new Error(`add editor failed: ${added.status}`);

    const q = await api('POST', '/api/projects', outsider.token, { name: `authz-probe-Q-${Date.now()}` });
    if (q.status !== 201) throw new Error(`create project Q failed: ${q.status}`);
    const Q = q.json.id as string;
    createdProjects.push({ id: Q, token: outsider.token });
    const qField = q.json.fields[0].id as string;
    const qRow = `probe-row-q-${Date.now()}`;
    await api('POST', `/api/projects/${Q}/rows`, outsider.token, {
      rowId: qRow,
      cells: [{ fieldId: qField, value: 'q-original' }],
    });

    const tokenFor = async (who: { token: string }, projectId: string) =>
      (await api('POST', `/api/projects/${projectId}/realtime-token`, who.token)).json?.token as string;

    // ------------------------------------------------------------------
    section('realtime-token 签发（SSE 与 WS join 共用的项目令牌）');
    {
      const anon = await api('POST', `/api/projects/${P}/realtime-token`);
      check('未登录 → 401', anon.status === 401, `HTTP ${anon.status}`);
      const non = await api('POST', `/api/projects/${P}/realtime-token`, outsider.token);
      check('非成员 → 403', non.status === 403, `HTTP ${non.status} ${JSON.stringify(non.json)}`);
      const ok = await api('POST', `/api/projects/${P}/realtime-token`, editor.token);
      check(
        'editor → 200 且返回 token',
        ok.status === 200 && typeof ok.json?.token === 'string',
        `HTTP ${ok.status} expiresIn=${ok.json?.expiresIn}`,
      );
      const asBearer = await api('GET', `/api/projects/${P}`, ok.json?.token);
      check('项目令牌不能当作 Bearer access token 使用 → 401', asBearer.status === 401, `HTTP ${asBearer.status}`);
    }

    // ------------------------------------------------------------------
    section('缺陷 1：SSE /api/projects/{id}/events');
    {
      const spoof = await openSse(`/api/projects/${P}/events?userId=${encodeURIComponent(owner.id)}`);
      check('只带 ?userId=<owner>（原绕过方式）→ 401', spoof.status === 401, `HTTP ${spoof.status}`);
      spoof.close();

      const nonMember = await openSse(`/api/projects/${P}/events`, { Authorization: `Bearer ${outsider.token}` });
      check('非成员用自己的 access token → 403', nonMember.status === 403, `HTTP ${nonMember.status}`);
      nonMember.close();

      const qToken = await tokenFor(outsider, Q);
      const wrongProject = await openSse(`/api/projects/${P}/events?token=${encodeURIComponent(qToken)}`);
      check('非成员拿自己项目 Q 的令牌订阅 P → 401', wrongProject.status === 401, `HTTP ${wrongProject.status}`);
      wrongProject.close();

      const forged = await openSse(`/api/projects/${P}/events?token=${encodeURIComponent(outsider.token)}`);
      check('把 access token 当项目令牌 → 401', forged.status === 401, `HTTP ${forged.status}`);
      forged.close();

      const stream = await openSse(`/api/projects/${P}/events?token=${encodeURIComponent(await tokenFor(editor, P))}`);
      const connected = await stream.waitFor('connected', 3000);
      check(
        'editor 用项目令牌 → 200 并收到 connected',
        stream.status === 200 && !!connected,
        `HTTP ${stream.status} connected=${!!connected}`,
      );
      await api('PATCH', `/api/projects/${P}/cells`, owner.token, { rowId: pRow, fieldId: pField, value: 'sse-check' });
      const evt = await stream.waitFor('cell-updated', 3000);
      check('editor 的事件流收到项目事件 cell-updated', !!evt, `event=${JSON.stringify(evt)}`);
      stream.close();
    }

    // ------------------------------------------------------------------
    section('缺陷 2：WebSocket join');
    {
      const ownerWs = await openWs(owner.token);
      ownerWs.send('join', {
        userId: owner.id,
        userName: 'owner',
        projectId: P,
        projectToken: await tokenFor(owner, P),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const inRoom = (userId: string) => (m: any) =>
        m.type === 'users-update' && m.payload.users.some((u: any) => u.userId === userId);
      check(
        'owner 带项目令牌 join → 进入房间',
        !!(await ownerWs.waitFor(inRoom(owner.id), 3000)),
        'users-update 含 owner',
      );

      const outsiderWs = await openWs(outsider.token);
      outsiderWs.send('join', { userId: outsider.id, userName: 'outsider', projectId: P });
      const noToken = await outsiderWs.waitFor((m) => m.type === 'join-error', 3000);
      check(
        '非成员 join 不带令牌（原攻击方式）→ join-error',
        noToken?.payload?.code === 'PROJECT_TOKEN_REQUIRED',
        JSON.stringify(noToken?.payload),
      );

      outsiderWs.send('join', {
        userId: outsider.id,
        userName: 'outsider',
        projectId: P,
        projectToken: await tokenFor(outsider, Q),
        _messageId: 'wrong-project',
      });
      const wrongProject = await outsiderWs.waitFor(
        (m) => m.type === 'join-error' && m.payload._messageId === 'wrong-project',
        3000,
      );
      check(
        '非成员用项目 Q 的令牌 join P → join-error',
        wrongProject?.payload?.code === 'PROJECT_TOKEN_INVALID',
        JSON.stringify(wrongProject?.payload?.code),
      );

      outsiderWs.send('join', {
        userId: outsider.id,
        userName: 'outsider',
        projectId: P,
        projectToken: await tokenFor(editor, P),
        _messageId: 'stolen',
      });
      const stolen = await outsiderWs.waitFor(
        (m) => m.type === 'join-error' && m.payload._messageId === 'stolen',
        3000,
      );
      check(
        '非成员用 editor 的 P 令牌 join（令牌绑定用户）→ join-error',
        stolen?.payload?.code === 'PROJECT_TOKEN_INVALID',
        JSON.stringify(stolen?.payload?.code),
      );

      outsiderWs.send('join', {
        userId: outsider.id,
        userName: 'outsider',
        projectId: P,
        projectToken: outsider.token,
        _messageId: 'access-token',
      });
      const wrongType = await outsiderWs.waitFor(
        (m) => m.type === 'join-error' && m.payload._messageId === 'access-token',
        3000,
      );
      check(
        '把 access token 当项目令牌 join → join-error',
        wrongType?.payload?.code === 'PROJECT_TOKEN_INVALID',
        JSON.stringify(wrongType?.payload?.code),
      );

      const editorWs = await openWs(editor.token);
      editorWs.send('join', {
        userId: editor.id,
        userName: 'editor',
        projectId: P,
        projectToken: await tokenFor(editor, P),
      });
      check(
        'editor 带项目令牌 join → 进入房间',
        !!(await editorWs.waitFor(inRoom(editor.id), 3000)),
        'users-update 含 editor',
      );

      ownerWs.send('cell-update', { rowId: pRow, fieldId: pField, value: 'relay-check' });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isRelay = (m: any) => m.type === 'cell-update' && m.payload.value === 'relay-check';
      check(
        'editor 收到 owner 的 cell-update 转发',
        !!(await editorWs.waitFor(isRelay, 3000)),
        'cell-update relay-check',
      );
      const leaked = await outsiderWs.waitFor((m) => isRelay(m) || m.type === 'users-update', 1000);
      check(
        '被拒绝的非成员收不到 P 的任何房间消息',
        !leaked,
        leaked ? `泄漏: ${JSON.stringify(leaked)}` : '1s 内无消息',
      );

      outsiderWs.send('join', {
        userId: outsider.id,
        userName: 'outsider',
        projectId: Q,
        projectToken: await tokenFor(outsider, Q),
      });
      const ownRoom = await outsiderWs.waitFor(inRoom(outsider.id), 3000);
      check(
        'join 被拒后连接未被关闭，仍可加入自己有权限的项目 Q',
        outsiderWs.isOpen() && !!ownRoom,
        `open=${outsiderWs.isOpen()} joinedQ=${!!ownRoom}`,
      );

      ownerWs.close();
      editorWs.close();
      outsiderWs.close();
    }

    // ------------------------------------------------------------------
    section('缺陷 3：PATCH /api/projects/{id}/cells');
    {
      const non = await api('PATCH', `/api/projects/${P}/cells`, outsider.token, {
        rowId: pRow,
        fieldId: pField,
        value: 'by-non-member',
      });
      check('非成员写入 → 403', non.status === 403, `HTTP ${non.status}`);

      await api('POST', `/api/projects/${P}/members`, owner.token, { userEmail: ACCOUNTS.outsider, role: 'viewer' });
      const before = await cellValue(owner.token, P, pRow, pField);
      const viewer = await api('PATCH', `/api/projects/${P}/cells`, outsider.token, {
        rowId: pRow,
        fieldId: pField,
        value: 'by-viewer',
      });
      const after = await cellValue(owner.token, P, pRow, pField);
      check(
        'viewer 写入 → 403 且值未变',
        viewer.status === 403 && typeof before === 'string' && after === before,
        `HTTP ${viewer.status} value=${JSON.stringify(after)}`,
      );

      const ed = await api('PATCH', `/api/projects/${P}/cells`, editor.token, {
        rowId: pRow,
        fieldId: pField,
        value: 'by-editor',
      });
      const edValue = await cellValue(owner.token, P, pRow, pField);
      check(
        'editor 写入 → 200 且已落库',
        ed.status === 200 && ed.json?.success === true && edValue === 'by-editor',
        `HTTP ${ed.status} ${JSON.stringify(ed.json)} value=${JSON.stringify(edValue)}`,
      );

      const crossRow = await api('PATCH', `/api/projects/${P}/cells`, editor.token, {
        rowId: qRow,
        fieldId: pField,
        value: 'cross-row',
      });
      check(
        'editor 经 P 写项目 Q 的 rowId → 403',
        crossRow.status === 403,
        `HTTP ${crossRow.status} ${JSON.stringify(crossRow.json)}`,
      );
      const crossBoth = await api('PATCH', `/api/projects/${P}/cells`, editor.token, {
        rowId: qRow,
        fieldId: qField,
        value: 'cross-both',
      });
      const qValue = await cellValue(outsider.token, Q, qRow, qField);
      check(
        'editor 经 P 写项目 Q 的 rowId+fieldId → 403 且 Q 的值未变',
        crossBoth.status === 403 && qValue === 'q-original',
        `HTTP ${crossBoth.status} Q.value=${JSON.stringify(qValue)}`,
      );

      const gone = await api('PATCH', `/api/projects/${P}/cells`, editor.token, {
        rowId: 'probe-row-does-not-exist',
        fieldId: pField,
        value: 'x',
      });
      check(
        '行已不存在（并发删除）→ 保持原有的 200 skipped',
        gone.status === 200 && gone.json?.skipped === true,
        `HTTP ${gone.status} ${JSON.stringify(gone.json)}`,
      );
      const objectId = await api('PATCH', `/api/projects/${P}/cells`, editor.token, {
        rowId: { not: '' },
        fieldId: pField,
        value: 'x',
      });
      check('rowId 不是字符串 → 400', objectId.status === 400, `HTTP ${objectId.status}`);
    }

    // ------------------------------------------------------------------
    section('上传：POST /api/upload 的 projectId 前缀（此时 outsider 是 P 的 viewer）');
    {
      const viewerUp = await upload(outsider.token, P);
      check('viewer 以 P 为前缀上传 → 403', viewerUp.status === 403, `HTTP ${viewerUp.status}`);
      const foreignUp = await upload(editor.token, Q);
      check('非成员以 Q 为前缀上传 → 403', foreignUp.status === 403, `HTTP ${foreignUp.status}`);
      const editorUp = await upload(editor.token, P);
      check(
        'editor 以 P 为前缀上传 → 200，key 以项目 id 开头',
        editorUp.status === 200 && String(editorUp.json?.key).startsWith(`${P}/`),
        `HTTP ${editorUp.status} key=${editorUp.json?.key}`,
      );
      const noPrefix = await upload(outsider.token);
      check('不带 projectId 的上传行为不变 → 200', noPrefix.status === 200, `HTTP ${noPrefix.status}`);
    }

    // ------------------------------------------------------------------
    section('SSE：成员被移除后（outsider 此时是 P 的 viewer）');
    {
      const viewerToken = await tokenFor(outsider, P);
      const stream = await openSse(`/api/projects/${P}/events?token=${encodeURIComponent(viewerToken)}`);
      const connected = await stream.waitFor('connected', 3000);
      check('viewer 可以订阅 → 200', stream.status === 200 && !!connected, `HTTP ${stream.status}`);

      const removed = await api(
        'DELETE',
        `/api/projects/${P}/members?memberId=${encodeURIComponent(outsider.id)}`,
        owner.token,
      );
      const ended = await stream.waitForEnd(5000);
      check(
        '被移出项目后，已打开的事件流被服务端关闭',
        removed.status === 200 && ended,
        `remove=HTTP ${removed.status} streamEnded=${ended}`,
      );
      stream.close();

      const replay = await openSse(`/api/projects/${P}/events?token=${encodeURIComponent(viewerToken)}`);
      check('用尚未过期的旧令牌重连 → 403', replay.status === 403, `HTTP ${replay.status}`);
      replay.close();
    }
  } finally {
    for (const project of createdProjects) {
      const del = await api('DELETE', `/api/projects/${project.id}`, project.token);
      console.log(`\ncleanup: DELETE /api/projects/${project.id} → HTTP ${del.status}`);
    }
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    failures.forEach((f) => console.log(`  FAILED: ${f}`));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('probe run aborted:', error);
  process.exit(2);
});
