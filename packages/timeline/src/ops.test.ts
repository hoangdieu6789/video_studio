import { describe, expect, it } from 'vitest';
import { applyOps } from './ops.ts';
import { createProject } from './project.ts';

const base = () => createProject({ id: 'p', name: 'x', assets: [{ id: 'a', kind: 'video', durationMs: 3000 }] });

describe('applyOps', () => {
  it('updates an item and returns a new project', () => {
    const p = base();
    const id = p.tracks[0]!.items[0]!.id;
    const r = applyOps(p, [{ op: 'updateItem', itemId: id, patch: { durationFrames: 45, focusX: 0.3 } }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.tracks[0]!.items[0]!.durationFrames).toBe(45);
    expect(p.tracks[0]!.items[0]!.durationFrames).toBe(90); // original untouched
  });

  it('adds and removes items', () => {
    const p = base();
    const r = applyOps(p, [
      { op: 'addTrack', track: { id: 'ov', kind: 'overlay', items: [] } },
      { op: 'addItem', trackId: 'ov', item: { id: 't', type: 'text', text: 'Hi', startFrame: 0, durationFrames: 30 } },
    ]);
    expect(r.ok && r.project.tracks[1]!.items[0]!.id).toBe('t');
    if (!r.ok) return;
    const r2 = applyOps(r.project, [{ op: 'removeItem', itemId: 't' }]);
    expect(r2.ok && r2.project.tracks[1]!.items.length).toBe(0);
  });

  it('sets style and captions', () => {
    const r = applyOps(base(), [
      { op: 'setStyle', style: 'security_cam' },
      { op: 'setCaptions', captions: { lang: 'en', styleId: 'pop', words: [{ text: 'hey', startMs: 0, endMs: 200 }] } },
      { op: 'setDisclosure', disclosure: { syntheticScenes: true } },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.style).toBe('security_cam');
    expect(r.project.captions?.styleId).toBe('pop');
    expect(r.project.disclosure.syntheticScenes).toBe(true);
    expect(r.project.disclosure.aiVoice).toBe(false);
  });

  it('fails on an unknown item and on a patch that breaks the schema', () => {
    expect(applyOps(base(), [{ op: 'removeItem', itemId: 'nope' }]).ok).toBe(false);
    const p = base();
    const id = p.tracks[0]!.items[0]!.id;
    const r = applyOps(p, [{ op: 'updateItem', itemId: id, patch: { durationFrames: -5 } }]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/durationFrames/);
  });

  it('rejects malformed ops (e.g. written by an AI)', () => {
    expect(applyOps(base(), [{ op: 'deleteEverything' } as any]).ok).toBe(false);
  });
});
