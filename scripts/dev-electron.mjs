import { execFileSync, spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';

const require = createRequire(import.meta.url);
const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptsDir, '..');
const viteCli = path.resolve(rootDir, 'node_modules/vite/bin/vite.js');
const tscCli = path.resolve(rootDir, 'node_modules/typescript/bin/tsc');
const electronBinary = require('electron');
const devHost = '127.0.0.1';
const requestedPort = Number.parseInt(process.env.HAPA_DEV_PORT ?? '5173', 10);
const basePort = Number.isFinite(requestedPort) ? requestedPort : 5173;
const mode = process.argv[2] ?? 'dev';
const launcherLockPath = path.join(os.tmpdir(), 'hapa-dev-proto-dev-launcher.pid');
const children = new Set();
let shuttingDown = false;

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function replacePreviousLauncher() {
  let previousPid = 0;
  try {
    previousPid = Number.parseInt(fs.readFileSync(launcherLockPath, 'utf8').trim(), 10);
  } catch {
    // No previous launcher has claimed this app.
  }

  if (isProcessAlive(previousPid)) {
    console.log(`[Lifecycle] Replacing existing hapa-dev-proto launcher (${previousPid}).`);
    try {
      process.kill(previousPid, 'SIGTERM');
    } catch {
      // It may have exited between the liveness check and signal.
    }
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && isProcessAlive(previousPid)) {
      await wait(100);
    }
    if (isProcessAlive(previousPid)) {
      try {
        process.kill(previousPid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
  }

  fs.writeFileSync(launcherLockPath, `${process.pid}\n`, 'utf8');
}

async function stopLegacyElectronInstances() {
  if (process.platform === 'win32') return;

  let processList = '';
  try {
    processList = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  } catch {
    return;
  }

  const stalePids = processList
    .split('\n')
    .map((line) => {
      const match = line.trim().match(/^(\d+)\s+(.+)$/);
      if (!match) return 0;
      const pid = Number.parseInt(match[1], 10);
      const command = match[2];
      return pid !== process.pid && command.startsWith(`${electronBinary} `) ? pid : 0;
    })
    .filter((pid) => pid > 0);

  if (stalePids.length === 0) return;
  console.log(`[Lifecycle] Stopping ${stalePids.length} legacy hapa-dev-proto desktop instance(s).`);
  for (const pid of stalePids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // It may already be closing.
    }
  }

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && stalePids.some(isProcessAlive)) {
    await wait(100);
  }
  for (const pid of stalePids.filter(isProcessAlive)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
}

function releaseLauncherLock() {
  try {
    const ownerPid = Number.parseInt(fs.readFileSync(launcherLockPath, 'utf8').trim(), 10);
    if (ownerPid === process.pid) fs.unlinkSync(launcherLockPath);
  } catch {
    // The next launcher can safely replace a stale or missing lock.
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildEnv(port) {
  const devUrl = `http://${devHost}:${port}`;
  return {
    ...process.env,
    HAPA_DEV_PORT: String(port),
    VITE_DEV_SERVER_URL: devUrl,
    ELECTRON_RENDERER_URL: devUrl,
  };
}

function startProcess(command, args, env) {
  const child = spawn(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env,
  });
  children.add(child);
  child.once('exit', () => {
    children.delete(child);
  });
  return child;
}

function waitForExit(child) {
  return new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      resolve({ code, signal });
    });
  });
}

function stopChild(child) {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }
  child.kill('SIGTERM');
  setTimeout(() => {
    if (child.exitCode === null && !child.killed) {
      child.kill('SIGKILL');
    }
  }, 2000).unref();
}

function stopAllChildren() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  for (const child of children) {
    stopChild(child);
  }
}

function exitWith(code) {
  stopAllChildren();
  releaseLauncherLock();
  setTimeout(() => {
    process.exit(code);
  }, 50).unref();
}

process.on('SIGINT', () => exitWith(130));
process.on('SIGTERM', () => exitWith(143));

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => {
      resolve(false);
    });
    server.listen({ host: devHost, port }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function findAvailablePort(startPort) {
  for (let port = startPort; port < startPort + 100; port += 1) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available dev port found between ${startPort} and ${startPort + 99}.`);
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: devHost, port });
    let settled = false;
    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function waitForPort(port, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) {
      return;
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for dev server on ${devHost}:${port}.`);
}

async function runCommand(command, args, env) {
  const child = startProcess(command, args, env);
  const { code, signal } = await waitForExit(child);
  if (code === 0) {
    return;
  }
  if (signal) {
    throw new Error(`${path.basename(command)} exited with signal ${signal}.`);
  }
  throw new Error(`${path.basename(command)} exited with code ${code}.`);
}

async function buildElectron(env) {
  await runCommand(process.execPath, [tscCli, '-p', 'electron/tsconfig.json'], env);
}

async function launchElectron(env) {
  await buildElectron(env);
  return startProcess(electronBinary, ['.'], env);
}

async function runElectronOnly() {
  const env = buildEnv(basePort);
  await waitForPort(basePort);
  const electron = await launchElectron(env);
  const result = await waitForExit(electron);
  return result.code ?? (result.signal ? 1 : 0);
}

async function runDev() {
  const port = await findAvailablePort(basePort);
  const env = buildEnv(port);
  const vite = startProcess(process.execPath, [viteCli, '--host', devHost, '--port', String(port), '--strictPort'], env);

  await Promise.race([
    waitForPort(port),
    waitForExit(vite).then(({ code, signal }) => {
      if (signal) {
        throw new Error(`Vite exited with signal ${signal}.`);
      }
      throw new Error(`Vite exited with code ${code ?? 1}.`);
    }),
  ]);

  const electron = await launchElectron(env);
  const winner = await Promise.race([
    waitForExit(vite).then((result) => ({ name: 'vite', ...result })),
    waitForExit(electron).then((result) => ({ name: 'electron', ...result })),
  ]);

  if (winner.name === 'vite') {
    stopChild(electron);
  } else {
    stopChild(vite);
  }

  return winner.code ?? (winner.signal ? 1 : 0);
}

async function main() {
  await replacePreviousLauncher();
  await stopLegacyElectronInstances();
  const code = mode === 'electron' ? await runElectronOnly() : await runDev();
  exitWith(code);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  exitWith(1);
});
