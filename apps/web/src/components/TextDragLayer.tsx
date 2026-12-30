'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';
import { placeText, type Project, type TextItem } from '@vs/timeline';
import { textBox } from '@vs/remotion';
import { useT } from '@/lib/i18n/client';
import { usePlayerFrame } from '@/lib/use-player-frame';

/**
 * Drag handles over the player for the texts on screen now (manual mode). Each handle sits exactly
 * where the renderer draws the text (same textBox rule); dragging previews live in the player and
 * commits one change on release. Guide lines show when the text snaps to the middle.
 */
export function TextDragLayer({
  project,
  playerRef,
  selected,
  setSelected,
  change,
  onPreview,
}: {
  project: Project;
  playerRef: RefObject<PlayerRef | null>;
  selected: string[];
  setSelected: (ids: string[]) => void;
  change: (next: Project, why: string) => void;
  onPreview: (p: Project | null) => void;
}) {
  const t = useT();
  const layer = useRef<HTMLDivElement>(null);
  const frame = usePlayerFrame(playerRef);
  const [width, setWidth] = useState(270);
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; preview: Project | null } | null>(null);
  const shown = drag?.preview ?? project;
  const texts = shown.tracks
    .filter((tr) => tr.kind === 'overlay')
    .flatMap((tr) => tr.items)
    .filter((i): i is TextItem => i.type === 'text' && frame >= i.startFrame && frame < i.startFrame + i.durationFrames);
  // Same scale as the renderer (sizes are for a 1080 px wide frame).
  const scale = width / project.width;

  const pct = (e: ReactPointerEvent) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };

  function down(e: ReactPointerEvent, it: TextItem) {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelected([it.id]);
    // Keep the grab point: the text centre stays the same distance from the pointer.
    const el = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const r = layer.current!.getBoundingClientRect();
    const cx = ((el.left + el.width / 2 - r.left) / r.width) * 100;
    const cy = ((el.top + el.height / 2 - r.top) / r.height) * 100;
    const p = pct(e);
    setDrag({ id: it.id, dx: cx - p.x, dy: cy - p.y, preview: null });
  }

  function move(e: ReactPointerEvent) {
    if (!drag) return;
    const p = pct(e);
    const preview = placeText(project, drag.id, p.x + drag.dx, p.y + drag.dy);
    setDrag({ ...drag, preview });
    onPreview(preview);
  }

  function up() {
    if (drag?.preview) change(drag.preview, 'move text');
    setDrag(null);
    onPreview(null);
  }

  const moving = drag?.preview ? texts.find((i) => i.id === drag.id) : undefined;
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 z-10" onPointerMove={move} onPointerUp={up}>
      {moving?.x === 50 ? <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-warn" /> : null}
      {moving?.y === 50 ? <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-warn" /> : null}
      {texts.map((it) => {
        const box = textBox(it);
        const isHook = it.variant === 'hook';
        const sel = selected.includes(it.id);
        return (
          <div
            key={it.id}
            role="button"
            tabIndex={0}
            aria-label={t('tl.dragText', { text: it.text })}
            title={t('tl.dragText', { text: it.text })}
            data-text={it.id}
            className={`pointer-events-auto absolute cursor-move touch-none rounded-lg border-2 border-dashed text-center font-extrabold text-transparent select-none ${sel ? 'border-primary' : 'border-transparent hover:border-fg/60'}`}
            style={{
              left: box.left,
              top: box.top,
              transform: `translate(-50%, ${box.shiftY})`,
              width: 'max-content',
              maxWidth: '86%',
              padding: `${(isHook ? 18 : 10) * scale}px ${(isHook ? 30 : 20) * scale}px`,
              fontSize: (isHook ? 64 : 44) * scale,
              lineHeight: 1.15,
            }}
            onPointerDown={(e) => down(e, it)}
          >
            {it.text}
          </div>
        );
      })}
    </div>
  );
}
