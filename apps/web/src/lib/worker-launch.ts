import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { canLaunchWorker } from '@vs/core';
import { config } from './server.ts';
import { checkHealth } from './health.ts';

const LAUNCH_FILE = 'worker.launch';

/** The repo folder (has pnpm-workspace.yaml), found from the web app's folder. */
function workspaceRoot(start = process.cwd()): string | null {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/**
 * Start the worker from the app, so no Terminal is needed. It runs detached (keeps running if the
 * web app restarts) and logs to <data>/logs/worker.log. A launch stamp stops double starts.
 */
export function launchWorker(): { started: boolean; reason?: 'running' | 'starting' | 'notFound' } {
  const stamp = path.join(config.dataDir, LAUNCH_FILE);
  const lastLaunchAt = fs.existsSync(stamp) ? fs.statSync(stamp).mtimeMs : null;
  const online = checkHealth().worker;
  if (!canLaunchWorker({ online, lastLaunchAt, now: Date.now() })) return { started: false, reason: online ? 'running' : 'starting' };

  const root = workspaceRoot();
  const dir = root && path.join(root, 'apps', 'worker');
  const tsx = dir && path.join(dir, 'node_modules', '.bin', 'tsx');
  if (!dir || !tsx || !fs.existsSync(tsx)) return { started: false, reason: 'notFound' };

  const logs = path.join(config.dataDir, 'logs');
  fs.mkdirSync(logs, { recursive: true });
  const log = fs.openSync(path.join(logs, 'worker.log'), 'a');
  fs.writeFileSync(stamp, new Date().toISOString());
  const child = spawn(tsx, ['src/main.ts'], {
    cwd: dir,
    detached: true,
    stdio: ['ignore', log, log],
    // Same data folder and port as this web app.
    env: { ...process.env, VS_DATA_DIR: config.dataDir, VS_PORT: String(config.port) },
  });
  child.unref();
  fs.closeSync(log);
  return { started: true };
}
