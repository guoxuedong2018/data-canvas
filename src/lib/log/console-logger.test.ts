// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const files = vi.hoisted(() => ({
  mkdirSync: vi.fn(),
  readdirSync: vi.fn(() => []),
  createWriteStream: vi.fn(),
  unlinkSync: vi.fn(),
  symlinkSync: vi.fn(),
}));
vi.mock('node:fs', () => ({ default: files }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.resetModules();
});

describe('optional console file logging', () => {
  it('keeps the terminal unchanged when the log directory cannot be created', async () => {
    files.mkdirSync.mockImplementationOnce(() => {
      throw new Error('EACCES');
    });
    const originalWrite = process.stdout.write;
    const { patchStdioToFile } = await import('./console-logger');
    expect(() => patchStdioToFile('/unavailable/logs')).not.toThrow();
    expect(process.stdout.write).toBe(originalWrite);
    expect(files.createWriteStream).not.toHaveBeenCalled();
  });

  it('survives asynchronous stream errors and continues writing to the terminal', async () => {
    const stream = Object.assign(new EventEmitter(), { write: vi.fn(), end: vi.fn() });
    files.createWriteStream.mockReturnValue(stream);
    const terminal = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const { patchStdioToFile } = await import('./console-logger');
    patchStdioToFile('/logs');
    process.stdout.write('before failure\n');
    expect(stream.write).toHaveBeenCalledWith('before failure\n');
    expect(() => stream.emit('error', new Error('ENOSPC'))).not.toThrow();
    stream.write.mockClear();
    process.stdout.write('after failure\n');
    expect(terminal).toHaveBeenLastCalledWith('after failure\n');
    expect(stream.write).not.toHaveBeenCalled();
  });
});
