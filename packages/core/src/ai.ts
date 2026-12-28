import { spawn } from 'node:child_process';
import { z } from 'zod';
import { HOOK_MAX_WORDS, IdeaPlanSchema, OpSchema, PlanListSchema, STYLE_IDS, PLAN_EFFECTS, CAPTION_STYLES, type CaptionWord, type Project, type StyleId } from '@vs/timeline';
import { MOMENT_LABELS, type MomentLabel } from './moments.ts';

/**
 * Claude Code as the planner/editor. We call the user's own logged-in `claude` CLI headless
 * (`-p`), ask for JSON that matches a schema, and allow only the Read tool (to look at frames).
 */

export class ClaudeLoginError extends Error {
  constructor() {
    super('Claude Code is not logged in. Run `claude` in a terminal, then `/login`.');
    this.name = 'ClaudeLoginError';
  }
}

export interface PromptAsset {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio';
  durationMs: number;
  frames: { file: string; atMs: number }[];
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const LANG_NAME = { vi: 'Vietnamese', en: 'English' } as const;

function transcriptLines(words: CaptionWord[]): string[] {
  // One line per short phrase, with its start time.
  const lines: string[] = [];
  let cur: CaptionWord[] = [];
  const flush = () => {
    if (cur.length) lines.push(`[${sec(cur[0]!.startMs)}] ${cur.map((w) => w.text).join(' ')}`);
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.startMs - prev.endMs > 600 || cur.length >= 10)) flush();
    cur.push(w);
  }
  flush();
  return lines;
}

/** Clips for a prompt: id, kind, name, length, frame files to look at, timed speech. */
function clipList(assets: PromptAsset[], transcripts: Record<string, CaptionWord[]>): string {
  return assets
    .map((a) => {
      const head = `- id ${a.id} · ${a.kind} · "${a.name}"${a.kind === 'video' ? ` · ${sec(a.durationMs)}` : ''}`;
      const frames = a.frames.map((f) => `    frame: ${f.file} (at ${sec(f.atMs)})`).join('\n');
      const words = transcripts[a.id];
      const speech = words?.length ? `    speech:\n${transcriptLines(words).map((l) => `      ${l}`).join('\n')}` : '    speech: (none)';
      return [head, frames, speech].join('\n');
    })
    .join('\n');
}

/** Lessons from the creator's own past videos (retention numbers), or nothing. */
function lessonBlock(lessons?: string[]): string {
  if (!lessons?.length) return '';
  return `\nWhat worked on the creator's own past videos (use it, but keep each video new):\n${lessons.map((l) => `- ${l}`).join('\n')}\n`;
}

export function buildPlanPrompt(input: {
  brief: string;
  lang: 'vi' | 'en';
  count: number;
  assets: PromptAsset[];
  transcripts: Record<string, CaptionWord[]>;
  lessons?: string[];
}): string {
  const clips = clipList(input.assets, input.transcripts);
  return `You are a short-video editor for TikTok, YouTube Shorts and Reels (vertical 9:16).
Look at the frame images with the Read tool, read the speech, then plan ${input.count} different edits.

Clips (times are in the clip's own time):
${clips}

What the creator wants: ${input.brief.trim() || 'a fun, engaging short video'}
${lessonBlock(input.lessons)}
Rules:
- Return ${input.count} different plans (different style and story angle each), as {"plans": [...]}.
- style is one of: ${STYLE_IDS.join(', ')}. effect per segment is one of: ${PLAN_EFFECTS.join(', ')}.
- segments use clip ids and startMs/endMs inside the clip. Keep each video between 10 and 60 s.
- Cut boring parts and pauses; keep sentences whole; the first 2 seconds must grab attention.
- hook: short on-screen text for the first seconds (max ${HOOK_MAX_WORDS} words), in ${LANG_NAME[input.lang]}. title in ${LANG_NAME[input.lang]}.
- Set syntheticScene to true when the edit makes a realistic scene that did not happen (e.g. fake security-cam footage).
- Use the creator's real footage; do not invent events that are not in the clips.`;
}

