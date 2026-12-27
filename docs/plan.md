# Video Studio — plan draft v2 (DS-010)

Status: DRAFT for David's review · Date: 2026-12-27
Goal: a personal, local AI video tool on David's Mac. It turns his own clips/photos (or an idea) into
short vertical videos with good effects, in English and Vietnamese, publishes them to his own
channels, and learns from the stats. The aim is income from the content. The tool is not sold;
the source is public on GitHub. david_studio only shows an intro page that links to it.

## 1. Research summary (7 agents; numbers marked "est." are third-party estimates, not measured)

Earning from Vietnam (the key constraint)
- YouTube Partner Program: Vietnam is eligible. This is the only major per-view payout open to a
  Vietnam-based creator. Today: 1,000 subs + 4,000 watch hours/12 months or 10M Shorts views/90 days.
  From 2027-02-01 new applicants need 8,000 hours or 20M Shorts views/90 days. Lower tier (fan
  funding, Shopping) at 500 subs + 3,000 hours or 3M Shorts views. W-8BEN in AdSense: 30% withheld
  on US-viewer earnings (no US-Vietnam tax treaty).
- TikTok Creator Rewards: NOT open to Vietnam (8 countries only; VPN banned). TikTok Shop affiliate
  in Vietnam: yes, from 1,000 followers (CCCD + tax code).
- Facebook content monetization: Vietnam not on the official list. Instagram/Snapchat: no.
  X: yes (needs Premium + 5M impressions/3 months).
- Shorts RPM depends on viewer country: US about $0.33 per 1,000 views, Vietnam a small fraction (est.).
- So: an English Shorts channel for US/UK viewers earns the ads; Vietnamese TikTok/YouTube/Facebook
  build an audience + TikTok Shop affiliate.

Policies that shape the tool
- YouTube "inauthentic content" (2025-07): mass-produced, templated, "same setup, same outcome"
  videos lose monetization, judged per channel. Posting 7 variants of one clip on one channel is
  risky; post the best 1-2 per platform.
- AI disclosure: YouTube (realistic synthetic scenes, e.g. the fake security-cam version) needs the
  label; API field `status.containsSyntheticMedia`. TikTok AIGC toggle (`is_aigc`), Meta "AI info",
  Threads `is_made_with_ai`.
- Music: platform libraries are licensed per platform; claimed music blocks monetization of Shorts
  over 1 minute; Lyria music carries SynthID and needs disclosure when it is the focus.
