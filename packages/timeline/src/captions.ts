import type { CaptionWord } from './schema.ts';

export interface CaptionPage {
  startMs: number;
  endMs: number;
  words: CaptionWord[];
}

export interface PaginateOptions {
  maxWords: number;
  /** A silence longer than this starts a new page. */
  pauseMs?: number;
}

const SENTENCE_END = /[.!?…。]$/;

/** Split word timings into short "pages" shown one at a time (TikTok-style captions). */
export function paginateWords(words: CaptionWord[], opts: PaginateOptions): CaptionPage[] {
  const pauseMs = opts.pauseMs ?? 600;
  const pages: CaptionPage[] = [];
  let current: CaptionWord[] = [];
  const flush = () => {
    if (!current.length) return;
    pages.push({ startMs: current[0]!.startMs, endMs: current[current.length - 1]!.endMs, words: current });
    current = [];
  };
  for (const w of words) {
    const prev = current[current.length - 1];
    if (prev && (current.length >= opts.maxWords || w.startMs - prev.endMs > pauseMs || SENTENCE_END.test(prev.text))) flush();
    current.push(w);
  }
  flush();
  return pages;
}

/** Index of the word to highlight at `ms`: the last word that has started (or -1). */
export function activeWordIndex(words: CaptionWord[], ms: number): number {
  let idx = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i]!.startMs <= ms) idx = i;
    else break;
  }
  return idx;
}
