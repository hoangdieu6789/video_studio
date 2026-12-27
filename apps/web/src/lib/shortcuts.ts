export type Shortcut = 'playPause' | 'stepBack' | 'stepForward' | 'jumpBack' | 'jumpForward' | 'undo' | 'redo' | 'save' | 'export' | 'help';

export interface KeyInput {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  /** Tag of the focused element (INPUT/TEXTAREA/SELECT = typing). */
  targetTag: string;
}

/** Editor keyboard shortcuts. Only save works while typing in a field. */
export function shortcutFor(e: KeyInput): Shortcut | null {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') return 'save';
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.targetTag)) return null;
  if (mod && k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (mod && k === 'e') return 'export';
  if (mod) return null;
  if (e.key === ' ') return 'playPause';
  if (e.key === 'ArrowLeft') return e.shiftKey ? 'jumpBack' : 'stepBack';
  if (e.key === 'ArrowRight') return e.shiftKey ? 'jumpForward' : 'stepForward';
  if (e.key === '?') return 'help';
  return null;
}

/** For the help sheet (order shown to the user). */
export const SHORTCUT_KEYS: { id: Shortcut; keys: string }[] = [
  { id: 'playPause', keys: 'Space' },
  { id: 'stepBack', keys: '←' },
  { id: 'stepForward', keys: '→' },
  { id: 'jumpBack', keys: '⇧ ←' },
  { id: 'jumpForward', keys: '⇧ →' },
  { id: 'undo', keys: '⌘ Z' },
  { id: 'redo', keys: '⇧ ⌘ Z' },
  { id: 'save', keys: '⌘ S' },
  { id: 'export', keys: '⌘ E' },
  { id: 'help', keys: '?' },
];
