'use client';

import { useEffect, useState, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';

/** The player's current frame (updates while playing and after a seek). */
export function usePlayerFrame(playerRef: RefObject<PlayerRef | null>): number {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    p.addEventListener('frameupdate', onFrame);
    p.addEventListener('seeked', onFrame);
    return () => {
      p.removeEventListener('frameupdate', onFrame);
      p.removeEventListener('seeked', onFrame);
    };
  }, [playerRef]);
  return frame;
}
