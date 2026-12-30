# Video Studio

A personal, local-first AI video tool for macOS. Turn your own clips and photos into short
vertical videos (TikTok, YouTube Shorts, Reels) with style presets, hook text and animated
captions, in English and Vietnamese. Everything runs on your Mac; footage never leaves it unless
you publish it.

Status: **M5 (idea to video, voices, music)**. Import, captions, AI variants, chat editing, export, publishing
and the stats/money dashboard work. Next: Gemini voice-over and image-to-video (see `docs/plan.md`).

## What works now

- **Library**: drag and drop videos, photos, music. Each file gets probed (size, length, rotation,
  HDR), a 540x960 proxy (VideoToolbox) and a thumbnail.
- **Projects**: pick clips, get a 1080x1920 draft. Reorder, trim length, crop focus for landscape
  clips, hook text, 5 style presets (clean, funny, dramatic, security cam, story).
- **Preview** in the browser (Remotion Player) and **export** to MP4 (Remotion + VideoToolbox).
  A 15 s security-cam export takes about 40 s on an M5 Pro, including the first bundle step.
- **Captions** made on your Mac with whisper.cpp (Vietnamese or English, auto-detected), word by
  word in 4 styles (karaoke, pop, minimal, news). Fix wrong words in the transcript editor; change
  position and words per screen. About 3 s for a 44 s clip on an M5 Pro.
- **Cut pauses**: removes silences longer than 0.7 s using the word timings (44 s clip -> 31 s).
- **Idea to video**: write an idea, pick a length, style and voice. Claude Code looks at your clips,
  writes the voice-over and picks matching parts; the app builds the project, adds the voice and
  captions (clips repeat if the voice is longer). About 40 s for a 30 s video. Needs `claude auth login`.
- **Make variants**: one click makes 2-5 versions of a project (funny, dramatic, story, security cam…),
  shown side by side. Claude Code plans them from frames + speech when it is logged in; otherwise
  simple local rules are used and the page says so.
- **Edit by chat**: ask Claude ("bigger captions, cut the first 2 s"); it returns checked edit
  operations, applied to the timeline and undoable. Uses your own `claude` login (`claude` -> `/login`).
