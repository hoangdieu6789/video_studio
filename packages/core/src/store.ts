import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseProject, type Project } from '@vs/timeline';
import type { MediaKind } from './media.ts';
import type { CaptionWord } from '@vs/timeline';
import { PUBLISHING_MIGRATION, publishingRepos } from './publishing.ts';
import { SHOP_MIGRATION, shopRepo } from './shop-store.ts';

export type AssetStatus = 'importing' | 'ready' | 'failed';

export interface Asset {
  id: string;
  name: string;
  kind: MediaKind;
  /** 'import': the user's file. 'voice': a voice-over the app made (hidden in the library). */
  origin: 'import' | 'voice';
  status: AssetStatus;
  originalPath: string;
  proxyPath: string | null;
  thumbPath: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  hasAudio: boolean;
  hdr: boolean;
  error: string | null;
  createdAt: string;
}

export interface ProjectRow {
  id: string;
  name: string;
  /** Set when this project is a variant made from another project. */
  variantOf: string | null;
  timeline: Project;
  createdAt: string;
  updatedAt: string;
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed';
export type JobType = 'ingest' | 'render' | 'transcribe' | 'plan' | 'chat' | 'publish' | 'stats' | 'voiceover' | 'voiceclone' | 'idea' | 'moments' | 'hooks' | 'compile' | 'sell';

export interface Job {
  id: string;
  type: JobType;
  status: JobStatus;
  payload: Record<string, unknown>;
  progress: number;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptRow {
  assetId: string;
  lang: string | null;
  model: string;
  words: CaptionWord[];
  createdAt: string;
}

export interface RenderRow {
  id: string;
  projectId: string;
  path: string;
  durationMs: number;
  sizeBytes: number;
  style: string;
  createdAt: string;
}

const MIGRATIONS = [
  `CREATE TABLE assets (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL,
     original_path TEXT NOT NULL, proxy_path TEXT, thumb_path TEXT,
     duration_ms INTEGER, width INTEGER, height INTEGER, fps REAL,
     has_audio INTEGER NOT NULL DEFAULT 0, hdr INTEGER NOT NULL DEFAULT 0, error TEXT,
     created_at TEXT NOT NULL, seq INTEGER NOT NULL);
   CREATE TABLE projects (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, timeline TEXT NOT NULL,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE project_versions (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, timeline TEXT NOT NULL,
     note TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE INDEX project_versions_project ON project_versions(project_id, seq);
   CREATE TABLE jobs (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, type TEXT NOT NULL,
     status TEXT NOT NULL, payload TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0,
     result TEXT, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE INDEX jobs_status ON jobs(status, type, seq);
   CREATE TABLE renders (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL, path TEXT NOT NULL, duration_ms INTEGER NOT NULL,
     size_bytes INTEGER NOT NULL, style TEXT NOT NULL, created_at TEXT NOT NULL, seq INTEGER NOT NULL);`,
  `CREATE TABLE transcripts (
     asset_id TEXT PRIMARY KEY, lang TEXT, model TEXT NOT NULL, words TEXT NOT NULL, created_at TEXT NOT NULL);`,
  `ALTER TABLE projects ADD COLUMN variant_of TEXT;
   CREATE INDEX projects_variant_of ON projects(variant_of);
   CREATE TABLE chat_messages (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE INDEX chat_messages_project ON chat_messages(project_id, seq);`,
  PUBLISHING_MIGRATION,
  `ALTER TABLE assets ADD COLUMN origin TEXT NOT NULL DEFAULT 'import';`,
  `CREATE TABLE custom_voices (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, gender TEXT NOT NULL, status TEXT NOT NULL, ref_path TEXT NOT NULL,
     preview_path TEXT, error TEXT, created_at TEXT NOT NULL, seq INTEGER NOT NULL);`,
  // Voice-overs made before the origin column existed.
  `UPDATE assets SET origin = 'voice' WHERE kind = 'audio' AND original_path LIKE '%/voice/%';`,
  // Follower counts typed in by hand for platforms without an API (TikTok).
  `CREATE TABLE audience (platform TEXT NOT NULL, day TEXT NOT NULL, followers INTEGER NOT NULL, PRIMARY KEY (platform, day));`,
  // Per-video retention: YouTube Analytics numbers + "viewed vs swiped away" % typed in from Studio.
  `CREATE TABLE retention (post_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);`,
  // Moment finder: best short parts of each clip; moment_scans remembers scanned clips (even with none found).
  `CREATE TABLE moments (
     id TEXT PRIMARY KEY, asset_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, score REAL NOT NULL,
     reasons TEXT NOT NULL, label TEXT NOT NULL, title TEXT NOT NULL, hook_score REAL NOT NULL, thumb_path TEXT,
     project_id TEXT, created_at TEXT NOT NULL);
   CREATE INDEX moments_asset ON moments(asset_id);
   CREATE TABLE moment_scans (asset_id TEXT PRIMARY KEY, scanned_at TEXT NOT NULL);`,
  // Active editing seconds per project per day (for money per hour of work).
  `CREATE TABLE work_time (project_id TEXT NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (project_id, day));`,
  // TikTok Shop: products, product per post, commission entries.
  SHOP_MIGRATION,
  // Archived projects are hidden from lists (files and posts are kept).
  `ALTER TABLE projects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;`,
  // The product a project was made to sell (put on its TikTok posts automatically).
  `CREATE TABLE project_products (project_id TEXT PRIMARY KEY, product_id TEXT NOT NULL);`,
];

export interface NewMoment {
  startMs: number;
  endMs: number;
  score: number;
  reasons: string[];
  label: string;
  title: string;
  hookScore: number;
  thumbPath: string | null;
}

export interface MomentRow extends NewMoment {
  id: string;
  assetId: string;
  projectId: string | null;
  createdAt: string;
}

export interface Retention {
  avgViewPct?: number;
  avgViewSeconds?: number;
  subsGained?: number;
  shares?: number;
  /** "Viewed" share in YouTube Studio's "viewed vs swiped away" (0..100). */
  swipePct?: number;
  /** audienceWatchRatio by elapsedVideoTimeRatio. */
  curve?: [number, number][];
  updatedAt?: string;
}

export interface CustomVoiceRow {
  id: string;
  name: string;
  gender: 'female' | 'male';
  status: 'processing' | 'ready' | 'failed';
  /** The cleaned reference clip (WAV) once processed; the upload before that. */
  refPath: string;
  previewPath: string | null;
  error: string | null;
  createdAt: string;
}

const now = () => new Date().toISOString();
type Row = Record<string, unknown>;

function toAsset(r: Row): Asset {
  return {
    id: r.id as string,
    name: r.name as string,
    kind: r.kind as MediaKind,
    origin: ((r.origin as string) ?? 'import') as Asset['origin'],
    status: r.status as AssetStatus,
    originalPath: r.original_path as string,
    proxyPath: (r.proxy_path as string) ?? null,
    thumbPath: (r.thumb_path as string) ?? null,
    durationMs: (r.duration_ms as number) ?? null,
    width: (r.width as number) ?? null,
    height: (r.height as number) ?? null,
    fps: (r.fps as number) ?? null,
    hasAudio: Boolean(r.has_audio),
    hdr: Boolean(r.hdr),
    error: (r.error as string) ?? null,
    createdAt: r.created_at as string,
  };
}

function toJob(r: Row): Job {
  return {
    id: r.id as string,
    type: r.type as JobType,
    status: r.status as JobStatus,
    payload: JSON.parse(r.payload as string),
    progress: r.progress as number,
    result: r.result ? JSON.parse(r.result as string) : null,
    error: (r.error as string) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

const ASSET_COLUMNS: Record<string, string> = {
  name: 'name', status: 'status', proxyPath: 'proxy_path', thumbPath: 'thumb_path', durationMs: 'duration_ms',
  width: 'width', height: 'height', fps: 'fps', hasAudio: 'has_audio', hdr: 'hdr', error: 'error', kind: 'kind',
};

/** SQLite store shared by the web app and the worker (WAL mode, so both can open it). */
export function openStore(file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    db.exec(MIGRATIONS[v]!);
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec('COMMIT');
  }
  let seq = Date.now() * 1000;
  const nextSeq = () => ++seq;

  const assets = {
    /** `originalPath` can be built from the new id (for files the app writes itself). */
    create(input: { name: string; kind: MediaKind; originalPath: string | ((id: string) => string); origin?: Asset['origin'] }): Asset {
      const id = randomUUID();
      const original = typeof input.originalPath === 'function' ? input.originalPath(id) : input.originalPath;
      db.prepare('INSERT INTO assets (id, name, kind, status, original_path, created_at, seq, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        id, input.name, input.kind, 'importing', original, now(), nextSeq(), input.origin ?? 'import',
      );
      return assets.get(id)!;
    },
    get(id: string): Asset | null {
      const r = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Row | undefined;
      return r ? toAsset(r) : null;
    },
    list(): Asset[] {
      return (db.prepare('SELECT * FROM assets ORDER BY seq DESC').all() as Row[]).map(toAsset);
    },
    update(id: string, patch: Partial<Omit<Asset, 'id' | 'createdAt' | 'originalPath'>>): void {
      const sets: string[] = [];
      const values: (string | number | null)[] = [];
      for (const [k, v] of Object.entries(patch)) {
        const col = ASSET_COLUMNS[k];
        if (!col) throw new Error(`unknown asset field ${k}`);
        sets.push(`${col} = ?`);
        values.push(typeof v === 'boolean' ? Number(v) : (v as string | number | null));
      }
      if (sets.length) db.prepare(`UPDATE assets SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
    },
    remove(id: string): void {
      db.prepare('DELETE FROM assets WHERE id = ?').run(id);
    },
  };

  const toProject = (r: Row): ProjectRow => ({
    id: r.id as string,
    name: r.name as string,
    timeline: parseProject(JSON.parse(r.timeline as string)),
    variantOf: (r.variant_of as string) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  });

  const projects = {
    create(name: string, make: (id: string) => Project, opts: { variantOf?: string } = {}): ProjectRow {
      const id = randomUUID();
      const timeline = parseProject(make(id));
      const t = now();
      db.prepare('INSERT INTO projects (id, name, timeline, created_at, updated_at, variant_of) VALUES (?, ?, ?, ?, ?, ?)').run(
        id, name, JSON.stringify(timeline), t, t, opts.variantOf ?? null,
      );
      db.prepare('INSERT INTO project_versions (project_id, timeline, note, created_at) VALUES (?, ?, ?, ?)').run(id, JSON.stringify(timeline), 'created', t);
      return projects.get(id)!;
    },
    get(id: string): ProjectRow | null {
      const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
      return r ? toProject(r) : null;
    },
    list(): (Omit<ProjectRow, 'timeline'> & { archived: boolean })[] {
      return (db.prepare('SELECT id, name, variant_of, created_at, updated_at, archived FROM projects ORDER BY updated_at DESC').all() as Row[]).map((r) => ({
        id: r.id as string,
        name: r.name as string,
        variantOf: (r.variant_of as string) ?? null,
        createdAt: r.created_at as string,
        updatedAt: r.updated_at as string,
        archived: r.archived === 1,
      }));
    },
    /** Hide a project from lists (its files and posts stay). */
    setArchived(id: string, archived: boolean): void {
      db.prepare('UPDATE projects SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id);
    },
    /** Keep this project of its family (the parent and its variants) and archive the others. Returns how many were archived. */
    keepOnly(id: string): number {
      const row = db.prepare('SELECT variant_of FROM projects WHERE id = ?').get(id) as Row | undefined;
      if (!row) return 0;
      const root = (row.variant_of as string | null) ?? id;
      return Number(db.prepare('UPDATE projects SET archived = 1 WHERE (id = ? OR variant_of = ?) AND id != ? AND archived = 0').run(root, root, id).changes);
    },
    save(id: string, timeline: Project, note: string): ProjectRow {
      const checked = parseProject(timeline);
      const t = now();
      const res = db.prepare('UPDATE projects SET name = ?, timeline = ?, updated_at = ? WHERE id = ?').run(checked.name, JSON.stringify(checked), t, id);
      if (res.changes === 0) throw new Error(`no project ${id}`);
      db.prepare('INSERT INTO project_versions (project_id, timeline, note, created_at) VALUES (?, ?, ?, ?)').run(id, JSON.stringify(checked), note, t);
      return projects.get(id)!;
    },
    variants(parentId: string): ProjectRow[] {
      return (db.prepare('SELECT id FROM projects WHERE variant_of = ? ORDER BY created_at, rowid').all(parentId) as Row[]).map((r) => projects.get(r.id as string)!);
    },
    versions(id: string, limit = 50): { seq: number; note: string; createdAt: string }[] {
      return (db.prepare('SELECT seq, note, created_at FROM project_versions WHERE project_id = ? ORDER BY seq DESC LIMIT ?').all(id, limit) as Row[]).map(
        (r) => ({ seq: r.seq as number, note: r.note as string, createdAt: r.created_at as string }),
      );
    },
    remove(id: string): void {
      db.prepare('DELETE FROM project_versions WHERE project_id = ?').run(id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    },
  };

  const jobs = {
    enqueue(type: JobType, payload: Record<string, unknown>): Job {
      const id = randomUUID();
      const t = now();
      db.prepare('INSERT INTO jobs (id, type, status, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, type, 'queued', JSON.stringify(payload), t, t);
      return jobs.get(id)!;
    },
    get(id: string): Job | null {
      const r = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Row | undefined;
      return r ? toJob(r) : null;
    },
    /** Atomically take the oldest queued job of one of these types. */
    claimNext(types: JobType[]): Job | null {
      const marks = types.map(() => '?').join(',');
      const r = db
        .prepare(
          `UPDATE jobs SET status = 'running', updated_at = ? WHERE seq = (
             SELECT seq FROM jobs WHERE status = 'queued' AND type IN (${marks}) ORDER BY seq LIMIT 1
           ) RETURNING *`,
        )
        .get(now(), ...types) as Row | undefined;
      return r ? toJob(r) : null;
    },
    progress(id: string, progress: number): void {
      db.prepare('UPDATE jobs SET progress = ?, updated_at = ? WHERE id = ?').run(Math.min(1, Math.max(0, progress)), now(), id);
    },
    finish(id: string, result: Record<string, unknown> = {}): void {
      db.prepare("UPDATE jobs SET status = 'done', progress = 1, result = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(result), now(), id);
    },
    fail(id: string, error: string): void {
      db.prepare("UPDATE jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(error.slice(0, 4000), now(), id);
    },
    requeueRunning(): number {
      return Number(db.prepare("UPDATE jobs SET status = 'queued', updated_at = ? WHERE status = 'running'").run(now()).changes);
    },
    list(opts: { limit?: number; type?: JobType; payloadKey?: [string, string] } = {}): Job[] {
      const where: string[] = [];
      const args: (string | number)[] = [];
      if (opts.type) {
        where.push('type = ?');
        args.push(opts.type);
      }
      if (opts.payloadKey) {
        if (!/^[a-zA-Z]+$/.test(opts.payloadKey[0])) throw new Error('bad payload key');
        where.push(`json_extract(payload, '$.${opts.payloadKey[0]}') = ?`);
        args.push(opts.payloadKey[1]);
      }
      const sql = `SELECT * FROM jobs ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ?`;
      return (db.prepare(sql).all(...args, opts.limit ?? 50) as Row[]).map(toJob);
    },
  };

  const renders = {
    add(input: Omit<RenderRow, 'id' | 'createdAt'>): RenderRow {
      const id = randomUUID();
      db.prepare('INSERT INTO renders (id, project_id, path, duration_ms, size_bytes, style, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        id, input.projectId, input.path, input.durationMs, input.sizeBytes, input.style, now(), nextSeq(),
      );
      return renders.get(id)!;
    },
    get(id: string): RenderRow | null {
      const r = db.prepare('SELECT * FROM renders WHERE id = ?').get(id) as Row | undefined;
      return r
        ? { id: r.id as string, projectId: r.project_id as string, path: r.path as string, durationMs: r.duration_ms as number, sizeBytes: r.size_bytes as number, style: r.style as string, createdAt: r.created_at as string }
        : null;
    },
    list(projectId?: string): RenderRow[] {
      const rows = (projectId
        ? db.prepare('SELECT id FROM renders WHERE project_id = ? ORDER BY seq DESC').all(projectId)
        : db.prepare('SELECT id FROM renders ORDER BY seq DESC LIMIT 100').all()) as Row[];
      return rows.map((r) => renders.get(r.id as string)!);
    },
  };

  const toTranscript = (r: Row): TranscriptRow => ({
    assetId: r.asset_id as string,
    lang: (r.lang as string) ?? null,
    model: r.model as string,
    words: JSON.parse(r.words as string),
    createdAt: r.created_at as string,
  });

  const transcripts = {
    save(input: Omit<TranscriptRow, 'createdAt'>): void {
      db.prepare(
        `INSERT INTO transcripts (asset_id, lang, model, words, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(asset_id) DO UPDATE SET lang = excluded.lang, model = excluded.model, words = excluded.words, created_at = excluded.created_at`,
      ).run(input.assetId, input.lang, input.model, JSON.stringify(input.words), now());
    },
    get(assetId: string): TranscriptRow | null {
      const r = db.prepare('SELECT * FROM transcripts WHERE asset_id = ?').get(assetId) as Row | undefined;
      return r ? toTranscript(r) : null;
    },
    remove(assetId: string): void {
      db.prepare('DELETE FROM transcripts WHERE asset_id = ?').run(assetId);
    },
    many(assetIds: string[]): Record<string, TranscriptRow> {
      const out: Record<string, TranscriptRow> = {};
      for (const id of assetIds) {
        const t = transcripts.get(id);
        if (t) out[id] = t;
      }
      return out;
    },
  };

  const chat = {
    add(projectId: string, role: 'user' | 'assistant', text: string): void {
      db.prepare('INSERT INTO chat_messages (project_id, role, text, created_at) VALUES (?, ?, ?, ?)').run(projectId, role, text.slice(0, 4000), now());
    },
    list(projectId: string, limit = 100): { role: 'user' | 'assistant'; text: string; createdAt: string }[] {
      return (db.prepare('SELECT role, text, created_at FROM chat_messages WHERE project_id = ? ORDER BY seq DESC LIMIT ?').all(projectId, limit) as Row[])
        .reverse()
        .map((r) => ({ role: r.role as 'user' | 'assistant', text: r.text as string, createdAt: r.created_at as string }));
    },
  };

  const toVoice = (r: Row): CustomVoiceRow => ({
    id: r.id as string,
    name: r.name as string,
    gender: r.gender as CustomVoiceRow['gender'],
    status: r.status as CustomVoiceRow['status'],
    refPath: r.ref_path as string,
    previewPath: (r.preview_path as string) ?? null,
    error: (r.error as string) ?? null,
    createdAt: r.created_at as string,
  });
  const VOICE_COLUMNS: Record<string, string> = { status: 'status', refPath: 'ref_path', previewPath: 'preview_path', error: 'error', name: 'name' };
  const voices = {
    create(input: { name: string; gender: CustomVoiceRow['gender']; refPath: string | ((id: string) => string) }): CustomVoiceRow {
      const id = randomUUID();
      const ref = typeof input.refPath === 'function' ? input.refPath(id) : input.refPath;
      db.prepare('INSERT INTO custom_voices (id, name, gender, status, ref_path, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        id, input.name, input.gender, 'processing', ref, now(), nextSeq(),
      );
      return voices.get(id)!;
    },
    get(id: string): CustomVoiceRow | null {
      const r = db.prepare('SELECT * FROM custom_voices WHERE id = ?').get(id) as Row | undefined;
      return r ? toVoice(r) : null;
    },
    list(): CustomVoiceRow[] {
      return (db.prepare('SELECT * FROM custom_voices ORDER BY seq DESC').all() as Row[]).map(toVoice);
    },
    update(id: string, patch: Partial<Pick<CustomVoiceRow, 'status' | 'refPath' | 'previewPath' | 'error' | 'name'>>): void {
      const sets: string[] = [];
      const values: (string | null)[] = [];
      for (const [k, v] of Object.entries(patch)) {
        sets.push(`${VOICE_COLUMNS[k]} = ?`);
        values.push(v as string | null);
      }
      if (sets.length) db.prepare(`UPDATE custom_voices SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
    },
    remove(id: string): void {
      db.prepare('DELETE FROM custom_voices WHERE id = ?').run(id);
    },
  };

  const workTime = {
    /** Add active editing seconds (one tick from the editor, at most 5 minutes). */
    add(projectId: string, seconds: number, day = now().slice(0, 10)): void {
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300) return;
      db.prepare('INSERT INTO work_time (project_id, day, seconds) VALUES (?, ?, ?) ON CONFLICT(project_id, day) DO UPDATE SET seconds = seconds + excluded.seconds').run(
        projectId,
        day,
        Math.round(seconds),
      );
    },
    /** Seconds per project, from `sinceDay` (YYYY-MM-DD) on, or all time. */
    byProject(sinceDay = '0000-00-00'): Record<string, number> {
      const rows = db.prepare('SELECT project_id, SUM(seconds) AS s FROM work_time WHERE day >= ? GROUP BY project_id').all(sinceDay) as Row[];
      return Object.fromEntries(rows.map((r) => [r.project_id as string, r.s as number]));
    },
  };

  const audience = {
    record(platform: string, followers: number, day = now().slice(0, 10)): void {
      db.prepare('INSERT INTO audience (platform, day, followers) VALUES (?, ?, ?) ON CONFLICT(platform, day) DO UPDATE SET followers = excluded.followers').run(
        platform,
        day,
        Math.max(0, Math.round(followers)),
      );
    },
    /** Latest count, and the pace per day since the oldest count (null pace with one count). */
    latest(platform: string): { followers: number; day: string; perDay: number | null } | null {
      const rows = db.prepare('SELECT day, followers FROM audience WHERE platform = ? ORDER BY day').all(platform) as Row[];
      if (!rows.length) return null;
      const first = rows[0]!;
      const last = rows.at(-1)!;
      const days = (Date.parse(last.day as string) - Date.parse(first.day as string)) / 864e5;
      return {
        followers: last.followers as number,
        day: last.day as string,
        perDay: days > 0 ? ((last.followers as number) - (first.followers as number)) / days : null,
      };
    },
  };

  const retention = {
    /** Merge new numbers into what is stored for the post. */
    set(postId: string, data: Retention): void {
      const merged = { ...(retention.get(postId) ?? {}), ...data, updatedAt: now() };
      db.prepare('INSERT INTO retention (post_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(post_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(
        postId,
        JSON.stringify(merged),
        merged.updatedAt,
      );
    },
    get(postId: string): Retention | null {
      const r = db.prepare('SELECT data FROM retention WHERE post_id = ?').get(postId) as Row | undefined;
      return r ? (JSON.parse(r.data as string) as Retention) : null;
    },
    all(): Record<string, Retention> {
      return Object.fromEntries((db.prepare('SELECT post_id, data FROM retention').all() as Row[]).map((r) => [r.post_id as string, JSON.parse(r.data as string) as Retention]));
    },
  };

  const toMoment = (r: Row): MomentRow => ({
    id: r.id as string,
    assetId: r.asset_id as string,
    startMs: r.start_ms as number,
    endMs: r.end_ms as number,
    score: r.score as number,
    reasons: JSON.parse(r.reasons as string) as string[],
    label: r.label as string,
    title: r.title as string,
    hookScore: r.hook_score as number,
    thumbPath: (r.thumb_path as string) ?? null,
    projectId: (r.project_id as string) ?? null,
    createdAt: r.created_at as string,
  });
  const moments = {
    /** New scan of a clip: drop its unused moments, keep ones already made into projects. */
    replaceForAsset(assetId: string, items: NewMoment[]): void {
      db.prepare('DELETE FROM moments WHERE asset_id = ? AND project_id IS NULL').run(assetId);
      const ins = db.prepare(
        'INSERT INTO moments (id, asset_id, start_ms, end_ms, score, reasons, label, title, hook_score, thumb_path, project_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
      );
      for (const m of items) ins.run(randomUUID(), assetId, m.startMs, m.endMs, m.score, JSON.stringify(m.reasons), m.label, m.title, m.hookScore, m.thumbPath, now());
      db.prepare('INSERT INTO moment_scans (asset_id, scanned_at) VALUES (?, ?) ON CONFLICT(asset_id) DO UPDATE SET scanned_at = excluded.scanned_at').run(assetId, now());
    },
    /** Best first: Claude's hook score and the detector score together. */
    list(opts: { unused?: boolean } = {}): MomentRow[] {
      const where = opts.unused ? 'WHERE project_id IS NULL' : '';
      return (db.prepare(`SELECT * FROM moments ${where} ORDER BY (hook_score * 10 + score) DESC, created_at`).all() as Row[]).map(toMoment);
    },
    get(id: string): MomentRow | null {
      const r = db.prepare('SELECT * FROM moments WHERE id = ?').get(id) as Row | undefined;
      return r ? toMoment(r) : null;
    },
    markUsed(id: string, projectId: string): void {
      db.prepare('UPDATE moments SET project_id = ? WHERE id = ?').run(projectId, id);
    },
    scannedAssets(): Set<string> {
      return new Set((db.prepare('SELECT asset_id FROM moment_scans').all() as Row[]).map((r) => r.asset_id as string));
    },
  };

  const publishing = publishingRepos(db, nextSeq);
  const shop = shopRepo(db, publishing.money);
  return { db, assets, projects, voices, jobs, renders, transcripts, chat, audience, workTime, retention, moments, shop, ...publishing, close: () => db.close() };
}

export type Store = ReturnType<typeof openStore>;