export function buildChatPrompt(input: { message: string; project: Project; transcripts: Record<string, CaptionWord[]> }): string {
  const speech = Object.entries(input.transcripts)
    .map(([id, words]) => `clip ${id}:\n${transcriptLines(words).map((l) => `  ${l}`).join('\n')}`)
    .join('\n');
  return `You edit a short vertical video. The timeline JSON is below (frames at ${input.project.fps} fps; caption times in ms).

Timeline:
${JSON.stringify(input.project)}

Speech (clip time):
${speech || '(none)'}

Request from the creator: ${input.message}

Reply with {"reply": "...", "ops": [...]}. reply: one or two short sentences about what you changed, in the creator's language.
ops: edit operations, applied in order. Allowed ops:
- {"op":"updateItem","itemId":"...","patch":{...}} change fields of a clip/text item (durationFrames, trimInFrame, focusX, speed, volume, effects, text, position)
- {"op":"addItem","trackId":"...","item":{...}} / {"op":"removeItem","itemId":"..."} / {"op":"addTrack","track":{...}}
- {"op":"setStyle","style":"${STYLE_IDS.join('|')}"}
- {"op":"setCaptions","captions":{...}} (styleId: ${CAPTION_STYLES.join('|')}; y = vertical position in %; keep the words) or null to remove
- {"op":"setDisclosure","disclosure":{"syntheticScenes":true}} / {"op":"rename","name":"..."}
Keep clips on the main video track back to back (startFrame of each = end of the one before). Return "ops": [] if nothing should change.`;
}

