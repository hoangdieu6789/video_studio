import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

export function POST() {
  return Response.json(store().jobs.enqueue('stats', {}), { status: 201 });
}
