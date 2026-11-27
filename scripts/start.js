#!/usr/bin/env node
/** Start the selected service, using the generated standalone server when present. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const workDir = path.resolve(__dirname, '..');
const serviceType = process.env.SERVICE_TYPE || 'app';

function appCommand() {
  // Packaged standalone images already contain server.js, .next and public together.
  if (fs.existsSync(path.join(workDir, 'server.js'))) {
    if (!fs.existsSync(path.join(workDir, '.next', 'BUILD_ID'))) {
      throw new Error('Standalone server.js is missing .next/BUILD_ID; copy the complete standalone output.');
    }
    return [process.execPath, ['server.js']];
  }

  const standalone = path.join(workDir, '.next', 'standalone');
  if (fs.existsSync(path.join(standalone, 'server.js'))) {
    // Next does not copy these directories into standalone. Without them a source
    // checkout starts successfully but every CSS/JS/public request returns 404.
    for (const [source, destination] of [
      ['.next/static', '.next/static'],
      ['public', 'public'],
    ]) {
      const from = path.join(workDir, source);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(standalone, destination), { recursive: true });
    }
    return [process.execPath, [path.join(standalone, 'server.js')]];
  }

  if (fs.existsSync(path.join(workDir, '.next', 'BUILD_ID'))) {
    return [process.execPath, [path.join(workDir, 'node_modules/next/dist/bin/next'), 'start']];
  }
  return null;
}

function run(command, args, onSuccess) {
  console.log(`Starting ${serviceType}: ${command} ${args.join(' ')}`);
  const child = spawn(command, args, { cwd: workDir, stdio: 'inherit', env: process.env });
  const onInterrupt = () => child.kill('SIGINT');
  const onTerminate = () => child.kill('SIGTERM');
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);
  const cleanup = () => {
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
  };
  child.on('error', (error) => {
    cleanup();
    console.error('Service failed to start:', error.message);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    cleanup();
    if (code === 0 && onSuccess) onSuccess();
    else process.exit(code ?? (signal === 'SIGINT' ? 130 : 143));
  });
}

function startApp() {
  const command = appCommand();
  if (!command) throw new Error('Build succeeded but produced no runnable Next.js output.');
  run(...command);
}

try {
  if (serviceType === 'ws' || serviceType === 'websocket' || serviceType === 'combined') {
    const server = serviceType === 'combined' ? 'custom-server.ts' : 'websocket-server.ts';
    run(process.execPath, [path.join(workDir, 'node_modules/tsx/dist/cli.mjs'), `server/${server}`]);
  } else {
    const command = appCommand();
    if (command) run(...command);
    else run('npm', ['run', 'build'], startApp);
  }
} catch (error) {
  console.error('Service failed to start:', error.message);
  process.exitCode = 1;
}
