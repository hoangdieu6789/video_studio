# Video Studio

A personal, local-first AI video tool for macOS. Turn your own clips and photos into short
vertical videos (TikTok, YouTube Shorts, Reels) with style presets, hook text and animated
captions, in English and Vietnamese. Everything runs on your Mac; footage never leaves it unless
you publish it.

Status: **M1 (foundation)**. Import, edit, preview and export work. Captions, AI editing,
publishing and channel stats come in the next milestones (see `docs/plan.md`).

## What works now

- **Library**: drag and drop videos, photos, music. Each file gets probed (size, length, rotation,
  HDR), a 540x960 proxy (VideoToolbox) and a thumbnail.
- **Projects**: pick clips, get a 1080x1920 draft. Reorder, trim length, crop focus for landscape
  clips, hook text, 5 style presets (clean, funny, dramatic, security cam, story).
- **Preview** in the browser (Remotion Player) and **export** to MP4 (Remotion + VideoToolbox).
  A 15 s security-cam export takes about 40 s on an M5 Pro, including the first bundle step.
- **AI label warning** when a style makes a realistic scene that did not happen.
- **Dashboard**: YouTube Partner Program tracker, live job status, tool health check.
- **English / Tiếng Việt** UI switch.

## Run it

Needs Node 24+ and macOS (Apple Silicon recommended).

```sh
cp .env.example .env          # optional, defaults are fine
npx pnpm@12 install
npx pnpm@12 dev               # web app + worker
open http://localhost:4700
```

Data goes to `~/VideoStudio` (change with `VS_DATA_DIR`).

## Layout

```
apps/web            Next.js UI + API (projects, media with Range, jobs over SSE)
apps/worker         job lanes: media (ffmpeg), cpu (Remotion render)
packages/timeline   timeline schema (zod), edit ops, undo/redo, presets, captions paging
packages/remotion   Remotion composition: effects, transitions, caption styles, overlays
packages/core       config, SQLite store (node:sqlite), media probe + ffmpeg args, goals
docs/               plan, spike results, design notes
```

## Test

```sh
npx pnpm@12 test         # unit tests (Vitest) in every package
npx pnpm@12 typecheck
npx pnpm@12 lint
npx pnpm@12 build
```

## Licence

MIT. Rendering uses Remotion, which is free for individuals and companies of up to 3 people;
check https://www.remotion.dev/docs/license before using this in a bigger company.
