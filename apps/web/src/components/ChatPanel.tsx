'use client';

import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send } from 'lucide-react';
import type { Job } from '@vs/core';
import type { Project } from '@vs/timeline';
import { useT } from '@/lib/i18n/client';

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

/** Chat with Claude to edit the timeline. Results are committed to the editor history. */
export function ChatPanel({ project, change, jobs, beforeSend }: { project: Project; change: (p: Project, why: string) => void; jobs: Job[]; beforeSend: () => Promise<void> }) {
  const t = useT();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    fetch(`/api/projects/${project.id}/chat`)
      .then((r) => r.json())
      .then(setMessages)
      .catch(() => {});
  }, [project.id]);

  const job = jobId ? jobs.find((j) => j.id === jobId) : undefined;
  const status = job?.status;
  useEffect(() => {
    if (!jobId || (status !== 'done' && status !== 'failed')) return;
    const id = setTimeout(async () => {
      const full = (await fetch(`/api/jobs/${jobId}`).then((r) => r.json())) as Job;
      setJobId(null);
      if (full.status === 'failed') {
        setError(/not logged in|\/login/i.test(full.error ?? '') ? t('chat.login') : t('common.error', { msg: full.error ?? '' }));
        return;
      }
      const result = full.result as { reply: string; timeline: Project };
      setMessages((m) => [...m, { role: 'assistant', text: result.reply }]);
      change(result.timeline, 'chat edit');
    }, 0);
    return () => clearTimeout(id);
  }, [jobId, status, change, t]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, jobId]);

  async function send() {
    const message = text.trim();
    if (!message || jobId) return;
    setError(null);
    setText('');
    setMessages((m) => [...m, { role: 'user', text: message }]);
    await beforeSend();
    const res = await fetch(`/api/projects/${project.id}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
    const data = await res.json();
    if (res.ok) setJobId(data.id);
    else setError(t('common.error', { msg: data.error }));
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t('chat.hint')}</p>
      {messages.length || jobId ? (
        <ol ref={list} className="max-h-60 space-y-2 overflow-y-auto pr-1" aria-live="polite">
          {messages.map((m, i) => (
            <li key={i} className={`flex gap-2 text-sm ${m.role === 'user' ? 'justify-end' : ''}`}>
              {m.role === 'assistant' ? <Bot size={16} className="mt-1 shrink-0 text-primary" aria-hidden /> : null}
              <span className={`max-w-[85%] rounded-xl px-3 py-2 ${m.role === 'user' ? 'bg-primary/15 text-fg' : 'bg-card'}`}>{m.text}</span>
            </li>
          ))}
          {jobId ? (
            <li className="flex items-center gap-2 text-sm text-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden /> {t('chat.thinking')}
            </li>
          ) : null}
        </ol>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={1000}
          placeholder={t('chat.placeholder')}
          aria-label={t('chat.title')}
          className="min-w-0 flex-1 resize-none rounded-lg border border-line bg-card p-2 text-sm outline-none focus:border-primary"
        />
        <button type="submit" className="btn-primary px-3" disabled={Boolean(jobId) || !text.trim()} aria-label={t('chat.send')}>
          <Send size={16} aria-hidden />
        </button>
      </form>
    </div>
  );
}
