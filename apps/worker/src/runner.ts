import type { Job, JobType, Store } from '@vs/core';

export type Handler = (job: Job, progress: (p: number) => void) => Promise<Record<string, unknown> | void>;
export type Handlers = Partial<Record<JobType, Handler>>;

/** Take one queued job from these types and run it. Returns false when the queue is empty. */
export async function tick(store: Store, types: JobType[], handlers: Handlers): Promise<boolean> {
  const job = store.jobs.claimNext(types);
  if (!job) return false;
  const handler = handlers[job.type];
  if (!handler) {
    store.jobs.fail(job.id, `no handler for ${job.type}`);
    return true;
  }
  let last = 0;
  const progress = (p: number) => {
    // Don't write to SQLite for every frame.
    if (p - last >= 0.01 || p >= 1) {
      last = p;
      store.jobs.progress(job.id, p);
    }
  };
  try {
    const result = await handler(job, progress);
    store.jobs.finish(job.id, result ?? {});
  } catch (e) {
    store.jobs.fail(job.id, e instanceof Error ? e.message : String(e));
  }
  return true;
}

/**
 * A lane runs one job at a time. Lanes match hardware: media engine (ffmpeg), CPU (Remotion),
 * GPU (whisper), so jobs of different lanes run in parallel without fighting for the same chip.
 */
export function startLane(store: Store, name: string, types: JobType[], handlers: Handlers, opts: { idleMs?: number; signal?: AbortSignal } = {}) {
  const idleMs = opts.idleMs ?? 500;
  const loop = async () => {
    while (!opts.signal?.aborted) {
      const ran = await tick(store, types, handlers).catch((e) => {
        console.error(`[${name}]`, e);
        return false;
      });
      if (!ran) await new Promise((r) => setTimeout(r, idleMs));
    }
  };
  void loop();
  console.log(`[worker] lane ${name}: ${types.join(', ')}`);
}
