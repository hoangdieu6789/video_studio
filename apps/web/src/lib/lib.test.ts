import { describe, expect, it } from 'vitest';
import { parseRange } from './range.ts';
import { formatDuration, formatBytes, formatCompact } from './format.ts';
import { en } from './i18n/en.ts';
import { vi } from './i18n/vi.ts';
import { translate } from './i18n/translate.ts';
import { pickCaptionLang } from './captions.ts';

describe('parseRange', () => {
  it('parses a normal range', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
  });
  it('parses an open range', () => {
    expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 });
  });
  it('parses a suffix range', () => {
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
  });
  it('clamps the end to the file size', () => {
    expect(parseRange('bytes=0-5000', 1000)).toEqual({ start: 0, end: 999 });
  });
  it('returns null for no header and "invalid" for a bad one', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=2000-', 1000)).toBe('invalid');
    expect(parseRange('items=0-1', 1000)).toBe('invalid');
  });
});

describe('format', () => {
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(44_052)).toBe('0:44');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
  it('formats bytes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(130_944_663)).toBe('124.9 MB');
  });
  it('formats big numbers compactly', () => {
    expect(formatCompact(1234, 'en')).toBe('1.2K');
    expect(formatCompact(0, 'en')).toBe('0');
  });
});

describe('i18n', () => {
  it('Vietnamese has every English key', () => {
    const missing = Object.keys(en).filter((k) => !(k in vi));
    expect(missing).toEqual([]);
  });
  it('fills {placeholders}', () => {
    expect(translate('en', 'library.count', { n: 3 })).toBe('3 files');
    expect(translate('vi', 'library.count', { n: 3 })).toBe('3 tệp');
  });
  it('uses the singular form for n = 1 when there is one', () => {
    expect(translate('en', 'library.count', { n: 1 })).toBe('1 file');
    expect(translate('vi', 'library.count', { n: 1 })).toBe('1 tệp');
  });
  it('falls back to the key when missing', () => {
    expect(translate('en', 'nope.key' as never)).toBe('nope.key');
  });
});

describe('pickCaptionLang', () => {
  it('uses the explicit choice', () => {
    expect(pickCaptionLang('en', ['vi', 'vi'])).toBe('en');
  });
  it('uses the most common detected language on auto', () => {
    expect(pickCaptionLang('auto', ['en', 'vi', 'en'])).toBe('en');
    expect(pickCaptionLang('auto', ['vi'])).toBe('vi');
  });
  it('falls back to Vietnamese on a tie, and English when nothing was detected', () => {
    expect(pickCaptionLang('auto', ['en', 'vi'])).toBe('vi');
    expect(pickCaptionLang('auto', [null, 'fr'])).toBe('en');
  });
});
