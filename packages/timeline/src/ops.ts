import { z } from 'zod';
import {
  CaptionTrackSchema,
  DisclosureSchema,
  ItemSchema,
  ProjectSchema,
  STYLE_IDS,
  TrackSchema,
  formatZodError,
  type Project,
} from './schema.ts';
import { findItem } from './project.ts';

/**
 * Small, explicit edit operations. The AI returns a list of these (JSON) instead of a whole new
 * project, so every change is easy to check, show as a diff, and undo.
 */
export const OpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('addTrack'), track: TrackSchema }),
  z.object({ op: z.literal('addItem'), trackId: z.string(), item: ItemSchema }),
  z.object({ op: z.literal('updateItem'), itemId: z.string(), patch: z.record(z.string(), z.unknown()) }),
  z.object({ op: z.literal('removeItem'), itemId: z.string() }),
  z.object({ op: z.literal('setStyle'), style: z.enum(STYLE_IDS) }),
  z.object({ op: z.literal('setCaptions'), captions: CaptionTrackSchema.nullable() }),
  z.object({ op: z.literal('setDisclosure'), disclosure: DisclosureSchema.partial() }),
  z.object({ op: z.literal('rename'), name: z.string().min(1).max(120) }),
]);
export type Op = z.input<typeof OpSchema>;

export type ApplyResult = { ok: true; project: Project } | { ok: false; error: string };

export function applyOps(project: Project, ops: Op[]): ApplyResult {
  const parsedOps = z.array(OpSchema).safeParse(ops);
  if (!parsedOps.success) return { ok: false, error: `bad ops: ${formatZodError(parsedOps.error)}` };

  const next: Project = structuredClone(project);
  for (const op of parsedOps.data) {
    switch (op.op) {
      case 'addTrack':
        if (next.tracks.some((t) => t.id === op.track.id)) return { ok: false, error: `track ${op.track.id} exists` };
        next.tracks.push(op.track);
        break;
      case 'addItem': {
        const track = next.tracks.find((t) => t.id === op.trackId);
        if (!track) return { ok: false, error: `no track ${op.trackId}` };
        if (findItem(next, op.item.id)) return { ok: false, error: `item ${op.item.id} exists` };
        track.items.push(op.item);
        break;
      }
      case 'updateItem': {
        const at = findItem(next, op.itemId);
        if (!at) return { ok: false, error: `no item ${op.itemId}` };
        const track = next.tracks[at.track]!;
        const merged = { ...track.items[at.index]!, ...op.patch, id: op.itemId };
        const item = ItemSchema.safeParse(merged);
        if (!item.success) return { ok: false, error: `item ${op.itemId}: ${formatZodError(item.error)}` };
        track.items[at.index] = item.data;
        break;
      }
      case 'removeItem': {
        const at = findItem(next, op.itemId);
        if (!at) return { ok: false, error: `no item ${op.itemId}` };
        next.tracks[at.track]!.items.splice(at.index, 1);
        break;
      }
      case 'setStyle':
        next.style = op.style;
        break;
      case 'setCaptions':
        if (op.captions) next.captions = op.captions;
        else delete next.captions;
        break;
      case 'setDisclosure':
        next.disclosure = { ...next.disclosure, ...op.disclosure };
        break;
      case 'rename':
        next.name = op.name;
        break;
    }
  }
  const checked = ProjectSchema.safeParse(next);
  if (!checked.success) return { ok: false, error: formatZodError(checked.error) };
  return { ok: true, project: checked.data };
}
