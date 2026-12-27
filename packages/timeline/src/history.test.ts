import { describe, expect, it } from 'vitest';
import { createHistory, commit, undo, redo, canUndo, canRedo } from './history.ts';

describe('history', () => {
  it('commits, undoes and redoes', () => {
    let h = createHistory(1);
    expect(canUndo(h)).toBe(false);
    h = commit(h, 2);
    h = commit(h, 3);
    expect(h.present).toBe(3);
    h = undo(h);
    expect(h.present).toBe(2);
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe(3);
  });

  it('drops the redo stack on a new commit', () => {
    let h = commit(commit(createHistory('a'), 'b'), 'c');
    h = undo(h);
    h = commit(h, 'd');
    expect(canRedo(h)).toBe(false);
    expect(undo(h).present).toBe('b');
  });

  it('keeps at most `limit` past states', () => {
    let h = createHistory(0, 3);
    for (let i = 1; i <= 10; i++) h = commit(h, i);
    expect(h.past).toEqual([7, 8, 9]);
  });

  it('undo on empty history is a no-op', () => {
    const h = createHistory('x');
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });
});
