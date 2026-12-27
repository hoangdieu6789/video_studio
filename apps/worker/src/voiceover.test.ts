import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClaudeLoginError, dataPaths, openStore, type Store } from '@vs/core';
import { createProject, getVoiceover } from '@vs/timeline';
import { makeVoiceover, type VoiceContext } from './handlers/voiceover.ts';
import { cloneVoice } from './handlers/voiceclone.ts';
import { ideaToVideo } from './handlers/idea.ts';

let dir: string;
let store: Store;
let paths: ReturnType<typeof dataPaths>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-voice-'));
  paths = dataPaths(dir);
  store = openStore(paths.db);
});
afterEach(() => {
  store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function ctx(over: Partial<VoiceContext> = {}) {
  const synth: { engine: string; text: string; voice: string; ref?: string }[] = [];
  const write = (out: string) => {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, 'wav');
  };
  const c: VoiceContext = {
    store,
    paths,
    ffmpeg: async (args) => write(args[args.length - 1]!),
    durationMs: async () => 3500,
    transcribe: async () => [
      { text: 'Bố', startMs: 50, endMs: 300 },
      { text: 'về!', startMs: 300, endMs: 700 },
    ],
    engines: {
      vieneu: async (text, voice, out) => {
        synth.push({ engine: 'vieneu', text, voice: voice.engineVoice, ref: voice.refAudio });
        write(out);
      },
      kokoro: async (text, voice, out) => {
        synth.push({ engine: 'kokoro', text, voice: voice.engineVoice });
        write(out);
      },
    },
    ...over,
  };
  return { c, synth };
}

function project() {
  return store.projects.create('Dad', (id) => createProject({ id, name: 'Dad', assets: [{ id: 'v1', kind: 'video', durationMs: 10_000 }] }));
}

describe('makeVoiceover', () => {
  it('reads the script with the chosen voice, saves an audio asset and returns the new timeline', async () => {
    const p = project();
    const { c, synth } = ctx();
    const r = await makeVoiceover(c, { projectId: p.id, text: 'Bố về rồi. Con mèo chạy ra đón!', voiceId: 'vieneu:Trúc Ly', lang: 'vi', speed: 1.1, duck: true });
    expect(synth).toEqual([{ engine: 'vieneu', text: 'Bố về rồi. Con mèo chạy ra đón!', voice: 'Trúc Ly', ref: undefined }]);
    const asset = store.assets.get(r.assetId)!;
    expect(asset).toMatchObject({ kind: 'audio', origin: 'voice', status: 'ready', durationMs: 3500, hasAudio: true });
    expect(asset.originalPath).toBe(path.join(paths.voice, `${r.assetId}.wav`));
    expect(fs.existsSync(asset.originalPath)).toBe(true);
    expect(getVoiceover(r.timeline)?.assetId).toBe(r.assetId);
    // captions use the script spelling with whisper timings
    expect(r.timeline.captions?.words.map((w) => w.text)).toEqual(['Bố', 'về', 'rồi.', 'Con', 'mèo', 'chạy', 'ra', 'đón!']);
    expect(r.timeline.captions?.words.at(-1)?.endMs).toBe(700);
    expect(r.timeline.disclosure.aiVoice).toBe(true);
    // temporary chunk files are cleaned up
    expect(fs.readdirSync(paths.voice)).toEqual([`${r.assetId}.wav`]);
  });

  it('uses Kokoro for its English voices and splits long scripts', async () => {
    const p = project();
    const { c, synth } = ctx();
    const long = Array.from({ length: 6 }, (_, i) => `This is sentence number ${i + 1} of a fairly long script about a cat.`).join(' ');
    await makeVoiceover(c, { projectId: p.id, text: long, voiceId: 'kokoro:af_heart', lang: 'en', speed: 1, duck: false });
    expect(synth.length).toBeGreaterThan(1);
    expect(synth.every((s) => s.engine === 'kokoro' && s.voice === 'af_heart')).toBe(true);
  });

  it('rejects unknown voices, empty scripts and a voice that does not speak the language', async () => {
    const p = project();
    const { c } = ctx();
    await expect(makeVoiceover(c, { projectId: p.id, text: 'x', voiceId: 'nope', lang: 'en', speed: 1, duck: false })).rejects.toThrow(/voice/);
    await expect(makeVoiceover(c, { projectId: p.id, text: '   ', voiceId: 'kokoro:af_heart', lang: 'en', speed: 1, duck: false })).rejects.toThrow(/script/);
    await expect(makeVoiceover(c, { projectId: p.id, text: 'Xin chào', voiceId: 'kokoro:af_heart', lang: 'vi', speed: 1, duck: false })).rejects.toThrow(/Vietnamese/);
  });

  it('explains how to install VieNeu when the sidecar is missing', async () => {
    const p = project();
    const { c } = ctx({
      engines: {
        vieneu: async () => {
          throw Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
        },
        kokoro: async () => {},
      },
    });
    await expect(makeVoiceover(c, { projectId: p.id, text: 'Xin chào', voiceId: 'vieneu:Trúc Ly', lang: 'vi', speed: 1, duck: false })).rejects.toThrow(/setup-voices/);
  });
});

describe('cloned voices', () => {
  function upload() {
    fs.mkdirSync(path.join(paths.voice, 'refs'), { recursive: true });
    const v = store.voices.create({ name: 'Giọng của tôi', gender: 'male', refPath: (id) => path.join(paths.voice, 'refs', `${id}.webm`) });
    fs.writeFileSync(v.refPath, 'webm');
    return v;
  }

  it('cleans the recording, makes a preview with the cloned voice and marks it ready', async () => {
    const v = upload();
    const { c, synth } = ctx();
    await cloneVoice(c, v.id);
    const got = store.voices.get(v.id)!;
    expect(got.status).toBe('ready');
    expect(got.refPath).toBe(path.join(paths.voice, 'refs', `${v.id}.wav`));
    expect(fs.existsSync(path.join(paths.voice, 'refs', `${v.id}.webm`))).toBe(false);
    expect(got.previewPath && fs.existsSync(got.previewPath)).toBe(true);
    expect(synth[0]).toMatchObject({ engine: 'vieneu', voice: `custom:${v.id}`, ref: got.refPath });
  });

  it('fails clearly when the recording is too short after trimming silence', async () => {
    const v = upload();
    const { c } = ctx({ durationMs: async () => 1500 });
    await expect(cloneVoice(c, v.id)).rejects.toThrow(/too short/);
    expect(store.voices.get(v.id)).toMatchObject({ status: 'failed' });
  });

  it('reads a voice-over with a cloned voice', async () => {
    const v = upload();
    const { c, synth } = ctx();
    await cloneVoice(c, v.id);
    synth.length = 0;
    const p = project();
    const r = await makeVoiceover(c, { projectId: p.id, text: 'Bố về rồi.', voiceId: `custom:${v.id}`, lang: 'vi', speed: 1, duck: true });
    expect(synth[0]).toMatchObject({ voice: `custom:${v.id}`, ref: store.voices.get(v.id)!.refPath });
    expect(store.assets.get(r.assetId)!.name).toContain('Giọng của tôi');
  });

  it('does not use a cloned voice that is not ready', async () => {
    const v = upload();
    const { c } = ctx();
    await expect(makeVoiceover(c, { projectId: project().id, text: 'x', voiceId: `custom:${v.id}`, lang: 'vi', speed: 1, duck: true })).rejects.toThrow(/voice/);
  });
});

describe('ideaToVideo', () => {
  function clips() {
    const a = store.assets.create({ name: 'dad.mov', kind: 'video', originalPath: '/src/dad.mov' });
    store.assets.update(a.id, { status: 'ready', durationMs: 20_000, proxyPath: '/p/dad.mp4', hasAudio: true });
    const b = store.assets.create({ name: 'cat.jpg', kind: 'image', originalPath: '/src/cat.jpg' });
    store.assets.update(b.id, { status: 'ready', thumbPath: '/t/cat.jpg' });
    const v = store.assets.create({ name: 'Voice · x', kind: 'audio', originalPath: '/v/x.wav', origin: 'voice' });
    store.assets.update(v.id, { status: 'ready', durationMs: 1000 });
    return { a, b };
  }

  it('writes a script with Claude, builds the project from the chosen clips and adds the voice-over', async () => {
    const { a, b } = clips();
    const { c, synth } = ctx();
    let prompt = '';
    const r = await ideaToVideo(
      {
        ...c,
        claude: async (p) => {
          prompt = p;
          return {
            title: 'Mèo méc bố',
            hook: 'Xem đến cuối 😹',
            style: 'funny',
            script: 'Bố ơi, ở nhà con bị bắt nạt!',
            segments: [
              { assetId: a.id, startMs: 1000, endMs: 3000, effect: 'zoomPunch' },
              { assetId: b.id, startMs: 0, endMs: 2000, effect: 'kenburns' },
            ],
          };
        },
      },
      { idea: 'con mèo méc bố', lang: 'vi', seconds: 30, style: 'funny', voiceId: 'vieneu:Trúc Ly', assetIds: [] },
    );
    expect(prompt).toContain('con mèo méc bố');
    expect(prompt).toContain(a.id);
    expect(prompt).not.toContain('Voice · x');
    const row = store.projects.get(r.projectId)!;
    expect(row.name).toBe('Mèo méc bố');
    expect(row.timeline.style).toBe('funny');
    expect(row.timeline.disclosure.aiVoice).toBe(true);
    expect(synth[0]).toMatchObject({ engine: 'vieneu', text: 'Bố ơi, ở nhà con bị bắt nạt!' });
    // the 3.5 s voice is longer than the 4 s of clips? no: 4 s of clips is enough, nothing repeated
    expect(row.timeline.tracks.find((t) => t.kind === 'video')!.items.length).toBe(2);
  });

  it('uses only the clips the user picked', async () => {
    const { a, b } = clips();
    const { c } = ctx();
    let prompt = '';
    await ideaToVideo(
      { ...c, claude: async (p) => ((prompt = p), { title: 't', hook: '', style: 'clean', script: 'Hi there.', segments: [{ assetId: a.id, startMs: 0, endMs: 5000 }] }) },
      { idea: 'x', lang: 'en', seconds: 15, style: 'clean', voiceId: 'kokoro:af_heart', assetIds: [a.id] },
    );
    expect(prompt).toContain(a.id);
    expect(prompt).not.toContain(b.id);
  });

  it('explains when Claude is logged out', async () => {
    clips();
    const { c } = ctx();
    await expect(
      ideaToVideo({ ...c, claude: async () => { throw new ClaudeLoginError(); } }, { idea: 'x', lang: 'en', seconds: 15, style: 'clean', voiceId: 'kokoro:af_heart', assetIds: [] }),
    ).rejects.toThrow(/login/);
  });

  it('needs at least one clip', async () => {
    const { c } = ctx();
    await expect(ideaToVideo({ ...c, claude: async () => ({}) }, { idea: 'x', lang: 'en', seconds: 15, style: 'clean', voiceId: 'kokoro:af_heart', assetIds: [] })).rejects.toThrow(/clips/);
  });
});
