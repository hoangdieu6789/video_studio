import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

/** Publishing, stats and money tables (milestone M4). Migration lives in store.ts. */
export const PUBLISHING_MIGRATION = `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY, platform TEXT NOT NULL, remote_id TEXT NOT NULL, handle TEXT NOT NULL,
    tokens TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(platform, remote_id));
  CREATE TABLE posts (
    id TEXT PRIMARY KEY, seq INTEGER NOT NULL, render_id TEXT NOT NULL, project_id TEXT NOT NULL,
    platform TEXT NOT NULL, account_id TEXT, lang TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
    hashtags TEXT NOT NULL, privacy TEXT NOT NULL, ai_label INTEGER NOT NULL, scheduled_at TEXT,
    status TEXT NOT NULL, remote_id TEXT, remote_url TEXT, published_at TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL);
  CREATE INDEX posts_status ON posts(status, scheduled_at);
  CREATE TABLE metric_snapshots (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, post_id TEXT NOT NULL, views INTEGER NOT NULL, likes INTEGER NOT NULL,
    comments INTEGER NOT NULL, shares INTEGER NOT NULL, watch_seconds INTEGER NOT NULL, captured_at TEXT NOT NULL);
  CREATE INDEX metric_snapshots_post ON metric_snapshots(post_id, seq);
  CREATE TABLE money (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, source TEXT NOT NULL, amount_usd REAL NOT NULL, date TEXT NOT NULL,
    note TEXT NOT NULL, daily_key TEXT UNIQUE, created_at TEXT NOT NULL);
  CREATE INDEX money_date ON money(date);
  CREATE TABLE channel_snapshots (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, subscribers INTEGER NOT NULL,
    shorts_views_90d INTEGER NOT NULL, watch_hours_12m REAL NOT NULL, captured_at TEXT NOT NULL);
`;

export type Platform = 'youtube' | 'tiktok' | 'instagram' | 'facebook';
export type PostStatus = 'queued' | 'uploading' | 'published' | 'manual_required' | 'failed';

export interface Account {
  id: string;
  platform: Platform;
  remoteId: string;
  handle: string;
  createdAt: string;
}

export interface Post {
  id: string;
  renderId: string;
  projectId: string;
  platform: Platform;
  accountId: string | null;
  lang: 'en' | 'vi';
  title: string;
  description: string;
  hashtags: string[];
  privacy: 'public' | 'unlisted' | 'private';
  aiLabel: boolean;
  scheduledAt: string | null;
  status: PostStatus;
  remoteId: string | null;
  remoteUrl: string | null;
  publishedAt: string | null;
  error: string | null;
  attempts: number;
  createdAt: string;
}

export type NewPost = Pick<Post, 'renderId' | 'projectId' | 'platform' | 'accountId' | 'lang' | 'title' | 'description' | 'hashtags' | 'privacy' | 'aiLabel' | 'scheduledAt'>;

export interface Metric {
  postId: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  watchSeconds: number;
  capturedAt: string;
}

export interface ChannelSnapshot {
  accountId: string;
  subscribers: number;
  shortsViews90d: number;
  watchHours12m: number;
  capturedAt: string;
}

export interface MoneyEntry {
  id: string;
  kind: 'revenue' | 'cost';
  source: string;
  amountUsd: number;
  date: string;
  note: string;
}

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();

const toPost = (r: Row): Post => ({
  id: r.id as string,
  renderId: r.render_id as string,
  projectId: r.project_id as string,
  platform: r.platform as Platform,
  accountId: (r.account_id as string) ?? null,
  lang: r.lang as 'en' | 'vi',
  title: r.title as string,
  description: r.description as string,
  hashtags: JSON.parse(r.hashtags as string),
  privacy: r.privacy as Post['privacy'],
  aiLabel: Boolean(r.ai_label),
  scheduledAt: (r.scheduled_at as string) ?? null,
  status: r.status as PostStatus,
  remoteId: (r.remote_id as string) ?? null,
  remoteUrl: (r.remote_url as string) ?? null,
  publishedAt: (r.published_at as string) ?? null,
  error: (r.error as string) ?? null,
  attempts: r.attempts as number,
  createdAt: r.created_at as string,
});

