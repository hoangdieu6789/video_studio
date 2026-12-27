'use client';

import { useEffect, useState } from 'react';
import type { Asset, Job } from '@vs/core';

export interface LiveState {
  jobs: Job[];
  assets: Asset[];
  connected: boolean;
}

/** Live jobs + assets from /api/events (server-sent events). */
export function useLive(initial?: Partial<LiveState>): LiveState {
  const [state, setState] = useState<LiveState>({ jobs: initial?.jobs ?? [], assets: initial?.assets ?? [], connected: false });
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (e) => {
      const data = JSON.parse(e.data) as { jobs: Job[]; assets: Asset[] };
      setState({ ...data, connected: true });
    };
    es.onerror = () => setState((s) => ({ ...s, connected: false }));
    return () => es.close();
  }, []);
  return state;
}
