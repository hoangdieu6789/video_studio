import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Server-sent events: pushes jobs and assets whenever they change (polls SQLite every second). */
export function GET(req: Request) {
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(controller) {
      let last = '';
      const push = () => {
        try {
          const s = store();
          // Results can hold whole timelines (chat edits); the UI fetches /api/jobs/<id> for those.
          const jobs = s.jobs.list({ limit: 20 }).map((j) => (j.type === 'chat' ? { ...j, result: null } : j));
          const data = JSON.stringify({ jobs, assets: s.assets.list() });
          if (data !== last) {
            last = data;
            controller.enqueue(enc.encode(`data: ${data}\n\n`));
          } else controller.enqueue(enc.encode(': ping\n\n'));
        } catch {
          clearInterval(timer);
        }
      };
      push();
      timer = setInterval(push, 1000);
      req.signal.addEventListener('abort', () => {
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
