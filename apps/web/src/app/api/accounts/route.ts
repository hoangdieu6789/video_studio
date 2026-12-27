import { store } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Connected channels (never the tokens). */
export function GET() {
  return Response.json(store().accounts.list());
}
