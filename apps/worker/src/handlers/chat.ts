import { buildChatPrompt, parseChatReply, type Store } from '@vs/core';
import { applyOps } from '@vs/timeline';

export interface ChatContext {
  store: Store;
  claude: (prompt: string) => Promise<unknown>;
}

/**
 * Edit a project by chat: Claude returns a reply and edit ops; we check and apply them to the
 * saved timeline and return the result (the editor commits it, so it can be undone).
 */
export async function chatEdit(ctx: ChatContext, req: { projectId: string; message: string }) {
  const row = ctx.store.projects.get(req.projectId);
  if (!row) throw new Error(`no project ${req.projectId}`);
  ctx.store.chat.add(req.projectId, 'user', req.message);
  const assetIds = [...new Set(row.timeline.tracks.flatMap((t) => t.items.flatMap((i) => (i.type === 'video' ? [i.assetId] : []))))];
  const transcripts = Object.fromEntries(Object.entries(ctx.store.transcripts.many(assetIds)).map(([k, v]) => [k, v.words]));
  let reply: ReturnType<typeof parseChatReply>;
  let result: ReturnType<typeof applyOps>;
  try {
    reply = parseChatReply(await ctx.claude(buildChatPrompt({ message: req.message, project: row.timeline, transcripts })));
    result = applyOps(row.timeline, reply.ops);
    if (!result.ok) throw new Error(`Claude's edit did not fit the timeline: ${result.error}`);
  } catch (e) {
    // Keep the failure in the conversation so the message is not left without an answer.
    ctx.store.chat.add(req.projectId, 'assistant', `⚠️ ${(e as Error).message}`.slice(0, 500));
    throw e;
  }
  ctx.store.chat.add(req.projectId, 'assistant', reply.reply);
  return { reply: reply.reply, ops: reply.ops.length, timeline: result.project };
}
