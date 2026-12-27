import { describe, expect, it } from 'vitest';
import { applyPlan, EditPlanSchema, fillToFrames, IdeaPlanSchema, localPlans, PlanListSchema, type EditPlan } from './plan.ts';
import { projectDurationFrames } from './project.ts';
import { createProject } from './project.ts';
import type { CaptionWord } from './schema.ts';

const w = (text: string, startMs: number, endMs: number): CaptionWord => ({ text, startMs, endMs });
const assets = { a: { kind: 'video' as const, durationMs: 20_000 }, b: { kind: 'image' as const } };
const base = () => createProject({ id: 'p', name: 'Dad', assets: [{ id: 'a', kind: 'video', durationMs: 20_000 }] });

const plan: EditPlan = {
  title: 'Who did this to my cat?',
  hook: 'Wait for the end 😹',
  style: 'funny',
  segments: [
    { assetId: 'a', startMs: 2000, endMs: 5000, effect: 'zoomPunch' },
    { assetId: 'b', startMs: 0, endMs: 2000, effect: 'kenburns' },
    { assetId: 'a', startMs: 10_000, endMs: 12_000, effect: 'none' },
  ],
  syntheticScene: false,
};

describe('EditPlanSchema', () => {
  it('accepts a valid plan and rejects end before start', () => {
    expect(EditPlanSchema.safeParse(plan).success).toBe(true);
    expect(EditPlanSchema.safeParse({ ...plan, segments: [{ assetId: 'a', startMs: 5, endMs: 1, effect: 'none' }] }).success).toBe(false);
  });
  it('wraps several plans (variants)', () => {
    expect(PlanListSchema.safeParse({ plans: [plan, plan] }).success).toBe(true);
  });
});

describe('applyPlan', () => {
  it('builds clips in plan order with trims, effects, hook and style', () => {
    const r = applyPlan(base(), plan, assets);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.project;
    expect(p.name).toBe('Who did this to my cat?');
    expect(p.style).toBe('funny');
    const items = p.tracks.find((t) => t.kind === 'video')!.items as any[];
    expect(items.map((i) => [i.type, i.trimInFrame ?? null, i.startFrame, i.durationFrames])).toEqual([
      ['video', 60, 0, 90],
      ['image', null, 90, 60],
      ['video', 300, 150, 60],
    ]);
    expect(items[0].effects.some((e: any) => e.type === 'zoomPunch')).toBe(true);
    expect(p.tracks.find((t) => t.id === 'hook')!.items[0]).toMatchObject({ text: 'Wait for the end 😹' });
  });

  it('marks fake scenes for the AI label', () => {
    const r = applyPlan(base(), { ...plan, style: 'security_cam', syntheticScene: true }, assets);
    expect(r.ok && r.project.disclosure.syntheticScenes).toBe(true);
  });

  it('clamps segments to the asset length and rejects unknown assets', () => {
    const r = applyPlan(base(), { ...plan, segments: [{ assetId: 'a', startMs: 18_000, endMs: 25_000, effect: 'none' }] }, assets);
    expect(r.ok && r.project.tracks[0]!.items[0]!.durationFrames).toBe(60);
    const bad = applyPlan(base(), { ...plan, segments: [{ assetId: 'zzz', startMs: 0, endMs: 1000, effect: 'none' }] }, assets);
    expect(bad.ok).toBe(false);
  });

  it('rebuilds captions from transcripts when given', () => {
    const r = applyPlan(base(), plan, assets, { a: [w('xin', 2500, 2800), w('bye', 15_000, 15_200)] }, 'vi');
    expect(r.ok && r.project.captions?.words).toEqual([w('xin', 500, 800)]);
  });
});

describe('localPlans (no AI needed)', () => {
  it('makes N different styles from the clips, with the AI label on security cam', () => {
    const plans = localPlans({ assets: { a: assets.a }, order: ['a'], count: 4, transcripts: { a: [w('Bố', 1000, 1300), w('ơi!', 1300, 1600), w('con', 9000, 9300)] } });
    expect(plans.map((p) => p.style)).toEqual(['funny', 'dramatic', 'story', 'security_cam']);
    expect(plans[3]!.syntheticScene).toBe(true);
    expect(new Set(plans.map((p) => p.hook)).size).toBeGreaterThan(1);
    for (const p of plans) expect(EditPlanSchema.safeParse(p).success).toBe(true);
  });

  it('keeps only speech parts when there is a transcript', () => {
    const [p] = localPlans({ assets: { a: assets.a }, order: ['a'], count: 1, transcripts: { a: [w('a', 1000, 1300), w('b', 9000, 9300)] } });
    expect(p!.segments.length).toBe(2);
  });

  it('uses whole clips (max 60 s) without a transcript', () => {
    const [p] = localPlans({ assets: { a: { kind: 'video', durationMs: 90_000 } }, order: ['a'], count: 1, transcripts: {} });
    // funny (the first variant) ends on a zoom punch
    expect(p!.segments).toEqual([{ assetId: 'a', startMs: 0, endMs: 60_000, effect: 'zoomPunch' }]);
  });
});

describe('story hook', () => {
  it('quotes the first short phrase of the speech', () => {
    const words = 'Của thân thích, ở nhà bị áp lức'.split(' ').map((t, i) => w(t, i * 300, i * 300 + 250));
    const plans = localPlans({ assets: { a: assets.a }, order: ['a'], count: 3, transcripts: { a: words } });
    expect(plans[2]!.hook).toBe('“Của thân thích”');
  });
});

describe('IdeaPlanSchema', () => {
  it('is an edit plan plus the voice-over script', () => {
    expect(IdeaPlanSchema.safeParse({ ...plan, script: 'Bố về rồi!' }).success).toBe(true);
    expect(IdeaPlanSchema.safeParse({ ...plan, script: '' }).success).toBe(false);
  });
});

describe('fillToFrames', () => {
  it('repeats the clips in order until the video is long enough, cutting the last piece', () => {
    const r = applyPlan(base(), plan, assets);
    if (!r.ok) throw new Error(r.error);
    const filled = fillToFrames(r.project, 400);
    const items = filled.tracks.find((t) => t.kind === 'video')!.items;
    expect(projectDurationFrames(filled)).toBe(400);
    expect(items.length).toBe(6);
    expect(items[3]).toMatchObject({ assetId: 'a', startFrame: 210, durationFrames: 90 });
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(items.at(-1)!.durationFrames).toBe(400 - 360);
  });
  it('leaves a long enough video alone', () => {
    const r = applyPlan(base(), plan, assets);
    if (!r.ok) throw new Error(r.error);
    expect(fillToFrames(r.project, 100)).toEqual(r.project);
  });
});
