import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type MediaKind = 'video' | 'image' | 'audio';

export interface MediaInfo {
  kind: MediaKind;
  durationMs: number;
  /** Display size (rotation applied). */
  width: number | null;
  height: number | null;
  fps: number | null;
  hasAudio: boolean;
  hdr: boolean;
  codec: string | null;
}

const IMAGE_CODECS = new Set(['mjpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'hevc_image', 'heif', 'av1_image']);
const HDR_TRANSFERS = new Set(['arib-std-b67', 'smpte2084']);

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  color_transfer?: string;
  side_data_list?: { rotation?: number }[];
  tags?: { rotate?: string };
}

function parseRate(r?: string): number | null {
  if (!r) return null;
  const [a, b] = r.split('/').map(Number);
  if (!a || !b) return null;
  return Math.round((a / b) * 100) / 100;
}

/** Turn `ffprobe -print_format json -show_format -show_streams` output into MediaInfo. */
export function parseProbe(probe: { format?: { duration?: string; format_name?: string }; streams?: ProbeStream[] }): MediaInfo {
  const streams = probe.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  if (!video && !audio) throw new Error('no audio or video stream');
  const durationMs = Math.round(Number(probe.format?.duration ?? 0) * 1000) || 0;
  if (!video) {
    return { kind: 'audio', durationMs, width: null, height: null, fps: null, hasAudio: true, hdr: false, codec: audio!.codec_name ?? null };
  }
  const isImage = IMAGE_CODECS.has(video.codec_name ?? '') || (probe.format?.format_name ?? '').includes('image2') || (!audio && durationMs === 0);
  const rotation = Math.abs(video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? Number(video.tags?.rotate ?? 0));
  const swap = rotation % 180 === 90;
  return {
    kind: isImage ? 'image' : 'video',
    durationMs: isImage ? 0 : durationMs,
    width: (swap ? video.height : video.width) ?? null,
    height: (swap ? video.width : video.height) ?? null,
    fps: isImage ? null : parseRate(video.avg_frame_rate) ?? parseRate(video.r_frame_rate),
    hasAudio: Boolean(audio),
    hdr: HDR_TRANSFERS.has(video.color_transfer ?? ''),
    codec: video.codec_name ?? null,
  };
}

const EXT: Record<string, MediaKind> = {
  mov: 'video', mp4: 'video', m4v: 'video', mkv: 'video', webm: 'video', avi: 'video',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', heic: 'image', gif: 'image',
  mp3: 'audio', m4a: 'audio', wav: 'audio', aac: 'audio', ogg: 'audio', flac: 'audio',
};

export function kindFromName(name: string): MediaKind | null {
  return EXT[path.extname(name).slice(1).toLowerCase()] ?? null;
}

/** HDR (HLG/PQ, e.g. iPhone) to SDR BT.709, so previews and thumbnails don't look washed out. */
export const TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';

/** Small preview copy for smooth editing (540x960 box, hardware H.264). */
export function proxyArgs(input: string, output: string, opts: { hdr?: boolean } = {}): string[] {
  const scale = 'scale=w=540:h=960:force_original_aspect_ratio=decrease:force_divisible_by=2';
  return [
    '-v', 'error', '-y', '-i', input,
    // Scale first: tone-mapping in float is ~3x faster at preview size.
    '-vf', opts.hdr ? `${scale},${TONEMAP}` : scale,
    '-r', '30', '-c:v', 'h264_videotoolbox', '-b:v', '2M', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart',
    output,
  ];
}

export function thumbArgs(input: string, output: string, atSeconds: number, opts: { hdr?: boolean } = {}): string[] {
  const scale = 'scale=w=360:h=640:force_original_aspect_ratio=decrease';
  return ['-v', 'error', '-ss', String(atSeconds), '-y', '-i', input, '-frames:v', '1', // Scale first: tone-mapping in float is ~3x faster at preview size.
    '-vf', opts.hdr ? `${scale},${TONEMAP}` : scale, '-q:v', '4', output];
}

export function audioWavArgs(input: string, output: string): string[] {
  return ['-v', 'error', '-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', output];
}

export interface WhisperArgs {
  model: string;
  wav: string;
  /** Output path without extension; whisper writes `<outBase>.json`. */
  outBase: string;
  lang: 'auto' | 'vi' | 'en';
  vadModel?: string | null;
}

/** whisper.cpp: word-level timings (-ml 1 -sow) as full JSON (-ojf). */
export function whisperArgs(a: WhisperArgs): string[] {
  const args = ['-m', a.model, '-f', a.wav, '-l', a.lang, '-ml', '1', '-sow', '-ojf', '-of', a.outBase, '-np'];
  if (a.vadModel) args.push('--vad', '--vad-model', a.vadModel);
  return args;
}

/** Find ffmpeg/ffprobe: explicit path, then PATH, then extra folders (e.g. Remotion's bundled copy). */
export function findBinary(name: 'ffmpeg' | 'ffprobe', explicit: string | null, extraDirs: string[] = []): string {
  if (explicit) return explicit;
  try {
    const p = execFileSync('/usr/bin/which', [name], { encoding: 'utf8' }).trim();
    if (p) return p;
  } catch {
    /* not on PATH */
  }
  for (const dir of extraDirs) {
    const bin = path.join(dir, name);
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error(`${name} not found: install it (brew install ffmpeg) or set ${name.toUpperCase()}_PATH`);
}

/** Run a binary. Remotion's bundled ffmpeg needs its own folder as cwd (it loads dylibs from there). */
export function run(bin: string, args: string[], opts: { onStderr?: (s: string) => void } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: path.dirname(bin) === '.' ? undefined : path.dirname(bin) });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => {
      err += d;
      opts.onStderr?.(String(d));
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(bin)} exited ${code}: ${err.slice(-800)}`))));
  });
}

export async function probe(ffprobe: string, file: string): Promise<MediaInfo> {
  const out = await run(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  return parseProbe(JSON.parse(out));
}
