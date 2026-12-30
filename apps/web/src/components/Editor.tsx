'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { ArrowDown, ArrowLeft, ArrowUp, Download, Keyboard, Layers, Loader2, Redo2, Scissors, Send, ShieldAlert, SlidersHorizontal, Sparkles, Trash2, Undo2, Wand2 } from 'lucide-react';
import type { Account, Asset, RenderRow } from '@vs/core';
import {
  STYLE_IDS,
  applyStylePreset,
  canRedo,
  canUndo,
  commit,
  createHistory,
  cutPoints,
  deleteItems,
  nextCut,
  remapCaptions,
  shuttleRate,
  splitAt,
  getHook,
  moveClip,
  projectDurationFrames,
  redo,
  removeClip,
  setClipLength,
  setHook,
  undo,
  type Project,
  type StyleId,
} from '@vs/timeline';
import { Main, type RenderProps } from '@vs/remotion';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';
import { useWorkTimer } from '@/lib/use-work-timer';
import { PostSheet } from './PostSheet';
import { ProductPanel } from './ProductPanel';
import { formatBytes, formatDuration } from '@/lib/format';
import { ProgressBar } from './ui';
import { CaptionsPanel } from './CaptionsPanel';
import { ChatPanel } from './ChatPanel';
import { VoicePanel } from './VoicePanel';
import { ShortcutsHelp } from './ShortcutsHelp';
import { shortcutFor } from '@/lib/shortcuts';
import { MusicPanel } from './MusicPanel';
import { HookPanel } from './HookPanel';
import { VariantsDialog } from './VariantsDialog';
import { ManualTimeline } from './ManualTimeline';
import { ClipInspector } from './ClipInspector';
import { TextDragLayer } from './TextDragLayer';
import { zoomStep } from '@/lib/timeline-view';

type SaveState = 'saved' | 'saving' | 'error';

