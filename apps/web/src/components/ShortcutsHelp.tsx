'use client';

import { Keyboard, X } from 'lucide-react';
import { SHORTCUT_KEYS } from '@/lib/shortcuts';
import { useT } from '@/lib/i18n/client';

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="keys-title" onClick={onClose}>
      <div className="panel w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 id="keys-title" className="flex items-center gap-2 font-semibold">
            <Keyboard size={18} className="text-primary" aria-hidden /> {t('keys.title')}
          </h2>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-muted hover:text-fg" aria-label={t('common.cancel')} autoFocus>
            <X size={18} aria-hidden />
          </button>
        </div>
        <dl className="space-y-2 text-sm">
          {SHORTCUT_KEYS.map((k) => (
            <div key={k.id} className="flex items-center justify-between gap-4">
              <dt>{t(`keys.${k.id}`)}</dt>
              <dd>
                <kbd className="rounded border border-line bg-card px-2 py-0.5 font-mono text-xs">{k.keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
