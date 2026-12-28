import { launchWorker } from '@/lib/worker-launch';

export const dynamic = 'force-dynamic';

/** Start the background worker (AI, voices, renders) without Terminal. */
export function POST() {
  const r = launchWorker();
  return Response.json(r, { status: r.started || r.reason !== 'notFound' ? 200 : 500 });
}
