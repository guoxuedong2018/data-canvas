// Minimal Chrome DevTools Protocol client built on Node's global WebSocket.
// Used by the dsh co-deploy spike so no browser-automation dependency is added.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launchChrome({ chromePath, port = 9333, width = 1440, height = 900 }) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'dc-baseline-chrome-'));
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    `--window-size=${width},${height}`,
    'about:blank',
  ];
  const proc = spawn(chromePath, args, { stdio: 'ignore' });
  let version = null;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        version = await res.json();
        break;
      }
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  const close = async () => {
    try {
      proc.kill('SIGTERM');
    } catch {
      /* already gone */
    }
    await sleep(500);
    try {
      proc.kill('SIGKILL');
    } catch {
      /* already gone */
    }
    rmSync(userDataDir, { recursive: true, force: true });
  };
  if (!version) {
    await close();
    throw new Error('Chrome DevTools endpoint did not start within 20s');
  }
  return { proc, port, version, close };
}

export async function openPage(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!res.ok) throw new Error(`Cannot open a new target: HTTP ${res.status}`);
  const target = await res.json();
  const client = await connect(target.webSocketDebuggerUrl);
  client.targetId = target.id;
  client.closeTarget = async () => {
    client.close();
    try {
      await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`);
    } catch {
      /* browser gone */
    }
  };
  return client;
}

export function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 0;
    const pending = new Map();
    const listeners = new Map();
    const client = {
      send(method, params = {}, timeoutMs = 30000) {
        const id = ++nextId;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            pending.delete(id);
            rej(new Error(`${method}: CDP timeout after ${timeoutMs}ms`));
          }, timeoutMs);
          pending.set(id, {
            res: (v) => {
              clearTimeout(timer);
              res(v);
            },
            rej: (e) => {
              clearTimeout(timer);
              rej(e);
            },
            method,
          });
        });
      },
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(fn);
        return () => listeners.get(event)?.delete(fn);
      },
      async evaluate(expression, timeoutMs = 15000) {
        const result = await client.send(
          'Runtime.evaluate',
          { expression, returnByValue: true, awaitPromise: true, timeout: timeoutMs },
          timeoutMs + 5000,
        );
        if (result.exceptionDetails) throw new Error(`Runtime.evaluate failed: ${result.exceptionDetails.text}`);
        return result.result.value;
      },
      close() {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      },
    };
    ws.onopen = () => resolve(client);
    ws.onerror = () => reject(new Error(`CDP websocket error for ${wsUrl}`));
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.rej(new Error(`${p.method}: ${msg.error.message}`));
        else p.res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params);
      }
    };
  });
}

export async function waitFor(client, expression, { timeoutMs = 30000, intervalMs = 100 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await client.evaluate(expression, Math.max(1000, Math.min(10000, deadline - Date.now())));
      if (value !== null && value !== undefined && value !== false) return value;
    } catch {
      /* evaluation timed out or the document is navigating; keep polling until the deadline */
    }
    await sleep(intervalMs);
  }
  return null;
}

export async function pressKey(client, { key, code, text, keyCode }) {
  await client.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key,
    code,
    text,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
  });
  await client.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
  });
}

export async function click(client, x, y) {
  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
