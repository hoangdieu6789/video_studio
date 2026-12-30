import { z } from 'zod';

/**
 * The timeline is the single source of truth for a video. The UI edits it, the AI writes
 * ops against it (see ops.ts), and the Remotion composition renders it. Frames are integers
 * at `fps`; caption times are milliseconds (same shape as @remotion/captions).
 */

const frame = z.number().int().nonnegative();
const length = z.number().int().positive();
/** Who added an effect: style presets replace only their own effects. */
const source = { source: z.enum(['user', 'preset']).default('user') };

export const EffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('kenburns'),
    ...source,
    fromScale: z.number().min(1).max(3).default(1),
    toScale: z.number().min(1).max(3).default(1.15),
    /** Pan direction in % of the frame, from start to end. */
    panX: z.number().min(-20).max(20).default(0),
    panY: z.number().min(-20).max(20).default(0),
  }),
  z.object({
    type: z.literal('zoomPunch'),
    ...source,
    /** Frame inside the item (0 = item start). */
    atFrame: frame,
    scale: z.number().min(1).max(2).default(1.25),
    durationFrames: length.default(8),
  }),
  z.object({
    type: z.literal('shake'),
    ...source,
    intensity: z.number().min(0).max(1).default(0.5),
  }),
  z.object({
    type: z.literal('slowmo'),
    ...source,
    /** Applied as playback rate on top of item.speed. */
    rate: z.number().min(0.1).max(1).default(0.5),
  }),
]);
export type Effect = z.infer<typeof EffectSchema>;
export type EffectType = Effect['type'];
export type EffectInput = z.input<typeof EffectSchema>;

export const TransitionSchema = z.object({
  type: z.enum(['fade', 'slide', 'whip', 'flash']),
  durationFrames: length.default(8),
});
export type Transition = z.infer<typeof TransitionSchema>;

const base = {
  id: z.string().min(1),
  startFrame: frame,
  durationFrames: length,
};

export const VideoItemSchema = z.object({
  ...base,
  type: z.literal('video'),
  assetId: z.string().min(1),
  /** Skip this many source frames (at project fps) from the start of the asset. */
  trimInFrame: frame.default(0),
  speed: z.number().min(0.1).max(4).default(1),
  volume: z.number().min(0).max(2).default(1),
  fit: z.enum(['cover', 'contain']).default('cover'),
  /** Horizontal focus for `cover` crop of landscape footage: 0 = left, 1 = right. */
  focusX: z.number().min(0).max(1).default(0.5),
  effects: z.array(EffectSchema).default([]),
  transitionIn: TransitionSchema.optional(),
});

export const ImageItemSchema = z.object({
  ...base,
  type: z.literal('image'),
  assetId: z.string().min(1),
  fit: z.enum(['cover', 'contain']).default('cover'),
  focusX: z.number().min(0).max(1).default(0.5),
  effects: z.array(EffectSchema).default([]),
  transitionIn: TransitionSchema.optional(),
});

export const TextItemSchema = z.object({
  ...base,
  type: z.literal('text'),
  text: z.string().min(1).max(200),
  position: z.enum(['top', 'center', 'bottom']).default('top'),
  variant: z.enum(['hook', 'label', 'subtitle']).default('hook'),
  /** Free place (dragged on the picture): centre point in % of the frame. Overrides `position`. */
  x: z.number().min(0).max(100).optional(),
  y: z.number().min(0).max(100).optional(),
});

export const AudioItemSchema = z.object({
  ...base,
  type: z.literal('audio'),
  assetId: z.string().min(1),
  trimInFrame: frame.default(0),
  volume: z.number().min(0).max(2).default(1),
  /** Repeat the file to fill the item (music beds). */
  loop: z.boolean().default(false),
  /** Length of the source file in frames (needed to loop it). 0 = unknown. */
  sourceFrames: frame.default(0),
  fadeInFrames: frame.default(0),
  fadeOutFrames: frame.default(0),
  /** Lower this audio while someone speaks (from caption timings). */
  duckUnderSpeech: z.boolean().default(false),
  /** Music credit / license note, e.g. "Song by X (CC BY 4.0)". */
  credit: z.string().max(200).default(''),
});

export const ItemSchema = z.discriminatedUnion('type', [VideoItemSchema, ImageItemSchema, TextItemSchema, AudioItemSchema]);
export type Item = z.infer<typeof ItemSchema>;
export type VideoItem = z.infer<typeof VideoItemSchema>;
export type ImageItem = z.infer<typeof ImageItemSchema>;
export type TextItem = z.infer<typeof TextItemSchema>;
export type AudioItem = z.infer<typeof AudioItemSchema>;
/** Audio item where the optional fields can be left out. */
export const audioDefaults = { trimInFrame: 0, volume: 1, loop: false, sourceFrames: 0, fadeInFrames: 0, fadeOutFrames: 0, duckUnderSpeech: false, credit: '' } as const;
export type VisualItem = VideoItem | ImageItem;

export const TrackSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['video', 'overlay', 'audio']),
  items: z.array(ItemSchema).default([]),
});
export type Track = z.infer<typeof TrackSchema>;

export const CaptionWordSchema = z
  .object({ text: z.string().min(1), startMs: z.number().nonnegative(), endMs: z.number().nonnegative() })
  .refine((w) => w.endMs >= w.startMs, { message: 'endMs must be >= startMs' });
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

export const CAPTION_STYLES = ['karaoke', 'pop', 'minimal', 'news'] as const;
export type CaptionStyleId = (typeof CAPTION_STYLES)[number];

export const CaptionTrackSchema = z.object({
  lang: z.enum(['en', 'vi']),
  styleId: z.enum(CAPTION_STYLES).default('karaoke'),
  maxWordsPerPage: z.number().int().min(1).max(8).default(3),
  /** Vertical position in % from the top. */
  y: z.number().min(5).max(95).default(70),
  words: z.array(CaptionWordSchema).default([]),
});
export type CaptionTrack = z.infer<typeof CaptionTrackSchema>;

export const STYLE_IDS = ['clean', 'funny', 'dramatic', 'security_cam', 'story'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const DisclosureSchema = z.object({
  /** Realistic scenes that did not happen (e.g. fake security-cam footage). */
  syntheticScenes: z.boolean().default(false),
  aiVoice: z.boolean().default(false),
  aiMusic: z.boolean().default(false),
});
export type Disclosure = z.infer<typeof DisclosureSchema>;

export const ProjectSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  fps: z.number().int().min(1).max(120).default(30),
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  style: z.enum(STYLE_IDS).default('clean'),
  tracks: z.array(TrackSchema).default([]),
  captions: CaptionTrackSchema.optional(),
  disclosure: DisclosureSchema.default({ syntheticScenes: false, aiVoice: false, aiMusic: false }),
  /** 'compilation' = a long video made from several shorts (chapters, no #Shorts). */
  kind: z.enum(['short', 'compilation']).default('short'),
  /** Chapters for long videos (YouTube shows them from the description). */
  chapters: z.array(z.object({ title: z.string().min(1).max(100), startFrame: frame })).default([]),
});
export type Project = z.infer<typeof ProjectSchema>;
/** Input shape (defaults optional), e.g. for AI-written JSON. */
export type ProjectInput = z.input<typeof ProjectSchema>;

export function parseProject(input: unknown): Project {
  return ProjectSchema.parse(input);
}

export function safeParseProject(input: unknown) {
  return ProjectSchema.safeParse(input);
}

export function formatZodError(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
}
