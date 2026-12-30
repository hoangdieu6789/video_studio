export type Shortcut =
  | 'playPause'
  | 'stepBack'
  | 'stepForward'
  | 'jumpBack'
  | 'jumpForward'
  | 'undo'
  | 'redo'
  | 'save'
  | 'export'
  | 'help'
  // Manual timeline (CapCut / OpenFilm style).
  | 'split'
  | 'delete'
  | 'prevCut'
  | 'nextCut'
  | 'shuttleBack'
  | 'shuttleStop'
  | 'shuttleForward'
  | 'zoomIn'
  | 'zoomOut';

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
  if (e.key === 'ArrowUp') return 'prevCut';
  if (e.key === 'ArrowDown') return 'nextCut';
  if (e.key === 'Backspace' || e.key === 'Delete') return 'delete';
  if (e.key === '=' || e.key === '+') return 'zoomIn';
  if (e.key === '-') return 'zoomOut';
  if (e.shiftKey) return null;
  if (k === 's') return 'split';
  if (k === 'j') return 'shuttleBack';
  if (k === 'k') return 'shuttleStop';
  if (k === 'l') return 'shuttleForward';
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
  { id: 'split', keys: 'S' },
  { id: 'delete', keys: '⌫' },
  { id: 'prevCut', keys: '↑' },
  { id: 'nextCut', keys: '↓' },
  { id: 'shuttleBack', keys: 'J' },
  { id: 'shuttleStop', keys: 'K' },
  { id: 'shuttleForward', keys: 'L' },
  { id: 'zoomIn', keys: '=' },
  { id: 'zoomOut', keys: '-' },
];
