/**
 * Built-in voices. Both engines run offline on the Mac and allow commercial use:
 * - VieNeu-TTS v3 Turbo (github.com/pnnbao97/VieNeu-TTS): Apache-2.0 code and weights,
 *   Vietnamese + English, 48 kHz. Runs in a small Python sidecar (ONNX Runtime, CPU).
 * - Kokoro-82M (huggingface.co/hexgrad/Kokoro-82M): Apache-2.0 weights, English, runs in Node
 *   through kokoro-js (ONNX).
 */
export type VoiceEngine = 'vieneu' | 'kokoro';

export interface Voice {
  id: string;
  engine: VoiceEngine;
  /** The name the engine knows. */
  engineVoice: string;
  name: string;
  langs: ('vi' | 'en')[];
  gender: 'female' | 'male';
  /** Region for Vietnamese, accent for English. */
  accent: string;
  style: 'natural' | 'story' | 'news' | 'reading';
  recommended?: boolean;
  /** A voice the user cloned from their own recording. */
  custom?: boolean;
  /** Reference clip for cloned voices. */
  refAudio?: string;
}

const vn = (name: string, gender: Voice['gender'], accent: string, style: Voice['style'], recommended = false): Voice => ({
  id: `vieneu:${name}`,
  engine: 'vieneu',
  engineVoice: name,
  name,
  langs: ['vi', 'en'],
  gender,
  accent,
  style,
  recommended,
});
const ko = (engineVoice: string, name: string, gender: Voice['gender'], accent: string, recommended = false): Voice => ({
  id: `kokoro:${engineVoice}`,
  engine: 'kokoro',
  engineVoice,
  name,
  langs: ['en'],
  gender,
  accent,
  style: 'natural',
  recommended,
});

// VieNeu v3 Turbo presets (editors' picks first), from `Vieneu().list_preset_voices()`.
const VIENEU: Voice[] = [
  vn('Trúc Ly', 'female', 'north', 'natural', true),
  vn('Adam bựa', 'male', 'north', 'natural', true),
  vn('Thiện Minh', 'male', 'north', 'story', true),
  vn('Mai Anh', 'female', 'north', 'news', true),
  vn('Hải Đăng', 'male', 'north', 'natural', true),
  vn('Thùy Dung', 'female', 'south', 'news', true),
  vn('Ngọc Huyền', 'female', 'north', 'natural', true),
  vn('Quang Sơn', 'male', 'central', 'natural', true),
  vn('Ngọc Trân', 'female', 'central', 'natural', true),
  vn('Thiền Tâm Đức', 'male', 'north', 'story', true),
  vn('Minh Đức', 'male', 'north', 'news'),
  vn('Thái Sơn', 'male', 'south', 'story'),
  vn('Thục Đoan', 'female', 'south', 'story'),
  vn('Minh Triết', 'male', 'south', 'news'),
  vn('Mỹ Duyên', 'female', 'south', 'reading'),
  vn('Đức Trí', 'male', 'south', 'reading'),
  vn('Kim Thanh', 'female', 'south', 'reading'),
  vn('Quỳnh Anh', 'female', 'north', 'reading'),
  vn('Ngọc Linh', 'female', 'north', 'story'),
  vn('Đoan Trang', 'female', 'north', 'natural'),
  vn('Thanh Bình', 'male', 'north', 'story'),
  vn('Adam', 'male', 'south', 'natural'),
];

// Kokoro English voices with grade B- or better in the model's own voice list.
const KOKORO: Voice[] = [
  ko('af_heart', 'Heart', 'female', 'US', true),
  ko('af_bella', 'Bella', 'female', 'US', true),
  ko('am_michael', 'Michael', 'male', 'US', true),
  ko('am_fenrir', 'Fenrir', 'male', 'US', true),
  ko('am_puck', 'Puck', 'male', 'US'),
  ko('af_nicole', 'Nicole (soft)', 'female', 'US'),
  ko('bf_emma', 'Emma', 'female', 'UK', true),
  ko('bm_george', 'George', 'male', 'UK'),
  ko('bm_fable', 'Fable', 'male', 'UK'),
];