- **Voice-over** with free built-in voices that run on this Mac (no API key):
  [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) v3 Turbo for Vietnamese (22 voices, North /
  Central / South, also reads English) and [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
  for English (9 voices). Both are Apache-2.0, so monetized videos are fine. Captions follow the voice
  (your spelling, whisper timings); the clips' own sound is lowered; the AI voice label is turned on.
  About 1-3 s for a 7 s voice-over after the first load.
- **Clone my voice**: record 8-15 s in the browser (or upload a file), tick the consent box, and
  VieNeu-TTS makes a voice from it in about 10 s. The cloned voice reads Vietnamese and English, stays
  on this Mac, and can be deleted. Only clone your own voice or one you have permission to use.
- **Music**: add a music file, set the volume; it loops to fill the video, fades in and out, and
  dips automatically while someone speaks. The credit you type (e.g. CC BY) goes into post
  descriptions. Use only music you may use for money (YouTube Audio Library, Pixabay, CC BY, your own).
- **Do this next** (top of the dashboard): up to 3 steps for today, each with a reason and one
  button (start the worker, post the newest finished video, add a product, add numbers, update
  followers, make a video from a moment, film more). "Start the engine" starts the worker from the
  app, no Terminal needed (logs in `<data>/logs/worker.log`).
- **Post it** (editor, on each export): one sheet for several platforms. TikTok and YouTube are
  ticked by default; one post per platform with the same text (#Shorts added only on YouTube Shorts).
- **Projects**: status on each card (draft / exported / posted on …), filter by posted state,
  versions of a video grouped with "Keep this one" (archives the others, nothing deleted).
  Publish shows only the newest export that still needs posting; the rest are under "More exports".
- **Manual edit** (editor header): a CapCut-like timeline under the player, next to the AI tools
  (both change the same video). Text on top, the main video in the middle (thumbnails), voice and
  music below, captions as their own row. Drag a clip to move it, drag an edge to trim, click the
  ruler or an empty spot to move the playhead. S splits at the playhead, ⌫ deletes, ↑ / ↓ jump to
  the previous / next cut, J / K / L play backwards / stop / forwards (press again: faster), = / -
  zoom. Snap (on by default) sticks to clip edges and the playhead. The main track stays gap-free,
  clips never overlap (a clip dropped on another goes to a free track), and captions follow the
  footage they belong to. Every edit is one undo step. Ideas ported from
  [OpenFilm](https://github.com/openfilm/openfilm)'s timeline (MIT).
  Click one clip to see its properties on the right: speed (0.5×-3×, same footage, captions follow),
  volume and mute, fade in / out for sounds, replace with another video or picture (same place),
  and for texts the words, place (top / middle / bottom) and look.
  Texts on screen can be dragged on the picture (they snap to the middle lines; the export puts
  them in the same place). Click a word in the Captions row to fix it (several words share its
  time; empty removes it).
- **Sales video from a link** (TikTok Shop page): paste a TikTok Shop link (the app tries to read
  the name, picture and price), check the name and commission, and click once: Claude writes a
  short honest script around your clips, the voice reads it, a "🛒 Link in the cart" line is added
  for the last 3 s, and the video is exported. The project remembers its product: TikTok posts of
  it get the product, the cart line and the ad disclosure automatically. Everything stays
  editable (editor: change or remove the product, turn the cart line on or off; undo works).
- **TikTok Shop**: keep TikTok Shop products (link, price, commission %), see your cart access
  (links only under 200 followers, up to 7 shoppable videos a week at 200-999, full affiliate from
  1,000 + age 18 + CCCD check), put a product on a TikTok post (the caption gets the cart line, an
  ad disclosure and #tiktokshop), and type in units sold: commission is added to revenue (VND →
  USD with `VS_USD_VND`, default 26,000). TikTok has no API for this, so you add the product in the
  TikTok app when posting and turn on "Commercial content". Record units per video in Publish to
  see which videos sell (dashboard: money per hour of work by group, top-selling videos).
- **Per hour of work** (dashboard): the editor counts active editing time (page visible and a
  click, key or scroll in the last 2 minutes; 30 s ticks). The card shows editing hours, profit per
  hour and views per hour for the period, and views per hour by style, platform and language (a
  project's time is shared by its posts). Rates appear after 30 minutes of work.
- **Long video (compilation)**: pick finished shorts in order; Claude orders them and writes chapter
  titles, a title and a hook. The app joins them into one long video (captions, voice-overs and
  music move with each part, a chapter card at each start). Post text gets YouTube chapters
  ("0:00 …", only when YouTube would accept them) and no #Shorts. Aim for 8+ minutes. Narration
  (on by default): Claude writes an intro and a line per chapter, read in your cloned voice (or a
  built-in one); clips get quieter under it and its words become the captions. Lines are left out
  where a short already has its own voice-over.
- **Hook check** (editor): a score out of 100 and simple rules for the first second: no talking at
  the start, no hook text or a long one (over 7 words), a silent tail, under 5 s or over 60 s.
  One-click fixes cut the silent start or end (captions stay in sync). "Suggest 3 hooks" asks
  Claude for three short hook lines, using what worked on your channel.
- **Moments**: "Find moments" scans your clips for laughs, meows, exclamations and fast action
  (loudness + motion + whisper words), then Claude names and scores the best 5-12 s moments.
  One click makes a trimmed project. Shows how many unused moments are left (warns under 14).
- **Retention**: stats sync pulls each YouTube video's average view %, subs gained and retention
  curve (Analytics API). Type in "viewed vs swiped away" % from Studio (and TikTok numbers). The
  Publish page shows the curve and a diagnosis (weak hook, viewers leave at N s, weak ending), and
  Claude gets short lessons from your best and worst videos when it plans new ones.
- **Originality check**: before posting, the app compares the video with ones already posted (same
  footage + same words) and warns about near copies, which can lose monetization.
- **Polish**: setup checklist on the dashboard, editor shortcuts (Space, arrows, ⌘Z, ⌘S, ⌘E, `?` for
  the list), light and dark mode.
- **Publish**: YouTube Shorts upload through the official API (with the AI label and scheduling).
  TikTok, Instagram and Facebook: the app makes the caption and opens the upload page; you post and
  click "I posted it" (TikTok's API only allows private posts for personal tools).
- **Dashboard**: views, new followers, posts, revenue, AI cost and profit (after an estimated 30% US
  tax on US earnings) for 7/28/90 days; top videos; average views by style, language and platform;
  YouTube Partner Program progress with an ETA. Stats sync every 6 hours. Add TikTok Shop income or
  AI bills by hand in Settings.
- **iPhone HDR** clips are tone-mapped for previews and thumbnails, so colours look right.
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

Vietnamese voices need a one-time install (Python venv + ~1 GB model, needs `brew install uv`).
English voices download by themselves (~90 MB) the first time you use them:

```sh
scripts/setup-voices.sh
```

Captions need whisper.cpp and a multilingual model:

```sh
brew install whisper-cpp
mkdir -p ~/.cache/whisper-models && curl -L -o ~/.cache/whisper-models/ggml-large-v3-turbo-q8_0.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q8_0.bin   # 874 MB
# optional voice activity detection (fewer invented words in silence):
curl -L -o ~/.cache/whisper-models/ggml-silero-v5.1.2.bin \
  https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

## Layout

```
apps/web            Next.js UI + API (projects, media with Range, jobs over SSE)
apps/worker         job lanes: media (ffmpeg), cpu (Remotion render), gpu (whisper), ai (Claude), net (publish, stats)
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
