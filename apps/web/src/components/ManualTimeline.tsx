'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';
import { Magnet, Maximize2, Mic, Music, Scissors, Trash2, Type, Video, Volume2, ZoomIn, ZoomOut } from 'lucide-react';
import { editCaptionPage, moveItem, projectDurationFrames, remapCaptions, snapFrame, snapTargets, trimEdge, type Item, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';
import { dragLifted, fitPxPerSecond, frameAtX, lanesOf, rulerStep, xOfFrame, zoomStep, type LaneRole } from '@/lib/timeline-view';

const HEAD_W = 104;
const SNAP_PX = 8;
const LANE_H: Record<LaneRole, number> = {
  text: 30,
  main: 56,
  voice: 34,
  music: 34,
  sound: 34,
};
const LANE_ICON = {
  text: Type,
  main: Video,
  voice: Mic,
  music: Music,
  sound: Volume2,
} as const;
const CLIP_CLS: Record<LaneRole, string> = {
  text: 'bg-accent/25 border-accent/60',
  main: 'bg-primary/20 border-primary/60',
  voice: 'bg-ok/20 border-ok/60',
  music: 'bg-warn/20 border-warn/60',
  sound: 'bg-warn/15 border-warn/50',
};

type Drag = {
  id: string;
  mode: 'move' | 'start' | 'end';
  x0: number;
  y0: number;
  from: number;
  lifted: boolean;
  preview: Project | null;
  ghost: number;
  snapAt: number | null;
};

export interface ManualTimelineProps {
  project: Project;
  playerRef: RefObject<PlayerRef | null>;
  change: (next: Project, why: string) => void;
  sourceFrames: (assetId: string) => number | undefined;
  assetName: (assetId: string) => string;
  selected: string[];
  setSelected: (ids: string[]) => void;
  /** null = fit the whole video. */
  pxPerSecond: number | null;
  setPxPerSecond: (v: number | null) => void;
  snap: boolean;
  setSnap: (v: boolean) => void;
  onSplit: () => void;
  onDelete: () => void;
}

/** The CapCut-like timeline under the player: drag to move, drag an edge to trim, click to select. */
export function ManualTimeline(props: ManualTimelineProps) {
  const { project, playerRef, change, selected, setSelected, snap } = props;
  const t = useT();
  const fps = project.fps;
  const total = Math.max(1, projectDurationFrames(project));
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [frame, setFrame] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  // The caption word being edited (index into project.captions.words).
  const [wordIdx, setWordIdx] = useState<number | null>(null);
  const word = wordIdx === null ? undefined : project.captions?.words[wordIdx];
  // "Fit" is worked out once (on open, or when Fit is pressed) and then kept, so clips do not
  // change size under the hand after every edit.
  const fit = fitPxPerSecond(total, fps, Math.max(200, width - HEAD_W - 24));
  const pps = props.pxPerSecond ?? fit;
  const { pxPerSecond, setPxPerSecond } = props;
  useEffect(() => {
    if (pxPerSecond === null && width > 0) setPxPerSecond(fit);
  }, [pxPerSecond, width, fit, setPxPerSecond]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    // Measure once right away too (some browsers report the first size late).
    const id = setTimeout(() => setWidth(el.clientWidth), 0);
    return () => {
      clearTimeout(id);
      ro.disconnect();
    };
  }, []);

  // Follow the player's playhead.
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

  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scroller.current;
    if (!el || drag) return;
    const x = HEAD_W + xOfFrame(frame, pps, fps);
    if (x < el.scrollLeft + HEAD_W || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, x - HEAD_W - 40);
  }, [frame, pps, fps, drag]);

  const shown = drag?.preview ?? project;
  const lanes = useMemo(() => lanesOf(shown.tracks), [shown.tracks]);
  const contentW = xOfFrame(total, pps, fps) + 240;

  const seekAt = (clientX: number) => {
    const el = scroller.current!;
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft - HEAD_W;
    const f = frameAtX(x, pps, fps, total - 1);
    playerRef.current?.seekTo(f);
    setFrame(f);
  };

  function startDrag(e: ReactPointerEvent, it: Item, mode: Drag['mode']) {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const from = mode === 'end' ? it.startFrame + it.durationFrames : it.startFrame;
    setDrag({
      id: it.id,
      mode,
      x0: e.clientX,
      y0: e.clientY,
      from,
      lifted: false,
      preview: null,
      ghost: it.startFrame,
      snapAt: null,
    });
  }

  function moveDrag(e: ReactPointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    if (!drag.lifted && !dragLifted(dx, e.clientY - drag.y0)) return;
    const it = project.tracks.flatMap((tr) => tr.items).find((i) => i.id === drag.id)!;
    const raw = drag.from + Math.round((dx / pps) * fps);
    const targets = snap ? snapTargets(project, [drag.id], [frame]) : [];
    const th = Math.round((SNAP_PX / pps) * fps);
    let to = raw;
    let snapAt: number | null = null;
    if (snap) {
      const s = snapFrame(raw, targets, th);
      if (s !== raw) [to, snapAt] = [s, s];
      else if (drag.mode === 'move') {
        // Snap the clip's end instead.
        const end = snapFrame(raw + it.durationFrames, targets, th);
        if (end !== raw + it.durationFrames) [to, snapAt] = [end - it.durationFrames, end];
      }
    }
    const preview =
      drag.mode === 'move'
        ? moveItem(project, drag.id, to)
        : trimEdge(project, drag.id, drag.mode, to, {
            sourceFrames: props.sourceFrames,
          });
    setDrag({ ...drag, lifted: true, preview, ghost: Math.max(0, to), snapAt });
  }

  function endDrag(e: ReactPointerEvent) {
    if (!drag) return;
    if (drag.lifted && drag.preview) change(remapCaptions(project, drag.preview), drag.mode === 'move' ? 'move clip' : 'trim clip');
    else if (e.shiftKey || e.metaKey) setSelected(selected.includes(drag.id) ? selected.filter((x) => x !== drag.id) : [...selected, drag.id]);
    else setSelected([drag.id]);
    setDrag(null);
  }

  const step = rulerStep(pps);
  const marks = Array.from({ length: Math.floor(total / fps / step) + 2 }, (_, i) => i * step);
  const label = (it: Item) => (it.type === 'text' ? it.text : props.assetName(it.assetId));
  const btn = 'btn-ghost min-h-8 px-2 text-xs';
  const setWord = (text: string) => {
    if (wordIdx === null || !project.captions) return;
    change({ ...project, captions: { ...project.captions, words: editCaptionPage(project.captions.words, wordIdx, 1, text) } }, text.trim() ? 'caption word' : 'remove caption word');
    if (!text.trim()) setWordIdx(null);
  };

  return (
    <section aria-label={t('tl.title')} className="flex min-h-0 flex-col border-t border-line bg-panel">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-1.5">
        <button type="button" className={btn} onClick={props.onSplit} title={`${t('tl.split')} (S)`}>
          <Scissors size={14} aria-hidden /> {t('tl.split')}
        </button>
        <button type="button" className={btn} onClick={props.onDelete} disabled={!selected.length} title={`${t('tl.delete')} (⌫)`}>
          <Trash2 size={14} aria-hidden /> {t('tl.delete')}
        </button>
        <span className="mx-1 h-4 w-px bg-line" aria-hidden />
        <button type="button" className={`${btn} ${snap ? 'text-primary' : ''}`} aria-pressed={snap} onClick={() => props.setSnap(!snap)} title={t('tl.snap')}>
          <Magnet size={14} aria-hidden /> {t('tl.snap')}
        </button>
        {word ? (
          <span className="flex items-center gap-1 rounded-lg bg-card px-2 py-0.5 text-xs">
            <label className="flex items-center gap-1">
              {t('tl.word')}
              <input
                key={`${wordIdx}:${word.text}`}
                defaultValue={word.text}
                autoFocus
                className="w-40 rounded border border-line bg-panel px-2 py-1 text-xs outline-none focus:border-primary"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setWord(e.currentTarget.value);
                  if (e.key === 'Escape') setWordIdx(null);
                }}
                onBlur={(e) => e.currentTarget.value !== word.text && setWord(e.currentTarget.value)}
              />
            </label>
            <button type="button" className="rounded p-1 text-muted hover:text-danger" onClick={() => setWord('')} aria-label={t('tl.wordRemove')} title={t('tl.wordRemove')}>
              <Trash2 size={12} aria-hidden />
            </button>
          </span>
        ) : null}
        <span className="ml-auto text-xs text-muted max-md:hidden">{t('tl.hint')}</span>
        <button type="button" className={btn} onClick={() => props.setPxPerSecond(zoomStep(pps, -1))} aria-label={t('tl.zoomOut')} title={`${t('tl.zoomOut')} (-)`}>
          <ZoomOut size={14} aria-hidden />
        </button>
        <button type="button" className={btn} onClick={() => props.setPxPerSecond(null)} aria-label={t('tl.fit')} title={t('tl.fit')}>
          <Maximize2 size={14} aria-hidden />
        </button>
        <button type="button" className={btn} onClick={() => props.setPxPerSecond(zoomStep(pps, 1))} aria-label={t('tl.zoomIn')} title={`${t('tl.zoomIn')} (=)`}>
          <ZoomIn size={14} aria-hidden />
        </button>
      </div>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto" onPointerMove={moveDrag} onPointerUp={endDrag}>
        <div className="relative" style={{ width: HEAD_W + contentW }}>
          {/* Ruler: click or drag to move the playhead. */}
          <div
            className="sticky top-0 z-20 flex h-6 cursor-pointer border-b border-line bg-panel text-[10px] text-muted tabular-nums"
            onPointerDown={(e) => {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              seekAt(e.clientX);
            }}
            onPointerMove={(e) => e.buttons === 1 && !drag && seekAt(e.clientX)}
          >
            <div className="sticky left-0 z-10 shrink-0 bg-panel" style={{ width: HEAD_W }} />
            <div className="relative flex-1">
              {marks.map((s) => (
                <span key={s} className="absolute top-0 h-full border-l border-line pl-1 leading-6" style={{ left: xOfFrame(s * fps, pps, fps) }}>
                  {s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${s}s`}
                </span>
              ))}
            </div>
          </div>
          {lanes.map((lane) => {
            const Icon = LANE_ICON[lane.role];
            return (
              <div key={lane.id} className="flex border-b border-line" style={{ height: LANE_H[lane.role] }}>
                <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-line bg-panel px-2 text-xs text-muted" style={{ width: HEAD_W }} title={lane.id}>
                  <Icon size={12} aria-hidden /> <span className="truncate">{t(`tl.lane.${lane.role}`)}</span>
                </div>
                <div
                  className="relative flex-1"
                  onPointerDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    setSelected([]);
                    seekAt(e.clientX);
                  }}
                >
                  {lane.track.items.map((it) => {
                    const isDragged = drag?.lifted && drag.id === it.id;
                    const start = isDragged && drag.mode === 'move' ? drag.ghost : it.startFrame;
                    const sel = selected.includes(it.id);
                    const thumb = lane.role === 'main' && 'assetId' in it ? `url(/api/assets/${it.assetId}/file?variant=thumb)` : undefined;
                    // Main track: a dashed slot shows where the clip will land (the others already make room).
                    const slot =
                      isDragged && drag.mode === 'move' && lane.role === 'main' ? (
                        <div
                          aria-hidden
                          className="absolute top-1 bottom-1 rounded-md border-2 border-dashed border-primary bg-primary/10"
                          style={{ left: xOfFrame(it.startFrame, pps, fps), width: xOfFrame(it.durationFrames, pps, fps) }}
                        />
                      ) : null;
                    return (
                      <Fragment key={it.id}>
                        {slot}
                        <div
                          role="button"
                          tabIndex={0}
                          aria-pressed={sel}
                          aria-label={label(it)}
                          data-item={it.id}
                          className={`absolute top-1 bottom-1 cursor-grab touch-none overflow-hidden rounded-md border text-[11px] text-fg select-none active:cursor-grabbing ${CLIP_CLS[lane.role]} ${sel ? 'ring-2 ring-fg' : ''} ${isDragged ? 'z-10 opacity-80 shadow-lg' : ''}`}
                          style={{
                            left: xOfFrame(start, pps, fps),
                            width: Math.max(4, xOfFrame(it.durationFrames, pps, fps)),
                            backgroundImage: thumb,
                            backgroundSize: 'auto 100%',
                            backgroundRepeat: 'repeat-x',
                          }}
                          onPointerDown={(e) => startDrag(e, it, 'move')}
                          onKeyDown={(e) => e.key === 'Enter' && setSelected([it.id])}
                        >
                          <span className={`pointer-events-none block truncate px-2 leading-5 ${thumb ? 'mt-auto bg-black/60 text-white' : ''}`}>{label(it)}</span>
                          <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-fg/0 hover:bg-fg/40" onPointerDown={(e) => startDrag(e, it, 'start')} />
                          <span aria-hidden className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-fg/0 hover:bg-fg/40" onPointerDown={(e) => startDrag(e, it, 'end')} />
                        </div>
                      </Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {project.captions?.words.length ? (
            <div className="flex border-b border-line" style={{ height: 22 }} title={t('tl.captionsHint')}>
              <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 border-r border-line bg-panel px-2 text-xs text-muted" style={{ width: HEAD_W }}>
                <Type size={12} aria-hidden /> {t('tl.lane.captions')}
              </div>
              <div className="relative flex-1">
                {(drag?.preview ? remapCaptions(project, drag.preview) : project).captions!.words.map((w, i) => (
                  <span
                    key={i}
                    role="button"
                    tabIndex={0}
                    aria-pressed={wordIdx === i}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setWordIdx(i);
                      const f = Math.round((w.startMs / 1000) * fps);
                      playerRef.current?.seekTo(f);
                      setFrame(f);
                    }}
                    className={`absolute top-1 bottom-1 cursor-pointer overflow-hidden rounded-sm px-0.5 text-[9px] leading-[14px] ${wordIdx === i ? 'bg-primary text-on-primary' : 'bg-fg/10 text-muted hover:bg-fg/20'}`}
                    style={{
                      left: (w.startMs / 1000) * pps,
                      width: Math.max(2, ((w.endMs - w.startMs) / 1000) * pps),
                    }}
                  >
                    {w.text}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          {/* Playhead and snap line. */}
          <div className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-primary" style={{ left: HEAD_W + xOfFrame(frame, pps, fps) }}>
            <span className="absolute -top-0 -left-1.5 size-3 rotate-45 bg-primary" />
          </div>
          {drag?.snapAt != null ? <div className="pointer-events-none absolute top-6 bottom-0 z-30 w-px bg-warn" style={{ left: HEAD_W + xOfFrame(drag.snapAt, pps, fps) }} /> : null}
        </div>
      </div>
    </section>
  );
}
