import { describe, expect, it } from 'vitest';
import { VOICES, voicesFor, findVoice, voiceJoinArgs, vieneuRequest, parseVieneuReply } from './voices.ts';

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
