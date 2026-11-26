import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');
const script = readFileSync(path.join(root, 'scripts/start.js'), 'utf8');

function boot(files: string[], service = 'app') {
  const existing = new Set(files.map((file) => path.join(root, file)));
  const copy = vi.fn();
  const children: Array<EventEmitter & { kill: ReturnType<typeof vi.fn> }> = [];
  const spawn = vi.fn(() => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    children.push(child);
    return child;
  });
  const process = Object.assign(new EventEmitter(), {
    env: { SERVICE_TYPE: service },
    execPath: '/runtime/node',
    exit: vi.fn(),
    exitCode: 0,
  });
  runInNewContext(script, {
    __dirname: path.join(root, 'scripts'),
    process,
    console: { log: vi.fn(), error: vi.fn() },
    require: (module: string) => {
      if (module === 'node:child_process') return { spawn };
      if (module === 'node:fs') return { existsSync: (file: string) => existing.has(file), cpSync: copy };
      if (module === 'node:path') return path;
      throw new Error(`Unexpected module: ${module}`);
    },
  });
  return { existing, copy, spawn, children, process };
}

describe('service startup', () => {
  it('starts source-checkout standalone output with its static and public assets', () => {
    const { spawn, copy } = boot(['.next/standalone/server.js', '.next/BUILD_ID', '.next/static', 'public']);
    expect(spawn).toHaveBeenCalledWith('/runtime/node', [path.join(root, '.next/standalone/server.js')], {
      cwd: root,
      stdio: 'inherit',
      env: { SERVICE_TYPE: 'app' },
    });
    expect(copy).toHaveBeenCalledWith(
      path.join(root, '.next/static'),
      path.join(root, '.next/standalone/.next/static'),
      {
        recursive: true,
      },
    );
    expect(copy).toHaveBeenCalledWith(path.join(root, 'public'), path.join(root, '.next/standalone/public'), {
      recursive: true,
    });
  });

  it('starts already packaged standalone output directly', () => {
    const { spawn, copy } = boot(['server.js', '.next/BUILD_ID']);
    expect(spawn.mock.calls[0]).toEqual(['/runtime/node', ['server.js'], expect.any(Object)]);
    expect(copy).not.toHaveBeenCalled();
  });

  it('rejects an incomplete standalone package immediately', () => {
    const { spawn, process } = boot(['server.js']);
    expect(spawn).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it('chooses the standalone entry point after a first build', () => {
    const { spawn, existing, children } = boot([]);
    expect(spawn.mock.calls[0]).toEqual(['npm', ['run', 'build'], expect.any(Object)]);
    existing.add(path.join(root, '.next/standalone/server.js'));
    existing.add(path.join(root, '.next/BUILD_ID'));
    children[0].emit('exit', 0, null);
    expect(spawn.mock.calls[1]).toEqual([
      '/runtime/node',
      [path.join(root, '.next/standalone/server.js')],
      expect.any(Object),
    ]);
  });

  it.each(['ws', 'combined'])('uses installed tsx for %s without a registry lookup', (service) => {
    const { spawn } = boot([], service);
    expect(spawn.mock.calls[0]).toEqual([
      '/runtime/node',
      [
        path.join(root, 'node_modules/tsx/dist/cli.mjs'),
        `server/${service === 'ws' ? 'websocket' : 'custom'}-server.ts`,
      ],
      expect.any(Object),
    ]);
  });

  it('forwards termination and preserves failure exit status', () => {
    const { process, children } = boot(['server.js', '.next/BUILD_ID']);
    process.emit('SIGTERM');
    expect(children[0].kill).toHaveBeenCalledWith('SIGTERM');
    children[0].emit('exit', null, 'SIGTERM');
    expect(process.exit).toHaveBeenCalledWith(143);
    expect(process.listenerCount('SIGTERM')).toBe(0);
  });
});
