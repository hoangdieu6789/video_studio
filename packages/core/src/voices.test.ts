import { describe, expect, it } from 'vitest';
import { VOICES, voicesFor, findVoice, voiceJoinArgs, vieneuRequest, parseVieneuReply, customVoice, cloneRefArgs, CLONE_PROMPTS } from './voices.ts';
import { motionRawArgs } from './moments.ts';

describe('voice catalog', () => {
  it('has Vietnamese (VieNeu) and English (Kokoro + VieNeu) voices with unique ids', () => {
    expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length);
    expect(voicesFor('vi').every((v) => v.engine === 'vieneu')).toBe(true);
    expect(voicesFor('vi').length).toBeGreaterThanOrEqual(10);
    expect(voicesFor('en').some((v) => v.engine === 'kokoro')).toBe(true);
  });

  it('puts recommended voices first', () => {
    expect(voicesFor('vi')[0]!.recommended).toBe(true);
    expect(voicesFor('en')[0]!.recommended).toBe(true);
  });

  it('finds a voice by id', () => {
    expect(findVoice('kokoro:af_heart')).toMatchObject({ engine: 'kokoro', engineVoice: 'af_heart' });
    expect(findVoice('nope')).toBeNull();
  });
});

describe('voiceJoinArgs', () => {
  it('joins chunk WAVs with a short pause and changes speed without changing pitch', () => {
    const a = voiceJoinArgs(['/t/0.wav', '/t/1.wav'], '/out/vo.wav', { speed: 1.15, gapMs: 120 });
    expect(a).toContain('-filter_complex');
    const f = a[a.indexOf('-filter_complex') + 1]!;
    expect(f).toContain('concat=n=2:v=0:a=1');
    expect(f).toContain('apad=pad_dur=0.12');
    expect(f).toContain('atempo=1.15');
    expect(f).toContain('loudnorm');
    expect(a.at(-1)).toBe('/out/vo.wav');
  });

  it('skips atempo at normal speed', () => {
    const f = voiceJoinArgs(['/t/0.wav'], '/o.wav', { speed: 1, gapMs: 0 }).join(' ');
    expect(f).not.toContain('atempo');
  });
});

describe('VieNeu sidecar protocol', () => {
  it('writes one JSON line per request and reads replies', () => {
    expect(vieneuRequest({ id: 'r1', text: 'Xin chào', voice: 'Trúc Ly', out: '/t/0.wav' })).toBe('{"id":"r1","text":"Xin chào","voice":"Trúc Ly","out":"/t/0.wav"}\n');
    expect(parseVieneuReply('{"id":"r1","ok":true,"seconds":1.5}')).toEqual({ id: 'r1', ok: true, seconds: 1.5 });
    expect(parseVieneuReply('loading model...')).toBeNull();
  });
});

describe('custom voices', () => {
  const row = { id: 'abc', name: 'Giọng của tôi', gender: 'male' as const, status: 'ready' as const, refPath: '/refs/abc.wav', previewPath: null, error: null, createdAt: 'x' };
  it('turns a cloned voice into a VieNeu voice with a reference clip, for both languages', () => {
    expect(customVoice(row)).toMatchObject({ id: 'custom:abc', engine: 'vieneu', engineVoice: 'custom:abc', refAudio: '/refs/abc.wav', langs: ['vi', 'en'], custom: true });
  });
  it('sends the reference clip to the sidecar', () => {
    expect(vieneuRequest({ id: 'r', text: 'x', voice: 'custom:abc', out: '/o.wav', refAudio: '/refs/abc.wav' })).toContain('"ref_audio":"/refs/abc.wav"');
  });
  it('cleans a recording into a short, level mono WAV (max 15 s)', () => {
    const a = cloneRefArgs('/in.webm', '/out.wav');
    expect(a[a.indexOf('-af') + 1]).toContain('loudnorm');
    expect(a).toEqual(expect.arrayContaining(['-t', '15', '-ac', '1']));
    expect(a.at(-1)).toBe('/out.wav');
  });
  it('gives a sentence to read aloud in each language', () => {
    expect(CLONE_PROMPTS.vi.length).toBeGreaterThan(40);
    expect(CLONE_PROMPTS.en.length).toBeGreaterThan(40);
  });
});

describe('ffmpeg filters', () => {
  // Remotion's bundled ffmpeg (used when the Mac has no ffmpeg) has only some filters:
  // no highpass, no silenceremove, no fps.
  const REMOTION_FILTERS = new Set(['aformat', 'amix', 'anull', 'apad', 'aresample', 'atempo', 'loudnorm', 'volume', 'concat', 'scale', 'format']);
  const used = (args: string[], flag: string) =>
    args[args.indexOf(flag) + 1]!
      .split(/[;,]/)
      .map((f) => f.replace(/\[[^\]]*\]/g, '').split('=')[0]!.trim())
      .filter(Boolean);
  it('voice-over and clone filters all exist in Remotion ffmpeg', () => {
    for (const f of used(voiceJoinArgs(['/a.wav', '/b.wav'], '/o.wav', { speed: 1.2, gapMs: 100 }), '-filter_complex')) expect(REMOTION_FILTERS).toContain(f);
    for (const f of used(cloneRefArgs('/in.webm', '/o.wav'), '-af')) expect(REMOTION_FILTERS).toContain(f);
  });
  it('moment finder filters exist in Remotion ffmpeg', () => {
    for (const f of used(motionRawArgs('/in.mov', '/o.gray'), '-vf')) expect(REMOTION_FILTERS).toContain(f);
  });
});
