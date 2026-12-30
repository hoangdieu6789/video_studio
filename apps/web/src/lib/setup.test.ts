import { describe, expect, it } from 'vitest';
import { setupSteps } from './setup.ts';
import { shortcutFor } from './shortcuts.ts';

const health = { worker: true, ffmpeg: true, whisper: true, claude: true, claudeInstalled: true, gemini: false, voicesVi: true };
const counts = { assets: 3, projects: 1, renders: 1, accounts: 1, posts: 1 };

describe('setupSteps', () => {
  it('lists the steps in order with done flags and links', () => {
    const s = setupSteps(health, counts);
    expect(s.steps.map((x) => x.id)).toEqual(['worker', 'whisper', 'claude', 'voices', 'import', 'export', 'youtube', 'post']);
    expect(s.steps.every((x) => x.done)).toBe(true);
    expect(s.done).toBe(8);
    expect(s.complete).toBe(true);
  });

  it('marks what is missing and points to the next step', () => {
    const s = setupSteps({ ...health, claude: false, voicesVi: false }, { ...counts, renders: 0, accounts: 0, posts: 0 });
    expect(s.steps.filter((x) => !x.done).map((x) => x.id)).toEqual(['claude', 'voices', 'export', 'youtube', 'post']);
    expect(s.next?.id).toBe('claude');
    expect(s.complete).toBe(false);
    expect(s.steps.find((x) => x.id === 'youtube')?.href).toBe('/settings');
  });
});

describe('shortcutFor', () => {
  const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }> = {}, tag = 'BODY') => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, ...mods, targetTag: tag });
  it('maps editor keys', () => {
    expect(shortcutFor(key(' '))).toBe('playPause');
    expect(shortcutFor(key('ArrowLeft'))).toBe('stepBack');
    expect(shortcutFor(key('ArrowRight', { shiftKey: true }))).toBe('jumpForward');
    expect(shortcutFor(key('z', { metaKey: true }))).toBe('undo');
    expect(shortcutFor(key('z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(shortcutFor(key('s', { ctrlKey: true }))).toBe('save');
    expect(shortcutFor(key('e', { metaKey: true }))).toBe('export');
    expect(shortcutFor(key('?', { shiftKey: true }))).toBe('help');
  });
  it('maps the manual timeline keys (CapCut / OpenFilm style)', () => {
    expect(shortcutFor(key('s'))).toBe('split');
    expect(shortcutFor(key('S', { shiftKey: true }))).toBeNull();
    expect(shortcutFor(key('Backspace'))).toBe('delete');
    expect(shortcutFor(key('Delete'))).toBe('delete');
    expect(shortcutFor(key('ArrowUp'))).toBe('prevCut');
    expect(shortcutFor(key('ArrowDown'))).toBe('nextCut');
    expect(shortcutFor(key('j'))).toBe('shuttleBack');
    expect(shortcutFor(key('k'))).toBe('shuttleStop');
    expect(shortcutFor(key('l'))).toBe('shuttleForward');
    expect(shortcutFor(key('='))).toBe('zoomIn');
    expect(shortcutFor(key('-'))).toBe('zoomOut');
    expect(shortcutFor(key('Backspace', {}, 'INPUT'))).toBeNull();
  });
  it('does nothing while typing in a field', () => {
    expect(shortcutFor(key(' ', {}, 'TEXTAREA'))).toBeNull();
    expect(shortcutFor(key('z', { metaKey: true }, 'INPUT'))).toBeNull();
    // saving still works from a field
    expect(shortcutFor(key('s', { metaKey: true }, 'INPUT'))).toBe('save');
  });
});

describe('theme', () => {
  it('reads the theme cookie, dark by default', async () => {
    const { themeFrom } = await import('./theme.ts');
    expect(themeFrom('light')).toBe('light');
    expect(themeFrom('dark')).toBe('dark');
    expect(themeFrom(undefined)).toBe('dark');
    expect(themeFrom('pink')).toBe('dark');
  });
});
