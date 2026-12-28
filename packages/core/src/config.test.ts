import { describe, expect, it } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, autoConcurrency, dataPaths, findWorkspaceEnv } from './config.ts';

describe('loadConfig', () => {
  it('has sensible local defaults', () => {
    const c = loadConfig({});
    expect(c.dataDir).toBe(path.join(os.homedir(), 'VideoStudio'));
    expect(c.port).toBe(4700);
    expect(c.internalUrl).toBe('http://127.0.0.1:4700');
    expect(c.defaultLocale).toBe('en');
    expect(c.geminiApiKey).toBeNull();
  });

  it('reads env vars and expands ~', () => {
    const c = loadConfig({ VS_DATA_DIR: '~/x', VS_PORT: '5000', VS_RENDER_CONCURRENCY: '6', GEMINI_API_KEY: 'k', VS_LOCALE: 'vi' });
    expect(c.dataDir).toBe(path.join(os.homedir(), 'x'));
    expect(c.port).toBe(5000);
    expect(c.internalUrl).toBe('http://127.0.0.1:5000');
    expect(c.renderConcurrency).toBe(6);
    expect(c.geminiApiKey).toBe('k');
    expect(c.defaultLocale).toBe('vi');
  });

  it('rejects a bad port', () => {
    expect(() => loadConfig({ VS_PORT: 'abc' })).toThrow(/VS_PORT/);
  });
  it('reads the USD to VND rate for TikTok Shop commission (default 26,000)', () => {
    expect(loadConfig({}).usdVnd).toBe(26_000);
    expect(loadConfig({ VS_USD_VND: '25400' }).usdVnd).toBe(25_400);
    expect(() => loadConfig({ VS_USD_VND: '-1' })).toThrow(/VS_USD_VND/);
  });
});

describe('autoConcurrency', () => {
  it('leaves headroom and caps the value', () => {
    expect(autoConcurrency(15)).toBe(8);
    expect(autoConcurrency(8)).toBe(6);
    expect(autoConcurrency(4)).toBe(2);
    expect(autoConcurrency(1)).toBe(1);
  });
});

describe('findWorkspaceEnv', () => {
  it('finds the .env next to pnpm-workspace.yaml from a nested folder', async () => {
    const fs = await import('node:fs');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-env-'));
    fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: []');
    fs.writeFileSync(path.join(root, '.env'), 'X=1');
    fs.mkdirSync(path.join(root, 'apps/web'), { recursive: true });
    expect(findWorkspaceEnv(path.join(root, 'apps/web'))).toBe(path.join(root, '.env'));
    fs.rmSync(path.join(root, '.env'));
    expect(findWorkspaceEnv(path.join(root, 'apps/web'))).toBeNull();
    fs.rmSync(root, { recursive: true });
  });
});

describe('voice settings', () => {
  it('finds the VieNeu Python inside the data folder by default', () => {
    const c = loadConfig({ HOME: '/Users/x', VS_DATA_DIR: '/data' });
    expect(c.vieneuPython).toBe('/data/tools/vieneu/.venv/bin/python');
    expect(loadConfig({ VS_VIENEU_PYTHON: '/opt/py' }).vieneuPython).toBe('/opt/py');
    expect(dataPaths('/data').voice).toBe('/data/voice');
  });
});
