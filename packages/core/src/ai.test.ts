import { describe, expect, it } from 'vitest';
import { buildCompilationPrompt, compilationJsonSchema, CompilationPlanSchema, buildHooksPrompt, hooksJsonSchema, HookIdeasSchema, buildIdeaPrompt, buildMomentsPrompt, momentsJsonSchema, MomentLabelsSchema, ideaJsonSchema, buildPlanPrompt, buildChatPrompt, claudeArgs, parseClaudeAuth, parseClaudeOutput, planJsonSchema, chatJsonSchema, ClaudeLoginError } from './ai.ts';
import { createProject } from '@vs/timeline';

const assets = [
  { id: 'a1', name: 'IMG_1.MOV', kind: 'video' as const, durationMs: 44_000, frames: [{ file: 'frames/a1-0.jpg', atMs: 0 }, { file: 'frames/a1-4000.jpg', atMs: 4000 }] },
  { id: 'p1', name: 'cat.jpg', kind: 'image' as const, durationMs: 0, frames: [{ file: 'frames/p1.jpg', atMs: 0 }] },
];
const transcripts = { a1: [{ text: 'Bố', startMs: 1200, endMs: 1400 }, { text: 'ơi!', startMs: 1400, endMs: 1700 }] };

describe('buildPlanPrompt', () => {
  const p = buildPlanPrompt({ brief: 'make it funny for TikTok', lang: 'vi', count: 3, assets, transcripts });

  it('lists the clips with ids, length and frame files to look at', () => {
    expect(p).toContain('a1');
    expect(p).toContain('44.0 s');
    expect(p).toContain('frames/a1-4000.jpg (at 4.0 s)');
    expect(p).toContain('p1');
  });
  it('includes the timed transcript', () => {
    expect(p).toMatch(/\[1\.2 s\] Bố ơi!/);
  });
  it('asks for N different plans, in the right language, with the rules', () => {
    expect(p).toContain('3 different');
    expect(p).toMatch(/Vietnamese/);
    expect(p).toContain('make it funny for TikTok');
    expect(p).toMatch(/syntheticScene/);
    expect(p).toMatch(/60 s/);
  });
});

describe('buildChatPrompt', () => {
  it('includes the current timeline JSON, transcript and the request', () => {
    const project = createProject({ id: 'p', name: 'x', assets: [{ id: 'a1', kind: 'video', durationMs: 5000 }] });
    const p = buildChatPrompt({ message: 'bigger captions please', project, transcripts });
    expect(p).toContain('bigger captions please');
    expect(p).toContain('"assetId":"a1"');
    expect(p).toMatch(/updateItem/);
  });
});

