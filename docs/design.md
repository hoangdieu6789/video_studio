# Design notes

Dark-first tool UI (video editors are used in dim rooms and the video must stand out).
Tokens live in `apps/web/src/app/globals.css` (`@theme`). Do not put raw hex colours in components.

| Token | Value | Use |
|---|---|---|
| bg | `#0b1020` | page |
| panel | `#121a2e` | sidebar, panels |
| card / card-hover | `#192134` / `#1f2940` | cards, inputs |
| line | white 8% | borders |
| fg / muted | `#f1f5f9` / `#94a3b8` | text (both pass 4.5:1 on bg) |
| primary | `#ec4899` (text on it: near black) | main actions, selection |
| accent | `#3b82f6` | timeline / info |
| ok / warn / danger | `#34d399` / `#fbbf24` / `#f87171` | status |

- Font: Inter (self-hosted, `@fontsource-variable/inter`). Video captions use Be Vietnam Pro so
  Vietnamese diacritics render well.
- Icons: Lucide (SVG). No emoji as icons.
- Buttons: `btn-primary`, `btn-ghost`, min height 40 px, visible focus ring (primary).
- Motion: 150-300 ms colour transitions; `prefers-reduced-motion` turns them off.
- Every UI string goes through `t()` with keys in `apps/web/src/lib/i18n/en.ts` and `vi.ts`
  (a unit test fails when Vietnamese misses a key).

## Light mode

Same token names, new values under `[data-theme='light']` in `globals.css` (toggle in the sidebar,
saved in the `vs_theme` cookie). Components must use tokens only, so both themes work.
