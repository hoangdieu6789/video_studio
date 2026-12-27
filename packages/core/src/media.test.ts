import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/iphone-hevc-portrait.json' with { type: 'json' };
import { parseProbe, proxyArgs, thumbArgs, kindFromName, audioWavArgs } from './media.ts';

describe('parseProbe', () => {
  it('reads an iPhone HDR clip and swaps width/height for 90° rotation', () => {
    const m = parseProbe(fixture as Parameters<typeof parseProbe>[0]);
    expect(m.kind).toBe('video');
    expect(m.durationMs).toBe(44052);
    expect(m.width).toBe(1080);
    expect(m.height).toBe(1920);
    expect(m.fps).toBe(60);
    expect(m.hasAudio).toBe(true);
    expect(m.hdr).toBe(true);
    expect(m.codec).toBe('hevc');
  });

  it('reads an image', () => {
    const m = parseProbe({ format: { format_name: 'image2' }, streams: [{ codec_type: 'video', codec_name: 'mjpeg', width: 4032, height: 3024 }] });
    expect(m.kind).toBe('image');
    expect(m.durationMs).toBe(0);
    expect(m.width).toBe(4032);
  });

  it('reads audio only', () => {
    const m = parseProbe({ format: { duration: '12.5' }, streams: [{ codec_type: 'audio', codec_name: 'mp3' }] });
    expect(m.kind).toBe('audio');
    expect(m.durationMs).toBe(12500);
  });

  it('throws on a file with no streams', () => {
    expect(() => parseProbe({ format: {}, streams: [] })).toThrow();
  });
});

describe('ffmpeg args', () => {
  it('proxy uses hardware encoding and fits a 540x960 box', () => {
    const a = proxyArgs('/in.mov', '/out.mp4');
    expect(a).toContain('h264_videotoolbox');
    expect(a.join(' ')).toMatch(/scale=w=540:h=960:force_original_aspect_ratio=decrease/);
    expect(a[a.length - 1]).toBe('/out.mp4');
    expect(a).toContain('-y');
  });

  it('thumb grabs one frame at the given second', () => {
    const a = thumbArgs('/in.mov', '/t.jpg', 1.5);
    expect(a.slice(0, 4)).toEqual(['-v', 'error', '-ss', '1.5']);
    expect(a).toContain('-frames:v');
  });

  it('wav for whisper is 16 kHz mono', () => {
    expect(audioWavArgs('/in', '/o.wav').join(' ')).toMatch(/-ac 1 -ar 16000/);
  });
});

describe('kindFromName', () => {
  it('guesses from the extension', () => {
    expect(kindFromName('IMG_1.MOV')).toBe('video');
    expect(kindFromName('a.heic')).toBe('image');
    expect(kindFromName('song.m4a')).toBe('audio');
    expect(kindFromName('notes.txt')).toBeNull();
  });
});
