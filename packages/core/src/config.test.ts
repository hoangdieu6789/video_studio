import { describe, expect, it } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, autoConcurrency } from './config.ts';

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
});

describe('autoConcurrency', () => {
  it('leaves headroom and caps the value', () => {
    expect(autoConcurrency(15)).toBe(8);
    expect(autoConcurrency(8)).toBe(6);
    expect(autoConcurrency(4)).toBe(2);
    expect(autoConcurrency(1)).toBe(1);
  });
});