/** JSON Schema for the Claude CLI: draft-07 and no `$schema` key (it rejects draft 2020-12). */
function forClaude(schema: z.ZodType, opts: { unrepresentable?: 'any' } = {}): Record<string, unknown> {
  const out = z.toJSONSchema(schema, { io: 'input', target: 'draft-7', ...opts }) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

/** Characters a voice reads per second (Vietnamese and English are both about 15). */
const CHARS_PER_SECOND = 15;

/** "Idea -> video": write a voice-over script and pick footage that matches it. */
export function buildIdeaPrompt(input: {
  idea: string;
  lang: 'vi' | 'en';
  seconds: number;
  style: StyleId;
  assets: PromptAsset[];
  transcripts: Record<string, CaptionWord[]>;
  lessons?: string[];
}): string {
  return `You are a short-video writer and editor for TikTok, YouTube Shorts and Reels (vertical 9:16).
Turn the creator's idea into one finished short video made from their own footage.

Idea: ${input.idea.trim()}

Footage you can use (look at the frame images with the Read tool; times are in each clip's own time):
${clipList(input.assets, input.transcripts)}
${lessonBlock(input.lessons)}
Write:
- script: the voice-over, in ${LANG_NAME[input.lang]}, about ${input.seconds} s long (about ${input.seconds * CHARS_PER_SECOND} characters). Spoken style, short sentences, a strong first line. You may add [cười] or [thở dài] for a laugh or a sigh (Vietnamese only).
- hook: on-screen text for the first seconds (max ${HOOK_MAX_WORDS} words), in ${LANG_NAME[input.lang]}. title in ${LANG_NAME[input.lang]}.
- segments: clips in order, using clip ids and startMs/endMs inside the clip, together about ${input.seconds} s. Pick footage that matches what the voice says at that moment. Prefer parts without important speech, because the voice-over plays on top (the clips' own sound is lowered).
- style: ${input.style} is preferred (one of ${STYLE_IDS.join(', ')}). effect per segment: ${PLAN_EFFECTS.join(', ')}.
- syntheticScene: true only if the edit shows a realistic scene that did not happen.
Use only the footage listed; do not invent events that the footage cannot show.`;
}

export function ideaJsonSchema(): Record<string, unknown> {
  return forClaude(IdeaPlanSchema);
}

/** Claude's labels for detected moments. */
export const MomentLabelsSchema = z.object({
  moments: z.array(
    z.object({
      index: z.number().int().min(0),
      label: z.enum(MOMENT_LABELS as [MomentLabel, ...MomentLabel[]]),
      /** Short title for the moment, in the creator's language. */
      title: z.string().trim().min(1).max(80),
      /** 0-10: how well the first second would stop someone scrolling. */
      hookScore: z.number().min(0).max(10),
    }),
  ),
});

export function buildMomentsPrompt(input: {
  lang: 'vi' | 'en';
  moments: { index: number; clipName: string; startMs: number; endMs: number; reasons: string[]; frames: string[]; speech: string }[];
}): string {
  const s = (ms: number) => (ms / 1000).toFixed(1);
  const list = input.moments
    .map((m) => `${m.index}. ${m.clipName} ${s(m.startMs)}-${s(m.endMs)} s (found by: ${m.reasons.join(', ') || 'score'}); frames: ${m.frames.join(', ')}${m.speech ? `; speech: "${m.speech}"` : ''}`)
    .join('\n');
  return `You review short moments found automatically in a creator's home footage (family and pets), to pick the best ones for TikTok / YouTube Shorts.
Look at the frame images of each moment with the Read tool and read the speech.

Moments:
${list}

For every moment return: index, label (one of ${MOMENT_LABELS.join(', ')}), a short title in ${LANG_NAME[input.lang]} that says what happens, and hookScore 0-10 (10 = the first second would stop someone from scrolling; 0 = nothing happens, blurry or empty).
Be strict: most home footage is 3-6.`;
}

export function momentsJsonSchema(): Record<string, unknown> {
  return forClaude(MomentLabelsSchema);
}

/** Three opening lines (hook text) to choose from. */
export const HookIdeasSchema = z.object({ hooks: z.array(z.string().trim().min(1).max(60)).length(3) });

export function buildHooksPrompt(input: { title: string; speech: string; style: string; lang: 'vi' | 'en'; current: string; lessons?: string[] }): string {
  return `You write the on-screen hook text for the first second of a short vertical video (TikTok / YouTube Shorts).
Video: "${input.title}" (style: ${input.style}).
${input.speech ? `What is said in it: "${input.speech.slice(0, 1200)}"` : 'There is no speech in it.'}
${input.current ? `Current hook: "${input.current}". Write better ones.` : 'It has no hook yet.'}
${lessonBlock(input.lessons)}
Write 3 different hooks in ${LANG_NAME[input.lang]}: each 7 words or fewer, makes people curious about what happens next, true to the video (no clickbait the video cannot pay off). Use 3 different angles, e.g. a question, a "wait for it" tease, a bold statement. At most one emoji each.`;
}

export function hooksJsonSchema(): Record<string, unknown> {
  return forClaude(HookIdeasSchema);
}

/** Order and chapter titles for a compilation (indices refer to the listed videos). */
export const CompilationPlanSchema = z.object({
  title: z.string().trim().min(1).max(100),
  hook: z.string().trim().max(60).default(''),
  order: z.array(z.number().int().min(0)).min(1),
  /** Chapter title per position in `order`. */
  chapters: z.array(z.string().trim().min(1).max(80)),
  /** Narration (when asked): spoken intro, and one spoken line per position in `order`. */
  intro: z.string().trim().max(300).default(''),
  lines: z.array(z.string().trim().max(200)).default([]),
});

export function buildCompilationPrompt(input: { lang: 'vi' | 'en'; videos: { index: number; title: string; seconds: number; speech: string; voiced?: boolean }[]; narrate?: boolean }): string {
  const list = input.videos
    .map((v) => `${v.index}. "${v.title}" (${Math.round(v.seconds)} s${v.voiced ? ', has its own voice-over' : ''})${v.speech ? ` — says: "${v.speech.slice(0, 200)}"` : ''}`)
    .join('\n');
  const narration = input.narrate
    ? `
- intro: what the creator says at the very start, in ${LANG_NAME[input.lang]}, 1-2 short spoken sentences (about 4-6 s): who they are with (dad and the cat) and why to keep watching.
- lines: one spoken line per position in order (max 12 words each), in ${LANG_NAME[input.lang]}, said at the start of that chapter: a personal comment or a tease, in the creator's own voice. Add real commentary, not just the chapter title. The first line is said right after the intro.
  A line must be shorter than its video (people speak about 2.5 words per second; for the first video count the intro too). For a video that has its own voice-over, use an empty string (it would talk over that voice); if the first video has one, start the order with a video that does not, if you can.`
    : '';
  return `You plan a long YouTube video (a compilation) made from a creator's own short videos of family and pets.

Videos:
${list}

Return:
- order: the video indices in the best watching order (start with a strong one, build up, end on the best or funniest). Use every video once.
- chapters: one short chapter title per position in order (max 6 words each), in ${LANG_NAME[input.lang]}, saying what happens (they become YouTube chapters).
- title: a YouTube title for the whole video in ${LANG_NAME[input.lang]} (max 70 characters, honest, curious).
- hook: on-screen text for the first seconds (max 7 words), in ${LANG_NAME[input.lang]}.${narration}`;
}

export function compilationJsonSchema(): Record<string, unknown> {
  return forClaude(CompilationPlanSchema);
}

export function planJsonSchema(): Record<string, unknown> {
  return forClaude(PlanListSchema);
}

const ChatReplySchema = z.object({ reply: z.string(), ops: z.array(OpSchema) });
export type ChatReply = z.infer<typeof ChatReplySchema>;

export function chatJsonSchema(): Record<string, unknown> {
  return forClaude(ChatReplySchema, { unrepresentable: 'any' });
}

export function parseChatReply(data: unknown): ChatReply {
  return ChatReplySchema.parse(data);
}

export function claudeArgs(opts: { schema: Record<string, unknown>; maxTurns: number; model?: string }): string[] {
  const args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(opts.schema), '--allowedTools', 'Read', '--max-turns', String(opts.maxTurns)];
  if (opts.model) args.push('--model', opts.model);
  return args;
}