describe('claude CLI', () => {
  it('builds headless args with a JSON schema, read-only tools and a turn limit', () => {
    const a = claudeArgs({ schema: { type: 'object' }, maxTurns: 6 });
    expect(a.slice(0, 3)).toEqual(['-p', '--output-format', 'json']);
    expect(a).toContain('--json-schema');
    expect(a[a.indexOf('--allowedTools') + 1]).toBe('Read');
    expect(a[a.indexOf('--max-turns') + 1]).toBe('6');
    expect(a).not.toContain('--dangerously-skip-permissions');
  });

  it('returns structured output', () => {
    const out = JSON.stringify({ is_error: false, structured_output: { plans: [] }, total_cost_usd: 0.01, session_id: 's' });
    expect(parseClaudeOutput(out)).toEqual({ data: { plans: [] }, sessionId: 's', costUsd: 0.01 });
  });

  it('throws a login error when the CLI is logged out', () => {
    const out = JSON.stringify({ is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed' });
    expect(() => parseClaudeOutput(out)).toThrow(ClaudeLoginError);
  });

  it('throws other errors with the message', () => {
    expect(() => parseClaudeOutput(JSON.stringify({ is_error: true, result: 'rate limited' }))).toThrow('rate limited');
    expect(() => parseClaudeOutput('not json')).toThrow(/unreadable/);
  });

  it('has JSON schemas for plans and chat edits', () => {
    expect(planJsonSchema().type).toBe('object');
    expect(JSON.stringify(chatJsonSchema())).toContain('ops');
    // The Claude CLI rejects draft 2020-12 schemas ("no schema with key or ref").
    expect(JSON.stringify(planJsonSchema())).not.toContain('2020-12');
    expect(JSON.stringify(chatJsonSchema())).not.toContain('2020-12');
  });
});

describe('claude auth status', () => {
  it('reads logged in / out from `claude auth status`', () => {
    expect(parseClaudeAuth('{"loggedIn": true, "authMethod": "claude.ai"}')).toBe(true);
    expect(parseClaudeAuth('{\n  "loggedIn": false,\n  "authMethod": "none"\n}')).toBe(false);
    expect(parseClaudeAuth('error: unknown command')).toBe(false);
  });
});

describe('buildIdeaPrompt', () => {
  const p = buildIdeaPrompt({ idea: 'the cat tells dad what happened at home', lang: 'vi', seconds: 30, style: 'funny', assets, transcripts });
  it('asks for a script that fits the length, in the right language', () => {
    expect(p).toContain('the cat tells dad what happened at home');
    expect(p).toMatch(/Vietnamese/);
    expect(p).toContain('30 s');
    expect(p).toMatch(/about 450 characters/);
  });
  it('lists the clips to choose from, with frames and speech', () => {
    expect(p).toContain('frames/a1-4000.jpg');
    expect(p).toMatch(/\[1\.2 s\] Bố ơi!/);
  });
  it('asks for the preferred style and for footage to match what the voice says', () => {
    expect(p).toMatch(/style: funny/);
    expect(p).toMatch(/match/i);
  });
  it('has a JSON schema with a script field (draft-07, no $schema)', () => {
    const s = JSON.stringify(ideaJsonSchema());
    expect(s).toContain('"script"');
    expect(s).not.toContain('2020-12');
  });
});

describe('lessons in prompts', () => {
  const lessonsIn = ['Style funny kept 92% average view vs clean 48%. Prefer funny.'];
  it('adds what worked on this channel to plan and idea prompts', () => {
    expect(buildPlanPrompt({ brief: 'x', lang: 'en', count: 2, assets, transcripts, lessons: lessonsIn })).toContain('Prefer funny');
    expect(buildIdeaPrompt({ idea: 'x', lang: 'en', seconds: 15, style: 'clean', assets, transcripts, lessons: lessonsIn })).toMatch(/own past videos[\s\S]*Prefer funny/);
  });
  it('says nothing about lessons when there are none', () => {
    expect(buildPlanPrompt({ brief: 'x', lang: 'en', count: 2, assets, transcripts })).not.toMatch(/past videos/);
  });
});

describe('buildMomentsPrompt', () => {
  const p = buildMomentsPrompt({
    lang: 'en',
    moments: [
      { index: 0, clipName: 'IMG_1.MOV', startMs: 9000, endMs: 15000, reasons: ['loud', 'motion'], frames: ['moments/m0-a.jpg', 'moments/m0-b.jpg'], speech: 'trời ơi!' },
      { index: 1, clipName: 'IMG_2.MOV', startMs: 0, endMs: 4000, reasons: ['laugh'], frames: ['moments/m1-a.jpg'], speech: '' },
    ],
  });
  it('asks Claude to look at each moment and label it', () => {
    expect(p).toContain('moments/m0-a.jpg');
    expect(p).toContain('9.0-15.0 s');
    expect(p).toContain('"trời ơi!"');
    expect(p).toMatch(/funny, wholesome, action, reaction, moment/);
    expect(p).toMatch(/hookScore/);
    expect(p).toMatch(/English/);
  });
  it('has a draft-07 schema with label per moment', () => {
    const s = JSON.stringify(momentsJsonSchema());
    expect(s).toContain('"hookScore"');
    expect(s).toContain('"funny"');
    expect(MomentLabelsSchema.safeParse({ moments: [{ index: 0, label: 'funny', title: 'Cat jumps', hookScore: 8 }] }).success).toBe(true);
    expect(MomentLabelsSchema.safeParse({ moments: [{ index: 0, label: 'sad', title: 'x', hookScore: 8 }] }).success).toBe(false);
  });
});

describe('buildHooksPrompt', () => {
  const p = buildHooksPrompt({ title: 'Cat steals fish', speech: 'Look at him! He took the fish', style: 'funny', lang: 'vi', current: 'Wait', lessons: ['Strong: "X" (95% viewed, hook "He did NOT see this coming").'] });
  it('asks for 3 different short hooks in the video language, using what worked before', () => {
    expect(p).toContain('Cat steals fish');
    expect(p).toContain('Look at him!');
    expect(p).toMatch(/3/);
    expect(p).toMatch(/7 words/);
    expect(p).toMatch(/Vietnamese/);
    expect(p).toContain('He did NOT see this coming');
    expect(p).toContain('"Wait"');
  });
  it('schema needs exactly 3 hooks of up to 60 characters', () => {
    expect(HookIdeasSchema.safeParse({ hooks: ['a', 'b', 'c'] }).success).toBe(true);
    expect(HookIdeasSchema.safeParse({ hooks: ['a', 'b'] }).success).toBe(false);
    expect(JSON.stringify(hooksJsonSchema())).toContain('"hooks"');
  });
});

describe('buildCompilationPrompt', () => {
  const p = buildCompilationPrompt({ lang: 'en', videos: [{ index: 0, title: 'Cat steals fish', seconds: 20, speech: 'Look at him' }, { index: 1, title: 'Dad naps', seconds: 35, speech: '' }] });
  it('lists the videos and asks for order, chapter titles, a title and a hook', () => {
    expect(p).toContain('0. "Cat steals fish" (20 s)');
    expect(p).toContain('Look at him');
    expect(p).toMatch(/order/);
    expect(p).toMatch(/chapter/i);
    expect(p).toMatch(/English/);
  });
  it('has a schema for the plan', () => {
    expect(CompilationPlanSchema.safeParse({ title: 'Best of', hook: 'Wait', order: [1, 0], chapters: ['A', 'B'] }).success).toBe(true);
    expect(JSON.stringify(compilationJsonSchema())).toContain('"order"');
  });
});

describe('compilation narration', () => {
  it('asks for an intro and one line per chapter only when narration is on', () => {
    const videos = [{ index: 0, title: 'A', seconds: 20, speech: '' }];
    expect(buildCompilationPrompt({ lang: 'en', videos, narrate: true })).toMatch(/intro[\s\S]*lines/);
    expect(buildCompilationPrompt({ lang: 'en', videos })).not.toMatch(/intro:/);
  });
  it('says which videos already have a voice-over and asks lines to fit their chapter', () => {
    const p = buildCompilationPrompt({ lang: 'en', narrate: true, videos: [{ index: 0, title: 'A', seconds: 4, speech: '', voiced: true }, { index: 1, title: 'B', seconds: 20, speech: '' }] });
    expect(p).toContain('0. "A" (4 s, has its own voice-over)');
    expect(p).toMatch(/empty string/);
    expect(p).toMatch(/2\.5 words per second/);
  });
  it('accepts plans with or without narration', () => {
    const base = { title: 'x', hook: '', order: [0], chapters: ['A'] };
    expect(CompilationPlanSchema.parse(base)).toMatchObject({ intro: '', lines: [] });
    expect(CompilationPlanSchema.parse({ ...base, intro: 'Welcome back!', lines: ['First up, the fish.'] }).lines).toEqual(['First up, the fish.']);
  });
});

describe('hook length in prompts', () => {
  it('asks for the same max hook length that the hook check uses', async () => {
    const { HOOK_MAX_WORDS } = await import('@vs/timeline');
    const idea = buildIdeaPrompt({ idea: 'x', lang: 'vi', seconds: 20, style: 'funny', assets: [], transcripts: {} });
    expect(idea).toContain(`hook: on-screen text for the first seconds (max ${HOOK_MAX_WORDS} words)`);
    const plan = buildPlanPrompt({ brief: '', lang: 'vi', count: 3, assets: [], transcripts: {} });
    expect(plan).toContain(`(max ${HOOK_MAX_WORDS} words)`);
  });
});