- Cross-posting your own clean original (no other app's watermark) is fine.

Publishing APIs (own accounts)
- YouTube: official API, uploads public since 2026-11 even for unverified projects, 100 uploads/day,
  Short = vertical and <= 3 min, Shorts thumbnails via API, batch stats + Analytics API. Fully automatic.
- Instagram Reels / Facebook Page Reels / Threads: Graph API, app in Development mode with David as
  admin (no App Review). Limits: IG read at runtime (50/24h in docs), FB 30/24h. First test post must
  confirm that followers can see posts made from a Development-mode app.
- TikTok: direct posts stay private until audit, and TikTok will not audit a personal upload tool.
  Plan: "assisted post" (export the clean mp4 + caption, copy the caption, open the TikTok upload page).
  Try inbox-draft mode later. No browser automation (account ban risk).

Engine and AI
- Remotion (React -> MP4): same code for preview (@remotion/player) and export, VideoToolbox encode,
  TikTok caption helpers, Claude Code skills. Free for individuals. AI edits a zod-checked JSON
  timeline, not raw code; effects/captions/presets are registered components.
- Claude Code via `claude -p --json-schema` (personal subscription use is allowed), run on the host.
- Gemini via API key (AI Pro gives $10/month API credit after a ~$5 prepay): footage analysis, TTS
  with Vietnamese, images, short video clips, music. Model names and prices live in config.
- Local: whisper.cpp large-v3-turbo q8 (`-l vi`/`en`, word timings) kept warm as whisper-server.

Hardware (M5 Pro, 15 CPU cores, 16-core GPU, 24 GB, 720 GB free)
- Plenty. Heavy AI runs in the cloud. Est. for a 30 s 1080x1920 video: render 10-60 s, captions
  3-7 s. To be measured in M0. Scheduler lanes: CPU (Remotion, ~8-10 tabs), GPU (whisper, TTS,
  matting, one at a time), media engine (ffmpeg VideoToolbox, max 2). Edit on 540x960 proxies.

## 2. Product v1

Flow A — clip to posts (main):
import clips -> transcript (vi/en) -> pick styles -> "Make N variants" -> grid -> pick the best ->
refine by chat -> EN and VI versions (captions, voice-over, title) -> per-platform plan (which variant
goes where) -> schedule -> publish (auto or assisted) -> stats come back.
Flow B — idea to video: idea -> script + shot list -> assets (library, Gemini images/clips with cost
shown) -> voice-over -> captions -> same publish flow.

Screens: Dashboard (home) · Library · Editor (player 9:16, chat + inspector, track view, transcript) ·
Variants grid · Publish calendar · Insights. UI in English with a Vietnamese switch (i18n from day one).

Dashboard (home screen, David's request)
- Today/7d/28d/90d cards: views, new followers, watch time, revenue, cost, profit; change vs the
  previous period.
- Revenue: YouTube Analytics API `estimatedRevenue`/`estimatedAdRevenue`/`cpm` (scope
  yt-analytics-monetary.readonly, works once the channel is monetized; daily, 2-3 days delay).
  TikTok Shop affiliate, brand deals, other income: manual entry or CSV import first (API to check).
  Cost: Gemini spend logged by the tool per call. Profit = revenue - cost - 30% US tax share (est.).
- Compare: by platform, channel, language (EN vs VI), style preset, variant, length, posting hour,
  hook; top and bottom 5 videos; revenue per video and per hour of work.
- Goal tracker: progress to YPP (subs, Shorts views in the rolling 90 days vs 10M now / 20M after
  2027-02-01, watch hours), TikTok 1,000 followers for Shop affiliate; projected date at the current pace.
- Status feed: publishing queue, failed uploads, posts waiting for a manual TikTok upload, quota
  left, token expiry, monetization or policy warnings (disclosure missing, too similar to a past post).
- Weekly AI summary (Claude): what worked, what to make next week. Charts in the web UI; data from
  the `metric_snapshot`, `revenue_entry` and `cost_entry` tables.

P0: projects + import (ffprobe, proxies, thumbs) · word-level captions vi/en, 4 caption styles ·
5 style presets · Claude edit plan + chat edits with versions/undo · Make N variants · silence cut ·
1080x1920 export, no watermark · YouTube publish + schedule · TikTok assisted post · AI disclosure
flags per video · provenance log (raw footage + project kept).
P1: Instagram/Facebook/Threads publish · stats pull (1h/24h/72h/7d/28d) + Insights page ·
originality check vs past posts (done) · EN/VI voice-over (built-in VieNeu-TTS + Kokoro, done; Gemini TTS optional later) · music log + ducking (done) · idea -> video (done) ·
edit by transcript · title/hashtag suggestions per platform and language.
P2: Gemini clip/image generation with budget · beat sync · reframe 16:9 -> 9:16 · earnings estimator
(viewer country mix, 30% US tax) · hook score · long-form compilations for watch hours.

## 3. Architecture

```
browser -- http://video.localhost --> Caddy (david_studio Docker) --> host.docker.internal:4700
Video Studio (runs on the Mac, `make dev` or launchd), one TypeScript pnpm repo:
  apps/web             Next.js UI + API routes (projects, jobs, SSE progress, media with Range)
  apps/worker          job queue with resource lanes; ffmpeg, whisper-server, Remotion render,
                       claude -p, Gemini, publishers, stats cron
  packages/timeline    zod schema + reducers (patch, undo) — most unit tests
  packages/remotion    compositions, effects, transitions, caption styles, presets
  packages/providers   Planner, Transcriber, TTS, ImageGen, VideoGen, Music, Analyzer adapters;
                       registry with fallback, cost estimate, cache by input hash
  packages/publishers  YouTube, Meta (IG/FB/Threads), TikTok-assisted; quota ledger
  data                 ~/VideoStudio/{studio.db (SQLite WAL), assets, proxies, thumbs, renders}
```
Runs on the host because Remotion (Chrome + VideoToolbox), Claude (Keychain) and whisper (GPU) need
the Mac. Secrets (Gemini key, OAuth tokens) in `.env` / macOS Keychain, never in git. Claude runs in
a per-project sandbox folder, Bash limited to render commands.

david_studio (DS-010): hub page `apps/video-studio.mdx` (what it is, GitHub link, local link),
row in the apps table, optional Caddy route `video.localhost` -> host with a "not running" note.

## 4. Milestones (each = branch + PR; TDD with Vitest, renderStill frame checks, Playwright e2e)

M0 Spike (throwaway, on the tinhcha clip): whisper turbo q8 vi/en quality and speed, Remotion 9:16
   render benchmark (concurrency 6/8/10/12, VideoToolbox), `claude -p --json-schema` plan quality.
M1 Foundation: repo, schema, import + proxies, player, export, i18n EN/VI, SQLite. DS-010 hub page. (done)
M2 Captions + styles: transcription job, transcript editor, caption styles, presets, silence cut. (done)
M3 AI editing: Claude planner + chat edits, Make N variants, disclosure flags, provenance. (done; Gemini planner fallback not yet)
M4 Publish + Dashboard: YouTube adapter + scheduler, TikTok assisted post, Meta adapters, stats (done, except Meta API: Instagram/Facebook are assisted posts for now)
   pull, revenue/cost tables, Dashboard (cards, compare, goal tracker, status feed).
   (M1 ships an empty Dashboard shell so the home screen exists from the start.)
M5 Idea -> video + voice-over + music, originality check, polish (shortcuts, onboarding, dark/light). (done)

## 5. Open decisions
1. Engine: Remotion (recommended).
2. Repo name: `video_studio` at ~/WorkSpace/video_studio, MIT, public on GitHub.
3. Paid Gemini: API key + monthly cap using the $10 AI Pro credit, or free tier/local only first.
4. Channels to start: English YouTube Shorts (ads) + Vietnamese TikTok (audience, Shop affiliate).
