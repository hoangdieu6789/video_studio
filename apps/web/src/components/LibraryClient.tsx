'use client';

import { useRef, useState, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Film, ImageIcon, Loader2, Music, Trash2, TriangleAlert, Upload } from 'lucide-react';
import type { Asset } from '@vs/core';
import { useT } from '@/lib/i18n/client';
import { useLive } from '@/lib/live';
import { formatDuration } from '@/lib/format';
import { ProgressBar } from './ui';

interface Upload {
  name: string;
  progress: number;
}

function uploadFile(file: File, onProgress: (p: number) => void): Promise<Asset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/assets?name=${encodeURIComponent(file.name)}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve(JSON.parse(xhr.responseText)) : reject(new Error(JSON.parse(xhr.responseText).error ?? xhr.statusText)));
    xhr.onerror = () => reject(new Error('network error'));
    xhr.send(file);
  });
}

const KIND_ICON = { video: Film, image: ImageIcon, audio: Music } as const;

export function LibraryClient({ initialAssets }: { initialAssets: Asset[] }) {
  const t = useT();
  const router = useRouter();
  const live = useLive({ assets: initialAssets });
  // Voice-overs the app made belong to their project, not the library.
  const assets = (live.connected ? live.assets : initialAssets).filter((a) => a.origin !== 'voice');
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function addFiles(files: FileList | File[]) {
    setError(null);
    for (const file of Array.from(files)) {
      setUploads((u) => [...u, { name: file.name, progress: 0 }]);
      try {
        await uploadFile(file, (p) => setUploads((u) => u.map((x) => (x.name === file.name ? { ...x, progress: p } : x))));
      } catch (e) {
        setError(t('common.error', { msg: `${file.name}: ${(e as Error).message}` }));
      } finally {
        setUploads((u) => u.filter((x) => x.name !== file.name));
      }
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function createProject() {
    setCreating(true);
    const first = assets.find((a) => a.id === selected[0]);
    const name = first ? first.name.replace(/\.[^.]+$/, '') : 'Untitled';
    const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, assetIds: selected }) });
    const p = await res.json();
    if (res.ok) router.push(`/projects/${p.id}`);
    else {
      setError(t('common.error', { msg: p.error }));
      setCreating(false);
    }
  }

  async function remove(a: Asset) {
    const res = await fetch(`/api/assets/${a.id}`, { method: 'DELETE' });
    if (!res.ok) setError(t('common.error', { msg: (await res.json()).error }));
    setSelected((s) => s.filter((x) => x !== a.id));
  }

  return (
    <div className="pb-24">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mb-6 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors duration-150 ${
          dragging ? 'border-primary bg-primary/10' : 'border-line bg-panel'
        }`}
      >
        <Upload size={28} className="text-primary" aria-hidden />
        <p className="font-medium">{t('library.drop')}</p>
        <p className="text-sm text-muted">{t('library.or')}</p>
        <button type="button" className="btn-primary" onClick={() => input.current?.click()}>
          {t('library.browse')}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept="video/*,image/*,audio/*,.mov,.heic"
          className="hidden"
          onChange={(e) => e.target.files && void addFiles(e.target.files)}
        />
      </div>

      {uploads.map((u) => (
        <div key={u.name} className="mb-3 text-sm">
          <div className="mb-1 text-muted">{t('library.uploading', { name: u.name })}</div>
          <ProgressBar value={u.progress} />
        </div>
      ))}
      {error ? (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mb-3 flex items-center justify-between text-sm text-muted">
        <span>{t('library.count', { n: assets.length })}</span>
        {assets.length ? <span>{t('library.select')}</span> : null}
      </div>

      {assets.length === 0 ? (
        <p className="panel px-6 py-12 text-center text-muted">{t('library.empty')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {assets.map((a) => {
            const Icon = KIND_ICON[a.kind];
            const isSel = selected.includes(a.id);
            const order = selected.indexOf(a.id) + 1;
            return (
              <li key={a.id} className="group relative">
                <button
                  type="button"
                  onClick={() => a.status === 'ready' && a.kind !== 'audio' && toggle(a.id)}
                  aria-pressed={isSel}
                  className={`relative block w-full cursor-pointer overflow-hidden rounded-xl border-2 bg-card text-left transition-colors duration-150 ${
                    isSel ? 'border-primary' : 'border-transparent hover:border-line'
                  }`}
                >
                  <div className="aspect-[9/16] w-full bg-black">
                    {a.thumbPath ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/assets/${a.id}/file?variant=thumb`} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <div className="grid size-full place-items-center text-muted">
                        {a.status === 'importing' ? <Loader2 className="animate-spin" aria-hidden /> : <Icon aria-hidden />}
                      </div>
                    )}
                  </div>
                  {isSel ? (
                    <span className="absolute top-2 left-2 grid size-7 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary">{order}</span>
                  ) : null}
                  <div className="absolute right-2 bottom-2 flex gap-1">
                    {a.hdr ? <span className="rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-warn">{t('library.hdr')}</span> : null}
                    {a.durationMs ? <span className="rounded bg-black/70 px-1.5 py-0.5 text-[11px] tabular-nums">{formatDuration(a.durationMs)}</span> : null}
                  </div>
                </button>
                <div className="mt-2 flex items-center gap-1.5 text-sm">
                  <Icon size={14} className="shrink-0 text-muted" aria-hidden />
                  <span className="truncate" title={a.name}>
                    {a.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => void remove(a)}
                    className="ml-auto cursor-pointer rounded p-1 text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus-visible:opacity-100"
                    aria-label={`${t('common.delete')} ${a.name}`}
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
                </div>
                {a.status === 'importing' ? <div className="text-xs text-muted">{t('library.status.importing')}</div> : null}
                {a.status === 'failed' ? (
                  <div className="flex items-center gap-1 text-xs text-danger" title={a.error ?? ''}>
                    <TriangleAlert size={12} aria-hidden /> {t('library.status.failed')}
                    <button type="button" className="ml-auto cursor-pointer underline hover:text-fg" onClick={() => void fetch(`/api/assets/${a.id}/retry`, { method: 'POST' })}>
                      {t('library.retry')}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {selected.length ? (
        <div className="fixed right-6 bottom-6 z-10">
          <button type="button" className="btn-primary h-12 px-6 shadow-lg shadow-primary/20" disabled={creating} onClick={() => void createProject()}>
            {creating ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />}
            {t('library.createFrom', { n: selected.length })}
          </button>
        </div>
      ) : null}
    </div>
  );
}
