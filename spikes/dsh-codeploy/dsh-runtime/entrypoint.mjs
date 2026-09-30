// Runtime container entrypoint for the DC_P2_00 co-deploy spike.
// Starts `dsh --profile web` with the spike patch, forwards its output with the launch token
// redacted, and hands the launch token to the gateway through the per-user launch volume.
// In the target design a runtime manager reads the token from container logs; the spike uses a
// volume so the gateway does not need access to the Docker socket.
import { spawn } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const startedAt = Date.now();
const launchDir = process.env.SPIKE_LAUNCH_DIR || '/launch';
const dsh = '/opt/dsh/node_modules/.bin/dsh';
const args = ['--profile', 'web', '--patch', '/opt/dsh/spike/runtime.patch.yml', '--no-open'];

mkdirSync(launchDir, { recursive: true });
const writeAtomic = (file, content) => {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, file);
};
writeAtomic(join(launchDir, 'ready.json'), JSON.stringify({ ready: false, startedAt: new Date(startedAt).toISOString() }));

const child = spawn(dsh, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
let seen = '';
let announced = false;
const redact = (s) => s.replace(/([?&]token=)[A-Za-z0-9_-]+/g, '$1<redacted>');
const onOutput = (target) => (chunk) => {
  const text = chunk.toString();
  target.write(redact(text));
  if (announced) return;
  seen = (seen + text).slice(-20000);
  const match = /dsh web: (http:\/\/\S+)/.exec(seen);
  if (!match) return;
  const url = new URL(match[1]);
  const token = url.searchParams.get('token');
  if (!token) return;
  announced = true;
  writeAtomic(join(launchDir, 'token'), token);
  writeAtomic(join(launchDir, 'ready.json'), JSON.stringify({
    ready: true,
    startedAt: new Date(startedAt).toISOString(),
    readyAt: new Date().toISOString(),
    readyMs: Date.now() - startedAt,
    printedAuthority: url.host,
  }));
  console.log(JSON.stringify({ event: 'spike-runtime-ready', readyMs: Date.now() - startedAt, printedAuthority: url.host }));
};
child.stdout.on('data', onOutput(process.stdout));
child.stderr.on('data', onOutput(process.stderr));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => {
  console.log(JSON.stringify({ event: 'spike-runtime-exit', code, signal }));
  process.exit(code ?? (signal ? 1 : 0));
});
