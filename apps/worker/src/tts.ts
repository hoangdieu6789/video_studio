import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseVieneuReply, vieneuRequest } from '@vs/core';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'python', 'vieneu_sidecar.py');
const IDLE_MS = 10 * 60_000;
const LOAD_TIMEOUT_MS = 10 * 60_000; // first run downloads the model (~1 GB)
const REQUEST_TIMEOUT_MS = 3 * 60_000;

/**
 * Keeps one VieNeu-TTS Python process alive while voices are being made (the model takes a few
 * seconds to load), and stops it after 10 idle minutes to free memory.
 */
export class VieneuSidecar {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<string, { resolve: () => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private idle: NodeJS.Timeout | null = null;

  constructor(private python: string) {}

  available(): boolean {
    return fs.existsSync(this.python);
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    if (!this.available()) {
      const e = Object.assign(new Error(`VieNeu Python not found at ${this.python}`), { code: 'ENOENT' });
      return Promise.reject(e);
    }
    this.ready = new Promise<void>((resolve, reject) => {
      const child = spawn(this.python, [SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONUNBUFFERED: '1', HF_HUB_DISABLE_TELEMETRY: '1' } });
      this.child = child;
      let stderr = '';
      const timer = setTimeout(() => reject(new Error('VieNeu took too long to load')), LOAD_TIMEOUT_MS);
      child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-2000)));
      readline.createInterface({ input: child.stdout }).on('line', (line) => {
        const r = parseVieneuReply(line);
        if (!r) return;
        if (r.ready) {
          clearTimeout(timer);
          resolve();
          return;
        }
        const p = r.id ? this.pending.get(r.id) : undefined;
        if (!p) return;
        this.pending.delete(r.id!);
        clearTimeout(p.timer);
        if (r.ok) p.resolve();
        else p.reject(new Error(`VieNeu: ${r.error ?? 'failed'}`));
      });
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        const err = new Error(`VieNeu stopped (exit ${code}): ${stderr.trim().split('\n').slice(-3).join(' ')}`);
        reject(err);
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(err);
        }
        this.pending.clear();
        this.child = null;
        this.ready = null;
      });
    });
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  async synthesize(text: string, voice: string, out: string, refAudio?: string): Promise<void> {
    await this.start();
    if (this.idle) clearTimeout(this.idle);
    const id = randomUUID();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('VieNeu took too long for one sentence'));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.child!.stdin.write(vieneuRequest({ id, text, voice, out, refAudio }));
    });
    this.idle = setTimeout(() => this.stop(), IDLE_MS);
    this.idle.unref();
  }

  stop(): void {
    this.child?.kill();
    this.child = null;
    this.ready = null;
  }
}

type KokoroModel = { generate: (text: string, o: { voice: string }) => Promise<{ save: (file: string) => Promise<void> }> };

/** Kokoro-82M through kokoro-js (ONNX in Node). Loaded on first use (downloads ~90 MB once). */
export class KokoroEngine {
  private model: Promise<KokoroModel> | null = null;

  /** `cacheDir`: where the model is kept (default would be inside node_modules, lost on reinstall). */
  constructor(private cacheDir: string) {}

  private load(): Promise<KokoroModel> {
    if (!this.model) {
      this.model = (async () => {
        const { env } = await import('@huggingface/transformers');
        env.cacheDir = this.cacheDir;
        const { KokoroTTS } = await import('kokoro-js');
        return (await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' })) as unknown as KokoroModel;
      })();
      this.model.catch(() => {
        this.model = null;
      });
    }
    return this.model;
  }

  async synthesize(text: string, voice: string, out: string): Promise<void> {
    const tts = await this.load();
    const audio = await tts.generate(text, { voice });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await audio.save(out);
  }
}