const toMetric = (r: Row): Metric => ({
  postId: r.post_id as string,
  views: r.views as number,
  likes: r.likes as number,
  comments: r.comments as number,
  shares: r.shares as number,
  watchSeconds: r.watch_seconds as number,
  capturedAt: r.captured_at as string,
});

const POST_COLUMNS: Record<string, string> = {
  status: 'status', remoteId: 'remote_id', remoteUrl: 'remote_url', publishedAt: 'published_at', error: 'error',
  attempts: 'attempts', scheduledAt: 'scheduled_at', title: 'title', description: 'description', hashtags: 'hashtags',
};

export function publishingRepos(db: DatabaseSync, nextSeq: () => number) {
  const accounts = {
    upsert(input: { platform: Platform; remoteId: string; handle: string; tokens: Record<string, unknown> }): Account {
      db.prepare(
        `INSERT INTO accounts (id, platform, remote_id, handle, tokens, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(platform, remote_id) DO UPDATE SET handle = excluded.handle, tokens = excluded.tokens`,
      ).run(randomUUID(), input.platform, input.remoteId, input.handle, JSON.stringify(input.tokens), now());
      const r = db.prepare('SELECT id FROM accounts WHERE platform = ? AND remote_id = ?').get(input.platform, input.remoteId) as Row;
      return accounts.get(r.id as string)!;
    },
    get(id: string): Account | null {
      const r = db.prepare('SELECT id, platform, remote_id, handle, created_at FROM accounts WHERE id = ?').get(id) as Row | undefined;
      return r ? { id: r.id as string, platform: r.platform as Platform, remoteId: r.remote_id as string, handle: r.handle as string, createdAt: r.created_at as string } : null;
    },
    list(): Account[] {
      return (db.prepare('SELECT id FROM accounts ORDER BY created_at').all() as Row[]).map((r) => accounts.get(r.id as string)!);
    },
    /** Secret tokens: only for the worker/server, never sent to the browser. */
    tokens(id: string): Record<string, unknown> | null {
      const r = db.prepare('SELECT tokens FROM accounts WHERE id = ?').get(id) as Row | undefined;
      return r ? JSON.parse(r.tokens as string) : null;
    },
    setTokens(id: string, tokens: Record<string, unknown>): void {
      db.prepare('UPDATE accounts SET tokens = ? WHERE id = ?').run(JSON.stringify(tokens), id);
    },
    remove(id: string): void {
      db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    },
  };

  const posts = {
    create(p: NewPost): Post {
      const id = randomUUID();
      db.prepare(
        `INSERT INTO posts (id, seq, render_id, project_id, platform, account_id, lang, title, description, hashtags, privacy, ai_label, scheduled_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
      ).run(id, nextSeq(), p.renderId, p.projectId, p.platform, p.accountId, p.lang, p.title, p.description, JSON.stringify(p.hashtags), p.privacy, Number(p.aiLabel), p.scheduledAt, now());
      return posts.get(id)!;
    },
    get(id: string): Post | null {
      const r = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as Row | undefined;
      return r ? toPost(r) : null;
    },
    list(opts: { projectId?: string; limit?: number } = {}): Post[] {
      const rows = opts.projectId
        ? db.prepare('SELECT * FROM posts WHERE project_id = ? ORDER BY seq DESC LIMIT ?').all(opts.projectId, opts.limit ?? 200)
        : db.prepare('SELECT * FROM posts ORDER BY seq DESC LIMIT ?').all(opts.limit ?? 200);
      return (rows as Row[]).map(toPost);
    },
    /** Queued posts whose time has come (no schedule = now), oldest first. */
    due(at: Date): Post[] {
      return (db.prepare("SELECT * FROM posts WHERE status = 'queued' AND (scheduled_at IS NULL OR scheduled_at <= ?) ORDER BY seq").all(at.toISOString()) as Row[]).map(toPost);
    },
    update(id: string, patch: Partial<Pick<Post, 'status' | 'remoteId' | 'remoteUrl' | 'publishedAt' | 'error' | 'attempts' | 'scheduledAt' | 'title' | 'description' | 'hashtags'>>): void {
      const sets: string[] = [];
      const values: (string | number | null)[] = [];
      for (const [k, v] of Object.entries(patch)) {
        const col = POST_COLUMNS[k];
        if (!col) throw new Error(`unknown post field ${k}`);
        sets.push(`${col} = ?`);
        values.push(k === 'hashtags' ? JSON.stringify(v) : (v as string | number | null));
      }
      if (sets.length) db.prepare(`UPDATE posts SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
    },
    remove(id: string): void {
      db.prepare('DELETE FROM posts WHERE id = ?').run(id);
    },
  };

  const metrics = {
    add(m: Metric): void {
      db.prepare('INSERT INTO metric_snapshots (post_id, views, likes, comments, shares, watch_seconds, captured_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        m.postId, m.views, m.likes, m.comments, m.shares, m.watchSeconds, m.capturedAt,
      );
    },
    history(postId: string): Metric[] {
      return (db.prepare('SELECT * FROM metric_snapshots WHERE post_id = ? ORDER BY seq').all(postId) as Row[]).map(toMetric);
    },
    /** Latest snapshot of every post. */
    latest(): Metric[] {
      return (
        db.prepare('SELECT m.* FROM metric_snapshots m JOIN (SELECT post_id, MAX(seq) s FROM metric_snapshots GROUP BY post_id) x ON m.seq = x.s ORDER BY m.post_id').all() as Row[]
      ).map(toMetric);
    },
  };

  const toMoney = (r: Row): MoneyEntry => ({
    id: r.id as string,
    kind: r.kind as 'revenue' | 'cost',
    source: r.source as string,
    amountUsd: r.amount_usd as number,
    date: r.date as string,
    note: r.note as string,
  });

  const money = {
    add(e: Omit<MoneyEntry, 'id'>): MoneyEntry {
      const id = randomUUID();
      db.prepare('INSERT INTO money (id, kind, source, amount_usd, date, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, e.kind, e.source, e.amountUsd, e.date, e.note, now());
      return { id, ...e };
    },
    /** One revenue figure per source and day (e.g. YouTube Analytics), replaced on every sync. */
    setDaily(source: string, date: string, amountUsd: number): void {
      db.prepare(
        `INSERT INTO money (id, kind, source, amount_usd, date, note, daily_key, created_at) VALUES (?, 'revenue', ?, ?, ?, '', ?, ?)
         ON CONFLICT(daily_key) DO UPDATE SET amount_usd = excluded.amount_usd`,
      ).run(randomUUID(), source, amountUsd, date, `${source}:${date}`, now());
    },
    list(opts: { from?: string; to?: string } = {}): MoneyEntry[] {
      return (db.prepare('SELECT * FROM money WHERE date >= ? AND date <= ? ORDER BY date DESC, created_at DESC').all(opts.from ?? '0000', opts.to ?? '9999') as Row[]).map(toMoney);
    },
    totals(from: string, to: string): { revenue: number; cost: number } {
      const r = db
        .prepare("SELECT COALESCE(SUM(CASE WHEN kind = 'revenue' THEN amount_usd END), 0) revenue, COALESCE(SUM(CASE WHEN kind = 'cost' THEN amount_usd END), 0) cost FROM money WHERE date >= ? AND date <= ?")
        .get(from, to) as { revenue: number; cost: number };
      return { revenue: Math.round(r.revenue * 100) / 100, cost: Math.round(r.cost * 100) / 100 };
    },
    remove(id: string): void {
      db.prepare('DELETE FROM money WHERE id = ?').run(id);
    },
  };

  const channels = {
    add(c: ChannelSnapshot): void {
      db.prepare('INSERT INTO channel_snapshots (account_id, subscribers, shorts_views_90d, watch_hours_12m, captured_at) VALUES (?, ?, ?, ?, ?)').run(
        c.accountId, c.subscribers, c.shortsViews90d, c.watchHours12m, c.capturedAt,
      );
    },
    /** Snapshots of one account, oldest first (for pace and charts). */
    history(accountId: string, limit = 120): ChannelSnapshot[] {
      return (db.prepare('SELECT * FROM channel_snapshots WHERE account_id = ? ORDER BY seq DESC LIMIT ?').all(accountId, limit) as Row[]).reverse().map((r) => ({
        accountId: r.account_id as string,
        subscribers: r.subscribers as number,
        shortsViews90d: r.shorts_views_90d as number,
        watchHours12m: r.watch_hours_12m as number,
        capturedAt: r.captured_at as string,
      }));
    },
  };

  return { accounts, posts, metrics, money, channels };
}