const LOGIN = /authenticate|\/login|not logged in|OAuth/i;

export function parseClaudeOutput(stdout: string): { data: unknown; sessionId: string | null; costUsd: number } {
  let out: { is_error?: boolean; result?: string; structured_output?: unknown; session_id?: string; total_cost_usd?: number };
  try {
    out = JSON.parse(stdout);
  } catch {
    throw new Error(`unreadable Claude output: ${stdout.slice(0, 200)}`);
  }
  if (out.is_error) {
    if (LOGIN.test(out.result ?? '')) throw new ClaudeLoginError();
    throw new Error(`Claude: ${out.result ?? 'unknown error'}`);
  }
  if (out.structured_output === undefined) throw new Error(`Claude returned no structured output: ${(out.result ?? '').slice(0, 200)}`);
  return { data: out.structured_output, sessionId: out.session_id ?? null, costUsd: out.total_cost_usd ?? 0 };
}

/** Run `claude` with the prompt on stdin, in `cwd` (where the frame files are). */
export function runClaude(cli: string, args: string[], prompt: string, cwd: string, timeoutMs = 300_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cli, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('Claude took too long (5 min)'));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', () => {
      clearTimeout(timer);
      // The CLI prints its JSON even when it fails, so let the parser decide.
      if (out.trim()) resolve(out);
      else reject(new Error(`claude produced no output: ${err.slice(-400)}`));
    });
    child.stdin.end(prompt);
  });
}

/** `claude auth status` prints JSON with `loggedIn`. Anything else counts as logged out. */
export function parseClaudeAuth(stdout: string): boolean {
  try {
    return (JSON.parse(stdout) as { loggedIn?: unknown }).loggedIn === true;
  } catch {
    return false;
  }
}
