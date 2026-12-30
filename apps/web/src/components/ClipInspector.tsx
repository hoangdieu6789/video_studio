'use client';

import { Gauge, Replace, Type, Volume2, VolumeX, X } from 'lucide-react';
import { replaceAsset, setClipSpeed, setFades, setItemVolume, setTextProps, type Item, type Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export interface InspectorAsset {
  id: string;
  name: string;
  kind: string;
}

/** Properties of the one selected clip in manual mode (like CapCut's right panel). */
export function ClipInspector({
  project,
  itemId,
  assets,
  change,
  sourceFrames,
  onClose,
}: {
  project: Project;
  itemId: string;
  assets: InspectorAsset[];
  change: (next: Project, why: string) => void;
  sourceFrames: (assetId: string) => number | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const it: Item | undefined = project.tracks.flatMap((tr) => tr.items).find((i) => i.id === itemId);
  if (!it) return null;
  const fps = project.fps;
  const sec = (f: number) => (f / fps).toFixed(1);
  const name = it.type === 'text' ? it.text : (assets.find((a) => a.id === it.assetId)?.name ?? it.assetId);
  const field = 'mt-1 block w-full rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-primary';
  const range = 'mt-1 w-full accent-[var(--color-primary)]';

  return (
    <section aria-labelledby="insp-h" className="rounded-xl border border-primary/40 bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="insp-h" className="label truncate">
          {t(`insp.kind.${it.type}`)} · <span className="normal-case">{name}</span>
        </h2>
        <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-muted hover:text-fg" aria-label={t('common.cancel')}>
          <X size={16} aria-hidden />
        </button>
      </div>
      <p className="mb-3 text-xs text-muted tabular-nums">{t('insp.time', { start: sec(it.startFrame), len: sec(it.durationFrames) })}</p>

      <div className="space-y-4">
        {it.type === 'video' ? (
          <fieldset>
            <legend className="flex items-center gap-1.5 text-sm">
              <Gauge size={14} aria-hidden /> {t('insp.speed')}: <span className="tabular-nums">{it.speed}×</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-1">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={it.speed === s}
                  className={`rounded-md px-2 py-1 text-xs tabular-nums ${it.speed === s ? 'bg-primary text-on-primary' : 'bg-panel text-muted hover:text-fg'}`}
                  onClick={() => change(setClipSpeed(project, it.id, s, { sourceFrames }), 'speed')}
                >
                  {s}×
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">{t('insp.speedHint')}</p>
          </fieldset>
        ) : null}

        {it.type === 'video' || it.type === 'audio' ? (
          <label className="block text-sm">
            <span className="flex items-center gap-1.5">
              {it.volume === 0 ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />} {t('insp.volume')}: <span className="tabular-nums">{Math.round(it.volume * 100)}%</span>
              <button type="button" className="ml-auto text-xs text-primary hover:underline" onClick={() => change(setItemVolume(project, it.id, it.volume === 0 ? 1 : 0), 'mute')}>
                {it.volume === 0 ? t('insp.unmute') : t('insp.mute')}
              </button>
            </span>
            <input type="range" min={0} max={2} step={0.05} value={it.volume} onChange={(e) => change(setItemVolume(project, it.id, Number(e.target.value)), 'volume')} className={range} />
          </label>
        ) : null}

        {it.type === 'audio' ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              {t('insp.fadeIn')}: <span className="tabular-nums">{sec(it.fadeInFrames)}s</span>
              <input
                type="range"
                min={0}
                max={fps * 3}
                step={1}
                value={it.fadeInFrames}
                onChange={(e) => change(setFades(project, it.id, Number(e.target.value), it.fadeOutFrames), 'fade in')}
                className={range}
              />
            </label>
            <label className="text-sm">
              {t('insp.fadeOut')}: <span className="tabular-nums">{sec(it.fadeOutFrames)}s</span>
              <input
                type="range"
                min={0}
                max={fps * 3}
                step={1}
                value={it.fadeOutFrames}
                onChange={(e) => change(setFades(project, it.id, it.fadeInFrames, Number(e.target.value)), 'fade out')}
                className={range}
              />
            </label>
          </div>
        ) : null}

        {it.type === 'video' || it.type === 'image' ? (
          <label className="block text-sm">
            <span className="flex items-center gap-1.5">
              <Replace size={14} aria-hidden /> {t('insp.replace')}
            </span>
            <select
              value=""
              onChange={(e) => {
                const a = assets.find((x) => x.id === e.target.value);
                if (a && (a.kind === 'video' || a.kind === 'image')) change(replaceAsset(project, it.id, { id: a.id, kind: a.kind }, { sourceFrames }), 'replace clip');
              }}
              className={field}
            >
              <option value="">{t('insp.replacePick')}</option>
              {assets
                .filter((a) => (a.kind === 'video' || a.kind === 'image') && a.id !== it.assetId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        ) : null}

        {it.type === 'text' ? (
          <>
            <label className="block text-sm">
              <span className="flex items-center gap-1.5">
                <Type size={14} aria-hidden /> {t('insp.text')}
              </span>
              <textarea
                // Re-mount when the words change (undo / redo), so the box never writes back old words.
                key={`${it.id}:${it.text}`}
                defaultValue={it.text}
                rows={2}
                maxLength={200}
                onBlur={(e) => e.target.value.trim() !== it.text && change(setTextProps(project, it.id, { text: e.target.value }), 'text')}
                className={field}
              />
            </label>
            <fieldset className="text-sm">
              <legend>{t('insp.position')}</legend>
              <div className="mt-1 flex gap-1">
                {(['top', 'center', 'bottom'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={it.position === p && it.x === undefined}
                    className={`flex-1 rounded-md px-2 py-1 text-xs ${it.position === p && it.x === undefined ? 'bg-primary text-on-primary' : 'bg-panel text-muted hover:text-fg'}`}
                    onClick={() => change(setTextProps(project, it.id, { position: p }), 'text position')}
                  >
                    {t(`insp.pos.${p}`)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">{it.x !== undefined ? t('insp.freePlace', { x: Math.round(it.x), y: Math.round(it.y ?? 50) }) : t('insp.dragHint')}</p>
            </fieldset>
            <label className="block text-sm">
              {t('insp.look')}
              <select value={it.variant} onChange={(e) => change(setTextProps(project, it.id, { variant: e.target.value as typeof it.variant }), 'text look')} className={field}>
                {(['hook', 'label', 'subtitle'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`insp.look.${v}`)}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
      </div>
    </section>
  );
}