export const VOICES: Voice[] = [...KOKORO, ...VIENEU];

/** Voices for a language, recommended first (for English: Kokoro first, it sounds most native). */
export function voicesFor(lang: 'vi' | 'en'): Voice[] {
  const list = VOICES.filter((v) => v.langs.includes(lang));
  return [...list.filter((v) => v.recommended), ...list.filter((v) => !v.recommended)];
}

export function findVoice(id: string): Voice | null {
  return VOICES.find((v) => v.id === id) ?? null;
}

/** ffmpeg: join chunk WAVs (with a short pause after each), change speed, normalise loudness, 48 kHz mono. */
export function voiceJoinArgs(inputs: string[], out: string, opts: { speed: number; gapMs: number }): string[] {
  const pads = inputs.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono${opts.gapMs ? `,apad=pad_dur=${opts.gapMs / 1000}` : ''}[a${i}]`);
  const chain = [`concat=n=${inputs.length}:v=0:a=1`];
  if (Math.abs(opts.speed - 1) > 0.001) chain.push(`atempo=${opts.speed}`);
  chain.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  const filter = `${pads.join(';')};${inputs.map((_, i) => `[a${i}]`).join('')}${chain.join(',')}[out]`;
  return ['-y', ...inputs.flatMap((f) => ['-i', f]), '-filter_complex', filter, '-map', '[out]', '-ar', '48000', '-ac', '1', out];
}

export interface VieneuRequest {
  id: string;
  text: string;
  voice: string;
  out: string;
  /** Cloned voices: the reference clip (the sidecar enrolls it once). */
  refAudio?: string;
}

export interface VieneuReply {
  id?: string;
  ok: boolean;
  seconds?: number;
  error?: string;
  ready?: boolean;
}

export function vieneuRequest(r: VieneuRequest): string {
  const { refAudio, ...rest } = r;
  return `${JSON.stringify(refAudio ? { ...rest, ref_audio: refAudio } : rest)}\n`;
}

/** A voice the user cloned (VieNeu-TTS from a 5-15 s recording); speaks both languages. */
export function customVoice(row: { id: string; name: string; gender: 'female' | 'male'; refPath: string }): Voice {
  const id = `custom:${row.id}`;
  return { id, engine: 'vieneu', engineVoice: id, name: row.name, langs: ['vi', 'en'], gender: row.gender, accent: 'mine', style: 'natural', custom: true, refAudio: row.refPath };
}

/** Sentences to read for a clone: varied sounds, about 8-10 s. */
export const CLONE_PROMPTS = {
  vi: 'Xin chào, tôi đang ghi âm giọng nói của mình. Hôm nay trời đẹp, con mèo nằm phơi nắng ngoài hiên, còn tôi thì ngồi kể chuyện cho mọi người nghe.',
  en: 'Hello, I am recording my own voice. Today the weather is lovely, the cat is lying in the sun, and I am sitting here telling you a little story.',
};

/**
 * ffmpeg: turn a recording into the reference clip: mono 48 kHz WAV, level loudness, max 15 s.
 * Only filters that Remotion's bundled ffmpeg has (no highpass/silenceremove); VieNeu denoises
 * the reference itself.
 */
export function cloneRefArgs(input: string, out: string): string[] {
  return ['-y', '-i', input, '-vn', '-af', 'loudnorm=I=-18:TP=-2', '-t', '15', '-ar', '48000', '-ac', '1', out];
}

/** A reply line from the sidecar, or null for log lines. */
export function parseVieneuReply(line: string): VieneuReply | null {
  const s = line.trim();
  if (!s.startsWith('{')) return null;
  try {
    const j = JSON.parse(s) as VieneuReply;
    return typeof j.ok === 'boolean' ? j : null;
  } catch {
    return null;
  }
}