export function Editor({
  initial,
  assets,
  renders: initialRenders,
  accounts,
  products = [],
  productId = null,
  variantCount,
  parentId,
}: {
  initial: Project;
  assets: Asset[];
  renders: RenderRow[];
  accounts: Account[];
  /** TikTok Shop products, and the one this video sells. */
  products?: { id: string; name: string }[];
  productId?: string | null;
  variantCount: number;
  parentId: string | null;
}) {
  const t = useT();
  useWorkTimer(initial.id);
  const [history, setHistory] = useState(() => createHistory(initial));
  const project = history.present;
  const [save, setSave] = useState<SaveState>('saved');
  const [note, setNote] = useState('edit');
  const [renders, setRenders] = useState(initialRenders);
  const [posting, setPosting] = useState<RenderRow | null>(null);
  const [hookDraft, setHookDraft] = useState(getHook(initial));
  const [error, setError] = useState<string | null>(null);
  const [showVariants, setShowVariants] = useState(false);
  const live = useLive();
  const first = useRef(true);
  // Manual (CapCut-like) mode: a timeline under the player. Remembered per browser.
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setManual(localStorage.getItem('vs.editorMode') === 'manual'), 0);
    return () => clearTimeout(id);
  }, []);
  const toggleManual = () => {
    localStorage.setItem('vs.editorMode', manual ? 'ai' : 'manual');
    setManual(!manual);
  };
  const [selected, setSelected] = useState<string[]>([]);
  const [pxPerSecond, setPxPerSecond] = useState<number | null>(null);
  const [snap, setSnap] = useState(true);
  const [rate, setRate] = useState(0);
  // Live preview while a text is dragged on the picture.
  const [textPreview, setTextPreview] = useState<Project | null>(null);
  const tl = useRef<{ manual: boolean; hasSelection: boolean; split: () => void; del: () => void; zoom: (d: 1 | -1) => void; shuttle: (k: 'j' | 'k' | 'l') => void; cuts: () => number[] }>(null);

  const change = useCallback((next: Project, why: string) => {
    setNote(why);
    setHistory((h) => commit(h, next));
  }, []);

  // Autosave (debounced) every committed change, including undo/redo.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSave('saving');
    const id = setTimeout(async () => {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeline: project, note }),
      });
      setSave(res.ok ? 'saved' : 'error');
      if (!res.ok) setError(t('common.error', { msg: (await res.json()).error }));
    }, 600);
    return () => clearTimeout(id);
  }, [project, note, t]);

  // Keyboard shortcuts (see lib/shortcuts.ts). Actions read the latest state through a ref.
  const playerRef = useRef<PlayerRef>(null);
  const [showKeys, setShowKeys] = useState(false);
  const actions = useRef<{ save: () => void; exportVideo: () => void }>({ save: () => {}, exportVideo: () => {} });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? 'BODY';
      const cut = shortcutFor({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, targetTag: tag });
      if (!cut) return;
      // Space on a focused button should still press the button.
      if (cut === 'playPause' && tag === 'BUTTON') return;
      const m = tl.current;
      if (['split', 'delete', 'prevCut', 'nextCut', 'zoomIn', 'zoomOut'].includes(cut) && !m?.manual) return;
      if (cut === 'delete' && !m?.hasSelection) return;
      e.preventDefault();
      const player = playerRef.current;
      const fps = history.present.fps;
      const seek = (delta: number) => player && player.seekTo(Math.max(0, player.getCurrentFrame() + delta));
      switch (cut) {
        case 'undo':
          return setHistory((h) => undo(h));
        case 'redo':
          return setHistory((h) => redo(h));
        case 'playPause':
          m?.shuttle('k');
          return player?.toggle();
        case 'split':
          return m?.split();
        case 'delete':
          return m?.del();
        case 'prevCut':
        case 'nextCut': {
          const n = player && m ? nextCut(m.cuts(), player.getCurrentFrame(), cut === 'nextCut' ? 1 : -1) : null;
          return n !== null && player?.seekTo(n);
        }
        case 'shuttleBack':
          return m?.shuttle('j');
        case 'shuttleStop':
          m?.shuttle('k');
          return player?.pause();
        case 'shuttleForward':
          return m?.shuttle('l');
        case 'zoomIn':
          return m?.zoom(1);
        case 'zoomOut':
          return m?.zoom(-1);
        case 'stepBack':
          return seek(-1);
        case 'stepForward':
          return seek(1);
        case 'jumpBack':
          return seek(-fps);
        case 'jumpForward':
          return seek(fps);
        case 'save':
          return actions.current.save();
        case 'export':
          return actions.current.exportVideo();
        case 'help':
          return setShowKeys((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history.present.fps]);

  // Assets made after the page loaded (e.g. a new voice-over) arrive through the live feed.
  const allAssets = useMemo(() => {
    const m = new Map(assets.map((a) => [a.id, a]));
    for (const a of live.assets) if (a.status === 'ready') m.set(a.id, a);
    return [...m.values()];
  }, [assets, live.assets]);
  const byId = useMemo(() => new Map(allAssets.map((a) => [a.id, a])), [allAssets]);
  // Every asset including ones still importing (the music picker shows upload progress).
  const knownAssets = useMemo(() => {
    const m = new Map(assets.map((a) => [a.id, a]));
    for (const a of live.assets) m.set(a.id, a);
    return [...m.values()];
  }, [assets, live.assets]);
  const inputProps: RenderProps = useMemo(() => {
    const map: RenderProps['assets'] = {};
    for (const a of allAssets) map[a.id] = { url: `/api/assets/${a.id}/file?variant=proxy`, kind: a.kind };
    const shown = textPreview ?? project;
    return { project: shown, assets: map, durationInFrames: projectDurationFrames(shown) };
  }, [project, textPreview, allAssets]);

  const renderJob = live.jobs.find((j) => j.type === 'render' && j.payload.projectId === project.id && (j.status === 'queued' || j.status === 'running'));
  const lastJob = live.jobs.find((j) => j.type === 'render' && j.payload.projectId === project.id);
  const lastJobStatus = lastJob?.status;

  // Refresh the export list when a render finishes.
  useEffect(() => {
    if (lastJobStatus === 'done' || lastJobStatus === 'failed') {
      fetch(`/api/projects/${project.id}/render`)
        .then((r) => r.json())
        .then((d) => setRenders(d.renders))
        .catch(() => {});
    }
  }, [lastJobStatus, project.id]);

  const [cutting, setCutting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  async function cutPauses() {
    setError(null);
    setNotice(null);
    setCutting(true);
    // Save first: the server cuts the saved timeline.
    await fetch(`/api/projects/${project.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeline: project, note: 'before cut' }) });
    const res = await fetch(`/api/projects/${project.id}/cut-silences`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    setCutting(false);
    if (res.status === 409) return setError(t('silence.needsCaptions'));
    if (!res.ok) return setError(t('common.error', { msg: data.error }));
    const before = project.tracks.find((tr) => tr.kind === 'video')?.items.length ?? 0;
    const after = (data.timeline as Project).tracks.find((tr) => tr.kind === 'video')?.items.length ?? 0;
    change(data.timeline, 'cut pauses');
    setNotice(t('silence.done', { n: Math.max(0, after - before) }));
  }

  const saveNow = useCallback(async () => {
    await fetch(`/api/projects/${project.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeline: project, note: 'before chat' }) });
  }, [project]);

  async function exportVideo() {
    setError(null);
    // Make sure the latest edit is saved before the worker reads it.
    await fetch(`/api/projects/${project.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeline: project, note: 'export' }) });
    const res = await fetch(`/api/projects/${project.id}/render`, { method: 'POST' });
    if (!res.ok) setError(t('common.error', { msg: (await res.json()).error }));
  }

  const sourceFrames = useCallback(
    (assetId: string) => {
      const a = byId.get(assetId);
      return a?.durationMs ? Math.floor((a.durationMs / 1000) * project.fps) : undefined;
    },
    [byId, project.fps],
  );
  /** S: split the selected clips under the playhead; else (like CapCut) the main clip under it. */
  const splitNow = () => {
    const f = playerRef.current?.getCurrentFrame() ?? 0;
    const inside = (i: { startFrame: number; durationFrames: number }) => f > i.startFrame && f < i.startFrame + i.durationFrames;
    const picked = project.tracks.flatMap((tr) => tr.items).filter((i) => selected.includes(i.id) && inside(i));
    const under = (project.tracks.find((tr) => tr.kind === 'video')?.items ?? []).filter(inside);
    let next = project;
    for (const i of picked.length ? picked : under) next = splitAt(next, i.id, f).project;
    if (next !== project) change(next, 'split');
  };
  const deleteNow = () => {
    if (!selected.length) return;
    change(remapCaptions(project, deleteItems(project, selected)), 'delete');
    setSelected([]);
  };
  useEffect(() => {
    tl.current = {
      manual,
      hasSelection: selected.length > 0,
      split: splitNow,
      del: deleteNow,
      cuts: () => cutPoints(project),
      zoom: (d) => setPxPerSecond((v) => zoomStep(v ?? 60, d)),
      shuttle: (k) => {
        const r = shuttleRate(rate, k);
        setRate(r);
        if (r !== 0) playerRef.current?.play();
      },
    };
  });

  useEffect(() => {
    actions.current = {
      save: () => {
        setSave('saving');
        void saveNow().then(() => setSave('saved'));
      },
      exportVideo: () => void exportVideo(),
    };
  });

  const clips = project.tracks.find((tr) => tr.kind === 'video')?.items ?? [];
  const durationFrames = projectDurationFrames(project);

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-6 py-3">
        <Link href="/projects" className="btn-ghost px-3" aria-label={t('editor.back')}>
          <ArrowLeft size={16} aria-hidden />
        </Link>
        <input
          className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 text-lg font-semibold outline-none hover:bg-card focus:bg-card"
          defaultValue={project.name}
          aria-label="Project name"
          onBlur={(e) => e.target.value.trim() && e.target.value !== project.name && change({ ...project, name: e.target.value.trim().slice(0, 120) }, 'rename')}
        />
        <span className="text-xs text-muted" aria-live="polite">
          {save === 'saving' ? t('editor.saving') : save === 'saved' ? t('editor.saved') : ''}
        </span>
        <button type="button" className="btn-ghost px-3" disabled={!canUndo(history)} onClick={() => setHistory(undo)} aria-label={t('editor.undo')} title={`${t('editor.undo')} (⌘Z)`}>
          <Undo2 size={16} aria-hidden />
        </button>
        <button type="button" className="btn-ghost px-3" disabled={!canRedo(history)} onClick={() => setHistory(redo)} aria-label={t('editor.redo')} title={`${t('editor.redo')} (⇧⌘Z)`}>
          <Redo2 size={16} aria-hidden />
        </button>
        {variantCount > 0 || parentId ? (
          <Link href={`/projects/${parentId ?? project.id}/variants`} className="btn-ghost px-3" title={t('variants.title')}>
            <Layers size={16} aria-hidden /> <span className="max-xl:hidden">{t('variants.title')}</span>
          </Link>
        ) : null}
        <button type="button" className={`btn-ghost px-3 ${manual ? 'text-primary' : ''}`} aria-pressed={manual} onClick={toggleManual} title={t('tl.modeHint')}>
          <SlidersHorizontal size={16} aria-hidden /> <span className="max-xl:hidden">{t('tl.mode')}</span>
        </button>
        <button type="button" className="btn-ghost px-3" onClick={() => setShowKeys(true)} aria-label={t('keys.title')} title={t('keys.title') + ' (?)'}>
          <Keyboard size={16} aria-hidden />
        </button>
        <button type="button" className="btn-ghost" disabled={clips.length === 0} onClick={() => setShowVariants(true)}>
          <Sparkles size={16} className="text-primary" aria-hidden /> <span className="max-xl:hidden">{t('variants.button')}</span>
        </button>
        <button type="button" className="btn-primary" disabled={Boolean(renderJob) || clips.length === 0} onClick={() => void exportVideo()}>
          {renderJob ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Download size={16} aria-hidden />}
          {renderJob ? t('editor.exporting', { p: Math.round(renderJob.progress * 100) }) : t('editor.export')}
        </button>
      </header>

      {showKeys ? <ShortcutsHelp onClose={() => setShowKeys(false)} /> : null}
      {showVariants ? <VariantsDialog projectId={parentId ?? project.id} defaultLang={project.captions?.lang ?? 'vi'} onClose={() => setShowVariants(false)} /> : null}
      {error ? (
        <p role="alert" className="mx-6 mt-3 rounded-lg bg-danger/10 px-4 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 max-lg:flex-col">
        <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-black/30 p-6">
          <div className={`aspect-[9/16] h-full max-w-full relative overflow-hidden rounded-2xl border border-line bg-black shadow-2xl ${manual ? 'max-h-[46vh]' : 'max-h-[78vh]'}`}>
            <Player
              ref={playerRef}
              component={Main}
              inputProps={inputProps}
              durationInFrames={Math.max(1, durationFrames)}
              fps={project.fps}
              compositionWidth={project.width}
              compositionHeight={project.height}
              style={{ width: '100%', height: '100%' }}
              controls
              loop
              acknowledgeRemotionLicense
              playbackRate={rate === 0 ? 1 : rate}
            />
            {manual ? <TextDragLayer project={project} playerRef={playerRef} selected={selected} setSelected={setSelected} change={change} onPreview={setTextPreview} /> : null}
          </div>
          <div className="text-xs text-muted tabular-nums">
            {formatDuration((durationFrames / project.fps) * 1000)} · {project.width}×{project.height} · {project.fps} fps
          </div>
          {renderJob ? (
            <div className="w-full max-w-sm">
              <ProgressBar value={renderJob.progress} label={t('editor.exporting', { p: Math.round(renderJob.progress * 100) })} />
            </div>
          ) : null}
        </section>

        <aside className="w-[380px] shrink-0 space-y-6 overflow-y-auto border-l border-line p-5 max-lg:w-full max-lg:border-t max-lg:border-l-0">
          {manual && selected.length === 1 ? (
            <ClipInspector project={project} itemId={selected[0]!} assets={allAssets} change={change} sourceFrames={sourceFrames} onClose={() => setSelected([])} />
          ) : null}
          <section aria-labelledby="voice-h">
            <h2 id="voice-h" className="label mb-3">
              {t('voice.title')}
            </h2>
            <VoicePanel project={project} change={change} jobs={live.jobs} beforeSend={saveNow} />
          </section>

          <section aria-labelledby="music-h">
            <h2 id="music-h" className="label mb-3">
              {t('music.title')}
            </h2>
            <MusicPanel project={project} change={change} assets={knownAssets} />
          </section>

          <section aria-labelledby="chat-h">
            <h2 id="chat-h" className="label mb-3">
              {t('chat.title')}
            </h2>
            <ChatPanel project={project} change={change} jobs={live.jobs} beforeSend={saveNow} />
          </section>

          <section aria-labelledby="style-h">
            <h2 id="style-h" className="label mb-3">
              {t('editor.style')}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {STYLE_IDS.map((id: StyleId) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={project.style === id}
                  onClick={() => project.style !== id && change(applyStylePreset(project, id), `style: ${id}`)}
                  className={`min-h-11 cursor-pointer rounded-lg border px-3 text-left text-sm font-medium transition-colors duration-150 ${
                    project.style === id ? 'border-primary bg-primary/15 text-primary' : 'border-line bg-card hover:bg-card-hover'
                  }`}
                >
                  <Wand2 size={14} className="mr-1.5 inline" aria-hidden />
                  {t(`style.${id}`)}
                </button>
              ))}
            </div>
            {project.disclosure.syntheticScenes ? (
              <div className="mt-3 flex gap-2 rounded-lg bg-warn/10 p-3 text-sm text-warn">
                <ShieldAlert size={18} className="shrink-0" aria-hidden />
                <div>
                  <div className="font-semibold">{t('editor.disclosure')}</div>
                  <div className="mt-0.5 text-xs opacity-90">{t('editor.disclosure.why')}</div>
                </div>
              </div>
            ) : null}
          </section>

          <section aria-labelledby="hook-h">
            <h2 id="hook-h" className="label mb-3">
              {t('editor.hook')}
            </h2>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (hookDraft.trim() !== getHook(project)) change(setHook(project, hookDraft), 'hook');
              }}
            >
              <input
                value={hookDraft}
                onChange={(e) => setHookDraft(e.target.value)}
                maxLength={200}
                placeholder={t('editor.hook.placeholder')}
                aria-label={t('editor.hook')}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-card px-3 text-sm outline-none focus:border-primary"
              />
              <button type="submit" className="btn-ghost">
                {t('editor.hook.add')}
              </button>
            </form>
          </section>

          <section aria-labelledby="hookcheck-h">
            <h2 id="hookcheck-h" className="label mb-3">
              {t('hookcheck.title')}
            </h2>
            <HookPanel project={project} change={change} onHook={setHookDraft} />
          </section>

          <ProductPanel project={project} products={products} initialProductId={productId} onChange={change} />

          <section aria-labelledby="cap-h">
            <h2 id="cap-h" className="label mb-3">
              {t('editor.captions')}
            </h2>
            <CaptionsPanel project={project} change={change} jobs={live.jobs} onError={(msg) => setError(t('common.error', { msg }))} />
          </section>

          <section aria-labelledby="clips-h">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="clips-h" className="label">
                {t('editor.clips')} ({clips.length})
              </h2>
              <button type="button" className="btn-ghost min-h-8 px-3 text-xs" disabled={cutting || clips.length === 0} onClick={() => void cutPauses()} title={t('silence.hint')}>
                {cutting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Scissors size={14} aria-hidden />}
                {t('silence.cut')}
              </button>
            </div>
            {notice ? <p className="mb-3 text-xs text-ok" aria-live="polite">{notice}</p> : null}
            <ol className="space-y-3">
              {clips.map((item, idx) => {
                if (item.type !== 'video' && item.type !== 'image') return null;
                const a = byId.get(item.assetId);
                const maxFrames = item.type === 'video' && a?.durationMs ? Math.floor((a.durationMs / 1000) * project.fps) - item.trimInFrame : project.fps * 10;
                return (
                  <li key={item.id} className="rounded-xl border border-line bg-card p-3">
                    <div className="flex items-center gap-3">
                      {a?.thumbPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/assets/${a.id}/file?variant=thumb`} alt="" className="h-14 w-8 shrink-0 rounded object-cover" />
                      ) : (
                        <div className="h-14 w-8 shrink-0 rounded bg-black" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">
                          {idx + 1}. {a?.name ?? item.assetId}
                        </div>
                        <div className="text-xs text-muted tabular-nums">{formatDuration((item.durationFrames / project.fps) * 1000)}</div>
                      </div>
                      <div className="flex">
                        <button type="button" className="cursor-pointer rounded p-2 text-muted hover:text-fg disabled:opacity-30" disabled={idx === 0} onClick={() => change(moveClip(project, item.id, -1), 'move')} aria-label="Move up">
                          <ArrowUp size={16} aria-hidden />
                        </button>
                        <button type="button" className="cursor-pointer rounded p-2 text-muted hover:text-fg disabled:opacity-30" disabled={idx === clips.length - 1} onClick={() => change(moveClip(project, item.id, 1), 'move')} aria-label="Move down">
                          <ArrowDown size={16} aria-hidden />
                        </button>
                        <button type="button" className="cursor-pointer rounded p-2 text-muted hover:text-danger" onClick={() => change(removeClip(project, item.id), 'remove clip')} aria-label={t('editor.clip.remove')}>
                          <Trash2 size={16} aria-hidden />
                        </button>
                      </div>
                    </div>
                    <label className="mt-3 block text-xs text-muted">
                      {t('editor.clip.length')}: {(item.durationFrames / project.fps).toFixed(1)}s
                      <input
                        type="range"
                        min={project.fps / 2}
                        max={Math.max(project.fps, maxFrames)}
                        step={1}
                        value={item.durationFrames}
                        onChange={(e) => change(setClipLength(project, item.id, Number(e.target.value)), 'length')}
                        className="mt-1 w-full accent-[var(--color-primary)]"
                      />
                    </label>
                    {a && a.width && a.height && a.width > a.height ? (
                      <label className="mt-2 block text-xs text-muted">
                        {t('editor.clip.focus')}
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={item.focusX}
                          onChange={(e) => {
                            const next = structuredClone(project);
                            const it = next.tracks.find((tr) => tr.kind === 'video')!.items.find((x) => x.id === item.id)!;
                            if (it.type === 'video' || it.type === 'image') it.focusX = Number(e.target.value);
                            change(next, 'focus');
                          }}
                          className="mt-1 w-full accent-[var(--color-primary)]"
                        />
                      </label>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="exp-h">
            <h2 id="exp-h" className="label mb-3">
              {t('editor.exports')}
            </h2>
            {lastJob?.status === 'failed' ? <p className="mb-2 line-clamp-3 text-xs text-danger">{lastJob.error}</p> : null}
            {renders.length === 0 ? (
              <p className="text-sm text-muted">{t('editor.exports.empty')}</p>
            ) : (
              <ul className="space-y-2">
                {renders.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-lg border border-line bg-card p-2 text-sm">
                    <video src={`/api/renders/${r.id}/file`} poster={`/api/renders/${r.id}/file?variant=thumb`} preload="none" className="h-14 w-8 rounded bg-black object-cover" muted />
                    <div className="min-w-0 flex-1">
                      <div>{t(`style.${r.style}` as never)}</div>
                      <div className="text-xs text-muted">
                        {formatDuration(r.durationMs)} · {formatBytes(r.sizeBytes)}
                      </div>
                    </div>
                    <button type="button" className={i === 0 ? 'btn-primary px-3' : 'btn-ghost px-3'} onClick={() => setPosting(r)}>
                      <Send size={16} aria-hidden /> {t('editor.post')}
                    </button>
                    <a className="btn-ghost px-3" href={`/api/renders/${r.id}/file`} target="_blank" rel="noreferrer">
                      {t('editor.open')}
                    </a>
                    <a className="btn-ghost px-3" href={`/api/renders/${r.id}/file?download`} aria-label="Download">
                      <Download size={16} aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {posting ? <PostSheet render={{ id: posting.id, projectId: project.id, projectName: project.name, lang: project.captions?.lang ?? 'en' }} accounts={accounts} onClose={() => setPosting(null)} /> : null}
          </section>
        </aside>
        </div>
        {manual ? (
          <div className="h-[34vh] min-h-[200px] shrink-0">
            <ManualTimeline
              project={project}
              playerRef={playerRef}
              change={change}
              sourceFrames={sourceFrames}
              assetName={(id) => byId.get(id)?.name ?? id}
              selected={selected}
              setSelected={setSelected}
              pxPerSecond={pxPerSecond}
              setPxPerSecond={setPxPerSecond}
              snap={snap}
              setSnap={setSnap}
              onSplit={splitNow}
              onDelete={deleteNow}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
