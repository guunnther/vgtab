# VGTab Codebase Bundle

Skipped: `package-lock.json`, `sampleGp5.ts`, `alphaTab.min.js` (minified vendor bundle), and binary assets.


---
## FILE: `AGENTS.md`
```
# AI Assistant Instructions — VGTab

Before making changes to this repository, read [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) to understand the architecture, conventions, file map, and known quirks.

## Mandatory Documentation Rule
**After every code change, bug fix, or new feature:**
1. Update [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md):
   - Update the **Implemented Features & Exact Code Locations** table if files, symbols, or behaviors changed.
   - Update **Key API Endpoints** / **SQLite Schema** / **Known Quirks** if affected.
   - Update **Current Verification Status** with the latest test/typecheck results.
   - Append a concise dated bullet to the **Changelog** section.
2. Keep `packages/shared` pure TypeScript with zero DOM or Node-only dependencies.
3. Keep all site-specific HTML parsing isolated inside `apps/api/src/adapters/`.
4. Run `npm run typecheck && npm test` before reporting work complete.

```


---
## FILE: `PROJECT_CONTEXT.md`
```
# VGTab — Project Context & Code Map

> **Living document for developers and AI assistants.**
> Read this file before modifying code, and **update the Feature Map, Gotchas, Verification Status, and Changelog after every change or new feature.**

---

## 1. Overview

**VGTab** is a cross-platform smartphone app (iOS, Android, and Expo Web preview) that aggregates video game guitar tabs from public VGM tab websites into a single mobile-readable, offline-capable library.

- **Monorepo:** `npm` workspaces (`packages/*`, `apps/*`)
- **Backend (`apps/api`):** Hono + plain `better-sqlite3` + Cheerio, running on `http://localhost:8787`
- **Mobile/Web (`apps/mobile`):** Expo SDK 54 + TypeScript + Expo Router + TanStack Query + React Context, running on `http://localhost:8081`
- **Shared (`packages/shared`):** Zero-dependency pure TypeScript library shared identically by backend and mobile

---

## 2. Environment & Key Commands

- **Node.js:** Installed via `nvm` (`v22.24.0`, npm `10.9.9`). In fresh shells:
  ```bash
  export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh"
  ```
- **Run everything:**
  - `npm run dev:api` — Start Hono API (`tsx watch src/index.ts`, port `8787`)
  - `npm run dev:web` — Start Expo Web preview (`expo start --web --port 8081`)
  - `npm run dev:mobile` — Start Expo dev server (iOS / Android)
  - `npm test` — Run all Vitest suites across `packages/shared` and `apps/api`
  - `npm run typecheck` — Run `tsc --noEmit` across `@vgtab/shared`, `@vgtab/api`, and `@vgtab/mobile`
  - `node apps/api/scripts/generate-gp5.mjs` — Regenerate and alphaTab-verify `apps/api/fixtures/sample-vgm.gp5`

---

## 3. Repository Structure

```text
Gamer Tabs/
├── AGENTS.md                        # Cross-AI rule: read & update PROJECT_CONTEXT.md
├── PROJECT_CONTEXT.md               # This living document
├── package.json                     # npm workspaces root + scripts
├── tsconfig.base.json               # Shared strict TS config
├── vitest.config.ts                 # Shared Vitest config (@vgtab/shared alias)
├── packages/
│   └── shared/src/
│       ├── index.ts                 # Barrel exports
│       ├── types.ts                 # UnifiedTab, TabSummary, TabFormat, SyncStatusResponse, etc.
│       ├── catalog.ts               # CONSOLE_CATALOG (platform IDs/aliases), SERIES_CATALOG, GENRE_CATALOG
│       ├── asciiParser.ts           # Pure-TS ASCII parser + barline/barless reflow engine
│       ├── asciiPlayback.ts         # Extended ASCII symbol -> alphaTex compiler + event anchors
│       ├── ratings.ts               # Difficulty & quality normalization, tiers, labels, sorting
│       ├── search.ts                # Lenient/fuzzy search matcher + filterFuzzyGameMatches
│       ├── difficultyEstimator.ts   # Pure-TS heuristic difficulty estimator (1.0–5.0)
│       └── __tests__/
│           ├── asciiParser.test.ts
│           ├── asciiPlayback.test.ts
│           ├── catalog.test.ts
│           ├── difficultyEstimator.test.ts
│           ├── ratings.test.ts
│           └── search.test.ts
├── apps/
│   ├── api/
│   │   ├── data/vgtab.sqlite        # Gitignored SQLite cache (auto-created + migrated)
│   │   ├── fixtures/sample-vgm.gp5  # Synthetic 4-bar GP5.10 fixture (verified with alphaTab)
│   │   ├── scripts/generate-gp5.mjs # Reproducible GP5.10 binary generator + verifier
│   │   ├── src/
│   │   │   ├── index.ts             # @hono/node-server entry (port 8787)
│   │   │   ├── app.ts               # Hono app factory, routes, CORS, startup sync + backfill
│   │   │   ├── db.ts                # TabCacheDB (SQLite schema, migrations, queries, sync_state)
│   │   │   ├── rateLimiter.ts       # Per-host max 1 req/sec queue + timeout fetch helper
│   │   │   ├── indexer.ts           # CatalogIndexer (initial full metadata + incremental sync)
│   │   │   ├── aggregator.ts        # TabAggregator (SQLite browse, live search augment, lazy fetchTab)
│   │   │   └── adapters/
│   │   │       ├── types.ts         # TabSourceAdapter interface
│   │   │       ├── gametabs.ts      # gametabs.net HTML parsers + paginated adapter
│   │   │       ├── nesgametabs.ts   # nesgametabs.com WP REST + OLGA <pre>/HTML parsers
│   │   │       └── localFixtures.ts # 5 offline demo VGM tabs (4 ASCII + 1 .gp5)
│   │   └── test/
│   │       ├── fixtures/            # Saved HTML snapshots (gametabs & nesgametabs)
│   │       ├── gametabs.test.ts
│   │       ├── indexer.test.ts
│   │       ├── nesgametabs.test.ts
│   │       └── sample-gp5.test.ts
│   └── mobile/
│       ├── app.json                 # Expo SDK 54 config (dark theme, Expo Router)
│       ├── metro.config.js          # Monorepo watchFolders + nodeModulesPaths
│       ├── babel.config.js
│       ├── public/alphatab/         # Local UMD alphaTab.min.js + Bravura fonts (offline web)
│       └── src/
│           ├── app/
│           │   ├── _layout.tsx      # QueryClient, ReaderPrefsProvider, LibraryProvider, Stack
│           │   ├── (tabs)/
│           │   │   ├── _layout.tsx  # Bottom tab bar (Browse, Favorites, Import)
│           │   │   ├── index.tsx    # Browse, Search, Filters, Sort, Sync pill, Load More
│           │   │   ├── favorites.tsx# Offline Favorites & Imported tabs
│           │   │   └── import.tsx   # Local file import (.txt/.tab/.gp3/.gp4/.gp5/.gpx/.gp)
│           │   └── tab/[id].tsx     # Unified Reader route (ASCII or Guitar Pro)
│           ├── components/
│           │   ├── TabCard.tsx      # Card UI (console/format/offline/difficulty/quality badges)
│           │   ├── FilterChips.tsx  # Horizontal chip strip
│           │   ├── FilterSheetModal.tsx # Slide-up Filters & Sort bottom sheet
│           │   ├── DiscoveryCards.tsx   # Systems, Series & Genres responsive grids
│           │   ├── AsciiTabReader.tsx      # Reflow reader, A-/A+, Auto-Scroll, Awake, Theme
│           │   ├── GuitarProViewer.tsx     # Type surface / fallback re-export
│           │   ├── GuitarProViewer.native.tsx # Inline HTML WebView alphaTab (Android-safe)
│           │   └── GuitarProViewer.web.tsx    # Local UMD alphaTab SVG viewer (zero import.meta)
│           ├── context/
│           │   ├── LibraryContext.tsx      # Persistent favorites + imported tabs
│           │   └── ReaderPrefsContext.tsx  # Font size, dark/light, keepAwake, scroll speed
│           ├── lib/
│           │   ├── api.ts           # Typed API client (EXPO_PUBLIC_API_URL / localhost / 10.0.2.2)
│           │   ├── storage.ts       # AsyncStorage + FileSystem/legacy (native) / IndexedDB (web)
│           │   ├── useSmoothPlayback.ts # 60fps requestAnimationFrame cursor/progress interpolator
│           │   └── alphatabHtml.ts  # Self-contained inline HTML builder for native WebView
│           └── theme/
│               └── tokens.ts        # Dark/light palettes, monospace font stack, badge styles
```

---

## 4. Implemented Features & Exact Code Locations

| Feature | Key Symbols / Behavior | Locations |
|---|---|---|
| **Unified Tab Schema** | `UnifiedTab`, `TabSummary`, `TabFormat`, `GameSummary`, `ConsoleSummary`, `SyncStatusResponse`, `normalizeConsole()` | `packages/shared/src/types.ts` |
| **ASCII Tab Parser & Mobile Reflow** | `parseAsciiTab()` (labeled 4–8 string + **unlabeled 4–8 line** staves incl. mandolin/bass/ukulele, CRLF/tab norm, prose separation), `reflowStaffWithRanges()` / `reflowStaff()` (splits at barlines or safe non-note boundaries preserving alignment and returning exact original-to-rendered column maps), `formatStaffBlock()`, `calculateMaxCharsPerLine()` (0.62 ratio) | `packages/shared/src/asciiParser.ts` |
| **Difficulty & Quality Normalization** | `normalizeDifficulty()` (`1–5` floats, `x/5`, `x/10`, words, stars), `normalizeQualityRating()`, `getDifficultyTier()` (`Beginner`/`Intermediate`/`Advanced`), `getDifficultyLabel()`, `getDifficultyRangeForTier()`, `sortTabs()` (nulls always last) | `packages/shared/src/ratings.ts` |
| **Estimated Difficulty (v2 Heuristic + Background Queue)** | `DIFFICULTY_ESTIMATOR_VERSION = 2`; `estimateAsciiDifficulty()` / `estimateAsciiDifficultyDetails()` — parses staves only (now incl. unlabeled 4–8 string mandolin/bass tabs), uses **active non-empty measure density + p90** (no sparse bar-width dilution), case-insensitive technique markers (dead notes tracked separately), and convex `1.0–5.0` scaling matching community ratings. `estimator_version` column & startup backfill recompute stale estimates without ever touching community votes. Polite abortable `ratingQueue.ts` auto-estimates up to 15 unrated visible ASCII search results (≤ 1 req/sec, cached forever) with `Estimating X/Y…` status pill. | `packages/shared/src/difficultyEstimator.ts`, `apps/api/src/db.ts`, `apps/api/src/aggregator.ts`, `apps/mobile/src/lib/localBackend.ts`, `apps/mobile/src/lib/ratingQueue.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/components/TabCard.tsx` |
| **Lenient & Fuzzy Search** | `normalizeSearchText()` (strips apostrophes, smart quotes, accents, punctuation), `damerauLevenshtein()` (supports transpositions), `scoreSearchMatch()` (handles `"majoras mask"` → `"Majora's Mask"`, `"pokemon ruby"` → `"Pokémon Ruby"`, typos like `"majroas"`, reordered/merged words). Ranks by relevance when `sort === 'default'`. | `packages/shared/src/search.ts`, `apps/api/src/db.ts` (`queryCatalog`) |
| **Pluggable Source Adapters & Rate Limiting** | `TabSourceAdapter` interface (`name`, `search`, `listGames`, `fetchTab`); `HostRateLimiter` / `politeFetch()` enforcing ≤ **1 req/sec per host** with 10s abort timeout and descriptive `User-Agent`. | `apps/api/src/adapters/types.ts`, `apps/api/src/rateLimiter.ts` |
| **`gametabs.net` Adapter** | Parses `/tabs?search=` & `/recent-tabs?page=N` (parent `<a href="/tabs/...">` wrapper, `Tabber: @name`, italic console span, `.tab-rating-pips` difficulty & quality titles); fetches up to 2 search pages (60 hits). Detail parser strips `<span class="tab-print-break">`, handles downloadable GP files without `<pre>`, reads authoritative `"average_difficulty_rating"` / `"average_quality_rating"` JSON (treats JSON `null` as authoritative; ignores `.how-ratings-work-dialog-example`). | `apps/api/src/adapters/gametabs.ts` |
| **`nesgametabs.com` Adapter** | Uses WP REST API (`wp-json/wp/v2/posts` & `/categories`, 95 tabs total). `fetchCatalog(afterIso?)` fetches all 95 in 1 call initially, or only newer posts incrementally. Parses `<pre>` OLGA headers (`Game:`, `Song:`, `Capo`, optional `Difficulty:`/`Quality:`), decodes HTML entities, includes archive HTML fallback. | `apps/api/src/adapters/nesgametabs.ts` |
| **Local Offline Fixtures** | 5 seeded demo tabs: *Gerudo Valley* (N64, ASCII, 4.0/4.8), *Stickerbush Symphony* (SNES, ASCII, 2.5/4.6), *Bloody Tears* (NES, ASCII, 3.5/4.4), *Green Hill Zone* (Genesis, ASCII, 2.0/4.2), *Hyrule Overworld (GP5 Demo)* (SNES, `gp5`, 1.5/4.5 → `/api/fixtures/sample-vgm.gp5`). | `apps/api/src/adapters/localFixtures.ts`, `apps/api/fixtures/sample-vgm.gp5`, `apps/api/scripts/generate-gp5.mjs` |
| **Metadata-First Incremental Indexer** | Non-blocking background sync on API startup. **Initial run:** all 95 `nesgametabs.com` tabs (1 call) + 20 pages of `gametabs.net` `/recent-tabs` (~380–600 tabs). **Subsequent runs:** `after=` check on `nesgametabs.com` + `/recent-tabs` early-stop on first page with 0 new IDs (usually 1 request). Never overwrites cached `raw_content`. Supports manual expand via `POST /api/sync { expandPages }`. | `apps/api/src/indexer.ts`, `apps/api/src/db.ts` (`sync_state`, `upsertCatalogMetadata`) |
| **SQLite Cache & Query Engine** | Plain `better-sqlite3` (WAL mode) with safe `PRAGMA table_info` forward migrations. Tables: `tabs` (with `difficulty`, `difficulty_estimated`, `quality_rating`), `search_cache`, `games_cache`, `sync_state`. Instant filtering (console, format, game, source, difficulty tier/range), sorting (`difficulty_asc`, `difficulty_desc`, `quality_desc`, nulls last), and pagination (`limit`/`offset`/`hasMore`). | `apps/api/src/db.ts` |
| **API Server & Routes** | Hono + CORS (`GET`, `POST`, `OPTIONS`), binds `0.0.0.0:8787` (`HOST`/`PORT` env override): `/health`, `/api/tabs`, `/api/tabs/:id`, `/api/games`, `/api/consoles`, `/api/sync/status`, `/api/sync`, `/api/fixtures/:filename` (path-traversal guarded). | `apps/api/src/app.ts`, `apps/api/src/aggregator.ts`, `apps/api/src/index.ts` |
| **Android Safe Area & Edge-to-Edge** | Root `<SafeAreaProvider>` in `_layout.tsx`; `SafeAreaView` from `react-native-safe-area-context` (`edges={['top', 'left', 'right']}`) on Browse, Favorites, and Import; `useSafeAreaInsets().bottom` applied to bottom tab bar, `AsciiTabReader` toolbar, and `GuitarProViewer.native` toolbar so content never cuts into the status bar or gesture home bar. | `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(tabs)/_layout.tsx`, `index.tsx`, `favorites.tsx`, `import.tsx`, `AsciiTabReader.tsx`, `GuitarProViewer.native.tsx` |
| **Standalone On-Device Backend (Android/iOS)** | Runs natively inside the mobile app with **zero PC server required**: pure-TS `gametabs.net` & `nesgametabs.com` parsers (no Cheerio/Node), ≤ 1 req/sec per-host rate limiter, persistent disk cache via `expo-file-system/legacy` (`documentDirectory/vgtab-cache/catalog.json`, `sync-state.json`, `tabs/<id>.json`), initial index (95 NES + 12 pages ≈ 360 gametabs), incremental startup checks (`after=` + early-stop), fuzzy search & auto-estimated difficulty via `@vgtab/shared`, and embedded base64 `sample-vgm.gp5`. Expo Web stays in remote API mode (CORS). Settings modal shows active mode, optional PC URL override, and **Clear Cache & Re-index**. | `apps/mobile/src/lib/localBackend.ts`, `apps/mobile/src/lib/sampleGp5.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/tab/[id].tsx` |
| **ASCII & Guitar Pro Audio Player (Offline)** | Unified `alphaTab` AlphaSynth + bundled offline `sonivox.sf3` (**955 KB**) powering **both** Guitar Pro files and ASCII `.txt` tabs with zero PC server required. Pure-TS `asciiPlayback.ts` parses full measures before timing, estimates global `colsPerBeat` from median inter-note spacing, quantizes exact sixteenth-note durations with dotted notation (`{d}`), partitions long barless measures at event boundaries, emits exact reduced `\ts num denom` (`denom >= 4`, numerator `<= 32`) so bars never overflow or collide across barlines, guards `{h}`/`{p}` to same-string/same-bar neighbors, fixes `feel` (`half`/`normal`/`double`), and builds `barToStaffMap` (`{ staffIndex, measureIndex, startCol, endCol }`). Voices: `Steel` (25, default), `Nylon` (24), `Clean` (27), `Overdrive` (29), `Bass` (33). Features: Play/Pause, Stop, **60fps smooth sliding progress bar & scrubbable seek slider**, **sliding vertical ASCII playhead + played-region sweep + top measure progress strip**, per-chunk auto-scroll, BPM/tempo slider, `Half`/`1×`/`2×` feel chips, Loop, Metronome, Count-In (`1-4`), and collapsible audio drawer in `AsciiTabReader`. Android WebView uses main-thread zero-worker `AlphaSynth` + `AlphaSynthScriptProcessorOutput` + bundled `file:///android_asset/alphatab/` assets copied by `plugins/withAlphaTabAssets.js`. | `packages/shared/src/asciiPlayback.ts`, `apps/mobile/plugins/withAlphaTabAssets.js`, `apps/mobile/src/lib/alphatabHtml.ts`, `apps/mobile/src/lib/useSmoothPlayback.ts`, `apps/mobile/src/components/HiddenSynthBridge.{tsx,native.tsx,web.tsx}`, `apps/mobile/src/components/GuitarProViewer.{native,web}.tsx`, `apps/mobile/src/components/AsciiTabReader.tsx` |
| **Android Build & LAN Server Settings** | `android` git branch configured with `expo-build-properties` (`usesCleartextTraffic: true`), `plugins/withFoldableConfigChanges.js`, `plugins/withAlphaTabAssets.js`, pinned `expo-font@~14.0.12`, optional runtime remote API URL override persisted in `AsyncStorage`. Native project generated via `expo prebuild --platform android`; standalone `arm64-v8a` release APK built with Gradle 8.14.3 / SDK 36 / NDK 27.1. | `apps/mobile/app.json`, `apps/mobile/plugins/`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/api/src/index.ts` |
| **Browse, Search, Filter & Sort UI** | Warm amber/retro default theme (`#120F0C` / `#F59E0B`), custom retro cartridge+pixel-guitar icon, debounced fuzzy search (song/game/system/typos via `/api/games/?search=` + console aliases), compact **Segmented Tabs** (`All Tabs`, `Series`, `Systems`, `Genres`), slim **`Filters (N)` bottom-sheet modal** + removable active chips, **all 26 systems visible on launch** with on-demand live fetch, 22 franchise **Series** cards, 8 **Genre** tiles, live sync pill, `Load More` pagination, and responsive grid/list layout. | `packages/shared/src/catalog.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/components/FilterSheetModal.tsx`, `apps/mobile/src/components/DiscoveryCards.tsx`, `apps/mobile/src/theme/tokens.ts`, `apps/mobile/assets/` |
| **Difficulty & Quality Badges** | Color-coded difficulty pills (`Beginner` green, `Intermediate` amber, `Advanced` red) + gold `★` quality pill. **Estimated difficulties** render with a **dashed border** and `~X.X ... (Est.)` label to clearly distinguish from community votes. | `apps/mobile/src/components/TabCard.tsx`, `apps/mobile/src/app/tab/[id].tsx`, `apps/mobile/src/theme/tokens.ts` |
| **ASCII Tab Reader** | Dynamic `onLayout` reflow recalculating `maxCharsPerLine` on width/font changes, monospace rendering, `A−`/`A+` font size (`9–22px`), smooth `requestAnimationFrame` Auto-Scroll with Play/Pause + speed slider, `expo-keep-awake` toggle (guarded on web), dark/light toggle, author + tuning + clickable source link. | `apps/mobile/src/components/AsciiTabReader.tsx`, `apps/mobile/src/context/ReaderPrefsContext.tsx` |
| **Guitar Pro Reader (`alphaTab`)** | Platform-split: **Native** uses `react-native-webview` with inline `source={{ html }}` (Android-safe, no local asset path breaks); **Web** dynamically loads local UMD `/alphatab/alphaTab.min.js` + Bravura fonts (zero Metro `import.meta` errors, works offline), responsive SVG scaling (`0.65` `< 500px`, `0.92` desktop), theme support, Play/Pause & Tempo slider UI. | `apps/mobile/src/components/GuitarProViewer.native.tsx`, `apps/mobile/src/components/GuitarProViewer.web.tsx`, `apps/mobile/src/lib/alphatabHtml.ts`, `apps/mobile/public/alphatab/` |
| **Offline Favorites & Local File Import** | Favorites persist full `UnifiedTab` content locally; Imports accept `.txt`, `.tab`, `.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp` with optional 1–5 difficulty selector (auto-estimates ASCII when left `None`). Binary files stored via `expo-file-system/legacy` (native) or IndexedDB (web). | `apps/mobile/src/app/(tabs)/favorites.tsx`, `apps/mobile/src/app/(tabs)/import.tsx`, `apps/mobile/src/context/LibraryContext.tsx`, `apps/mobile/src/lib/storage.ts` |

---

## 5. Key API Endpoints

- `GET /health` — Server status, registered adapters, cached tab count
- `GET /api/tabs?q=&console=&format=&game=&source=&difficulty=&minDifficulty=&maxDifficulty=&sort=&limit=&offset=&offline=`
  - `difficulty`: `All | Beginner | Intermediate | Advanced`
  - `sort`: `default | difficulty_asc | difficulty_desc | quality_desc`
  - Returns `{ tabs, total, hasMore, warnings, sources }`
- `GET /api/tabs/:id` — Lazy-fetches full tab if not yet cached, runs `estimateAsciiDifficulty()` when unrated, persists in SQLite
- `GET /api/games?console=&q=` — Aggregated game index
- `GET /api/consoles` — Distinct console counts from SQLite
- `GET /api/sync/status` — `{ state, mode, totalIndexed, currentSource, message, sources[] }`
- `POST /api/sync` — Triggers incremental sync (`{ expandPages?: number }` to index deeper `gametabs.net` pages)
- `GET /api/fixtures/:filename` — Serves whitelisted files from `apps/api/fixtures/`

---

## 6. SQLite Schema (`apps/api/data/vgtab.sqlite`)

- **`tabs`:** `id PK, source, source_url, game, console, song_title, author, tuning, format, difficulty REAL, difficulty_estimated INTEGER (0|1), estimator_version INTEGER (default 0), quality_rating REAL, raw_content TEXT, file_url TEXT, fetched_at INTEGER, expires_at INTEGER`
  - Indexes on `console`, `format`, `source`, `difficulty`, `quality_rating`
- **`search_cache`:** `cache_key PK, results_json, fetched_at, expires_at` (currently using `search_v3:` key prefix)
- **`games_cache`:** `source PK, games_json, fetched_at, expires_at`
- **`sync_state`:** `source PK, initial_complete INTEGER, last_synced_at TEXT, pages_indexed INTEGER, updated_at INTEGER`

---

## 7. Known Quirks & Design Constraints

- **Expo SDK 54 `expo-file-system`:** Classic API (`documentDirectory`, `EncodingType`, `readAsStringAsync`) lives in `expo-file-system/legacy`.
- **Expo Web + `alphaTab`:** Never `import('@coderline/alphatab')` directly in Metro web bundles (triggers `Cannot use 'import.meta' outside a module`). Always use the local UMD script in `apps/mobile/public/alphatab/alphaTab.min.js`.
- **Android WebView + `alphaTab` Audio:** Never rely on `AlphaTabApi`'s built-in `enablePlayer: true` inside Android `file://` WebViews — it spawns a `blob:` Web Worker that Chromium blocks (causing `playerReady` to hang forever). Always run `alphaTab.synth.AlphaSynth` + `AlphaSynthScriptProcessorOutput` + `MidiFileGenerator` directly on the main thread (`alphatabHtml.ts`), loading `file:///android_asset/alphatab/soundfont/sonivox.sf3` via XHR (`status === 200 || status === 0`).
- **`gametabs.net` HTML traps (already handled):**
  - Search cards wrap `<div class="results-list-item">` **inside** `<a href="/tabs/...">` (parent anchor, not child).
  - Detail pages include `.how-ratings-work-dialog-example` with a hardcoded `"4.5 average difficulty rating"` preview — **never** read rating pips inside `.dialog` or when embedded JSON explicitly says `null`.
  - Most older `gametabs.net` tabs genuinely have `num_ratings_difficulty: 0` (which is why our estimator exists!).
- **Expo Web Audio Playback for GP files:** Visual SVG tablature renders completely offline on web (`enablePlayer: false` for now to avoid SoundFont errors). Native WebView configures remote `sonivox.sf2`.
- **Bottom Tab Bar Labels (Web):** `tabBarItemStyle: { height: 46 }` currently renders clean icon-only tabs on Expo Web to avoid bottom clipping; adjust if text labels are desired alongside icons.
- **Android Autolinking (`expo-font`):** Do not let npm hoist `expo-font@58.x` — Expo SDK 54 requires `expo-font@~14.0.12` (`apps/mobile/package.json`) or Gradle fails in `settings.gradle` with missing `Publication.version`.
- **Android Build Environment:** Set `ANDROID_HOME="$HOME/Android/Sdk"`, `JAVA_HOME="$HOME/.local/opt/jdk-17"`, and `apps/mobile/android/local.properties` (`sdk.dir=/home/gunther/Android/Sdk`). Generated `apps/mobile/android/` and `*.apk`/`*.aab` are gitignored.
- **No unauthorized scraping:** Do not scrape Cloudflare/paywall-gated sites (Ultimate Guitar, Songsterr, Patreon). Keep all site-specific HTML parsing isolated in `apps/api/src/adapters/`.

---

## 8. Current Verification Status

- **Typecheck:** `npm run typecheck` — **0 errors** (`@vgtab/shared`, `@vgtab/api`, `@vgtab/mobile`)
- **Unit Tests:** `npm test` — **11 test files, 50/50 passing**
  - `asciiParser.test.ts` (9), `asciiPlayback.test.ts` (4), `catalog.test.ts` (4), `difficultyEstimator.test.ts` (4), `ratings.test.ts` (4), `search.test.ts` (5), `asciiPlayback-alphatab.test.ts` (5), `gametabs.test.ts` (5), `nesgametabs.test.ts` (4), `indexer.test.ts` (4), `sample-gp5.test.ts` (2)
- **Android Builds:**
  - Debug APK: `./gradlew assembleDebug` — **BUILD SUCCESSFUL** (`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`, 130 MB, API 36 / NDK 27.1 / New Architecture)
  - Standalone Release APK (`arm64-v8a`): `./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a` — **BUILD SUCCESSFUL** (`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, **27 MB**, JS bundle baked in, debug-signed, no Metro required)
- **Live Browser Verification (`/browser`):** Verified at `390×844` mobile & `1280×800` desktop (Browse, Search, Filter/Sort chips, ASCII dynamic reflow `41→36 cols`, Auto-Scroll, Favorites reload persistence, `alphaTab` GP5 SVG render, live ratings) with **0 console errors**, **0 failed requests**, and **0 horizontal overflow**.

---

## 9. Changelog

- **2026-12-25 (Initial MVP):** Scaffolded monorepo (`packages/shared`, `apps/api`, `apps/mobile`), pure-TS `asciiParser.ts`, Hono + `better-sqlite3` API, rate-limited `gametabs.net` / `nesgametabs.com` / `local-fixtures` adapters, synthetic verified `sample-vgm.gp5`, Expo Router app with ASCII Reader & platform-split `alphaTab` Guitar Pro Reader (Android-safe inline HTML + offline web UMD bundle), offline Favorites, and Local File Import.
- **2026-12-25 (Difficulty & Quality Ratings):** Added `ratings.ts` (`1.0–5.0` normalization, tiers, labels, nulls-last sorting), SQLite columns `difficulty` & `quality_rating` with safe migrations, adapter parsing, API filter/sort params, Browse filter/sort chips, card & reader badges, and optional Import difficulty picker.
- **2026-12-25 (Metadata-First Incremental Indexing):** Added `CatalogIndexer` (`indexer.ts`), `sync_state` table, `GET /api/sync/status`, `POST /api/sync`, full SQLite `queryCatalog()` + `hasMore` pagination, initial sync of all 95 `nesgametabs.com` tabs + 20 `gametabs.net` pages (482+ indexed tabs), incremental early-stop checks on subsequent startups, live sync status pill, and `Load More` UI.
- **2026-12-25 (Lenient & Fuzzy Search):** Added `search.ts` (accent/apostrophe/punctuation normalization + Damerau-Levenshtein typo tolerance + relevance ranking) wired into `db.queryCatalog()`. Fixes `"majoras mask"` → `"Majora's Mask"`, `"pokemon ruby"` → `"Pokémon Ruby"`, transpositions, and reordered words.
- **2026-12-25 (gametabs `4.5` Bug Fix & Deeper Search):** Fixed `parseGameTabsTabHtml()` ignoring `.how-ratings-work-dialog-example`'s hardcoded `4.5` difficulty preview and treating JSON `null` as authoritative; cleaned 8 corrupted SQLite rows; expanded live `gametabs.net` search from 1 page (30) to 2 pages (60).
- **2026-12-25 (Estimated Difficulty):** Added `difficultyEstimator.ts` (dual fingerstyle/lead heuristic scoring `1.0–5.0`), `difficultyEstimated` flag & SQLite `difficulty_estimated` column, startup backfill for cached tabs, automatic estimation on lazy `fetchTab()` and `.txt` imports, and dashed `~X.X (Est.)` badges in the UI.
- **2026-12-25 (Docs):** Created `PROJECT_CONTEXT.md` and `AGENTS.md` for persistent multi-AI context tracking.
- **2026-12-25 (Android Branch & Debug APK):** Initialized git (`main`), created `android` branch, bound API server to `0.0.0.0:8787`, added `expo-build-properties` (`usesCleartextTraffic: true`), pinned `expo-font@~14.0.12` (fixed autolinking `Publication.version` error), added in-app configurable LAN API Server URL modal (`AsyncStorage`), generated native Android project via `expo prebuild --platform android`, and built `app-debug.apk` (130 MB, SDK 36 / NDK 27.1).
- **2026-12-25 (Standalone Android Release APK):** Built slim standalone `arm64-v8a` release APK (`app-release.apk`, 27 MB, JS bundle embedded, no Metro required) and delivered wirelessly to Galaxy Z Fold8 via KDE Connect.
- **2026-12-25 (Android Safe Areas & On-Device Backend):** Wrapped root in `SafeAreaProvider` and switched all screens/toolbars to `react-native-safe-area-context` (`edges` + `useSafeAreaInsets().bottom`) to fix status bar & gesture home bar overlap on edge-to-edge Android. Added `localBackend.ts` + embedded `sampleGp5.ts` so native Android/iOS runs completely standalone with persistent disk caching (`vgtab-cache/`), incremental background sync, pure-TS source parsers, fuzzy search, and estimated difficulty (Expo Web continues using `apps/api`). Added `Clear Cache & Re-index` to the settings modal.
- **2026-12-25 (Foldable State Preservation):** Added `plugins/withFoldableConfigChanges.js` adding `smallestScreenSize|density|fontScale|layoutDirection` to `MainActivity` `android:configChanges` so folding/unfolding (e.g. Galaxy Z Fold8) preserves the active tab/screen and reflows live instead of restarting the Activity.
- **2026-12-25 (Auto-Switch Upgrades to Standalone Mode):** Bumped AsyncStorage override key to `vgtab:remote-api-url:v2` so phones upgrading from the pre-standalone APK don't stay stuck on a previously saved PC LAN IP, and added a one-tap **Use On-Device Mode** button on the Offline fallback view.
- **2026-12-25 (Tab Audio Player — Offline GP + ASCII):** Bundled `sonivox.sf3` (955 KB) + `alphaTab.min.js` + `Bravura.woff2` offline for Web and Android (`plugins/withAlphaTabAssets.js`). Implemented pure-TS `asciiPlayback.ts` compiler (`alphaTex` duration-prefix syntax verified against `AlphaTexImporter` on all 4 fixtures). Enabled full AlphaSynth audio (`WebAudioScriptProcessor` on native WebView) in `GuitarProViewer` and created headless `HiddenSynthBridge` + collapsible Audio Drawer (`Steel`/`Nylon`/`Clean`/`Overdrive`/`Bass`, BPM slider, `Half`/`1×`/`2×` feel, Loop, Metronome, Count-In, Stop) with live active-staff highlight & auto-scroll in `AsciiTabReader`.
- **2026-12-25 (Android WebView Audio Hang Fix):** Replaced `AlphaTabApi`'s worker-based player (which silently hung on Android `file://` WebViews because Chromium blocks `blob:` Web Workers) with main-thread zero-worker `alphaTab.synth.AlphaSynth` + `AlphaSynthScriptProcessorOutput` + `MidiFileGenerator` (`~10ms` `sonivox.sf3` load!), XHR `status === 0` support, and visible error surfacing in `AsciiTabReader`.
- **2026-12-25 (GP5 Base64 Fix):** Regenerated `apps/mobile/src/lib/sampleGp5.ts` directly from `apps/api/fixtures/sample-vgm.gp5` (had 24 stray padding bytes causing `reading 'staves'` error in `ModelUtils.consolidate`) and added a byte-for-byte parity regression test in `sample-gp5.test.ts`.
- **2026-12-25 (Sliding Synced Progress Bar & ASCII Playhead):** Added `reflowStaffWithRanges()` in `asciiParser.ts` and `startCol`/`endCol` ranges in `asciiPlayback.ts` `barToStaffMap`. Upgraded `alphatabHtml.ts` & `HiddenSynthBridge` to emit 50ms-throttled `barIndex`, `barProgress`, `barDurationMs`, `playbackSpeed`, and `totalBars` plus `seekTime`. Added shared 60fps `useSmoothPlayback.ts` hook driving a scrubbable song progress slider, always-visible 3px toolbar progress edge bar in both `AsciiTabReader` and `GuitarProViewer.{native,web}`, plus a sliding vertical playhead line, played-region sweep, top measure progress bar, and per-chunk auto-scroll across reflowed ASCII staves.
- **2026-12-25 (Fix Overlapping/Skipped ASCII Audio Notes & Timing):** Fixed three compounding bugs in `asciiPlayback.ts` caught on *Zelda Medley*: (1) stopped pre-slicing long barless measures at 16 columns before timing analysis, (2) switched to exact sixteenth-unit durations with dotted alphaTex (`{d}`) + exact per-bar `\ts num denom` (`denom >= 4`, numerator `<= 32`) so bars never overflow `4/4` and collide beats simultaneously onto the next bar's downbeat, and (3) added global median-gap `colsPerBeat` scaling, same-string/same-bar `{h}`/`{p}` guards, and fixed inverted `feel` (`half`/`double`) divisor math. Added Zelda medley MIDI zero-collision regression test in `asciiPlayback-alphatab.test.ts`.
- **2026-12-25 (Seamless Bar-to-Bar & Line-Wrap Audio Transitions):** Tuned `buildMeasureEvents()` in `asciiPlayback.ts` to ignore normal ASCII opening margin padding (`firstCol <= max(3, medianGap + 2)`) instead of inserting spurious leading rests, and snapped modest/right-padded trailing bar tails cleanly to the measure's rhythmic pulse (capped phrase holds at `1.5× colsPerBeat` instead of `2.5×`). Eliminated dead pauses across wrapped lines and barlines (e.g., *Stickerbush Symphony* now flows in even eighth notes across every bar). Added wrapped-line transition test in `asciiPlayback-alphatab.test.ts`.
- **2026-12-26 (v2 Enhancements — Extended Audio Symbols, Fuzzy Game Lookup, Discovery UX, Event-Anchored Playhead, Warm Retro Theme & Icon):**
  - Added extended ASCII tab techniques in `asciiPlayback.ts`: `PM---|` palm mute (`{pm}`), `let ring---|`/`L` (`{lr}`), `T`/`t` tapping (`{tt}`), `s`/`S` slides (`{sl}`), target-aware bends/releases `7b9r7` (`{b (0 N 0)}`), `[5]`/`PH`/`AH` pinch harmonics (`{ph}`), `~`/`v` vibrato (`{v}`), and `g5`/`(5)` ghost notes (`{g}`). Added `parseAnnotationLine()` ignoring prose headers like `BPM`.
  - Replaced linear `startCol → endCol` playhead tracking with event-synced `anchors: BarCursorAnchor[]` in `BarStaffMapping` + `interpolateAnchorCol()` in `AsciiTabReader.tsx`, eliminating cursor sprinting across sparse lines and snapping at `|` barlines.
  - Added pure-TS `packages/shared/src/catalog.ts` (`CONSOLE_CATALOG` with 26 systems & real `gametabs.net` platform IDs, `SERIES_CATALOG` with 22 franchises, `GENRE_CATALOG` with 8 genres), console alias search, and `filterFuzzyGameMatches()` wired to `GET https://gametabs.net/api/games/?search=` + `/tabs/<slug>` + `/tabs?platforms=<id>` in both `apps/api` and standalone `localBackend.ts` (fixes `"baiten katos"` → *Baten Kaitos* and populates empty systems on demand).
  - Revamped Browse UX with segmented tabs (`All Tabs` · `Series` · `Systems` · `Genres`), `FilterSheetModal` bottom sheet, active removable chips, and `DiscoveryCards` grids.
  - Generated custom 16-bit retro cartridge + golden pixel guitar icon (`apps/mobile/assets/`, Android `mipmap-*` WebPs, `app.json`, `colors.xml`) and updated the default app theme (`tokens.ts`, `alphatabHtml.ts`) to a matching warm amber & charcoal-espresso palette (`#120F0C` / `#F59E0B`).
- **2026-12-26 (Difficulty System Audit & v2 Fix):**
  - Broadened `parseAsciiTab()` to accept unlabeled 4/5/6/7/8-line staves (fixed *Mandolin-Wild*'s 4-string *Kass' Theme* returning `null` for estimation, reflow, and audio).
  - Recalibrated `difficultyEstimator.ts` (`DIFFICULTY_ESTIMATOR_VERSION = 2`) using active non-empty measure density + p90, case-insensitive technique regex (separating dead notes), and convex `1.0–5.0` curve (*BotW* tabs now span *Stables* `2.2` → *Main Theme*/*Rito Village* `3.1` → *Kass's Theme* `3.2` → *BotW Theme* `3.6` → *Mandolin-Wild* `3.7`).
  - Added `estimator_version` column & stale-estimate backfill in `db.ts`, `aggregator.ts`, and `localBackend.ts` (plus non-dialog pip fallback in `localBackend.ts`). Never overwrites real community votes.
  - Added polite abortable `ratingQueue.ts` (max 15 unrated ASCII tabs/query, `<= 1 req/sec`, permanent cache) wired into Browse with `Estimating X/Y…` status pill and per-card `Estimating…` indicator so search sorting works across every result.

```


---
## FILE: `apps/api/package.json`
```
{
  "name": "@vgtab/api",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "tsx src/index.ts",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "@hono/node-server": "^1.14.4",
    "@vgtab/shared": "*",
    "better-sqlite3": "^11.10.0",
    "cheerio": "^1.1.2",
    "hono": "^4.8.3"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.13",
    "@types/node": "^22.15.30",
    "tsx": "^4.19.4"
  }
}

```


---
## FILE: `apps/api/scripts/generate-gp5.mjs`
```
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as alphaTab from '@coderline/alphatab';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');

class Gp5Writer {
  constructor() {
    this.chunks = [];
  }
  u8(v) {
    this.chunks.push(Buffer.from([v & 0xff]));
  }
  i8(v) {
    const b = Buffer.alloc(1);
    b.writeInt8(v, 0);
    this.chunks.push(b);
  }
  i16(v) {
    const b = Buffer.alloc(2);
    b.writeInt16LE(v, 0);
    this.chunks.push(b);
  }
  i32(v) {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v, 0);
    this.chunks.push(b);
  }
  bool(v) {
    this.u8(v ? 1 : 0);
  }
  zeros(n) {
    if (n > 0) this.chunks.push(Buffer.alloc(n));
  }
  strByteSize(s, total) {
    const raw = Buffer.from(s, 'latin1').subarray(0, total);
    this.u8(raw.length);
    this.chunks.push(raw);
    if (raw.length < total) this.zeros(total - raw.length);
  }
  intByteStr(s) {
    const raw = Buffer.from(s, 'latin1');
    this.i32(raw.length + 1);
    this.u8(raw.length);
    this.chunks.push(raw);
  }
  intStr(s) {
    const raw = Buffer.from(s, 'latin1');
    this.i32(raw.length);
    this.chunks.push(raw);
  }
  toBuffer() {
    return Buffer.concat(this.chunks);
  }
}

function buildSampleGp5() {
  const w = new Gp5Writer();

  // 1. Version header (GP 5.10)
  w.strByteSize('FICHIER GUITAR PRO v5.10', 30);

  // 2. Score metadata
  w.intByteStr('Hyrule Overworld (VGTab Demo)');
  w.intByteStr('Synthetic 4-Bar VGM Riff');
  w.intByteStr('Koji Kondo (Arr. VGTab)');
  w.intByteStr('The Legend of Zelda: A Link to the Past');
  w.intByteStr('');
  w.intByteStr('Koji Kondo');
  w.intByteStr('');
  w.intByteStr('VGTab Demo Arranger');
  w.intByteStr('Standard tuning, 128 BPM');
  w.i32(0); // notice lines

  // 3. Lyrics (track 0 + 5 empty pairs)
  w.i32(0);
  for (let i = 0; i < 5; i++) {
    w.i32(1);
    w.intStr('');
  }

  // 4. GP5.10 RSE master effect placeholder (19 bytes)
  w.zeros(19);

  // 5. Page setup
  w.zeros(28); // width, height, margins, score size %
  w.i16(0x01ff); // header/footer flags
  const pageTemplates = [
    '%TITLE%',
    '%SUBTITLE%',
    '%ARTIST%',
    '%ALBUM%',
    'Words by %WORDS%',
    'Music by %MUSIC%',
    'Words & Music by %WORDSMUSIC%',
    'Copyright %COPYRIGHT%',
    'All Rights Reserved',
    'Page %N%/%P%',
  ];
  for (const tpl of pageTemplates) w.intByteStr(tpl);

  // 6. Initial tempo
  w.intByteStr('Moderato');
  w.i32(128);
  w.bool(false); // hide tempo

  // 7. Key signature (i32) + octave (u8)
  w.i32(0);
  w.u8(0);

  // 8. 64 MIDI channels (4 ports x 16 channels)
  for (let i = 0; i < 64; i++) {
    w.i32(i === 0 ? 25 : 0); // Acoustic Guitar (steel)
    w.u8(15);
    w.u8(8);
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.zeros(2);
  }

  // 9. Directions (19 x i16, -1 = unset) + master reverb (i32)
  for (let i = 0; i < 19; i++) w.i16(-1);
  w.i32(0);

  // 10. Bar & track counts
  const bars = [
    // Heroic 4-bar overworld-style riff in A/G: [string(1=high e..6=low E), fret, dur(-1=half,0=quarter,1=eighth)]
    [
      [3, 2, -1],
      [2, 2, 0],
      [1, 0, 0],
    ],
    [
      [1, 2, 0],
      [1, 0, 1],
      [1, 2, 1],
      [1, 5, -1],
    ],
    [
      [1, 4, 0],
      [1, 2, 0],
      [1, 0, 0],
      [2, 3, 0],
    ],
    [
      [2, 2, 0],
      [2, 0, 0],
      [3, 2, -1],
    ],
  ];

  w.i32(bars.length);
  w.i32(1); // 1 track

  // 11. Master bars
  for (let m = 0; m < bars.length; m++) {
    const flags = m === 0 ? 0x03 : 0x00; // time sig on bar 1
    w.u8(flags);
    if (flags & 0x01) w.i8(4); // numerator 4
    if (flags & 0x02) w.i8(4); // denominator 4
    if (flags & 0x03) w.zeros(4); // beams
    w.u8(0); // alternateEndings
    w.u8(0); // tripletFeel
    w.u8(0); // GP5 reserved byte
  }

  // 12. Track 1 header
  w.u8(0); // track flags
  w.strByteSize('Hero Lead Guitar', 40);
  w.i32(6); // string count
  const tuning = [64, 59, 55, 50, 45, 40, 0]; // Standard E A D G B E
  for (const midiNote of tuning) w.i32(midiNote);
  w.i32(1); // port (1-indexed)
  w.i32(1); // primary channel (1-indexed)
  w.i32(2); // effect channel (1-indexed)
  w.i32(24); // frets
  w.i32(0); // capo
  w.zeros(4); // RGB + 1 unused byte (gpReadColor)

  // GP5 staff flags & tail (exact match to alphaTab Gp3To5Importer.readTrack)
  w.u8(0x03); // showTablature (1) | showStandardNotation (2)
  w.u8(0); // unknown byte
  w.u8(0); // unknown byte
  w.u8(0); // bank
  w.u8(0); // unknown byte
  w.i32(0); // tuning clef selector
  w.i32(0); // unknown i32
  w.i32(0); // unknown i32
  w.zeros(10); // skip(10)
  w.u8(0);
  w.u8(0);
  w.zeros(16); // _readRseBank (4 x i32)
  // GP5.10 extra track fields
  w.zeros(4);
  w.intByteStr('');
  w.intByteStr('');

  // 13. Measure x Track voices (2 voices per bar in GP5)
  for (let m = 0; m < bars.length; m++) {
    // GP5 bar prefix byte before reading the 2 voices
    w.u8(0);
    const beats = bars[m];
    // Voice 1
    w.i32(beats.length);
    for (const [strNum, fret, dur] of beats) {
      w.u8(0); // beat flags
      w.i8(dur); // duration
      const strMask = 1 << (7 - strNum);
      w.u8(strMask);
      // Note
      w.u8(0x20); // note flags: noteType present
      w.u8(1); // normal note
      w.i8(fret);
      w.u8(0); // GP5 note flags2
      // GP5 beat flags2 (i16)
      w.i16(0);
    }
    // Voice 2 (empty)
    w.i32(0);
  }

  return w.toBuffer();
}

const buf = buildSampleGp5();
fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, buf);

const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf));
if (score.masterBars.length !== 4 || score.tracks.length !== 1) {
  throw new Error('Unexpected parsed GP5 structure');
}
console.log(
  `Generated & verified ${OUT_PATH} (${buf.length} bytes): "${score.title}" | ${score.tracks[0].name} | ${score.masterBars.length} bars | ${score.tempo} BPM`,
);

```


---
## FILE: `apps/api/src/adapters/gametabs.ts`
```
import * as cheerio from 'cheerio';
import {
  filterFuzzyGameMatches,
  getConsoleDefinition,
  normalizeConsole,
  normalizeDifficulty,
  normalizeQualityRating,
  type GameSummary,
  type TabFormat,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';

const BASE_URL = 'https://gametabs.net';
const SOURCE_NAME = 'gametabs.net';

function formatTuningLabel(raw: string | undefined): string {
  if (!raw) return 'Standard (E A D G B E)';
  const cleaned = raw.replace(/\s+/g, '').toUpperCase();
  if (cleaned === 'EADGBE' || cleaned === 'STANDARD') {
    return 'Standard (E A D G B E)';
  }
  if (/^[A-G#b]{6}$/i.test(cleaned)) {
    return cleaned.split('').join(' ');
  }
  return raw.trim();
}

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function extractSlugFromTabUrl(url: string): string | null {
  try {
    const parsed = new URL(url, BASE_URL);
    const match = parsed.pathname.match(/^\/tabs\/([^/]+\/[^/]+)\/?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function inferFormatFromText(text: string): TabFormat {
  const lower = text.toLowerCase();
  if (lower.includes('.gpx')) return 'gpx';
  if (lower.includes('.gp5')) return 'gp5';
  if (lower.includes('.gp4')) return 'gp4';
  if (lower.includes('.gp3')) return 'gp3';
  return 'ascii';
}

/**
 * Pure HTML parser for gametabs.net search/recent-tabs listing pages.
 * Exported for deterministic unit testing with saved HTML fixtures.
 */
export function parseGameTabsSearchHtml(html: string): TabSummary[] {
  const $ = cheerio.load(html);
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  $('.results-list .results-list-item').each((_, el) => {
    const item = $(el);
    const anchor =
      item.is('a[href*="/tabs/"]')
        ? item
        : item.find('a[href*="/tabs/"]').first().length > 0
          ? item.find('a[href*="/tabs/"]').first()
          : item.closest('a[href*="/tabs/"]');
    const href = anchor.attr('href');
    if (!href) return;

    const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href.startsWith('/') ? '' : '/'}${href}`;
    const slugPath = extractSlugFromTabUrl(fullUrl);
    if (!slugPath) return;

    const id = `gametabs:${slugPath}`;
    if (seen.has(id)) return;
    seen.add(id);

    const leftSpans = item.find('.split-row-left > span');
    const primaryLine = leftSpans.eq(0).text().trim() || anchor.text().trim();

    let songTitle = primaryLine;
    let game = '';
    const dashSplit = primaryLine.match(/^(.+?)\s+-\s+(.+)$/);
    if (dashSplit) {
      songTitle = dashSplit[1].trim();
      game = dashSplit[2].trim();
    } else {
      const [gameSlug, songSlug] = slugPath.split('/');
      game = slugToTitle(gameSlug);
      songTitle = primaryLine || slugToTitle(songSlug);
    }

    // Console appears inside the italic small span
    let rawConsole = '';
    leftSpans.each((idx, span) => {
      if (idx === 0) return;
      const s = $(span);
      const style = s.attr('style') ?? '';
      if (style.includes('font-style: italic') || s.hasClass('console')) {
        rawConsole = s.text().trim();
        return false;
      }
      return undefined;
    });

    // Author appears in "Tabber: @name", profile link, .tab-subtext, or .split-row-right
    let author = item.find('a[href*="/profile/"]').first().text().trim();
    if (!author) {
      const tabberMatch = item.text().match(/Tabber:\s*@?([^\n|·]+)/i);
      if (tabberMatch) author = tabberMatch[1].trim();
    }
    if (!author) {
      const subtext = item.find('.tab-subtext').text().trim();
      const byMatch = subtext.match(/by\s+([^·|\n]+)/i);
      if (byMatch) author = byMatch[1].trim();
    }
    if (!author) {
      const rightText = item.find('.split-row-right').text().trim();
      const byMatch = rightText.match(/by\s+([^·|\n]+)/i);
      if (byMatch) author = byMatch[1].trim();
    }

    // Extract difficulty & quality ratings from ".tab-rating-pips" title attributes
    let difficulty: number | null = null;
    let qualityRating: number | null = null;
    item.find('[title*="rating" i]').each((_, pipEl) => {
      const title = ($(pipEl).attr('title') ?? '').trim();
      const diffMatch = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
      if (diffMatch) {
        difficulty = normalizeDifficulty(Number(diffMatch[1]));
        return;
      }
      const qualMatch = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
      if (qualMatch) {
        qualityRating = normalizeQualityRating(Number(qualMatch[1]));
      }
    });

    results.push({
      id,
      source: SOURCE_NAME,
      sourceUrl: fullUrl,
      game: game || slugToTitle(slugPath.split('/')[0]),
      console: normalizeConsole(rawConsole),
      songTitle: songTitle || slugToTitle(slugPath.split('/')[1]),
      author: author || 'Community',
      tuning: 'Standard (E A D G B E)',
      format: inferFormatFromText(item.text()),
      difficulty,
      qualityRating,
      fileUrl: null,
      hasContent: false,
    });
  });

  return results;
}

/**
 * Pure HTML parser for gametabs.net/games directory pages.
 */
export function parseGameTabsGamesHtml(html: string): GameSummary[] {
  const $ = cheerio.load(html);
  const games: GameSummary[] = [];
  const seen = new Set<string>();

  $('.results-list .results-list-item, a[href*="/tabs?games="], a[href*="/games/"]').each((_, el) => {
    const node = $(el);
    const link = node.is('a') ? node : node.find('a').first();
    const href = link.attr('href') ?? '';
    const text = link.text().trim() || node.find('.split-row-left > span').first().text().trim();
    if (!text || text.length > 100) return;

    let slug = '';
    const gameParam = href.match(/[?&]games=([^&]+)/);
    const pathParam = href.match(/\/games\/([^/?#]+)/);
    if (gameParam) {
      slug = decodeURIComponent(gameParam[1]);
    } else if (pathParam) {
      slug = pathParam[1];
    } else {
      slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    if (!slug || seen.has(slug)) return;
    seen.add(slug);

    const consoleSpan = node.find('span[style*="italic"]').first().text().trim();
    games.push({
      slug,
      name: text,
      console: normalizeConsole(consoleSpan),
      source: SOURCE_NAME,
    });
  });

  return games;
}

function inferFormatFromUrlOrText(urlOrText: string): TabFormat | null {
  const lower = urlOrText.toLowerCase();
  if (/\.gpx(\b|[?#]|$)/.test(lower)) return 'gpx';
  if (/\.gp5(\b|[?#]|$)/.test(lower)) return 'gp5';
  if (/\.gp4(\b|[?#]|$)/.test(lower)) return 'gp4';
  if (/\.gp3(\b|[?#]|$)/.test(lower)) return 'gp3';
  if (/\.gp(\b|[?#]|$)/.test(lower)) return 'gp';
  return null;
}

function findGuitarProDownload($: cheerio.CheerioAPI): {
  fileUrl: string;
  format: TabFormat;
} | null {
  let found: { fileUrl: string; format: TabFormat } | null = null;
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href) return;
    const format = inferFormatFromUrlOrText(href);
    if (format) {
      const fullUrl = href.startsWith('http')
        ? href
        : `${BASE_URL}${href.startsWith('/') ? '' : '/'}${href}`;
      found = { fileUrl: fullUrl, format };
      return false;
    }
    return undefined;
  });
  return found;
}

/**
 * Pure HTML parser for an individual gametabs.net tab page.
 * Strips `<span class="tab-print-break">` wrappers cleanly while preserving
 * exact monospaced whitespace and line breaks inside `<pre id="tab-text-view-text">`.
 * Also handles downloadable Guitar Pro tab pages gracefully when no `<pre>` block exists.
 */
export function parseGameTabsTabHtml(html: string, sourceUrl: string): UnifiedTab | null {
  const $ = cheerio.load(html);
  const pre = $('#tab-text-view-text').length > 0
    ? $('#tab-text-view-text').first()
    : $('pre').first();

  const gpDownload = findGuitarProDownload($);
  let rawContent: string | null = null;

  if (pre.length > 0) {
    // Unwrap print-break spans without collapsing inner whitespace
    pre.find('.tab-print-break').each((_, span) => {
      $(span).replaceWith($(span).text());
    });
    const text = pre.text().replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
    if (text.trim()) {
      rawContent = text;
    }
  }

  // If neither non-empty ASCII tab content nor a downloadable GP file exists, skip cleanly
  if (!rawContent && !gpDownload) {
    return null;
  }

  const slugPath = extractSlugFromTabUrl(sourceUrl) ?? 'unknown/tab';
  const [gameSlug, songSlug] = slugPath.split('/');

  let songTitle = $('#tab-page-tab-name').text().trim();
  const titleTag = $('title').text().trim();
  let game = '';
  let author = '';

  // Typical <title>: "Shadow Approaches Guitar Tab - Fire Emblem: The Blazing Blade (by corntastic) | Gametabs"
  const titleMatch = titleTag.match(
    /^(.+?)(?:\s+Guitar\s+Tab|\s+Bass\s+Tab|\s+Tab)?\s+-\s+(.+?)\s+\(by\s+([^)]+)\)\s*\|\s*Gametabs$/i,
  );
  if (titleMatch) {
    if (!songTitle) songTitle = titleMatch[1].trim();
    game = titleMatch[2].trim();
    author = titleMatch[3].trim();
  }

  if (!author) {
    author = $('a[href*="/profile/"]').first().text().trim() || 'Community';
  }
  if (!game) {
    game = slugToTitle(gameSlug || 'Unknown Game');
  }
  if (!songTitle) {
    songTitle = slugToTitle(songSlug || 'Untitled');
  }

  // Extract platform/console from explicit metadata text or embedded widget JSON
  let rawConsole = '';
  const bodyText = $.root().text();
  const platformMatch = bodyText.match(/Platform:\s*([^\n|]+)/i);
  if (platformMatch) {
    rawConsole = platformMatch[1].trim();
  }
  if (!rawConsole) {
    const attrEl = $('[data-platforms]').first();
    const rawAttr = attrEl.attr('data-platforms');
    if (rawAttr) {
      try {
        const parsed = JSON.parse(rawAttr) as Array<{ name?: string }>;
        if (parsed[0]?.name) rawConsole = parsed[0].name;
      } catch {
        // Ignore malformed attribute JSON
      }
    }
  }

  // Extract tuning from explicit tuning link or widget attribute
  let tuningRaw = $('a[href*="tunings="]').first().text().trim();
  if (!tuningRaw) {
    const tuningWidget = $('.tunings-widget, [data-tunings]').first();
    const rawTunings = tuningWidget.attr('data-tunings');
    if (rawTunings) {
      try {
        const parsed = JSON.parse(rawTunings) as Array<{ value?: string }>;
        if (parsed[0]?.value) tuningRaw = parsed[0].value;
      } catch {
        // Ignore malformed tuning JSON
      }
    }
  }

  // Extract average difficulty & quality ratings from embedded JSON (authoritative)
  // and ONLY fall back to community pip widgets — never to `.how-ratings-work-dialog-example`!
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const decodedHtml = html.replace(/&quot;/g, '"');
  const diffJsonMatch = decodedHtml.match(
    /"average_difficulty_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i,
  );
  const hasAuthoritativeDiff = Boolean(diffJsonMatch);
  if (diffJsonMatch && diffJsonMatch[1] !== 'null') {
    difficulty = normalizeDifficulty(Number(diffJsonMatch[1]));
  }

  const qualJsonMatch = decodedHtml.match(
    /"average_quality_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i,
  );
  const hasAuthoritativeQual = Boolean(qualJsonMatch);
  if (qualJsonMatch && qualJsonMatch[1] !== 'null') {
    qualityRating = normalizeQualityRating(Number(qualJsonMatch[1]));
  }

  if (!hasAuthoritativeDiff || !hasAuthoritativeQual) {
    $('[title*="rating" i]').each((_, pipEl) => {
      const node = $(pipEl);
      // Skip help dialog example widgets (they hardcode fake "4.5 average difficulty rating" previews)
      if (node.closest('.how-ratings-work-dialog-example, .dialog').length > 0) {
        return;
      }
      const title = (node.attr('title') ?? '').trim();
      if (!hasAuthoritativeDiff && difficulty === null) {
        const m = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
        if (m) difficulty = normalizeDifficulty(Number(m[1]));
      }
      if (!hasAuthoritativeQual && qualityRating === null) {
        const m = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
        if (m) qualityRating = normalizeQualityRating(Number(m[1]));
      }
    });
  }

  return {
    id: `gametabs:${slugPath}`,
    source: SOURCE_NAME,
    sourceUrl: sourceUrl.startsWith('http') ? sourceUrl : `${BASE_URL}${sourceUrl}`,
    game,
    console: normalizeConsole(rawConsole),
    songTitle,
    author,
    tuning: formatTuningLabel(tuningRaw),
    format: !rawContent && gpDownload ? gpDownload.format : 'ascii',
    difficulty,
    qualityRating,
    rawContent,
    fileUrl: gpDownload?.fileUrl ?? null,
  };
}

export class GameTabsAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const trimmed = query.trim();
    const desired = options?.limit ?? 30;
    const maxPages = trimmed && desired > 30 ? 2 : 1;
    const combined: TabSummary[] = [];
    const seen = new Set<string>();

    for (let page = 1; page <= maxPages; page++) {
      const url = trimmed
        ? `${BASE_URL}/tabs?search=${encodeURIComponent(trimmed)}${page > 1 ? `&page=${page}` : ''}`
        : `${BASE_URL}/recent-tabs${page > 1 ? `?page=${page}` : ''}`;

      const res = await politeFetch(url, {}, this.limiter);
      const html = await res.text();
      const pageItems = parseGameTabsSearchHtml(html);
      if (pageItems.length === 0) break;

      for (const item of pageItems) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        combined.push(item);
      }
      if (pageItems.length < 30) break;
    }

    return desired > 0 ? combined.slice(0, desired) : combined;
  }

  /**
   * Fetch one paginated page (30 items) of `/recent-tabs` for lightweight
   * metadata-only indexing (never downloads individual tab pages).
   */
  async fetchRecentPage(page = 1): Promise<TabSummary[]> {
    const url =
      page <= 1
        ? `${BASE_URL}/recent-tabs`
        : `${BASE_URL}/recent-tabs?page=${encodeURIComponent(String(page))}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  /**
   * Fuzzy-search gametabs.net's public `/api/games/?search=` directory and
   * filter tightly so typos like "baiten katos" resolve cleanly to "Baten Kaitos".
   */
  async searchGamesFuzzy(query: string, limit = 2): Promise<GameSummary[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) return [];
    const url = `${BASE_URL}/api/games/?search=${encodeURIComponent(trimmed)}`;
    const res = await politeFetch(url, {}, this.limiter);
    const data = (await res.json()) as {
      results?: Array<{
        id: number;
        slug: string;
        name: string;
        platforms?: Array<{ id: number; name: string }>;
      }>;
    };
    const rawGames = (data.results ?? []).filter((g) => g.slug && g.name);
    const matched = filterFuzzyGameMatches(trimmed, rawGames, limit);
    return matched.map((g) => ({
      slug: g.slug,
      name: g.name,
      console: normalizeConsole(g.platforms?.[0]?.name ?? ''),
      source: SOURCE_NAME,
    }));
  }

  /**
   * Fetch all tabs listed on a specific game page (`/tabs/<game-slug>`).
   */
  async fetchTabsByGameSlug(slug: string): Promise<TabSummary[]> {
    const safeSlug = slug.replace(/^\/+|\/+$/g, '');
    const url = `${BASE_URL}/tabs/${encodeURIComponent(safeSlug)}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  /**
   * Fetch tabs filtered by platform ID (`/tabs?platforms=<id>`) so uncached
   * systems like GameCube, PS2, or Dreamcast populate live on demand.
   */
  async searchByPlatform(consoleName: string, page = 1): Promise<TabSummary[]> {
    const def = getConsoleDefinition(consoleName);
    if (!def?.gameTabsPlatformId) return [];
    const url = `${BASE_URL}/tabs?platforms=${def.gameTabsPlatformId}${page > 1 ? `&page=${page}` : ''}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  async listGames(): Promise<GameSummary[]> {
    const res = await politeFetch(`${BASE_URL}/games`, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsGamesHtml(html);
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    let url: string;
    if (idOrUrl.startsWith('http')) {
      url = idOrUrl;
    } else {
      const slugPath = idOrUrl.replace(/^gametabs:/, '');
      url = `${BASE_URL}/tabs/${slugPath}`;
    }

    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsTabHtml(html, url);
  }
}

```


---
## FILE: `apps/api/src/adapters/localFixtures.ts`
```
import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';
import type { SearchOptions, TabSourceAdapter } from './types';

const SOURCE_NAME = 'local-fixtures';

const FIXTURE_TABS: UnifiedTab[] = [
  {
    id: 'local:zelda-oot-gerudo-valley',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley',
    game: 'The Legend of Zelda: Ocarina of Time',
    console: 'N64',
    songTitle: 'Gerudo Valley',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 4.0,
    qualityRating: 4.8,
    fileUrl: null,
    rawContent: [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley (Acoustic Fingerstyle Arrangement)',
      'Composer: Koji Kondo',
      'Tuning: Standard (E A D G B E) | Tempo: 128 BPM',
      '',
      '[Intro — Rasgueado Strum]',
      'Chords: F#m -> D -> E -> C#7',
      '',
      'e|---2-----2-2---|---2-----2-2---|---0-----0-0---|---4-----4-4---|',
      'B|---2-----2-2---|---3-----3-3---|---0-----0-0---|---2-----2-2---|',
      'G|---2-----2-2---|---2-----2-2---|---1-----1-1---|---4-----4-4---|',
      'D|---4-----4-4---|-0-------0-0---|---2-----2-2---|---3-----3-3---|',
      'A|---4-----4-4---|---------------|---2-----2-2---|-4-------4-4---|',
      'E|-2-------2-2---|---------------|-0-------0-0---|---------------|',
      '',
      '[Main Theme — Lead Melody + Bass]',
      'Play brightly near the bridge for flamenco attack.',
      '',
      'e|-----2-2-2-3-5-|--5h7p5-3-2----|--0-2-3-5-3-2--|---2-0---------|',
      'B|---2-----------|------------5--|---------------|-2-----3-2-0---|',
      'G|-2-------------|---------------|---------------|-------------2-|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|---------------|---------------|-4-------------|-2-------------|',
      'E|-2-------------|---------------|---------------|---------------|',
      '',
      '[Bridge — Fast Scale Run (Barless Section to Test Reflow)]',
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
      '',
      '[Outro — Harmonic Cadence]',
      'e|-------<12>----|---2-----------|',
      'B|-------<12>----|---2-----------|',
      'G|-------<12>----|---2-----------|',
      'D|---4-----------|---4-----------|',
      'A|---4-----------|---4-----------|',
      'E|-2-------------|-2-------------|',
    ].join('\n'),
  },
  {
    id: 'local:dkc2-stickerbush-symphony',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/donkey-kong-country-2/stickerbush-symphony',
    game: 'Donkey Kong Country 2',
    console: 'SNES',
    songTitle: 'Stickerbush Symphony',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E) — Capo 2',
    format: 'ascii',
    difficulty: 2.5,
    qualityRating: 4.6,
    fileUrl: null,
    rawContent: [
      'Game: Donkey Kong Country 2: Diddy\'s Kong Quest',
      'Song: Stickerbush Symphony (Bramble Blast)',
      'Composer: David Wise',
      'Capo on 2nd fret | Gentle ambient arpeggio',
      '',
      '[Ambient Intro]',
      'e|-------0-------|-------0-------|-------0-------|-------0-------|',
      'B|-----1---1-----|-----3---3-----|-----0---0-----|-----1---1-----|',
      'G|---2-------2---|---2-------2---|---1-------1---|---0-------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|---------------|-3-------------|',
      'E|---------------|---------------|-0-------------|---------------|',
      '',
      '[Melody Entry]',
      'e|-----0-3-5---3-|---5-7-8---7-5-|---3-1-0-------|-----0---------|',
      'B|---1-------1---|---------------|-1-------3-1---|---1---3-1-----|',
      'G|-2-------------|---------------|---------------|-0---------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|-3-------------|---------------|',
      'E|---------------|---------------|---------------|-3-------------|',
    ].join('\n'),
  },
  {
    id: 'local:castlevania-bloody-tears',
    source: SOURCE_NAME,
    sourceUrl: 'https://www.nesgametabs.com/guitar-tabs/',
    game: 'Castlevania II: Simon\'s Quest',
    console: 'NES',
    songTitle: 'Bloody Tears',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.5,
    qualityRating: 4.4,
    fileUrl: null,
    rawContent: [
      '#----------------------------------PLEASE NOTE---------------------------------#',
      '#Local offline demo tab for VGTab MVP testing.                                 #',
      '#------------------------------------------------------------------------------#',
      '',
      'Game: Castlevania II: Simon\'s Quest',
      'Song: Bloody Tears',
      'Composed by: Kenichi Matsubara',
      'Tempo: 152 BPM | Alternate picking throughout',
      '',
      '[Main Riff]',
      'e|-----------------------------------|-----------------------------------|',
      'B|-----------------------------------|-----------------------------------|',
      'G|---------5-4-----------------------|---------5-4-7-5-4-----------------|',
      'D|-7-7-5-7-----7-5-7---7-7-5-7-3-5-7-|-7-7-5-7-----------7-5-3-5-7-------|',
      'A|-----------------------------------|-----------------------------------|',
      'E|-----------------------------------|-----------------------------------|',
      '',
      '[Chorus Lead]',
      'e|-5--8--7--5----|-3--5--7--8----|-10--8--7--5---|-7h8p7--5----------|',
      'B|---------------|---------------|---------------|-----------8--6--5-|',
      'G|---------------|---------------|---------------|-------------------|',
      'D|---------------|---------------|---------------|-------------------|',
      'A|---------------|---------------|---------------|-------------------|',
      'E|---------------|---------------|---------------|-------------------|',
    ].join('\n'),
  },
  {
    id: 'local:sonic-green-hill-zone',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/sonic-the-hedgehog/green-hill-zone',
    game: 'Sonic the Hedgehog',
    console: 'Genesis',
    songTitle: 'Green Hill Zone',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 2.0,
    qualityRating: 4.2,
    fileUrl: null,
    rawContent: [
      'Game: Sonic the Hedgehog',
      'Song: Green Hill Zone',
      'Composer: Masato Nakamura',
      'Tuning: Standard | Upbeat swing feel',
      '',
      '[A Section — Bouncy Main Theme]',
      'e|-8---5-8-7-8---|-7-5-3-5-------|---8---5-8-7-8-|-10--8--7--5---|',
      'B|---------------|---------6-5---|---------------|---------------|',
      'G|---------------|-------------5-|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|-3-------------|-2-------------|-3-------------|-0-------------|',
      'E|---------------|---------------|---------------|---------------|',
      '',
      '[B Section — Climb]',
      'e|---7-8-10--8---|-7-5-7-8---5---|---7-8-10--12--|-10--8--7--3---|',
      'B|-8-------------|---------------|-8-------------|---------------|',
      'G|---------------|---------------|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|---------------|-0-------------|---------------|-2-------------|',
      'E|-3-------------|---------------|-3-------------|---------------|',
    ].join('\n'),
  },
  {
    id: 'local:zelda-lttp-overworld-gp5',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-a-link-to-the-past',
    game: 'The Legend of Zelda: A Link to the Past',
    console: 'SNES',
    songTitle: 'Hyrule Overworld (GP5 Demo)',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'gp5',
    difficulty: 1.5,
    qualityRating: 4.5,
    rawContent: null,
    fileUrl: '/api/fixtures/sample-vgm.gp5',
  },
];

function toSummary(tab: UnifiedTab): TabSummary {
  const { rawContent, ...rest } = tab;
  return {
    ...rest,
    hasContent: Boolean(rawContent || tab.fileUrl),
  };
}

export class LocalFixturesAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const q = query.trim().toLowerCase();
    let matches = FIXTURE_TABS;

    if (q) {
      matches = matches.filter((tab) =>
        [tab.game, tab.songTitle, tab.console, tab.author, tab.format]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }

    if (options?.console && options.console.toLowerCase() !== 'all') {
      const target = options.console.toLowerCase();
      matches = matches.filter((t) => t.console.toLowerCase() === target);
    }

    if (options?.format && options.format.toLowerCase() !== 'all') {
      const target = options.format.toLowerCase();
      matches = matches.filter((t) =>
        target === 'gp' ? t.format !== 'ascii' : t.format === target,
      );
    }

    if (options?.limit && options.limit > 0) {
      matches = matches.slice(0, options.limit);
    }

    return matches.map(toSummary);
  }

  async listGames(): Promise<GameSummary[]> {
    const byGame = new Map<string, GameSummary>();
    for (const tab of FIXTURE_TABS) {
      const slug = tab.game.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const existing = byGame.get(slug);
      if (existing) {
        existing.tabCount = (existing.tabCount ?? 1) + 1;
      } else {
        byGame.set(slug, {
          slug,
          name: tab.game,
          console: tab.console,
          source: SOURCE_NAME,
          tabCount: 1,
        });
      }
    }
    return Array.from(byGame.values());
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    return (
      FIXTURE_TABS.find((t) => t.id === idOrUrl || t.sourceUrl === idOrUrl) ?? null
    );
  }
}

export function getAllLocalFixtureTabs(): UnifiedTab[] {
  return FIXTURE_TABS;
}

```


---
## FILE: `apps/api/src/adapters/nesgametabs.ts`
```
import * as cheerio from 'cheerio';
import {
  normalizeDifficulty,
  normalizeQualityRating,
  type GameSummary,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';

const BASE_URL = 'https://www.nesgametabs.com/guitar-tabs';
const WP_API_BASE = `${BASE_URL}/wp-json/wp/v2`;
const SOURCE_NAME = 'nesgametabs.com';

interface WpRenderedField {
  rendered: string;
}

interface WpPost {
  id: number;
  slug: string;
  link: string;
  title: WpRenderedField;
  content: WpRenderedField;
  categories?: number[];
}

interface WpCategory {
  id: number;
  name: string;
  slug: string;
  count: number;
}

function decodeHtmlEntities(input: string): string {
  return cheerio.load(`<span>${input}</span>`).text();
}

function splitPostTitle(rawTitle: string): {
  game: string;
  songTitle: string;
  author: string;
} {
  const decoded = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
  // Typical format: "Super Mario Bros 3 – Overworld – By Lonlonjp"
  const parts = decoded.split(/\s*[–—-]\s*/).map((p) => p.trim()).filter(Boolean);

  let game = 'NES Classic';
  let songTitle = decoded;
  let author = 'Community';

  if (parts.length >= 3) {
    game = parts[0];
    const last = parts[parts.length - 1];
    if (/^by\s+/i.test(last)) {
      author = last.replace(/^by\s+/i, '').trim();
      songTitle = parts.slice(1, -1).join(' - ');
    } else {
      songTitle = parts.slice(1).join(' - ');
    }
  } else if (parts.length === 2) {
    game = parts[0];
    if (/^by\s+/i.test(parts[1])) {
      author = parts[1].replace(/^by\s+/i, '').trim();
      songTitle = parts[0];
    } else {
      songTitle = parts[1];
    }
  }

  return { game, songTitle, author };
}

/**
 * Pure parser for the OLGA-style header and ASCII body found inside
 * nesgametabs.com `<pre>` blocks.
 */
export function parseNesTabPreBlock(
  preText: string,
  fallback: { game: string; songTitle: string; author: string },
): {
  game: string;
  songTitle: string;
  author: string;
  tuning: string;
  difficulty: number | null;
  qualityRating: number | null;
  rawContent: string;
} {
  const normalized = preText
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ');

  // Remove classic "#---PLEASE NOTE---#" disclaimer header block if present
  const lines = normalized.split('\n');
  let startIndex = 0;
  while (startIndex < lines.length) {
    const trimmed = lines[startIndex].trim();
    if (trimmed === '' || (trimmed.startsWith('#') && trimmed.endsWith('#'))) {
      startIndex += 1;
      continue;
    }
    break;
  }

  const bodyLines = lines.slice(startIndex);
  const rawContent = bodyLines.join('\n').replace(/^\n+|\n+$/g, '');

  let game = fallback.game;
  let songTitle = fallback.songTitle;
  let author = fallback.author;
  let tuning = 'Standard (E A D G B E)';
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const headerScan = bodyLines.slice(0, 24);
  for (const line of headerScan) {
    const gameMatch = line.match(/^\s*Game:\s*(.+)$/i);
    if (gameMatch && gameMatch[1].trim()) {
      game = gameMatch[1].trim();
      continue;
    }
    const songMatch = line.match(/^\s*(?:Song|Title|Track):\s*(.+)$/i);
    if (songMatch && songMatch[1].trim()) {
      songTitle = songMatch[1].trim();
      continue;
    }
    const tabbedMatch = line.match(/^\s*(?:Tabbed\s+by|Arranged\s+by|Author):\s*(.+)$/i);
    if (tabbedMatch && tabbedMatch[1].trim() && author === 'Community') {
      author = tabbedMatch[1].trim();
      continue;
    }
    const difficultyMatch = line.match(/^\s*Difficulty:\s*(.+)$/i);
    if (difficultyMatch && difficultyMatch[1].trim()) {
      difficulty = normalizeDifficulty(difficultyMatch[1].trim());
      continue;
    }
    const qualityMatch = line.match(/^\s*(?:Quality|Rating):\s*(.+)$/i);
    if (qualityMatch && qualityMatch[1].trim()) {
      qualityRating = normalizeQualityRating(qualityMatch[1].trim());
      continue;
    }
    const tuningMatch = line.match(/^\s*(?:Tuning|Capo[^:\n]*):\s*(.+)$/i);
    if (tuningMatch && tuningMatch[1].trim()) {
      tuning = `${tuningMatch[1].trim()}`;
      continue;
    }
    if (/^\s*Capo\s+on\s+/i.test(line)) {
      tuning = `Standard (E A D G B E) — ${line.trim()}`;
    }
  }

  return { game, songTitle, author, tuning, difficulty, qualityRating, rawContent };
}

/**
 * Pure HTML parser for a nesgametabs.com WordPress post (either standalone page
 * HTML or the `content.rendered` HTML snippet returned by WP REST API).
 */
export function parseNesPostHtml(
  html: string,
  meta: {
    id: string | number;
    title: string;
    link: string;
    gameCategory?: string;
  },
): UnifiedTab | null {
  const $ = cheerio.load(html);
  const pre = $('pre').first();
  const titleParsed = splitPostTitle(meta.title);

  const preText = pre.length > 0 ? pre.text() : '';
  if (!preText.trim()) return null;

  const parsed = parseNesTabPreBlock(preText, {
    game: meta.gameCategory || titleParsed.game,
    songTitle: titleParsed.songTitle,
    author: titleParsed.author,
  });

  // Prefer clean post title author if header didn't specify one better
  const finalAuthor =
    titleParsed.author !== 'Community' ? titleParsed.author : parsed.author;

  return {
    id: `nesgametabs:${meta.id}`,
    source: SOURCE_NAME,
    sourceUrl: meta.link,
    game: parsed.game,
    console: 'NES',
    songTitle: parsed.songTitle,
    author: finalAuthor,
    tuning: parsed.tuning,
    format: 'ascii',
    difficulty: parsed.difficulty,
    qualityRating: parsed.qualityRating,
    rawContent: parsed.rawContent,
    fileUrl: null,
  };
}

/**
 * Pure HTML parser for nesgametabs.com archive listing HTML (fallback mode).
 */
export function parseNesArchiveHtml(html: string): TabSummary[] {
  const $ = cheerio.load(html);
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  const containers = $('article, .post').length > 0 ? $('article, .post') : $('.entry-header');
  containers.each((_, el) => {
    const node = $(el);
    const link = node.find('h1 a, h2 a, h3 a, .entry-title a').first();
    const href = link.attr('href');
    const title = link.text().trim();
    if (!href || !title) return;

    const idMatch =
      node.attr('id')?.match(/post-(\d+)/) ?? href.match(/\/([^/]+)\/?$/);
    const idSlug = idMatch ? idMatch[1] : encodeURIComponent(title);
    const id = `nesgametabs:${idSlug}`;
    if (seen.has(id)) return;
    seen.add(id);

    const parsed = splitPostTitle(title);
    results.push({
      id,
      source: SOURCE_NAME,
      sourceUrl: href,
      game: parsed.game,
      console: 'NES',
      songTitle: parsed.songTitle,
      author: parsed.author,
      tuning: 'Standard (E A D G B E)',
      format: 'ascii',
      difficulty: null,
      qualityRating: null,
      fileUrl: null,
      hasContent: false,
    });
  });

  return results;
}

export class NesGameTabsAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const limit = Math.min(options?.limit ?? 20, 100);
    const params = new URLSearchParams({
      per_page: String(limit),
      _fields: 'id,slug,link,title,categories',
    });
    if (query.trim()) {
      params.set('search', query.trim());
    }

    const res = await politeFetch(`${WP_API_BASE}/posts?${params.toString()}`, {}, this.limiter);
    const posts = (await res.json()) as WpPost[];

    return posts.map((post) => {
      const parsed = splitPostTitle(post.title.rendered);
      return {
        id: `nesgametabs:${post.id}`,
        source: SOURCE_NAME,
        sourceUrl: post.link,
        game: parsed.game,
        console: 'NES',
        songTitle: parsed.songTitle,
        author: parsed.author,
        tuning: 'Standard (E A D G B E)',
        format: 'ascii',
        difficulty: null,
        qualityRating: null,
        fileUrl: null,
        hasContent: true,
      };
    });
  }

  /**
   * Fetch metadata for the catalog in 1–2 lightweight WP REST calls.
   * When `afterIso` is provided, only requests posts published since the last sync.
   */
  async fetchCatalog(afterIso?: string | null): Promise<TabSummary[]> {
    const all: TabSummary[] = [];
    let page = 1;
    const perPage = afterIso ? 50 : 100;

    while (page <= 5) {
      const params = new URLSearchParams({
        per_page: String(perPage),
        page: String(page),
        orderby: 'date',
        order: 'desc',
        _fields: 'id,slug,link,title,categories',
      });
      if (afterIso) {
        params.set('after', afterIso);
      }

      const res = await politeFetch(`${WP_API_BASE}/posts?${params.toString()}`, {}, this.limiter);
      const totalPages = Number(res.headers.get('X-WP-TotalPages') ?? 1);
      const posts = (await res.json()) as WpPost[];
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const post of posts) {
        const parsed = splitPostTitle(post.title.rendered);
        all.push({
          id: `nesgametabs:${post.id}`,
          source: SOURCE_NAME,
          sourceUrl: post.link,
          game: parsed.game,
          console: 'NES',
          songTitle: parsed.songTitle,
          author: parsed.author,
          tuning: 'Standard (E A D G B E)',
          format: 'ascii',
          difficulty: null,
          qualityRating: null,
          fileUrl: null,
          hasContent: false,
        });
      }

      if (page >= totalPages) break;
      page += 1;
    }

    return all;
  }

  async listGames(): Promise<GameSummary[]> {
    const res = await politeFetch(
      `${WP_API_BASE}/categories?per_page=100&_fields=id,name,slug,count`,
      {},
      this.limiter,
    );
    const categories = (await res.json()) as WpCategory[];

    return categories
      .filter((c) => c.count > 0 && c.slug !== 'uncategorized')
      .map((c) => ({
        slug: c.slug,
        name: decodeHtmlEntities(c.name)
          .toLowerCase()
          .replace(/\b\w/g, (ch) => ch.toUpperCase()),
        console: 'NES',
        source: SOURCE_NAME,
        tabCount: c.count,
      }));
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    if (idOrUrl.startsWith('http')) {
      const res = await politeFetch(idOrUrl, {}, this.limiter);
      const html = await res.text();
      const $ = cheerio.load(html);
      const pageTitle = $('h1.entry-title, h1').first().text().trim() || $('title').text().trim();
      const idSlug = idOrUrl.replace(/\/+$/, '').split('/').pop() ?? 'page';
      return parseNesPostHtml(html, {
        id: idSlug,
        title: pageTitle,
        link: idOrUrl,
      });
    }

    const postId = idOrUrl.replace(/^nesgametabs:/, '');
    if (!/^\d+$/.test(postId)) {
      return null;
    }

    const res = await politeFetch(
      `${WP_API_BASE}/posts/${postId}?_fields=id,slug,link,title,content,categories`,
      {},
      this.limiter,
    );
    const post = (await res.json()) as WpPost;
    return parseNesPostHtml(post.content.rendered, {
      id: post.id,
      title: post.title.rendered,
      link: post.link,
    });
  }
}

```


---
## FILE: `apps/api/src/adapters/types.ts`
```
import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';

export interface SearchOptions {
  console?: string;
  format?: string;
  limit?: number;
}

export interface TabSourceAdapter {
  readonly name: string;
  search(query: string, options?: SearchOptions): Promise<TabSummary[]>;
  listGames(): Promise<GameSummary[]>;
  fetchTab(idOrUrl: string): Promise<UnifiedTab | null>;
}

```


---
## FILE: `apps/api/src/aggregator.ts`
```
import {
  CONSOLE_CATALOG,
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  getDifficultyRangeForTier,
  getSeriesById,
  isGuitarProFormat,
  resolveConsoleAlias,
  sortTabs,
  type ConsoleSummary,
  type DifficultyTier,
  type GameSummary,
  type TabSortOption,
  type TabSummary,
  type TabsSearchResponse,
  type UnifiedTab,
} from '@vgtab/shared';
import { GameTabsAdapter } from './adapters/gametabs';
import type { TabSourceAdapter } from './adapters/types';
import type { TabCacheDB } from './db';

export interface AggregateSearchParams {
  q?: string;
  console?: string;
  format?: string;
  game?: string;
  source?: string;
  series?: string;
  genre?: string;
  difficulty?: DifficultyTier;
  minDifficulty?: number;
  maxDifficulty?: number;
  sort?: TabSortOption;
  limit?: number;
  offset?: number;
  offlineOnly?: boolean;
}

function optionsOrSource(src: string | undefined): boolean {
  return Boolean(src && src.toLowerCase() !== 'all');
}

export class TabAggregator {
  private readonly adapters: TabSourceAdapter[];

  constructor(
    private readonly db: TabCacheDB,
    adapters: TabSourceAdapter[],
  ) {
    this.adapters = adapters;
  }

  getAdapterNames(): string[] {
    return this.adapters.map((a) => a.name);
  }

  private matchesFilters(tab: TabSummary, params: AggregateSearchParams): boolean {
    if (params.console && params.console.toLowerCase() !== 'all') {
      if (tab.console.toLowerCase() !== params.console.toLowerCase()) return false;
    }
    if (params.format && params.format.toLowerCase() !== 'all') {
      const f = params.format.toLowerCase();
      if (f === 'gp' || f === 'guitarpro') {
        if (!isGuitarProFormat(tab.format)) return false;
      } else if (tab.format !== f) {
        return false;
      }
    }
    if (params.game && params.game.trim()) {
      const g = params.game.trim().toLowerCase();
      if (!tab.game.toLowerCase().includes(g)) return false;
    }
    if (optionsOrSource(params.source)) {
      if (tab.source.toLowerCase() !== params.source!.toLowerCase()) return false;
    }

    // Difficulty tier & numeric bounds filter
    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};
    const minD = params.minDifficulty ?? tierRange.min;
    const maxD = params.maxDifficulty ?? tierRange.max;
    if (minD !== undefined || maxD !== undefined) {
      if (tab.difficulty === null || tab.difficulty === undefined) return false;
      if (minD !== undefined && tab.difficulty < minD) return false;
      if (maxD !== undefined && tab.difficulty > maxD) return false;
    }
    return true;
  }

  async search(params: AggregateSearchParams): Promise<TabsSearchResponse> {
    const q = (params.q ?? '').trim();
    const limit = Math.min(Math.max(params.limit ?? 60, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);
    const warnings: string[] = [];
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const effectiveLiveQuery = q || (seriesDef ? seriesDef.searchQuery : '');
    const gameTabsAdapter = this.adapters.find(
      (a): a is GameTabsAdapter => a instanceof GameTabsAdapter,
    );

    // On-demand live fetch when user picks a console with 0 (or < 5) cached tabs
    if (
      !params.offlineOnly &&
      !q &&
      params.console &&
      params.console !== 'All' &&
      gameTabsAdapter
    ) {
      const existing = this.db.queryCatalog({
        console: params.console,
        limit: 5,
        offset: 0,
      });
      if (existing.total < 5) {
        const cacheKey = `platform_v1:${params.console.toLowerCase()}`;
        if (!this.db.getCachedSearch(cacheKey, false)) {
          try {
            const hits = await gameTabsAdapter.searchByPlatform(params.console, 1);
            this.db.setCachedSearch(cacheKey, hits);
            if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
          } catch (err) {
            warnings.push(
              `gametabs.net: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      }
    }

    // When browsing (no search text, no sparse series) or offline, serve immediately from SQLite
    if ((!effectiveLiveQuery || params.offlineOnly) || (params.series && !q)) {
      if (params.series && !q && !params.offlineOnly && gameTabsAdapter) {
        const existingSeries = this.db.queryCatalog({
          series: params.series,
          console: params.console,
          format: params.format,
          difficulty: params.difficulty,
          limit: 10,
          offset: 0,
        });
        if (existingSeries.total < 5 && seriesDef) {
          const cacheKey = `series_v1:${seriesDef.id}`;
          if (!this.db.getCachedSearch(cacheKey, false)) {
            try {
              const hits = await gameTabsAdapter.search(seriesDef.searchQuery, { limit: 60 });
              this.db.setCachedSearch(cacheKey, hits);
              if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
            } catch {
              // Fall back to whatever is cached
            }
          }
        }
      }

      const catalog = this.db.queryCatalog({
        q,
        console: params.console,
        format: params.format,
        game: params.game,
        source: params.source,
        series: params.series,
        genre: params.genre,
        difficulty: params.difficulty,
        minDifficulty: params.minDifficulty,
        maxDifficulty: params.maxDifficulty,
        sort: params.sort,
        limit,
        offset,
        offlineOnly: params.offlineOnly,
      });

      return {
        tabs: catalog.tabs,
        total: catalog.total,
        hasMore: catalog.hasMore,
        warnings,
        sources: params.offlineOnly ? ['local-fixtures'] : this.getAdapterNames(),
      };
    }

    // With a search query: resolve console aliases, live keyword hits, AND
    // fuzzy game directory lookups (e.g. "baiten katos" -> "Baten Kaitos").
    const consoleAlias = resolveConsoleAlias(q);
    if (consoleAlias && gameTabsAdapter) {
      const cacheKey = `platform_v1:${consoleAlias.toLowerCase()}`;
      if (!this.db.getCachedSearch(cacheKey, false)) {
        try {
          const hits = await gameTabsAdapter.searchByPlatform(consoleAlias, 1);
          this.db.setCachedSearch(cacheKey, hits);
          if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
        } catch {
          // Non-fatal
        }
      }
    }

    const liveAdapters = this.adapters.filter((adapter) => {
      if (adapter.name === 'local-fixtures') return false;
      if (optionsOrSource(params.source)) {
        return adapter.name.toLowerCase() === params.source!.toLowerCase();
      }
      if (
        adapter.name === 'nesgametabs.com' &&
        params.console &&
        params.console.toLowerCase() !== 'all' &&
        params.console.toLowerCase() !== 'nes'
      ) {
        return false;
      }
      return true;
    });

    const results = await Promise.allSettled([
      ...liveAdapters.map(async (adapter) => {
        const cacheKey = `search_v3:${adapter.name}:${q.toLowerCase()}`;
        const fresh = this.db.getCachedSearch(cacheKey, false);
        if (fresh) {
          return { source: adapter.name, hits: fresh.tabs };
        }
        const hits = await adapter.search(q, { limit: 60 });
        this.db.setCachedSearch(cacheKey, hits);
        if (hits.length > 0) {
          this.db.upsertCatalogMetadata(hits);
        }
        return { source: adapter.name, hits };
      }),
      ...(gameTabsAdapter
        ? [
            (async () => {
              const cacheKey = `fuzzy_games_v1:${q.toLowerCase()}`;
              const fresh = this.db.getCachedSearch(cacheKey, false);
              if (fresh) return { source: 'gametabs-fuzzy', hits: fresh.tabs };
              const games = await gameTabsAdapter.searchGamesFuzzy(q, 2);
              const collected: TabSummary[] = [];
              for (const g of games) {
                const gameTabs = await gameTabsAdapter.fetchTabsByGameSlug(g.slug);
                collected.push(...gameTabs);
              }
              this.db.setCachedSearch(cacheKey, collected);
              if (collected.length > 0) {
                this.db.upsertCatalogMetadata(collected);
              }
              return { source: 'gametabs-fuzzy', hits: collected };
            })(),
          ]
        : []),
    ]);

    const sourcesUsed = ['sqlite-index'];
    for (let i = 0; i < results.length; i++) {
      const outcome = results[i];
      if (outcome.status === 'fulfilled') {
        sourcesUsed.push(outcome.value.source);
      } else {
        const msg =
          outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason);
        const name = liveAdapters[i]?.name ?? 'gametabs.net';
        warnings.push(`${name}: ${msg}`);
      }
    }

    // Re-query SQLite so newly discovered live matches are unified, filtered,
    // deduplicated, and sorted consistently with everything already cached!
    const catalog = this.db.queryCatalog({
      q,
      console: params.console,
      format: params.format,
      game: params.game,
      source: params.source,
      series: params.series,
      genre: params.genre,
      difficulty: params.difficulty,
      minDifficulty: params.minDifficulty,
      maxDifficulty: params.maxDifficulty,
      sort: params.sort,
      limit,
      offset,
      offlineOnly: false,
    });

    return {
      tabs: catalog.tabs,
      total: catalog.total,
      hasMore: catalog.hasMore,
      warnings,
      sources: sourcesUsed,
    };
  }

  async getTab(id: string): Promise<{ tab: UnifiedTab | null; warning?: string }> {
    const attachEstimate = (tab: UnifiedTab): UnifiedTab => {
      if (
        tab.format === 'ascii' &&
        tab.rawContent &&
        (tab.difficulty === null ||
          (tab.difficultyEstimated &&
            (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION))
      ) {
        const est = estimateAsciiDifficulty(tab.rawContent);
        if (est !== null) {
          return {
            ...tab,
            difficulty: est,
            difficultyEstimated: true,
            estimatorVersion: DIFFICULTY_ESTIMATOR_VERSION,
          };
        }
      }
      return tab;
    };

    // 1. Always check local-fixtures directly
    const localAdapter = this.adapters.find((a) => a.name === 'local-fixtures');
    if (id.startsWith('local:') && localAdapter) {
      const tab = await localAdapter.fetchTab(id);
      if (tab) {
        const enriched = attachEstimate(tab);
        this.db.upsertTab(enriched);
        return { tab: enriched };
      }
      return { tab: null };
    }

    // 2. Check fresh SQLite cache with actual content
    const cached = this.db.getTab(id, false);
    if (cached && (cached.tab.rawContent || cached.tab.fileUrl)) {
      const enriched = attachEstimate(cached.tab);
      if (enriched !== cached.tab) {
        this.db.upsertTab(enriched);
      }
      return { tab: enriched };
    }

    // 3. Pick adapter based on id prefix
    const targetAdapter = this.adapters.find((adapter) => {
      if (id.startsWith('gametabs:')) return adapter.name === 'gametabs.net';
      if (id.startsWith('nesgametabs:')) return adapter.name === 'nesgametabs.com';
      return false;
    });

    if (!targetAdapter) {
      return { tab: cached?.tab ?? null };
    }

    try {
      const fetched = await targetAdapter.fetchTab(id);
      if (fetched) {
        const enriched = attachEstimate(fetched);
        this.db.upsertTab(enriched);
        return { tab: enriched };
      }
      return { tab: null };
    } catch (err) {
      const stale = this.db.getTab(id, true);
      const msg = err instanceof Error ? err.message : String(err);
      if (stale && (stale.tab.rawContent || stale.tab.fileUrl)) {
        return {
          tab: attachEstimate(stale.tab),
          warning: `${targetAdapter.name} unavailable (${msg}); showing cached copy.`,
        };
      }
      return {
        tab: null,
        warning: `${targetAdapter.name} error: ${msg}`,
      };
    }
  }

  async listGames(filterConsole?: string, query?: string): Promise<{
    games: GameSummary[];
    warnings: string[];
  }> {
    const warnings: string[] = [];
    const seen = new Map<string, GameSummary>();

    const outcomes = await Promise.allSettled(
      this.adapters.map(async (adapter) => {
        if (adapter.name === 'local-fixtures') {
          return adapter.listGames();
        }
        const cached = this.db.getCachedGames(adapter.name, false);
        if (cached) return cached.games;
        try {
          const games = await adapter.listGames();
          this.db.setCachedGames(adapter.name, games);
          return games;
        } catch (err) {
          const stale = this.db.getCachedGames(adapter.name, true);
          if (stale) {
            warnings.push(`${adapter.name} games list unavailable; serving cached index.`);
            return stale.games;
          }
          throw err;
        }
      }),
    );

    for (let i = 0; i < outcomes.length; i++) {
      const out = outcomes[i];
      if (out.status === 'fulfilled') {
        for (const g of out.value) {
          const key = g.name.toLowerCase();
          if (!seen.has(key)) seen.set(key, g);
        }
      } else {
        const msg = out.reason instanceof Error ? out.reason.message : String(out.reason);
        warnings.push(`${this.adapters[i].name}: ${msg}`);
      }
    }

    let games = Array.from(seen.values());
    if (filterConsole && filterConsole.toLowerCase() !== 'all') {
      games = games.filter(
        (g) => g.console.toLowerCase() === filterConsole.toLowerCase(),
      );
    }
    if (query && query.trim()) {
      const q = query.trim().toLowerCase();
      games = games.filter((g) => g.name.toLowerCase().includes(q));
    }

    games.sort((a, b) => a.name.localeCompare(b.name));
    return { games, warnings };
  }

  async listConsoles(): Promise<ConsoleSummary[]> {
    const dbCounts = new Map<string, number>();
    for (const row of this.db.listDistinctConsoles()) {
      dbCounts.set(row.name.toLowerCase(), row.count);
    }
    const merged: ConsoleSummary[] = [];
    const seen = new Set<string>();
    for (const def of CONSOLE_CATALOG) {
      seen.add(def.name.toLowerCase());
      merged.push({
        name: def.name,
        count: dbCounts.get(def.name.toLowerCase()) ?? 0,
      });
    }
    for (const row of this.db.listDistinctConsoles()) {
      if (!seen.has(row.name.toLowerCase())) {
        merged.push(row);
      }
    }
    return merged;
  }
}

```


---
## FILE: `apps/api/src/app.ts`
```
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import fs from 'node:fs';
import path from 'node:path';
import { GameTabsAdapter } from './adapters/gametabs';
import { getAllLocalFixtureTabs, LocalFixturesAdapter } from './adapters/localFixtures';
import { NesGameTabsAdapter } from './adapters/nesgametabs';
import { TabAggregator } from './aggregator';
import { TabCacheDB } from './db';
import { CatalogIndexer } from './indexer';

export interface CreateAppOptions {
  dbPath?: string;
  fixturesDir?: string;
  /** Disable automatic startup background sync (e.g. for tests) */
  autoSync?: boolean;
  /** Pages of gametabs.net /recent-tabs (30 tabs each) to fetch on first run */
  initialGameTabsPages?: number;
}

export function createApp(options: CreateAppOptions = {}) {
  const db = new TabCacheDB(options.dbPath);

  // Seed local fixtures immediately so offline & first-load reads are instant
  for (const tab of getAllLocalFixtureTabs()) {
    db.upsertTab(tab, 60 * 60 * 24 * 365);
  }
  // Compute estimated difficulty locally for any already-cached ASCII tabs missing community votes
  db.backfillEstimatedDifficulties();

  const gameTabsAdapter = new GameTabsAdapter();
  const nesGameTabsAdapter = new NesGameTabsAdapter();

  const aggregator = new TabAggregator(db, [
    new LocalFixturesAdapter(),
    gameTabsAdapter,
    nesGameTabsAdapter,
  ]);

  const indexer = new CatalogIndexer(db, gameTabsAdapter, nesGameTabsAdapter, {
    initialGameTabsPages: options.initialGameTabsPages ?? 20,
  });

  if (options.autoSync !== false) {
    // Non-blocking background sync: first startup indexes catalog politely;
    // subsequent startups only check for tabs added since the last sync!
    void indexer.runSync();
  }

  const fixturesDir =
    options.fixturesDir ?? path.resolve(process.cwd(), 'fixtures');

  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      adapters: aggregator.getAdapterNames(),
      cachedTabs: db.countTabs(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/tabs', async (c) => {
    const q = c.req.query('q') ?? '';
    const consoleFilter = c.req.query('console');
    const format = c.req.query('format');
    const game = c.req.query('game');
    const source = c.req.query('source');
    const series = c.req.query('series');
    const genre = c.req.query('genre');
    const difficulty = c.req.query('difficulty') as
      | 'All'
      | 'Beginner'
      | 'Intermediate'
      | 'Advanced'
      | undefined;
    const rawMin = c.req.query('minDifficulty');
    const rawMax = c.req.query('maxDifficulty');
    const minDifficulty = rawMin !== undefined ? Number(rawMin) : undefined;
    const maxDifficulty = rawMax !== undefined ? Number(rawMax) : undefined;
    const rawSort = c.req.query('sort');
    const sort =
      rawSort === 'difficulty_asc' ||
      rawSort === 'difficulty_desc' ||
      rawSort === 'quality_desc'
        ? rawSort
        : 'default';
    const limit = Number(c.req.query('limit') ?? 50);
    const offset = Number(c.req.query('offset') ?? 0);
    const offlineOnly = c.req.query('offline') === 'true';

    const result = await aggregator.search({
      q,
      console: consoleFilter,
      format,
      game,
      source,
      series,
      genre,
      difficulty,
      minDifficulty: Number.isFinite(minDifficulty) ? minDifficulty : undefined,
      maxDifficulty: Number.isFinite(maxDifficulty) ? maxDifficulty : undefined,
      sort,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
      offlineOnly,
    });

    return c.json(result);
  });

  app.get('/api/tabs/:id', async (c) => {
    const rawId = decodeURIComponent(c.req.param('id'));
    const { tab, warning } = await aggregator.getTab(rawId);

    if (!tab) {
      return c.json(
        { error: 'Tab not found', id: rawId, warning: warning ?? null },
        404,
      );
    }

    return c.json({ tab, warning: warning ?? null });
  });

  app.get('/api/games', async (c) => {
    const filterConsole = c.req.query('console');
    const q = c.req.query('q');
    const result = await aggregator.listGames(filterConsole, q);
    return c.json(result);
  });

  app.get('/api/consoles', async (c) => {
    const consoles = await aggregator.listConsoles();
    return c.json({ consoles });
  });

  app.get('/api/sync/status', (c) => {
    return c.json(indexer.getStatus());
  });

  app.post('/api/sync', async (c) => {
    let expandGameTabsPages = 0;
    try {
      const body = (await c.req.json()) as { expandPages?: number };
      if (typeof body?.expandPages === 'number' && body.expandPages > 0) {
        expandGameTabsPages = Math.min(Math.floor(body.expandPages), 20);
      }
    } catch {
      // No JSON body is fine for standard incremental sync check
    }
    void indexer.runSync({ expandGameTabsPages });
    return c.json(indexer.getStatus(), 202);
  });

  app.get('/api/fixtures/:filename', (c) => {
    const requested = c.req.param('filename');
    // Guard against path traversal: only allow single safe filenames
    if (!/^[a-zA-Z0-9._-]+$/.test(requested)) {
      return c.json({ error: 'Invalid fixture filename' }, 400);
    }
    const target = path.resolve(fixturesDir, requested);
    if (!target.startsWith(path.resolve(fixturesDir) + path.sep)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    if (!fs.existsSync(target)) {
      return c.json({ error: 'Fixture not found' }, 404);
    }
    const data = fs.readFileSync(target);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': requested.endsWith('.txt')
          ? 'text/plain; charset=utf-8'
          : 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  });

  return { app, db, aggregator, indexer };
}

```


---
## FILE: `apps/api/src/db.ts`
```
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  getDifficultyRangeForTier,
  getGenreById,
  getSeriesById,
  isGuitarProFormat,
  matchesGenre,
  matchesSeries,
  scoreSearchMatch,
  type DifficultyTier,
  type GameSummary,
  type TabSortOption,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';

const TAB_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const SEARCH_TTL_SECONDS = 60 * 30; // 30 minutes
const GAMES_TTL_SECONDS = 60 * 60 * 6; // 6 hours

interface TabRow {
  id: string;
  source: string;
  source_url: string;
  game: string;
  console: string;
  song_title: string;
  author: string;
  tuning: string;
  format: UnifiedTab['format'];
  difficulty: number | null;
  difficulty_estimated: number;
  estimator_version: number;
  quality_rating: number | null;
  raw_content: string | null;
  file_url: string | null;
  fetched_at: number;
  expires_at: number;
}

export class TabCacheDB {
  private readonly db: Database.Database;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath ?? path.resolve(process.cwd(), 'data', 'vgtab.sqlite');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new Database(resolvedPath);
    this.db.pragma('journal_mode = WAL');
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tabs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        source_url TEXT NOT NULL,
        game TEXT NOT NULL,
        console TEXT NOT NULL,
        song_title TEXT NOT NULL,
        author TEXT NOT NULL,
        tuning TEXT NOT NULL,
        format TEXT NOT NULL,
        difficulty REAL,
        difficulty_estimated INTEGER NOT NULL DEFAULT 0,
        quality_rating REAL,
        raw_content TEXT,
        file_url TEXT,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tabs_console ON tabs(console);
      CREATE INDEX IF NOT EXISTS idx_tabs_format ON tabs(format);
      CREATE INDEX IF NOT EXISTS idx_tabs_source ON tabs(source);

      CREATE TABLE IF NOT EXISTS search_cache (
        cache_key TEXT PRIMARY KEY,
        results_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS games_cache (
        source TEXT PRIMARY KEY,
        games_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_state (
        source TEXT PRIMARY KEY,
        initial_complete INTEGER NOT NULL DEFAULT 0,
        last_synced_at TEXT,
        pages_indexed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `);

    // Safe forward migration for existing SQLite files created before ratings
    const cols = this.db
      .prepare('PRAGMA table_info(tabs)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('difficulty')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN difficulty REAL');
    }
    if (!colNames.has('difficulty_estimated')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN difficulty_estimated INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('estimator_version')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN estimator_version INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('quality_rating')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN quality_rating REAL');
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_difficulty ON tabs(difficulty)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_quality ON tabs(quality_rating)');
  }

  private rowToTab(row: TabRow): UnifiedTab {
    return {
      id: row.id,
      source: row.source,
      sourceUrl: row.source_url,
      game: row.game,
      console: row.console,
      songTitle: row.song_title,
      author: row.author,
      tuning: row.tuning,
      format: row.format,
      difficulty: row.difficulty ?? null,
      difficultyEstimated: Boolean(row.difficulty_estimated),
      estimatorVersion: row.estimator_version ?? 0,
      qualityRating: row.quality_rating ?? null,
      rawContent: row.raw_content,
      fileUrl: row.file_url,
    };
  }

  upsertTab(tab: UnifiedTab, ttlSeconds = TAB_TTL_SECONDS): void {
    const now = Math.floor(Date.now() / 1000);
    const stmt = this.db.prepare(`
      INSERT INTO tabs (
        id, source, source_url, game, console, song_title, author, tuning,
        format, difficulty, difficulty_estimated, estimator_version, quality_rating, raw_content, file_url, fetched_at, expires_at
      ) VALUES (
        @id, @source, @source_url, @game, @console, @song_title, @author, @tuning,
        @format, @difficulty, @difficulty_estimated, @estimator_version, @quality_rating, @raw_content, @file_url, @fetched_at, @expires_at
      )
      ON CONFLICT(id) DO UPDATE SET
        source = excluded.source,
        source_url = excluded.source_url,
        game = excluded.game,
        console = excluded.console,
        song_title = excluded.song_title,
        author = excluded.author,
        tuning = CASE WHEN excluded.tuning != '' THEN excluded.tuning ELSE tabs.tuning END,
        format = excluded.format,
        difficulty = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN excluded.difficulty
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN tabs.difficulty
          ELSE COALESCE(excluded.difficulty, tabs.difficulty)
        END,
        difficulty_estimated = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN 0
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN 0
          WHEN excluded.difficulty IS NOT NULL THEN excluded.difficulty_estimated
          ELSE tabs.difficulty_estimated
        END,
        estimator_version = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN 0
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN 0
          WHEN excluded.difficulty_estimated = 1 AND excluded.estimator_version >= tabs.estimator_version THEN excluded.estimator_version
          ELSE tabs.estimator_version
        END,
        quality_rating = COALESCE(excluded.quality_rating, tabs.quality_rating),
        raw_content = COALESCE(excluded.raw_content, tabs.raw_content),
        file_url = COALESCE(excluded.file_url, tabs.file_url),
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at
    `);

    stmt.run({
      id: tab.id,
      source: tab.source,
      source_url: tab.sourceUrl,
      game: tab.game,
      console: tab.console,
      song_title: tab.songTitle,
      author: tab.author,
      tuning: tab.tuning,
      format: tab.format,
      difficulty: tab.difficulty ?? null,
      difficulty_estimated: tab.difficultyEstimated ? 1 : 0,
      estimator_version: tab.estimatorVersion ?? 0,
      quality_rating: tab.qualityRating ?? null,
      raw_content: tab.rawContent,
      file_url: tab.fileUrl,
      fetched_at: now,
      expires_at: now + ttlSeconds,
    });
  }

  /**
   * Compute (or refresh stale-version) estimated difficulty locally for any
   * cached ASCII tabs that have no community difficulty rating. Zero network calls.
   */
  backfillEstimatedDifficulties(): number {
    const rows = this.db
      .prepare(
        `SELECT id, raw_content FROM tabs
         WHERE format = 'ascii' AND raw_content IS NOT NULL
           AND (difficulty IS NULL OR (difficulty_estimated = 1 AND estimator_version < ?))`,
      )
      .all(DIFFICULTY_ESTIMATOR_VERSION) as Array<{ id: string; raw_content: string }>;

    if (rows.length === 0) return 0;

    const updateStmt = this.db.prepare(
      `UPDATE tabs
       SET difficulty = ?, difficulty_estimated = 1, estimator_version = ?
       WHERE id = ? AND (difficulty IS NULL OR difficulty_estimated = 1)`,
    );
    let updated = 0;
    const run = this.db.transaction(() => {
      for (const r of rows) {
        const est = estimateAsciiDifficulty(r.raw_content);
        if (est !== null) {
          updateStmt.run(est, DIFFICULTY_ESTIMATOR_VERSION, r.id);
          updated += 1;
        }
      }
    });
    run();
    return updated;
  }

  upsertTabSummaries(summaries: TabSummary[]): void {
    const insertMany = this.db.transaction((items: TabSummary[]) => {
      for (const s of items) {
        this.upsertTab({ ...s, rawContent: null }, SEARCH_TTL_SECONDS);
      }
    });
    insertMany(summaries);
  }

  getTab(id: string, allowStale = false): { tab: UnifiedTab; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT * FROM tabs WHERE id = ?')
      .get(id) as TabRow | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    return { tab: this.rowToTab(row), stale };
  }

  getCachedSearch(
    cacheKey: string,
    allowStale = false,
  ): { tabs: TabSummary[]; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT results_json, expires_at FROM search_cache WHERE cache_key = ?')
      .get(cacheKey) as { results_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    try {
      return { tabs: JSON.parse(row.results_json) as TabSummary[], stale };
    } catch {
      return null;
    }
  }

  setCachedSearch(
    cacheKey: string,
    tabs: TabSummary[],
    ttlSeconds = SEARCH_TTL_SECONDS,
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO search_cache (cache_key, results_json, fetched_at, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          results_json = excluded.results_json,
          fetched_at = excluded.fetched_at,
          expires_at = excluded.expires_at
      `)
      .run(cacheKey, JSON.stringify(tabs), now, now + ttlSeconds);
  }

  getCachedGames(
    source: string,
    allowStale = false,
  ): { games: GameSummary[]; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT games_json, expires_at FROM games_cache WHERE source = ?')
      .get(source) as { games_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    try {
      return { games: JSON.parse(row.games_json) as GameSummary[], stale };
    } catch {
      return null;
    }
  }

  setCachedGames(
    source: string,
    games: GameSummary[],
    ttlSeconds = GAMES_TTL_SECONDS,
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO games_cache (source, games_json, fetched_at, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(source) DO UPDATE SET
          games_json = excluded.games_json,
          fetched_at = excluded.fetched_at,
          expires_at = excluded.expires_at
      `)
      .run(source, JSON.stringify(games), now, now + ttlSeconds);
  }

  countTabs(): number {
    const row = this.db.prepare('SELECT COUNT(*) as count FROM tabs').get() as { count: number };
    return row.count;
  }

  countTabsBySource(source: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as count FROM tabs WHERE source = ?')
      .get(source) as { count: number };
    return row.count;
  }

  hasTab(id: string): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM tabs WHERE id = ? LIMIT 1')
      .get(id);
    return Boolean(row);
  }

  /**
   * Upsert tab metadata rows without expiring existing rows or clobbering cached `raw_content`.
   * Returns how many rows were brand new (not previously in SQLite).
   */
  upsertCatalogMetadata(items: TabSummary[], ttlSeconds = 60 * 60 * 24 * 365): number {
    let newlyInserted = 0;
    const checkStmt = this.db.prepare('SELECT 1 FROM tabs WHERE id = ? LIMIT 1');
    const run = this.db.transaction((list: TabSummary[]) => {
      for (const s of list) {
        const existed = Boolean(checkStmt.get(s.id));
        if (!existed) newlyInserted += 1;
        this.upsertTab({ ...s, rawContent: null }, ttlSeconds);
      }
    });
    run(items);
    return newlyInserted;
  }

  getSyncState(source: string): {
    initialComplete: boolean;
    lastSyncedAt: string | null;
    pagesIndexed: number;
  } {
    const row = this.db
      .prepare(
        'SELECT initial_complete, last_synced_at, pages_indexed FROM sync_state WHERE source = ?',
      )
      .get(source) as
      | {
          initial_complete: number;
          last_synced_at: string | null;
          pages_indexed: number;
        }
      | undefined;

    if (!row) {
      return { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 };
    }
    return {
      initialComplete: row.initial_complete === 1,
      lastSyncedAt: row.last_synced_at,
      pagesIndexed: row.pages_indexed,
    };
  }

  setSyncState(
    source: string,
    state: { initialComplete: boolean; lastSyncedAt: string; pagesIndexed: number },
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO sync_state (source, initial_complete, last_synced_at, pages_indexed, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(source) DO UPDATE SET
          initial_complete = excluded.initial_complete,
          last_synced_at = excluded.last_synced_at,
          pages_indexed = excluded.pages_indexed,
          updated_at = excluded.updated_at
      `)
      .run(
        source,
        state.initialComplete ? 1 : 0,
        state.lastSyncedAt,
        state.pagesIndexed,
        now,
      );
  }

  queryCatalog(params: {
    q?: string;
    console?: string;
    format?: string;
    game?: string;
    source?: string;
    series?: string;
    genre?: string;
    difficulty?: DifficultyTier;
    minDifficulty?: number;
    maxDifficulty?: number;
    sort?: TabSortOption;
    limit?: number;
    offset?: number;
    offlineOnly?: boolean;
  }): { tabs: TabSummary[]; total: number; hasMore: boolean } {
    const where: string[] = [];
    const args: unknown[] = [];

    if (params.offlineOnly) {
      where.push("source = 'local-fixtures'");
    } else if (params.source && params.source.toLowerCase() !== 'all') {
      where.push('LOWER(source) = LOWER(?)');
      args.push(params.source);
    }

    if (params.console && params.console.toLowerCase() !== 'all') {
      where.push('LOWER(console) = LOWER(?)');
      args.push(params.console);
    }

    if (params.format && params.format.toLowerCase() !== 'all') {
      const f = params.format.toLowerCase();
      if (f === 'gp' || f === 'guitarpro') {
        where.push("format != 'ascii'");
      } else {
        where.push('LOWER(format) = ?');
        args.push(f);
      }
    }

    if (params.game && params.game.trim()) {
      where.push('LOWER(game) LIKE ?');
      args.push(`%${params.game.trim().toLowerCase()}%`);
    }

    const hasQuery = Boolean(params.q && params.q.trim());
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const genreDef = params.genre ? getGenreById(params.genre) : undefined;
    const needsTsFilter = hasQuery || Boolean(seriesDef) || Boolean(genreDef);

    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};
    const minD = params.minDifficulty ?? tierRange.min;
    const maxD = params.maxDifficulty ?? tierRange.max;
    if (minD !== undefined) {
      where.push('difficulty IS NOT NULL AND difficulty >= ?');
      args.push(minD);
    }
    if (maxD !== undefined) {
      where.push('difficulty IS NOT NULL AND difficulty <= ?');
      args.push(maxD);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    let orderSql =
      "CASE WHEN source = 'local-fixtures' THEN 0 ELSE 1 END ASC, fetched_at DESC, id ASC";
    if (params.sort === 'difficulty_asc') {
      orderSql = 'CASE WHEN difficulty IS NULL THEN 1 ELSE 0 END ASC, difficulty ASC, quality_rating DESC';
    } else if (params.sort === 'difficulty_desc') {
      orderSql = 'CASE WHEN difficulty IS NULL THEN 1 ELSE 0 END ASC, difficulty DESC, quality_rating DESC';
    } else if (params.sort === 'quality_desc') {
      orderSql = 'CASE WHEN quality_rating IS NULL THEN 1 ELSE 0 END ASC, quality_rating DESC, difficulty ASC';
    }

    const limit = Math.min(Math.max(params.limit ?? 60, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);

    const mapRow = (row: TabRow): TabSummary => ({
      id: row.id,
      source: row.source,
      sourceUrl: row.source_url,
      game: row.game,
      console: row.console,
      songTitle: row.song_title,
      author: row.author,
      tuning: row.tuning,
      format: row.format,
      difficulty: row.difficulty ?? null,
      difficultyEstimated: Boolean(row.difficulty_estimated),
      estimatorVersion: row.estimator_version ?? 0,
      qualityRating: row.quality_rating ?? null,
      fileUrl: row.file_url,
      hasContent: Boolean(row.raw_content || (isGuitarProFormat(row.format) && row.file_url)),
    });

    if (!needsTsFilter) {
      const countRow = this.db
        .prepare(`SELECT COUNT(*) as count FROM tabs ${whereSql}`)
        .get(...args) as { count: number };
      const total = countRow.count;

      const rows = this.db
        .prepare(
          `SELECT id, source, source_url, game, console, song_title, author, tuning, format, difficulty, difficulty_estimated, estimator_version, quality_rating, file_url, raw_content
           FROM tabs ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
        )
        .all(...args, limit, offset) as TabRow[];

      const tabs = rows.map(mapRow);
      return { tabs, total, hasMore: offset + tabs.length < total };
    }

    // Lenient / fuzzy search & series/genre filters in pure TS
    const candidates = this.db
      .prepare(
        `SELECT id, source, source_url, game, console, song_title, author, tuning, format, difficulty, difficulty_estimated, estimator_version, quality_rating, file_url, raw_content
         FROM tabs ${whereSql} ORDER BY ${orderSql}`,
      )
      .all(...args) as TabRow[];

    const query = (params.q ?? '').trim();
    const scored: Array<{ tab: TabSummary; score: number }> = [];
    for (const row of candidates) {
      const tab = mapRow(row);
      if (seriesDef && !matchesSeries(tab, seriesDef)) continue;
      if (genreDef && !matchesGenre(tab, genreDef)) continue;
      if (hasQuery) {
        const score = scoreSearchMatch(query, tab);
        if (score <= 0) continue;
        scored.push({ tab, score });
      } else {
        scored.push({ tab, score: 1 });
      }
    }

    if (hasQuery && (!params.sort || params.sort === 'default')) {
      scored.sort((a, b) => b.score - a.score);
    }

    const total = scored.length;
    const paged = scored.slice(offset, offset + limit).map((entry) => entry.tab);
    return { tabs: paged, total, hasMore: offset + paged.length < total };
  }

  listDistinctConsoles(): Array<{ name: string; count: number }> {
    return this.db
      .prepare(
        'SELECT console as name, COUNT(*) as count FROM tabs GROUP BY console ORDER BY count DESC, console ASC',
      )
      .all() as Array<{ name: string; count: number }>;
  }

  close(): void {
    this.db.close();
  }
}

```


---
## FILE: `apps/api/src/index.ts`
```
import { serve } from '@hono/node-server';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '0.0.0.0';
const { app } = createApp();

console.log(`VGTab API listening on http://${hostname}:${port}`);
serve({
  fetch: app.fetch,
  port,
  hostname,
});

```


---
## FILE: `apps/api/src/indexer.ts`
```
import type { SyncStatusResponse, TabSummary } from '@vgtab/shared';
import type { TabCacheDB } from './db';

export interface IndexableGameTabs {
  readonly name: string;
  fetchRecentPage(page: number): Promise<TabSummary[]>;
}

export interface IndexableNesGameTabs {
  readonly name: string;
  fetchCatalog(afterIso?: string | null): Promise<TabSummary[]>;
}

export interface CatalogIndexerOptions {
  /** Number of /recent-tabs pages (30 tabs each) fetched during initial bootstrap */
  initialGameTabsPages?: number;
  /** Safety ceiling on pages walked during incremental check */
  maxIncrementalPages?: number;
}

/**
 * Lightweight, polite background metadata indexer.
 *
 * - On **first startup** (`initialComplete === false`):
 *   - Indexes all 95 `nesgametabs.com` tabs in 1 WP REST call (`per_page=100`).
 *   - Indexes up to `initialGameTabsPages` (default 20 ≈ 600 tabs) of `gametabs.net`
 *     `/recent-tabs?page=1..N` at ≤ 1 req/sec (rate-limited by the adapter).
 * - On **subsequent startups** (`initialComplete === true`):
 *   - Requests ONLY posts added after `lastSyncedAt` from `nesgametabs.com`.
 *   - Walks `gametabs.net` `/recent-tabs` from page 1 and **stops immediately**
 *     on the first page containing zero brand-new tab IDs (usually 1 request!).
 *
 * Individual full tab contents (`rawContent`) are never downloaded during indexing;
 * they are fetched lazily when the user taps into a song.
 */
export class CatalogIndexer {
  private readonly initialGameTabsPages: number;
  private readonly maxIncrementalPages: number;

  private state: SyncStatusResponse['state'] = 'idle';
  private mode: SyncStatusResponse['mode'] = null;
  private currentSource: string | null = null;
  private message: string | null = null;
  private gametabsPagesDone = 0;
  private gametabsPagesTarget = 0;
  private activePromise: Promise<SyncStatusResponse> | null = null;

  constructor(
    private readonly db: TabCacheDB,
    private readonly gameTabs: IndexableGameTabs,
    private readonly nesGameTabs: IndexableNesGameTabs,
    options: CatalogIndexerOptions = {},
  ) {
    this.initialGameTabsPages = options.initialGameTabsPages ?? 20;
    this.maxIncrementalPages = options.maxIncrementalPages ?? 5;
  }

  getStatus(): SyncStatusResponse {
    const gtState = this.db.getSyncState(this.gameTabs.name);
    const nesState = this.db.getSyncState(this.nesGameTabs.name);

    return {
      state: this.state,
      mode: this.mode,
      totalIndexed: this.db.countTabs(),
      currentSource: this.currentSource,
      message: this.message,
      sources: [
        {
          source: this.gameTabs.name,
          count: this.db.countTabsBySource(this.gameTabs.name),
          lastSyncedAt: gtState.lastSyncedAt,
          pagesDone:
            this.state === 'syncing' && this.currentSource === this.gameTabs.name
              ? this.gametabsPagesDone
              : gtState.pagesIndexed,
          pagesTarget:
            this.state === 'syncing' && this.currentSource === this.gameTabs.name
              ? this.gametabsPagesTarget
              : gtState.pagesIndexed || this.initialGameTabsPages,
        },
        {
          source: this.nesGameTabs.name,
          count: this.db.countTabsBySource(this.nesGameTabs.name),
          lastSyncedAt: nesState.lastSyncedAt,
          pagesDone: nesState.pagesIndexed,
          pagesTarget: 1,
        },
      ],
    };
  }

  /**
   * Kick off an initial or incremental sync in the background.
   * Safe to call repeatedly — concurrent calls coalesce onto the active promise.
   */
  runSync(options: { expandGameTabsPages?: number } = {}): Promise<SyncStatusResponse> {
    if (this.activePromise) {
      return this.activePromise;
    }

    this.activePromise = this.executeSync(options).finally(() => {
      this.activePromise = null;
    });
    return this.activePromise;
  }

  private async executeSync(options: { expandGameTabsPages?: number }): Promise<SyncStatusResponse> {
    const gtState = this.db.getSyncState(this.gameTabs.name);
    const nesState = this.db.getSyncState(this.nesGameTabs.name);
    const expandPages = options.expandGameTabsPages ?? 0;

    const isInitial = !gtState.initialComplete || !nesState.initialComplete;
    this.state = 'syncing';
    this.mode = isInitial && expandPages === 0 ? 'initial' : 'incremental';
    this.message = isInitial ? 'Indexing VGM tab catalogs…' : 'Checking for new tabs…';

    const errors: string[] = [];
    let addedTotal = 0;

    // 1. Sync nesgametabs.com (1 call on initial for all ~95 tabs; 1 lightweight `after=` check after)
    try {
      this.currentSource = this.nesGameTabs.name;
      const afterIso = nesState.initialComplete ? nesState.lastSyncedAt : null;
      const items = await this.nesGameTabs.fetchCatalog(afterIso);
      const inserted = items.length > 0 ? this.db.upsertCatalogMetadata(items) : 0;
      addedTotal += inserted;

      this.db.setSyncState(this.nesGameTabs.name, {
        initialComplete: true,
        lastSyncedAt: new Date().toISOString(),
        pagesIndexed: 1,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${this.nesGameTabs.name}: ${msg}`);
    }

    // 2. Sync gametabs.net metadata pages (initial: 1..N; incremental: stop on first page with 0 new tabs)
    try {
      this.currentSource = this.gameTabs.name;
      const startedAt = new Date().toISOString();

      if (expandPages > 0 && gtState.initialComplete) {
        // User explicitly asked to index deeper older pages
        const startPage = Math.max(1, gtState.pagesIndexed + 1);
        const endPage = startPage + expandPages - 1;
        this.gametabsPagesDone = gtState.pagesIndexed;
        this.gametabsPagesTarget = endPage;
        let lastPage = gtState.pagesIndexed;

        for (let page = startPage; page <= endPage; page++) {
          this.message = `Indexing gametabs.net page ${page}/${endPage}…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          addedTotal += this.db.upsertCatalogMetadata(items);
          lastPage = page;
          this.gametabsPagesDone = page;
        }

        this.db.setSyncState(this.gameTabs.name, {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        });
      } else if (!gtState.initialComplete) {
        // First-time polite bootstrap
        this.gametabsPagesDone = 0;
        this.gametabsPagesTarget = this.initialGameTabsPages;
        let lastPage = 0;

        for (let page = 1; page <= this.initialGameTabsPages; page++) {
          this.message = `Initial index: gametabs.net ${page}/${this.initialGameTabsPages}…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          addedTotal += this.db.upsertCatalogMetadata(items);
          lastPage = page;
          this.gametabsPagesDone = page;
        }

        this.db.setSyncState(this.gameTabs.name, {
          initialComplete: lastPage > 0,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        });
      } else {
        // Subsequent startup: incremental check only — stop as soon as a page has 0 new IDs!
        this.gametabsPagesDone = 0;
        this.gametabsPagesTarget = this.maxIncrementalPages;

        for (let page = 1; page <= this.maxIncrementalPages; page++) {
          this.message = `Checking gametabs.net for new tabs (page ${page})…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          const inserted = this.db.upsertCatalogMetadata(items);
          addedTotal += inserted;
          this.gametabsPagesDone = page;
          if (inserted === 0) {
            // Reached already-indexed tabs — stop immediately to be polite!
            break;
          }
        }

        this.db.setSyncState(this.gameTabs.name, {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: gtState.pagesIndexed,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${this.gameTabs.name}: ${msg}`);
    }

    this.currentSource = null;
    if (errors.length > 0 && addedTotal === 0) {
      this.state = 'error';
      this.message = errors[0];
    } else {
      this.state = 'idle';
      this.message =
        errors.length > 0
          ? `Synced with ${errors.length} warning(s) (+${addedTotal} new)`
          : addedTotal > 0
            ? `Added ${addedTotal} new ${addedTotal === 1 ? 'tab' : 'tabs'}`
            : 'Up to date';
    }

    return this.getStatus();
  }
}

```


---
## FILE: `apps/api/src/rateLimiter.ts`
```
export class AdapterFetchError extends Error {
  constructor(
    message: string,
    public readonly host: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AdapterFetchError';
  }
}

const USER_AGENT = 'VGTab/0.1 (Cross-platform VGM Tab Reader MVP; polite-cache)';

/**
 * Per-host polite rate limiter ensuring at most 1 request per `minIntervalMs`
 * per hostname. Calls for the same host are serialized via promise chaining.
 */
export class HostRateLimiter {
  private readonly lastRequestAt = new Map<string, number>();
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly minIntervalMs = 1000) {}

  async schedule<T>(url: string, task: () => Promise<T>): Promise<T> {
    const host = new URL(url).hostname.toLowerCase();
    const prev = this.queues.get(host) ?? Promise.resolve();

    const next = prev
      .catch(() => undefined)
      .then(async () => {
        const last = this.lastRequestAt.get(host) ?? 0;
        const waitMs = Math.max(0, last + this.minIntervalMs - Date.now());
        if (waitMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
        this.lastRequestAt.set(host, Date.now());
        return task();
      });

    this.queues.set(host, next);
    return next;
  }
}

export const defaultRateLimiter = new HostRateLimiter(1000);

export async function politeFetch(
  url: string,
  init: RequestInit = {},
  limiter: HostRateLimiter = defaultRateLimiter,
  timeoutMs = 10_000,
): Promise<Response> {
  const host = new URL(url).hostname.toLowerCase();
  return limiter.schedule(url, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
          ...(init.headers ?? {}),
        },
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AdapterFetchError(`Network error fetching ${host}: ${msg}`, host);
    }

    if (!response.ok) {
      throw new AdapterFetchError(
        `HTTP ${response.status} from ${host}`,
        host,
        response.status,
      );
    }

    return response;
  });
}

```


---
## FILE: `apps/api/test/asciiPlayback-alphatab.test.ts`
```
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { compileAsciiToAlphaTex } from '@vgtab/shared';
import { getAllLocalFixtureTabs } from '../src/adapters/localFixtures';

describe('alphaTab round-trip for compiled ASCII fixtures', () => {
  it('parses all 4 local ASCII fixtures cleanly with AlphaTexImporter', () => {
    const asciiFixtures = getAllLocalFixtureTabs().filter(
      (t) => t.format === 'ascii' && t.rawContent,
    );
    expect(asciiFixtures.length).toBe(4);

    for (const tab of asciiFixtures) {
      const compiled = compileAsciiToAlphaTex(tab.rawContent, {
        title: tab.songTitle,
        tuningHint: tab.tuning,
      });
      expect(compiled.alphaTex).not.toBeNull();

      const importer = new alphaTab.importer.AlphaTexImporter();
      importer.initFromString(compiled.alphaTex!, new alphaTab.Settings());
      const score = importer.readScore();

      expect(score.masterBars.length).toBe(compiled.totalBars);
      expect(score.tracks.length).toBe(1);
      expect(score.tracks[0].staves[0].bars.length).toBe(compiled.totalBars);
    }
  });

  it('never overlaps non-chord notes across split barless measures (Zelda medley regression)', () => {
    const raw = [
      'e|---------2h-4--5-------------2h-4--5-----------------|',
      'B|-----2-----------------2-----------------------------|',
      'G|-----------------------------------------------------|',
      'D|-----------------------------------------------------|',
      'A|-----------------------------------------------------|',
      'E|-----------------------------------------------------|',
      '',
      'e|---------2h-4--5-------------2h-4--5-----------------|',
      'B|-----3-----------------3-----------------------------|',
      'G|-----------------------------------------------------|',
      'D|-----------------------------------------------------|',
      'A|-----------------------------------------------------|',
      'E|-----------------------------------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, { title: 'Zelda Medley Repro' });
    expect(compiled.alphaTex).not.toBeNull();
    // Should emit standard 4/4 (not 1/1) so metronome & count-in click 4 times/bar
    expect(compiled.alphaTex).not.toContain('\\ts 1 1');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(compiled.alphaTex!, settings);
    const score = importer.readScore();

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();

    const noteOnsByTick = new Map<number, number[]>();
    for (const ev of midiFile.events) {
      if (ev.type === alphaTab.midi.MidiEventType.NoteOn) {
        const noteOn = ev as alphaTab.midi.NoteOnEvent;
        const list = noteOnsByTick.get(noteOn.tick) ?? [];
        list.push(noteOn.noteKey);
        noteOnsByTick.set(noteOn.tick, list);
      }
    }

    // All 16 notes in this monophonic line must fire at strictly distinct ticks
    const noteOnEvents = midiFile.events.filter(
      (ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn,
    );
    expect(noteOnEvents.length).toBe(16);
    for (const [, notes] of noteOnsByTick) {
      expect(notes.length).toBe(1);
    }

    // Feel modes must order strictly: double < normal < half duration
    const half = compileAsciiToAlphaTex(raw, { feel: 'half' });
    const double = compileAsciiToAlphaTex(raw, { feel: 'double' });
    expect(double.estimatedDurationSec).toBeLessThan(compiled.estimatedDurationSec);
    expect(compiled.estimatedDurationSec).toBeLessThan(half.estimatedDurationSec);
  });

  it('transitions seamlessly across wrapped staff lines with no leading rest or stretched tail', () => {
    const wrapped = [
      'e|---0--2--3--5--7--8--10------',
      'B|-----------------------------',
      'G|-----------------------------',
      'D|-----------------------------',
      'A|-----------------------------',
      'E|-----------------------------',
      '',
      'e|---12--10--8--7--5--3--2--0--',
      'B|-----------------------------',
      'G|-----------------------------',
      'D|-----------------------------',
      'A|-----------------------------',
      'E|-----------------------------',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(wrapped, { title: 'Wrapped Line Seamless' });
    expect(compiled.alphaTex).not.toBeNull();
    // Opening 3-dash margin on either line must NOT inject a rest
    expect(compiled.alphaTex).not.toContain(' r');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(compiled.alphaTex!, settings);
    const score = importer.readScore();

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();

    const noteOns = midiFile.events
      .filter((ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn)
      .map((ev) => ev as alphaTab.midi.NoteOnEvent);

    // Note 10 (index 6) -> Note 12 (index 7) crosses the wrapped line break.
    // Its gap must match the steady eighth-note pulse (480 ticks), not a pause.
    const internalGap = noteOns[6].tick - noteOns[5].tick;
    const wrapGap = noteOns[7].tick - noteOns[6].tick;
    expect(noteOns[0].tick).toBe(0);
    expect(wrapGap).toBe(internalGap);
  });

  it('compiles extended ASCII symbols (PM, let ring/L, tap, bend-release, slide, PH, ghost)', () => {
    const raw = [
      'PM-----------|      let ring----------|',
      'e|---0--2--3-|--5t12--7b9r7--5s7--[5]-|',
      'B|-----------|--g5L-------------------|',
      'G|-----------|------------------------|',
      'D|-----------|------------------------|',
      'A|-----------|------------------------|',
      'E|-----------|------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, { title: 'Extended Symbols' });
    expect(compiled.alphaTex).not.toBeNull();
    const tex = compiled.alphaTex!;
    expect(tex).toContain('pm');
    expect(tex).toContain('lr');
    expect(tex).toContain('tt');
    expect(tex).toContain('sl');
    expect(tex).toContain('ph');
    expect(tex).toContain('b (0 4 0)');

    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();
    expect(score.masterBars.length).toBe(compiled.totalBars);
  });

  it('anchors playhead to active note columns so sparse lines do not sprint across blank space', () => {
    const sparse = [
      'e|-0--2-----------------------------------------------------|',
      'B|----------------------------------------------------------|',
      'G|----------------------------------------------------------|',
      'D|----------------------------------------------------------|',
      'A|----------------------------------------------------------|',
      'E|----------------------------------------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(sparse, { title: 'Sparse Line' });
    expect(compiled.barToStaffMap.length).toBe(1);
    const mapping = compiled.barToStaffMap[0];
    expect(mapping.anchors.length).toBeGreaterThanOrEqual(3);
    // Final anchor must stay near the active notes rather than rushing to col 60
    const lastAnchor = mapping.anchors[mapping.anchors.length - 1];
    expect(lastAnchor.progress).toBe(1);
    expect(lastAnchor.col).toBeLessThan(20);
  });
});

```


---
## FILE: `apps/api/test/gametabs.test.ts`
```
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseGameTabsSearchHtml,
  parseGameTabsTabHtml,
} from '../src/adapters/gametabs';

const fixturesDir = path.resolve(__dirname, 'fixtures');

describe('gametabs.net HTML parsers', () => {
  it('parses search results listing HTML into normalized TabSummary items', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-search.html'), 'utf-8');
    const results = parseGameTabsSearchHtml(html);

    expect(results).toHaveLength(3);

    expect(results[0]).toMatchObject({
      id: 'gametabs:legend-of-zelda-ocarina-of-time/zeldas-lullaby',
      source: 'gametabs.net',
      game: 'The Legend of Zelda: Ocarina of Time',
      console: 'N64',
      songTitle: "Zelda's Lullaby",
      author: 'LinkMaster',
      format: 'ascii',
      difficulty: 2.0,
      qualityRating: 4.5,
      fileUrl: null,
    });

    expect(results[1]).toMatchObject({
      id: 'gametabs:chrono-trigger/corridors-of-time',
      console: 'SNES',
      songTitle: 'Corridors of Time',
      game: 'Chrono Trigger',
      author: 'ZeaL',
    });

    expect(results[2]).toMatchObject({
      id: 'gametabs:final-fantasy-vii/aeriths-theme',
      console: 'PS1',
      format: 'gp5',
      author: 'CloudStrife',
    });
  });

  it('parses individual ASCII tab page HTML and strips tab-print-break wrappers', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-tab.html'), 'utf-8');
    const url = 'https://gametabs.net/tabs/fire-emblem-the-blazing-blade/shadow-approaches';
    const tab = parseGameTabsTabHtml(html, url);

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'gametabs:fire-emblem-the-blazing-blade/shadow-approaches',
      source: 'gametabs.net',
      sourceUrl: url,
      game: 'Fire Emblem: The Blazing Blade',
      console: 'GBA',
      songTitle: 'Shadow Approaches',
      author: 'corntastic',
      tuning: 'Standard (E A D G B E)',
      format: 'ascii',
      difficulty: 3.0,
      qualityRating: 5.0,
      fileUrl: null,
    });
    expect(tab!.rawContent).toContain('e|---0-2-3---|---5-3-2-0---|');
    expect(tab!.rawContent).not.toContain('tab-print-break');
  });

  it('handles downloadable Guitar Pro tab pages without <pre> blocks gracefully', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-gp-tab.html'), 'utf-8');
    const url = 'https://gametabs.net/tabs/final-fantasy-vii/one-winged-angel';
    const tab = parseGameTabsTabHtml(html, url);

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'gametabs:final-fantasy-vii/one-winged-angel',
      game: 'Final Fantasy VII',
      console: 'PS1',
      songTitle: 'One Winged Angel',
      author: 'SephTabs',
      format: 'gp5',
      rawContent: null,
      fileUrl: 'https://gametabs.net/media/tabs/ff7-one-winged-angel.gp5',
    });
  });

  it('returns null when neither ASCII content nor a GP file link exists', () => {
    const emptyHtml = '<html><body><h1 id="tab-page-tab-name">Empty</h1></body></html>';
    const tab = parseGameTabsTabHtml(emptyHtml, 'https://gametabs.net/tabs/test/empty');
    expect(tab).toBeNull();
  });

  it('ignores the help dialog example 4.5 difficulty pip when JSON difficulty is null', () => {
    const html = `
      <html>
        <head><title>Gerudo Valley Guitar Tab - Ocarina of Time (by Test) | Gametabs</title></head>
        <body>
          <h1 id="tab-page-tab-name">Gerudo Valley</h1>
          <div data-stats="{&quot;average_difficulty_rating&quot;: null, &quot;average_quality_rating&quot;: 4.9}"></div>
          <div id="community-difficulty-pips" title="None average difficulty rating"></div>
          <div class="how-ratings-work-dialog-example">
            <div class="tab-rating-pips triangle" title="4.5 average difficulty rating"></div>
          </div>
          <pre id="tab-text-view-text">e|---0-2-3---|</pre>
        </body>
      </html>
    `;
    const tab = parseGameTabsTabHtml(
      html,
      'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley-5',
    );
    expect(tab).not.toBeNull();
    expect(tab!.difficulty).toBeNull();
    expect(tab!.qualityRating).toBe(4.9);
  });
});

```


---
## FILE: `apps/api/test/indexer.test.ts`
```
import { describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@vgtab/shared';
import { TabCacheDB } from '../src/db';
import { CatalogIndexer } from '../src/indexer';

function makeTab(overrides: Partial<TabSummary> & { id: string }): TabSummary {
  return {
    source: 'gametabs.net',
    sourceUrl: `https://gametabs.net/tabs/${overrides.id}`,
    game: 'Test Game',
    console: 'SNES',
    songTitle: overrides.id,
    author: 'Tester',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.0,
    qualityRating: 4.5,
    fileUrl: null,
    hasContent: false,
    ...overrides,
  };
}

describe('CatalogIndexer & SQLite catalog queries', () => {
  it('runs initial full metadata index then stops immediately on incremental sync when nothing is new', async () => {
    const db = new TabCacheDB(':memory:');

    const gtPages = new Map<number, TabSummary[]>([
      [1, [makeTab({ id: 'gametabs:g1/s1', difficulty: 2.0, qualityRating: 5.0 }), makeTab({ id: 'gametabs:g1/s2', difficulty: 4.0, qualityRating: 4.0 })]],
      [2, [makeTab({ id: 'gametabs:g2/s1', difficulty: 3.0, qualityRating: null })]],
    ]);

    const fetchRecentPage = vi.fn(async (page: number) => gtPages.get(page) ?? []);
    const fetchCatalog = vi.fn(async (afterIso?: string | null) => {
      if (afterIso) return [];
      return [makeTab({ id: 'nesgametabs:101', source: 'nesgametabs.com', console: 'NES', difficulty: null, qualityRating: null })];
    });

    const indexer = new CatalogIndexer(
      db,
      { name: 'gametabs.net', fetchRecentPage },
      { name: 'nesgametabs.com', fetchCatalog },
      { initialGameTabsPages: 2, maxIncrementalPages: 5 },
    );

    // 1. Initial sync fetches both pages of gametabs + 1 full nesgametabs call
    const first = await indexer.runSync();
    expect(first.mode).toBe('initial');
    expect(first.state).toBe('idle');
    expect(first.totalIndexed).toBe(4);
    expect(fetchRecentPage).toHaveBeenCalledTimes(2);
    expect(fetchCatalog).toHaveBeenCalledWith(null);

    // 2. Subsequent startup incremental sync stops after page 1 (0 new IDs!)
    fetchRecentPage.mockClear();
    fetchCatalog.mockClear();

    const second = await indexer.runSync();
    expect(second.mode).toBe('incremental');
    expect(second.totalIndexed).toBe(4);
    expect(fetchRecentPage).toHaveBeenCalledTimes(1);
    expect(fetchRecentPage).toHaveBeenCalledWith(1);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
    expect(fetchCatalog.mock.calls[0][0]).toBeTruthy();

    // 3. When a brand-new tab arrives on page 1, incremental sync fetches page 2 then stops
    fetchRecentPage.mockClear();
    gtPages.set(1, [
      makeTab({ id: 'gametabs:brand-new/song', difficulty: 1.5, qualityRating: 4.8 }),
      makeTab({ id: 'gametabs:g1/s1', difficulty: 2.0, qualityRating: 5.0 }),
    ]);

    const third = await indexer.runSync();
    expect(third.totalIndexed).toBe(5);
    expect(fetchRecentPage).toHaveBeenCalledTimes(2);

    db.close();
  });

  it('never clobbers cached rawContent when metadata is refreshed', () => {
    const db = new TabCacheDB(':memory:');
    db.upsertTab({
      ...makeTab({ id: 'gametabs:zelda/test' }),
      rawContent: 'e|---0-2-3---|',
    });

    const newlyInserted = db.upsertCatalogMetadata([
      makeTab({ id: 'gametabs:zelda/test', difficulty: 4.5, qualityRating: 4.9 }),
    ]);

    expect(newlyInserted).toBe(0);
    const cached = db.getTab('gametabs:zelda/test', true);
    expect(cached?.tab.rawContent).toBe('e|---0-2-3---|');
    expect(cached?.tab.difficulty).toBe(4.5);
    expect(cached?.tab.qualityRating).toBe(4.9);

    db.close();
  });

  it('filters, sorts (nulls last), and paginates across SQLite catalog', () => {
    const db = new TabCacheDB(':memory:');
    db.upsertCatalogMetadata([
      makeTab({ id: 'gametabs:a', difficulty: 4.0, qualityRating: 4.2 }),
      makeTab({ id: 'gametabs:b', difficulty: 1.5, qualityRating: 4.9 }),
      makeTab({ id: 'gametabs:c', difficulty: null, qualityRating: null }),
      makeTab({ id: 'gametabs:d', difficulty: 2.5, qualityRating: 4.6 }),
    ]);

    const asc = db.queryCatalog({ sort: 'difficulty_asc', limit: 2, offset: 0 });
    expect(asc.total).toBe(4);
    expect(asc.hasMore).toBe(true);
    expect(asc.tabs.map((t) => t.id)).toEqual(['gametabs:b', 'gametabs:d']);

    const page2 = db.queryCatalog({ sort: 'difficulty_asc', limit: 2, offset: 2 });
    expect(page2.hasMore).toBe(false);
    expect(page2.tabs.map((t) => t.id)).toEqual(['gametabs:a', 'gametabs:c']);

    const beginners = db.queryCatalog({ difficulty: 'Beginner' });
    expect(beginners.tabs.map((t) => t.id)).toEqual(['gametabs:b']);

    db.close();
  });

  it('refreshes stale estimated difficulties via estimator_version without touching community ratings', () => {
    const db = new TabCacheDB(':memory:');
    const sampleAscii = [
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3-2-1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    // Stale v1 estimated tab -> should recompute to v2
    db.upsertTab({
      ...makeTab({
        id: 'gametabs:est-tab',
        difficulty: 1.5,
        difficultyEstimated: true,
        estimatorVersion: 1,
      }),
      rawContent: sampleAscii,
    });

    // Real community-rated tab -> must NEVER be overwritten
    db.upsertTab({
      ...makeTab({
        id: 'gametabs:comm-tab',
        difficulty: 4.2,
        difficultyEstimated: false,
        estimatorVersion: 0,
      }),
      rawContent: sampleAscii,
    });

    const updated = db.backfillEstimatedDifficulties();
    expect(updated).toBe(1);

    const estRow = db.getTab('gametabs:est-tab', true)!.tab;
    expect(estRow.difficultyEstimated).toBe(true);
    expect(estRow.estimatorVersion).toBe(2);
    expect(estRow.difficulty).not.toBe(1.5);

    const commRow = db.getTab('gametabs:comm-tab', true)!.tab;
    expect(commRow.difficultyEstimated).toBe(false);
    expect(commRow.difficulty).toBe(4.2);

    db.close();
  });
});

```


---
## FILE: `apps/api/test/nesgametabs.test.ts`
```
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseNesArchiveHtml,
  parseNesPostHtml,
  parseNesTabPreBlock,
} from '../src/adapters/nesgametabs';

const fixturesDir = path.resolve(__dirname, 'fixtures');

describe('nesgametabs.com HTML parsers', () => {
  it('parses WP post <pre> HTML with OLGA header and decodes HTML entities', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'nesgametabs-post.html'), 'utf-8');
    const tab = parseNesPostHtml(html, {
      id: 4723,
      title: 'Super Mario Bros 3 &#8211; Overworld &#8211; By Lonlonjp',
      link: 'https://www.nesgametabs.com/guitar-tabs/super-mario-bros-3-2/super-mario-bros-3-overworld-by-lonlonjp/',
    });

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'nesgametabs:4723',
      source: 'nesgametabs.com',
      console: 'NES',
      game: 'Super Mario 3',
      songTitle: 'Overworld BGM',
      author: 'Lonlonjp',
      format: 'ascii',
      fileUrl: null,
    });
    expect(tab!.tuning).toContain('Capo on 3rd fret');
    expect(tab!.rawContent).toContain('<12>');
    expect(tab!.rawContent).not.toContain('&lt;12&gt;');
    expect(tab!.rawContent).not.toContain('PLEASE NOTE');
  });

  it('parses archive listing HTML fallback cleanly', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'nesgametabs-archive.html'), 'utf-8');
    const tabs = parseNesArchiveHtml(html);

    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toMatchObject({
      id: 'nesgametabs:4723',
      source: 'nesgametabs.com',
      console: 'NES',
      game: 'Super Mario Bros 3',
      songTitle: 'Overworld',
      author: 'Lonlonjp',
      format: 'ascii',
    });
    expect(tabs[1]).toMatchObject({
      id: 'nesgametabs:4719',
      songTitle: 'World Map',
      author: 'Dan Vine',
    });
  });

  it('falls back gracefully when OLGA header fields are missing', () => {
    const parsed = parseNesTabPreBlock(
      'e|---0-2-3---|\nB|---1-3-5---|',
      { game: 'Metroid', songTitle: 'Brinstar', author: 'Community' },
    );
    expect(parsed.game).toBe('Metroid');
    expect(parsed.songTitle).toBe('Brinstar');
    expect(parsed.tuning).toBe('Standard (E A D G B E)');
    expect(parsed.difficulty).toBeNull();
    expect(parsed.qualityRating).toBeNull();
  });

  it('parses optional Difficulty and Rating lines in OLGA headers', () => {
    const parsed = parseNesTabPreBlock(
      'Game: Castlevania\nSong: Vampire Killer\nDifficulty: Intermediate\nQuality: 4.5/5\ne|---0-2-3---|',
      { game: 'Castlevania', songTitle: 'Vampire Killer', author: 'Community' },
    );
    expect(parsed.difficulty).toBe(3.0);
    expect(parsed.qualityRating).toBe(4.5);
  });
});

```


---
## FILE: `apps/api/test/sample-gp5.test.ts`
```
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';

describe('sample GP5 fixture', () => {
  it('loads cleanly with alphaTab ScoreLoader', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');
    expect(fs.existsSync(gp5Path)).toBe(true);
    const bytes = new Uint8Array(fs.readFileSync(gp5Path));
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);

    expect(score.title).toContain('Hyrule Overworld');
    expect(score.masterBars.length).toBe(4);
    expect(score.tracks.length).toBe(1);
    expect(score.tempo).toBe(128);
  });

  it('matches embedded mobile SAMPLE_VGM_GP5_BASE64 byte-for-byte', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');
    const tsPath = path.resolve(__dirname, '../../mobile/src/lib/sampleGp5.ts');
    const fileBuf = fs.readFileSync(gp5Path);
    const tsText = fs.readFileSync(tsPath, 'utf-8');
    const match = tsText.match(/'([A-Za-z0-9+/=]+)'/);
    expect(match).not.toBeNull();
    const b64Buf = Buffer.from(match![1], 'base64');
    expect(b64Buf.equals(fileBuf)).toBe(true);

    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(b64Buf));
    expect(score.tracks.length).toBe(1);
    expect(score.tracks[0].staves.length).toBe(1);
  });
});

```


---
## FILE: `apps/api/tsconfig.json`
```
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["node", "vitest/globals"]
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}

```


---
## FILE: `apps/mobile/app.json`
```
{
  "expo": {
    "name": "VGTab",
    "slug": "vgtab",
    "version": "0.1.0",
    "scheme": "vgtab",
    "orientation": "default",
    "userInterfaceStyle": "dark",
    "backgroundColor": "#120F0C",
    "icon": "./assets/icon.png",
    "newArchEnabled": true,
    "ios": {
      "supportsTablet": true,
      "bundleIdentifier": "com.vgtab.app"
    },
    "android": {
      "package": "com.vgtab.app",
      "edgeToEdgeEnabled": true,
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-icon.png",
        "backgroundColor": "#120F0C"
      }
    },
    "web": {
      "bundler": "metro",
      "output": "single",
      "name": "VGTab — Video Game Guitar Tabs",
      "favicon": "./assets/favicon.png",
      "themeColor": "#120F0C",
      "backgroundColor": "#120F0C"
    },
    "plugins": [
      "expo-router",
      "expo-font",
      "./plugins/withFoldableConfigChanges",
      "./plugins/withAlphaTabAssets",
      [
        "expo-build-properties",
        {
          "android": {
            "usesCleartextTraffic": true
          }
        }
      ]
    ],
    "experiments": {
      "typedRoutes": false
    }
  }
}

```


---
## FILE: `apps/mobile/babel.config.js`
```
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};

```


---
## FILE: `apps/mobile/metro.config.js`
```
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch workspace packages (packages/shared) and resolve root node_modules
config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.disableHierarchicalLookup = false;

module.exports = config;

```


---
## FILE: `apps/mobile/package.json`
```
{
  "name": "@vgtab/mobile",
  "version": "0.1.0",
  "private": true,
  "main": "expo-router/entry",
  "scripts": {
    "start": "expo start",
    "android": "expo run:android",
    "ios": "expo run:ios",
    "web": "expo start --web --port 8081",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "@coderline/alphatab": "^1.6.3",
    "@expo/vector-icons": "^15.0.2",
    "@react-native-async-storage/async-storage": "2.2.0",
    "@react-native-community/slider": "5.0.1",
    "@tanstack/react-query": "^5.83.0",
    "@vgtab/shared": "*",
    "expo": "~54.0.0",
    "expo-build-properties": "~1.0.10",
    "expo-constants": "~18.0.0",
    "expo-document-picker": "~14.0.0",
    "expo-file-system": "~19.0.0",
    "expo-font": "~14.0.12",
    "expo-keep-awake": "~15.0.0",
    "expo-linking": "~8.0.0",
    "expo-router": "~6.0.0",
    "expo-status-bar": "~3.0.0",
    "react": "19.1.0",
    "react-dom": "19.1.0",
    "react-native": "0.81.4",
    "react-native-safe-area-context": "~5.6.0",
    "react-native-screens": "~4.16.0",
    "react-native-web": "~0.21.0",
    "react-native-webview": "13.15.0"
  },
  "devDependencies": {
    "@types/react": "~19.1.0"
  }
}

```


---
## FILE: `apps/mobile/plugins/withAlphaTabAssets.js`
```
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Copies alphaTab.min.js, Bravura.woff2, and sonivox.sf3 into
 * Android `app/src/main/assets/alphatab/` during `expo prebuild` so
 * audio playback and score rendering work 100% offline.
 */
module.exports = function withAlphaTabAssets(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const distDir = path.resolve(
        projectRoot,
        '../../node_modules/@coderline/alphatab/dist',
      );
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/assets/alphatab',
      );

      if (fs.existsSync(distDir)) {
        fs.mkdirSync(path.join(targetDir, 'font'), { recursive: true });
        fs.mkdirSync(path.join(targetDir, 'soundfont'), { recursive: true });
        fs.copyFileSync(
          path.join(distDir, 'alphaTab.min.js'),
          path.join(targetDir, 'alphaTab.min.js'),
        );
        fs.copyFileSync(
          path.join(distDir, 'font/Bravura.woff2'),
          path.join(targetDir, 'font/Bravura.woff2'),
        );
        fs.copyFileSync(
          path.join(distDir, 'soundfont/sonivox.sf3'),
          path.join(targetDir, 'soundfont/sonivox.sf3'),
        );
      }

      return mod;
    },
  ]);
};

```


---
## FILE: `apps/mobile/plugins/withFoldableConfigChanges.js`
```
const { withAndroidManifest } = require('expo/config-plugins');

const EXTRA_FLAGS = [
  'smallestScreenSize',
  'density',
  'fontScale',
  'layoutDirection',
];

/**
 * Ensures MainActivity handles foldable posture/display transitions
 * (e.g. Galaxy Z Fold cover <-> inner screen) in-place instead of
 * destroying and restarting the Activity back to the home screen.
 */
module.exports = function withFoldableConfigChanges(config) {
  return withAndroidManifest(config, (mod) => {
    const mainApp = mod.modResults.manifest.application?.[0];
    const mainActivity = mainApp?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity',
    );
    if (mainActivity) {
      const current = (mainActivity.$['android:configChanges'] ?? '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const flag of EXTRA_FLAGS) {
        if (!current.includes(flag)) {
          current.push(flag);
        }
      }
      mainActivity.$['android:configChanges'] = current.join('|');
    }
    return mod;
  });
};

```


---
## FILE: `apps/mobile/src/app/(tabs)/_layout.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darkPalette } from '@/theme/tokens';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: darkPalette.accent,
        tabBarInactiveTintColor: darkPalette.textMuted,
        tabBarStyle: {
          backgroundColor: darkPalette.headerBg,
          borderTopColor: darkPalette.border,
          borderTopWidth: 1,
          height: 54 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          lineHeight: 14,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Browse',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: 'Favorites',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="heart-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="import"
        options={{
          title: 'Import',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="add-circle-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

```


---
## FILE: `apps/mobile/src/app/(tabs)/favorites.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import { darkPalette } from '@/theme/tokens';

export default function FavoritesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { favorites, imports, isFavorite, toggleFavorite, deleteImport } = useLibrary();
  const [segment, setSegment] = useState<'favorites' | 'imports'>('favorites');

  const records = useMemo(
    () => (segment === 'favorites' ? favorites : imports),
    [segment, favorites, imports],
  );

  const numColumns = width >= 860 ? 2 : 1;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Offline Library</Text>
          <Text style={styles.subtitle}>
            Saved tabs & imported files stored on this device
          </Text>
        </View>

        <View style={styles.segmentWrap}>
          <Pressable
            onPress={() => setSegment('favorites')}
            style={[styles.segmentBtn, segment === 'favorites' && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'favorites' && styles.segmentTextActive,
              ]}
            >
              Favorites ({favorites.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSegment('imports')}
            style={[styles.segmentBtn, segment === 'imports' && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'imports' && styles.segmentTextActive,
              ]}
            >
              Imported ({imports.length})
            </Text>
          </Pressable>
        </View>

        <FlatList
          key={`fav-cols-${numColumns}`}
          data={records}
          numColumns={numColumns}
          keyExtractor={(item) => item.tab.id}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={numColumns > 1 ? styles.columnWrap : undefined}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name={segment === 'favorites' ? 'heart-outline' : 'document-outline'}
                size={32}
                color={darkPalette.textMuted}
              />
              <Text style={styles.emptyTitle}>
                {segment === 'favorites'
                  ? 'No saved favorites yet'
                  : 'No imported tabs yet'}
              </Text>
              <Text style={styles.emptyText}>
                {segment === 'favorites'
                  ? 'Tap the heart on any tab to cache it for offline reading.'
                  : 'Head to the Import tab to add local .txt or .gp* files.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={numColumns > 1 ? styles.gridItem : styles.fullItem}>
              <TabCard
                tab={item.tab}
                isFavorite={isFavorite(item.tab.id)}
                offlineBadge
                onPress={() =>
                  router.push({
                    pathname: '/tab/[id]',
                    params: { id: encodeURIComponent(item.tab.id) },
                  })
                }
                onToggleFavorite={() => toggleFavorite(item.tab)}
                onDelete={
                  segment === 'imports'
                    ? () => deleteImport(item.tab.id)
                    : undefined
                }
              />
            </View>
          )}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: darkPalette.bg },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 14,
    gap: 12,
  },
  header: { gap: 2 },
  title: { fontSize: 22, fontWeight: '800', color: darkPalette.text },
  subtitle: { fontSize: 13, color: darkPalette.textMuted },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: darkPalette.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: darkPalette.accentSoft,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  segmentTextActive: {
    color: darkPalette.accent,
    fontWeight: '700',
  },
  listContent: { paddingBottom: 28, gap: 10 },
  columnWrap: { gap: 10 },
  gridItem: { flex: 1 },
  fullItem: { width: '100%' },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: darkPalette.text },
  emptyText: { fontSize: 13, color: darkPalette.textMuted, textAlign: 'center' },
});

```


---
## FILE: `apps/mobile/src/app/(tabs)/import.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  estimateAsciiDifficulty,
  isGuitarProFormat,
  normalizeConsole,
  type TabFormat,
  type UnifiedTab,
} from '@vgtab/shared';
import { useLibrary } from '@/context/LibraryContext';
import { darkPalette } from '@/theme/tokens';

function detectFormat(filename: string): TabFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.tab')) return 'ascii';
  if (lower.endsWith('.gp3')) return 'gp3';
  if (lower.endsWith('.gp4')) return 'gp4';
  if (lower.endsWith('.gp5')) return 'gp5';
  if (lower.endsWith('.gpx')) return 'gpx';
  if (lower.endsWith('.gp')) return 'gp';
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export default function ImportScreen() {
  const router = useRouter();
  const { importTab } = useLibrary();

  const [pickedName, setPickedName] = useState<string | null>(null);
  const [format, setFormat] = useState<TabFormat>('ascii');
  const [rawContent, setRawContent] = useState<string | null>(null);
  const [binaryBase64, setBinaryBase64] = useState<string | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [game, setGame] = useState('');
  const [consoleName, setConsoleName] = useState('SNES');
  const [author, setAuthor] = useState('Local Import');
  const [tuning, setTuning] = useState('Standard (E A D G B E)');
  const [difficultyChoice, setDifficultyChoice] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePickFile = async () => {
    setStatusMsg(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/octet-stream', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const detected = detectFormat(asset.name);
      if (!detected) {
        setStatusMsg({
          type: 'error',
          text: 'Supported formats: .txt, .tab, .gp3, .gp4, .gp5, .gpx, .gp',
        });
        return;
      }

      setPickedName(asset.name);
      setFormat(detected);

      const cleanTitle = asset.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setSongTitle(cleanTitle);

      if (isGuitarProFormat(detected)) {
        if (Platform.OS === 'web' && asset.file) {
          const buf = await asset.file.arrayBuffer();
          setBinaryBase64(arrayBufferToBase64(buf));
        } else if (Platform.OS === 'web') {
          const res = await fetch(asset.uri);
          const buf = await res.arrayBuffer();
          setBinaryBase64(arrayBufferToBase64(buf));
        } else {
          const b64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          setBinaryBase64(b64);
        }
        setRawContent(null);
      } else {
        if (Platform.OS === 'web' && asset.file) {
          setRawContent(await asset.file.text());
        } else if (Platform.OS === 'web') {
          const res = await fetch(asset.uri);
          setRawContent(await res.text());
        } else {
          const txt = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.UTF8,
          });
          setRawContent(txt);
        }
        setBinaryBase64(null);
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to read selected file.',
      });
    }
  };

  const handleSave = async () => {
    if (!pickedName || (!rawContent && !binaryBase64)) {
      setStatusMsg({ type: 'error', text: 'Pick a tab file first.' });
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      const id = `import:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const estimated =
        difficultyChoice === null && format === 'ascii' && rawContent
          ? estimateAsciiDifficulty(rawContent)
          : null;
      const finalDifficulty = difficultyChoice ?? estimated;

      const tab: UnifiedTab = {
        id,
        source: 'local-import',
        sourceUrl: '',
        game: game.trim() || 'Imported Game',
        console: normalizeConsole(consoleName),
        songTitle: songTitle.trim() || pickedName,
        author: author.trim() || 'Local Import',
        tuning: tuning.trim() || 'Standard (E A D G B E)',
        format,
        difficulty: finalDifficulty,
        difficultyEstimated: difficultyChoice === null && estimated !== null,
        qualityRating: null,
        rawContent,
        fileUrl: null,
      };

      await importTab(tab, binaryBase64 ?? undefined);
      setStatusMsg({ type: 'ok', text: `Saved "${tab.songTitle}" to Offline Library.` });
      router.push({
        pathname: '/tab/[id]',
        params: { id: encodeURIComponent(tab.id) },
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save imported tab.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Import Local Tab</Text>
          <Text style={styles.subtitle}>
            Add your own .txt ASCII tabs or .gp3/.gp4/.gp5/.gpx Guitar Pro files for offline reading.
          </Text>
        </View>

        <Pressable
          onPress={handlePickFile}
          style={({ pressed }) => [styles.dropzone, pressed && styles.dropzonePressed]}
        >
          <Ionicons name="cloud-upload-outline" size={30} color={darkPalette.accent} />
          <Text style={styles.dropTitle}>
            {pickedName ? pickedName : 'Choose a Tab File'}
          </Text>
          <Text style={styles.dropHint}>
            {pickedName
              ? `Detected format: ${format.toUpperCase()} • Tap to change`
              : 'Supports .txt, .tab, .gp3, .gp4, .gp5, .gpx, .gp'}
          </Text>
        </Pressable>

        <View style={styles.form}>
          <Field label="Song Title" value={songTitle} onChangeText={setSongTitle} placeholder="e.g. Corridors of Time" />
          <Field label="Game" value={game} onChangeText={setGame} placeholder="e.g. Chrono Trigger" />
          <Field label="Console" value={consoleName} onChangeText={setConsoleName} placeholder="e.g. SNES, N64, NES" />
          <Field label="Author / Transcriber" value={author} onChangeText={setAuthor} placeholder="e.g. My Arrangement" />
          <Field label="Tuning" value={tuning} onChangeText={setTuning} placeholder="Standard (E A D G B E)" />
          <View style={styles.field}>
            <Text style={styles.label}>Difficulty (optional, 1–5)</Text>
            <View style={styles.diffRow}>
              {[null, 1, 2, 3, 4, 5].map((val) => {
                const active = difficultyChoice === val;
                return (
                  <Pressable
                    key={String(val)}
                    onPress={() => setDifficultyChoice(val)}
                    style={[styles.diffChip, active && styles.diffChipActive]}
                  >
                    <Text style={[styles.diffChipText, active && styles.diffChipTextActive]}>
                      {val === null ? 'None' : String(val)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {statusMsg ? (
          <View
            style={[
              styles.notice,
              {
                borderColor:
                  statusMsg.type === 'error' ? darkPalette.danger : darkPalette.accentAlt,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                color:
                  statusMsg.type === 'error' ? darkPalette.danger : darkPalette.accentAlt,
              }}
            >
              {statusMsg.text}
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={handleSave}
          disabled={saving || !pickedName}
          style={[
            styles.saveBtn,
            (!pickedName || saving) && { opacity: 0.45 },
          ]}
        >
          <Ionicons name="save-outline" size={18} color="#0B0E14" />
          <Text style={styles.saveText}>
            {saving ? 'Saving…' : 'Save to Offline Library'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={darkPalette.textMuted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: darkPalette.bg },
  container: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 14,
  },
  header: { gap: 4 },
  title: { fontSize: 22, fontWeight: '800', color: darkPalette.text },
  subtitle: { fontSize: 13, color: darkPalette.textMuted, lineHeight: 19 },
  dropzone: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: darkPalette.accent,
    borderRadius: 14,
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
  },
  dropzonePressed: {
    backgroundColor: darkPalette.surfaceElevated,
  },
  dropTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: darkPalette.text,
    textAlign: 'center',
  },
  dropHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
    textAlign: 'center',
  },
  form: { gap: 10 },
  field: { gap: 4 },
  label: { fontSize: 12, fontWeight: '600', color: darkPalette.textSecondary },
  input: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: darkPalette.text,
    fontSize: 14,
  },
  diffRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  diffChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  diffChipActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  diffChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  diffChipTextActive: {
    color: darkPalette.accent,
  },
  notice: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    backgroundColor: darkPalette.surface,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: darkPalette.accent,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 4,
  },
  saveText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0B0E14',
  },
});

```


---
## FILE: `apps/mobile/src/app/(tabs)/index.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  getGenreById,
  getSeriesById,
  matchesGenre,
  matchesSeries,
  type DifficultyTier,
  type TabSortOption,
} from '@vgtab/shared';
import {
  GenresGrid,
  SeriesGrid,
  SystemsGrid,
} from '@/components/DiscoveryCards';
import { FilterSheetModal } from '@/components/FilterSheetModal';
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import {
  clearCacheAndResync,
  fetchConsoles,
  fetchSyncStatus,
  fetchTabs,
  getApiBaseUrl,
  isStandaloneMode,
  loadSavedApiBaseUrl,
  setApiBaseUrl,
  triggerSync,
} from '@/lib/api';
import {
  clearAttemptedRatingsCache,
  runRatingQueue,
  type RatingQueueProgress,
} from '@/lib/ratingQueue';
import { darkPalette } from '@/theme/tokens';

const APP_ICON_ASSET = require('../../../assets/icon.png');

type BrowseViewMode = 'all' | 'series' | 'systems' | 'genres';

const VIEW_TABS: Array<{ id: BrowseViewMode; label: string }> = [
  { id: 'all', label: 'All Tabs' },
  { id: 'series', label: 'Series' },
  { id: 'systems', label: 'Systems' },
  { id: 'genres', label: 'Genres' },
];

const SORT_LABELS: Record<string, TabSortOption> = {
  Default: 'default',
  'Easy → Hard': 'difficulty_asc',
  'Hard → Easy': 'difficulty_desc',
  'Top Rated': 'quality_desc',
};

export default function BrowseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { isFavorite, toggleFavorite } = useLibrary();

  const [viewMode, setViewMode] = useState<BrowseViewMode>('all');
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedConsole, setSelectedConsole] = useState('All');
  const [selectedFormat, setSelectedFormat] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyTier>('All');
  const [selectedSortLabel, setSelectedSortLabel] = useState<string>('Default');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [selectedGenreId, setSelectedGenreId] = useState<string | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(getApiBaseUrl());
  const [apiReady, setApiReady] = useState(false);
  const [ratingProgress, setRatingProgress] = useState<RatingQueueProgress>({
    active: false,
    done: 0,
    total: 0,
    currentId: null,
  });

  useEffect(() => {
    loadSavedApiBaseUrl()
      .then((url) => setServerUrlDraft(url))
      .finally(() => setApiReady(true));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput), 280);
    return () => clearTimeout(timer);
  }, [queryInput]);

  // Typing a search query automatically switches to the results list
  useEffect(() => {
    if (debouncedQuery.trim() && viewMode !== 'all') {
      setViewMode('all');
    }
  }, [debouncedQuery, viewMode]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [
    debouncedQuery,
    selectedConsole,
    selectedFormat,
    selectedDifficulty,
    selectedSortLabel,
    selectedSeriesId,
    selectedGenreId,
  ]);

  const selectedSort = SORT_LABELS[selectedSortLabel] ?? 'default';

  const { data: syncStatus, refetch: refetchSync } = useQuery({
    queryKey: ['sync-status'],
    queryFn: fetchSyncStatus,
    enabled: apiReady,
    refetchInterval: (query) =>
      query.state.data?.state === 'syncing' ? 2000 : false,
  });

  const { data: consolesData } = useQuery({
    queryKey: ['consoles', syncStatus?.totalIndexed ?? 0],
    queryFn: fetchConsoles,
    enabled: apiReady,
  });

  const prevTotalRef = useRef<number>(0);
  useEffect(() => {
    if (!syncStatus) return;
    if (syncStatus.totalIndexed > prevTotalRef.current) {
      prevTotalRef.current = syncStatus.totalIndexed;
      queryClient.invalidateQueries({ queryKey: ['tabs'] });
      queryClient.invalidateQueries({ queryKey: ['consoles'] });
    }
  }, [syncStatus, queryClient]);

  // Lightweight unfiltered sample for instant Series / Genre cached counts
  const { data: summaryCatalog } = useQuery({
    queryKey: ['tabs-count-sample', syncStatus?.totalIndexed ?? 0],
    queryFn: () => fetchTabs({ limit: 200 }),
    enabled: apiReady && (viewMode === 'series' || viewMode === 'genres'),
  });

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'tabs',
      debouncedQuery,
      selectedConsole,
      selectedFormat,
      selectedDifficulty,
      selectedSort,
      selectedSeriesId,
      selectedGenreId,
      visibleLimit,
    ],
    enabled: apiReady,
    queryFn: () =>
      fetchTabs({
        q: debouncedQuery,
        console: selectedConsole,
        format: selectedFormat,
        series: selectedSeriesId ?? undefined,
        genre: selectedGenreId ?? undefined,
        difficulty: selectedDifficulty,
        sort: selectedSort,
        limit: visibleLimit,
      }),
  });

  // Polite background rating queue: when searching or sorting by difficulty,
  // fetch & estimate up to 15 unrated visible ASCII tabs (<= 1 req/sec, cached forever)
  // so every search result gets a real sortable difficulty rating automatically!
  const shouldAutoRate =
    viewMode === 'all' &&
    (Boolean(debouncedQuery.trim()) ||
      selectedSort === 'difficulty_asc' ||
      selectedSort === 'difficulty_desc' ||
      Boolean(selectedSeriesId) ||
      Boolean(selectedConsole !== 'All'));
  const ratingKey = `${debouncedQuery}|${selectedConsole}|${selectedSeriesId ?? ''}|${selectedGenreId ?? ''}|${selectedSort}`;
  const tabsRef = useRef(data?.tabs ?? []);
  tabsRef.current = data?.tabs ?? [];
  const dataCount = data?.tabs?.length ?? 0;

  useEffect(() => {
    if (!apiReady || !shouldAutoRate || dataCount === 0) {
      setRatingProgress({ active: false, done: 0, total: 0, currentId: null });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void runRatingQueue(tabsRef.current, {
        signal: controller.signal,
        onProgress: setRatingProgress,
        onTabRated: () => {
          queryClient.invalidateQueries({ queryKey: ['tabs'] });
        },
      });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiReady, shouldAutoRate, ratingKey, dataCount, queryClient]);

  const handleSaveServerUrl = async () => {
    const saved = await setApiBaseUrl(serverUrlDraft);
    setServerUrlDraft(saved);
    setServerModalOpen(false);
    await queryClient.invalidateQueries({ queryKey: ['tabs'] });
    await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
    await queryClient.invalidateQueries({ queryKey: ['consoles'] });
  };

  const handleManualSync = async () => {
    try {
      await triggerSync(0);
      refetchSync();
    } catch {
      // Non-fatal
    }
  };

  const handleResetFilters = () => {
    setSelectedConsole('All');
    setSelectedFormat('All');
    setSelectedDifficulty('All');
    setSelectedSortLabel('Default');
    setSelectedSeriesId(null);
    setSelectedGenreId(null);
  };

  const gtSync = syncStatus?.sources.find((s) => s.source === 'gametabs.net');
  const statusLabel = error
    ? 'Offline'
    : syncStatus?.state === 'syncing'
      ? gtSync && gtSync.pagesTarget > 0
        ? `Sync ${gtSync.pagesDone}/${gtSync.pagesTarget}`
        : 'Syncing…'
      : isFetching
        ? 'Loading…'
        : syncStatus
          ? `${syncStatus.totalIndexed} cached`
          : 'Ready';

  const listCols = width >= 860 ? 2 : 1;
  const gridCols = width >= 980 ? 4 : width >= 640 ? 3 : 2;

  const consoleOptions = useMemo(() => {
    return ['All', ...CONSOLE_CATALOG.map((c) => c.name)];
  }, []);

  const seriesCounts = useMemo(() => {
    const out: Record<string, number> = {};
    const sample = summaryCatalog?.tabs ?? [];
    for (const s of SERIES_CATALOG) {
      out[s.id] = sample.filter((t) => matchesSeries(t, s)).length;
    }
    return out;
  }, [summaryCatalog]);

  const genreCounts = useMemo(() => {
    const out: Record<string, number> = {};
    const sample = summaryCatalog?.tabs ?? [];
    for (const g of GENRE_CATALOG) {
      out[g.id] = sample.filter((t) => matchesGenre(t, g)).length;
    }
    return out;
  }, [summaryCatalog]);

  const activeSeries = selectedSeriesId ? getSeriesById(selectedSeriesId) : undefined;
  const activeGenre = selectedGenreId ? getGenreById(selectedGenreId) : undefined;

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (selectedConsole !== 'All') {
      chips.push({
        key: 'console',
        label: selectedConsole,
        onClear: () => setSelectedConsole('All'),
      });
    }
    if (activeSeries) {
      chips.push({
        key: 'series',
        label: activeSeries.shortLabel,
        onClear: () => setSelectedSeriesId(null),
      });
    }
    if (activeGenre) {
      chips.push({
        key: 'genre',
        label: activeGenre.name,
        onClear: () => setSelectedGenreId(null),
      });
    }
    if (selectedFormat !== 'All') {
      chips.push({
        key: 'format',
        label: selectedFormat,
        onClear: () => setSelectedFormat('All'),
      });
    }
    if (selectedDifficulty !== 'All') {
      chips.push({
        key: 'difficulty',
        label: selectedDifficulty,
        onClear: () => setSelectedDifficulty('All'),
      });
    }
    if (selectedSortLabel !== 'Default') {
      chips.push({
        key: 'sort',
        label: selectedSortLabel,
        onClear: () => setSelectedSortLabel('Default'),
      });
    }
    return chips;
  }, [
    selectedConsole,
    activeSeries,
    activeGenre,
    selectedFormat,
    selectedDifficulty,
    selectedSortLabel,
  ]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={APP_ICON_ASSET} style={styles.logoImage} />
            <View>
              <Text style={styles.brandTitle}>VGTab</Text>
              <Text style={styles.brandSubtitle}>
                Retro &amp; Modern VGM Guitar Tabs
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleManualSync}
              style={styles.statusPill}
              accessibilityRole="button"
              accessibilityLabel="Check for new tabs"
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: error
                      ? darkPalette.warning
                      : syncStatus?.state === 'syncing'
                        ? darkPalette.accent
                        : darkPalette.accentAlt,
                  },
                ]}
              />
              <Text style={styles.statusText}>{statusLabel}</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setServerUrlDraft(getApiBaseUrl());
                setServerModalOpen(true);
              }}
              style={styles.serverBtn}
              accessibilityRole="button"
              accessibilityLabel="API server settings"
            >
              <Ionicons name="settings-outline" size={16} color={darkPalette.textSecondary} />
            </Pressable>
          </View>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={darkPalette.textMuted} />
          <TextInput
            value={queryInput}
            onChangeText={setQueryInput}
            placeholder="Search songs, games, or systems (typos OK)…"
            placeholderTextColor={darkPalette.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search tabs"
            testID="search-input"
          />
          {queryInput.length > 0 ? (
            <Pressable
              onPress={() => setQueryInput('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={darkPalette.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Compact Segmented Navigation Tabs */}
        <View style={styles.segmentedBar}>
          {VIEW_TABS.map((tab) => {
            const active = viewMode === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setViewMode(tab.id)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Slim Filter Bar (All Tabs view only — reclaims ~120px vertical space!) */}
        {viewMode === 'all' ? (
          <View style={styles.filterBarRow}>
            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              style={[
                styles.filterTrigger,
                activeFilterChips.length > 0 && styles.filterTriggerActive,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open filters and sort"
            >
              <Ionicons
                name="options-outline"
                size={15}
                color={
                  activeFilterChips.length > 0
                    ? '#120F0C'
                    : darkPalette.accent
                }
              />
              <Text
                style={[
                  styles.filterTriggerText,
                  activeFilterChips.length > 0 && styles.filterTriggerTextActive,
                ]}
              >
                {activeFilterChips.length > 0
                  ? `Filters (${activeFilterChips.length})`
                  : 'Filters'}
              </Text>
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.activeChipsScroll}
            >
              {activeFilterChips.length === 0 ? (
                <Text style={styles.filterHint}>
                  All systems · Any format · Any difficulty
                </Text>
              ) : (
                activeFilterChips.map((chip) => (
                  <Pressable
                    key={chip.key}
                    onPress={chip.onClear}
                    style={styles.activeChip}
                  >
                    <Text style={styles.activeChipText}>{chip.label}</Text>
                    <Ionicons name="close" size={13} color={darkPalette.accent} />
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        ) : null}

        {/* Partial source warning banner */}
        {viewMode === 'all' && data?.warnings?.length ? (
          <View style={styles.warningBanner}>
            <Ionicons name="warning-outline" size={15} color={darkPalette.warning} />
            <Text style={styles.warningText} numberOfLines={2}>
              {data.warnings[0]}
            </Text>
          </View>
        ) : null}

        {/* Main Content Switcher */}
        {viewMode === 'systems' ? (
          <SystemsGrid
            consoles={consolesData ?? []}
            numColumns={gridCols}
            onSelectConsole={(name) => {
              setSelectedConsole(name);
              setSelectedSeriesId(null);
              setSelectedGenreId(null);
              setViewMode('all');
            }}
          />
        ) : viewMode === 'series' ? (
          <SeriesGrid
            numColumns={gridCols}
            seriesCounts={seriesCounts}
            onSelectSeries={(id) => {
              setSelectedSeriesId(id);
              setSelectedGenreId(null);
              setSelectedConsole('All');
              setViewMode('all');
            }}
          />
        ) : viewMode === 'genres' ? (
          <GenresGrid
            numColumns={gridCols}
            genreCounts={genreCounts}
            onSelectGenre={(id) => {
              setSelectedGenreId(id);
              setSelectedSeriesId(null);
              setSelectedConsole('All');
              setViewMode('all');
            }}
          />
        ) : isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={darkPalette.accent} />
            <Text style={styles.centerText}>Loading tabs…</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Ionicons name="cloud-offline-outline" size={30} color={darkPalette.warning} />
            <Text style={styles.emptyTitle}>Cannot reach VGTab API</Text>
            <Text style={styles.centerText}>
              Target: {getApiBaseUrl()}{'\n'}Set your PC LAN IP or switch to Standalone On-Device Mode.
            </Text>
            <View style={styles.offlineActions}>
              <Pressable onPress={() => refetch()} style={styles.retryBtn}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
              {Platform.OS !== 'web' && !isStandaloneMode() ? (
                <Pressable
                  onPress={async () => {
                    await setApiBaseUrl('');
                    setServerUrlDraft('');
                    await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                    await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
                  }}
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryText}>Use On-Device Mode</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  setServerUrlDraft(getApiBaseUrl());
                  setServerModalOpen(true);
                }}
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Server URL</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            key={`cols-${listCols}`}
            data={data?.tabs ?? []}
            numColumns={listCols}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={listCols > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={
              <View style={styles.resultHeaderRow}>
                <Text style={styles.resultCount}>
                  {data?.hasMore
                    ? `Showing ${data.tabs.length} of ${data.total} tabs`
                    : `${data?.total ?? 0} ${data?.total === 1 ? 'tab' : 'tabs'} found`}
                </Text>
                {ratingProgress.active && ratingProgress.total > 0 ? (
                  <View style={styles.ratingStatusPill}>
                    <ActivityIndicator size={10} color={darkPalette.accent} />
                    <Text style={styles.ratingStatusText}>
                      Estimating {ratingProgress.done}/{ratingProgress.total}…
                    </Text>
                  </View>
                ) : null}
              </View>
            }
            ListFooterComponent={
              data?.hasMore ? (
                <Pressable
                  onPress={() => setVisibleLimit((prev) => prev + 60)}
                  style={styles.loadMoreBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.loadMoreText}>
                    Load More ({data.total - data.tabs.length} remaining)
                  </Text>
                </Pressable>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.center}>
                <Ionicons name="search-outline" size={28} color={darkPalette.textMuted} />
                <Text style={styles.emptyTitle}>No matching tabs</Text>
                <Text style={styles.centerText}>
                  Try clearing a filter chip or searching another game or system.
                </Text>
                {activeFilterChips.length > 0 ? (
                  <Pressable onPress={handleResetFilters} style={styles.retryBtn}>
                    <Text style={styles.retryText}>Clear Filters</Text>
                  </Pressable>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <View style={listCols > 1 ? styles.gridItem : styles.fullItem}>
                <TabCard
                  tab={item}
                  isFavorite={isFavorite(item.id)}
                  isRating={ratingProgress.active && ratingProgress.currentId === item.id}
                  onPress={() =>
                    router.push({
                      pathname: '/tab/[id]',
                      params: { id: encodeURIComponent(item.id) },
                    })
                  }
                  onToggleFavorite={() => toggleFavorite(item)}
                />
              </View>
            )}
          />
        )}
      </View>

      {/* Filter & Sort Bottom Sheet */}
      <FilterSheetModal
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        consoleOptions={consoleOptions}
        selectedConsole={selectedConsole}
        onSelectConsole={setSelectedConsole}
        selectedFormat={selectedFormat}
        onSelectFormat={setSelectedFormat}
        selectedDifficulty={selectedDifficulty}
        onSelectDifficulty={setSelectedDifficulty}
        selectedSortLabel={selectedSortLabel}
        onSelectSortLabel={setSelectedSortLabel}
        onReset={handleResetFilters}
      />

      {/* Backend Mode / Server URL Modal */}
      <Modal
        visible={serverModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setServerModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Backend &amp; Cache Settings</Text>
            <Text style={styles.modalHint}>
              {Platform.OS === 'web'
                ? 'Expo Web uses your VGTab API server URL (default http://localhost:8787).'
                : isStandaloneMode()
                  ? 'Running in Standalone On-Device Mode — tabs and index are cached directly on your phone with no PC needed. Optionally enter a PC API URL below to override.'
                  : `Connected to remote API: ${getApiBaseUrl()}. Clear the field and save to return to Standalone On-Device Mode.`}
            </Text>
            <TextInput
              value={serverUrlDraft}
              onChangeText={setServerUrlDraft}
              placeholder={
                Platform.OS === 'web'
                  ? 'http://localhost:8787'
                  : 'Leave blank for Standalone Mode'
              }
              placeholderTextColor={darkPalette.textMuted}
              style={styles.modalInput}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {isStandaloneMode() ? (
              <Pressable
                onPress={async () => {
                  clearAttemptedRatingsCache();
                  await clearCacheAndResync();
                  setServerModalOpen(false);
                  await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                  await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
                  await queryClient.invalidateQueries({ queryKey: ['consoles'] });
                }}
                style={styles.clearCacheBtn}
              >
                <Ionicons name="refresh-outline" size={15} color={darkPalette.warning} />
                <Text style={styles.clearCacheText}>Clear Cache &amp; Re-index</Text>
              </Pressable>
            ) : null}
            <View style={styles.modalButtons}>
              <Pressable
                onPress={() => setServerModalOpen(false)}
                style={styles.modalBtnSecondary}
              >
                <Text style={styles.modalBtnSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveServerUrl}
                style={styles.modalBtnPrimary}
              >
                <Text style={styles.modalBtnPrimaryText}>Save &amp; Retry</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: darkPalette.bg,
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 9,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoImage: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: darkPalette.text,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    color: darkPalette.textMuted,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: darkPalette.text,
    paddingVertical: 0,
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: darkPalette.accent,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textMuted,
  },
  segmentTextActive: {
    color: '#120F0C',
  },
  filterBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  filterTriggerActive: {
    backgroundColor: darkPalette.accent,
  },
  filterTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  filterTriggerTextActive: {
    color: '#120F0C',
  },
  activeChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  activeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.accent,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: darkPalette.warningSoft,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.35)',
  },
  warningText: {
    fontSize: 12,
    color: darkPalette.warning,
    flex: 1,
  },
  resultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  resultCount: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  ratingStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    backgroundColor: darkPalette.accentSoft,
  },
  ratingStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  listContent: {
    paddingBottom: 28,
    gap: 10,
  },
  columnWrap: {
    gap: 10,
  },
  gridItem: {
    flex: 1,
  },
  fullItem: {
    width: '100%',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkPalette.text,
  },
  centerText: {
    fontSize: 13,
    color: darkPalette.textMuted,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: darkPalette.accentSoft,
    borderWidth: 1,
    borderColor: darkPalette.accent,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  loadMoreBtn: {
    marginTop: 8,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serverBtn: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: darkPalette.text,
  },
  modalHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
    lineHeight: 18,
  },
  modalInput: {
    backgroundColor: darkPalette.bg,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: darkPalette.text,
    fontSize: 14,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalBtnSecondary: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  modalBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  modalBtnPrimary: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: darkPalette.accent,
  },
  modalBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#120F0C',
  },
  clearCacheBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.35)',
    backgroundColor: darkPalette.warningSoft,
  },
  clearCacheText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.warning,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.accent,
  },
});

```


---
## FILE: `apps/mobile/src/app/_layout.tsx`
```
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LibraryProvider } from '@/context/LibraryContext';
import { ReaderPrefsProvider } from '@/context/ReaderPrefsContext';
import { darkPalette } from '@/theme/tokens';

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ReaderPrefsProvider>
          <LibraryProvider>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: darkPalette.headerBg },
                headerTintColor: darkPalette.text,
                headerTitleStyle: { fontWeight: '700' },
                contentStyle: { backgroundColor: darkPalette.bg },
                headerShadowVisible: false,
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen
                name="tab/[id]"
                options={{
                  title: 'Tab Reader',
                  headerBackTitle: 'Back',
                }}
              />
            </Stack>
          </LibraryProvider>
        </ReaderPrefsProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

```


---
## FILE: `apps/mobile/src/app/tab/[id].tsx`
```
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getDifficultyLabel, isGuitarProFormat } from '@vgtab/shared';
import { AsciiTabReader } from '@/components/AsciiTabReader';
import { GuitarProViewer } from '@/components/GuitarProViewer';
import { useLibrary } from '@/context/LibraryContext';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { fetchTabDetail, getLocalFixtureBinary } from '@/lib/api';
import {
  darkPalette,
  getConsoleBadgeStyle,
  getDifficultyBadgeStyle,
} from '@/theme/tokens';

export default function TabReaderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const decodedId = params.id ? decodeURIComponent(params.id) : '';
  const { isFavorite, toggleFavorite, getOfflineTab, getOfflineBinary } = useLibrary();
  const { palette, isDarkMode } = useReaderPrefs();

  const offlineTab = decodedId ? getOfflineTab(decodedId) : null;
  const [localBinary, setLocalBinary] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['tab-detail', decodedId],
    queryFn: () => fetchTabDetail(decodedId),
    enabled:
      Boolean(decodedId) &&
      !offlineTab?.rawContent &&
      !offlineTab?.fileUrl &&
      !decodedId.startsWith('import:'),
  });

  const tab = offlineTab ?? data?.tab ?? null;

  useEffect(() => {
    let active = true;
    if (tab && isGuitarProFormat(tab.format)) {
      const embedded = getLocalFixtureBinary(tab.id);
      if (embedded) {
        setLocalBinary(embedded);
        return;
      }
      getOfflineBinary(tab.id).then((b64) => {
        if (active && b64) setLocalBinary(b64);
      });
    }
    return () => {
      active = false;
    };
  }, [tab, getOfflineBinary]);

  const favored = tab ? isFavorite(tab.id) : false;

  const headerInfo = tab ? (
    <View
      style={[
        styles.metaCard,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={styles.badgeRow}>
        <View
          style={[
            styles.consoleBadge,
            {
              backgroundColor: getConsoleBadgeStyle(tab.console).bg,
              borderColor: getConsoleBadgeStyle(tab.console).border,
            },
          ]}
        >
          <Text
            style={[
              styles.consoleText,
              { color: getConsoleBadgeStyle(tab.console).fg },
            ]}
          >
            {tab.console}
          </Text>
        </View>
        <Text style={[styles.tuningText, { color: palette.textMuted }]}>
          {tab.tuning}
        </Text>
      </View>

      <Text style={[styles.songTitle, { color: palette.text }]}>{tab.songTitle}</Text>
      <Text style={[styles.gameTitle, { color: palette.accent }]}>{tab.game}</Text>

      {tab.difficulty !== null || tab.qualityRating !== null ? (
        <View style={styles.ratingsRow}>
          {tab.difficulty !== null && tab.difficulty !== undefined ? (
            <View
              style={[
                styles.ratingPill,
                {
                  backgroundColor: getDifficultyBadgeStyle(tab.difficulty).bg,
                  borderColor: getDifficultyBadgeStyle(tab.difficulty).border,
                  borderStyle: tab.difficultyEstimated ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text
                style={[
                  styles.ratingText,
                  { color: getDifficultyBadgeStyle(tab.difficulty).fg },
                ]}
              >
                {tab.difficultyEstimated ? 'Est. Difficulty: ~' : 'Difficulty: '}
                {tab.difficulty.toFixed(1)} ({getDifficultyLabel(tab.difficulty)})
              </Text>
            </View>
          ) : null}

          {tab.qualityRating !== null && tab.qualityRating !== undefined ? (
            <View style={styles.qualityPill}>
              <Ionicons name="star" size={12} color="#FBBF24" />
              <Text style={styles.qualityText}>
                {tab.qualityRating.toFixed(1)} / 5 Quality
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.attributionRow}>
        <Text style={[styles.authorText, { color: palette.textSecondary }]}>
          By {tab.author}
        </Text>

        {tab.sourceUrl ? (
          <Pressable
            onPress={() => Linking.openURL(tab.sourceUrl).catch(() => undefined)}
            style={styles.sourceLink}
          >
            <Text style={[styles.sourceLinkText, { color: palette.accent }]}>
              {tab.source}
            </Text>
            <Ionicons name="open-outline" size={12} color={palette.accent} />
          </Pressable>
        ) : (
          <Text style={[styles.authorText, { color: palette.textMuted }]}>
            {tab.source}
          </Text>
        )}
      </View>
    </View>
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <Stack.Screen
        options={{
          title: tab?.songTitle ?? 'Tab Reader',
          headerStyle: { backgroundColor: palette.headerBg },
          headerTintColor: palette.text,
          headerRight: () =>
            tab ? (
              <Pressable
                onPress={() => toggleFavorite(tab)}
                hitSlop={10}
                style={{ paddingRight: 6 }}
                accessibilityLabel={favored ? 'Remove from favorites' : 'Save to favorites'}
                testID="reader-favorite-toggle"
              >
                <Ionicons
                  name={favored ? 'heart' : 'heart-outline'}
                  size={22}
                  color={favored ? darkPalette.heart : palette.textSecondary}
                />
              </Pressable>
            ) : null,
        }}
      />

      {!tab && isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            Loading tab…
          </Text>
        </View>
      ) : !tab || error ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={30} color={darkPalette.warning} />
          <Text style={[styles.errorTitle, { color: palette.text }]}>
            Could not load this tab
          </Text>
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            {error instanceof Error ? error.message : 'Tab unavailable offline.'}
          </Text>
        </View>
      ) : isGuitarProFormat(tab.format) ? (
        <View style={{ flex: 1 }}>
          <View style={styles.gpHeaderPad}>{headerInfo}</View>
          <GuitarProViewer
            fileUrl={tab.fileUrl}
            base64Data={localBinary}
            title={tab.songTitle}
            isDarkMode={isDarkMode}
          />
        </View>
      ) : (
        <AsciiTabReader
          rawContent={tab.rawContent ?? 'No ASCII tablature content available.'}
          title={tab.songTitle}
          tuningHint={tab.tuning}
          headerSlot={headerInfo}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  gpHeaderPad: {
    paddingHorizontal: 12,
    paddingTop: 10,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  metaCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 5,
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  consoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  consoleText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  tuningText: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },
  songTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 2,
  },
  gameTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  ratingsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  ratingPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
  },
  qualityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDE68A',
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  authorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  sourceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sourceLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
});

```


---
## FILE: `apps/mobile/src/components/AsciiTabReader.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GUITAR_VOICES,
  calculateMaxCharsPerLine,
  compileAsciiToAlphaTex,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaffWithRanges,
  type BarCursorAnchor,
  type PlaybackFeel,
  type ReflowChunkMeasureRange,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import { monoFontFamily } from '@/theme/tokens';
import {
  HiddenSynthBridge,
  type HiddenSynthBridgeHandle,
} from './HiddenSynthBridge';

const KEEP_AWAKE_TAG = 'vgtab-ascii-reader';

interface AsciiTabReaderProps {
  rawContent: string;
  title?: string;
  tuningHint?: string;
  headerSlot?: React.ReactNode;
}

function isSectionHeader(line: string): boolean {
  const trimmed = line.trim();
  return (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    /^(Intro|Verse|Chorus|Bridge|Outro|Solo|Main Theme|Part \d+)/i.test(trimmed)
  );
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function interpolateAnchorCol(anchors: BarCursorAnchor[], progress: number): number {
  if (anchors.length === 0) return 0;
  if (progress <= anchors[0].progress) return anchors[0].col;
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    if (progress <= curr.progress) {
      const span = Math.max(0.0001, curr.progress - prev.progress);
      return prev.col + ((progress - prev.progress) / span) * (curr.col - prev.col);
    }
  }
  return anchors[anchors.length - 1].col;
}

export function AsciiTabReader({
  rawContent,
  title,
  tuningHint,
  headerSlot,
}: AsciiTabReaderProps) {
  const {
    palette,
    fontSize,
    isDarkMode,
    keepAwake,
    autoScrollSpeed,
    incrementFontSize,
    decrementFontSize,
    toggleDarkMode,
    toggleKeepAwake,
    setAutoScrollSpeed,
  } = useReaderPrefs();

  const insets = useSafeAreaInsets();
  const [containerWidth, setContainerWidth] = useState(390);
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);

  // Audio synthesis state
  const synthRef = useRef<HiddenSynthBridgeHandle>(null);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);
  const [voiceId, setVoiceId] = useState<(typeof GUITAR_VOICES)[number]['id']>('steel');
  const [feel, setFeel] = useState<PlaybackFeel>('normal');
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [chunkWidths, setChunkWidths] = useState<Record<string, number>>({});
  const smoothPlayback = useSmoothPlayback(isPlayingAudio);
  const activeBarIndex = smoothPlayback.barIndex;

  const selectedVoice =
    GUITAR_VOICES.find((v) => v.id === voiceId) ?? GUITAR_VOICES[0];

  const compiled = useMemo(
    () =>
      compileAsciiToAlphaTex(rawContent, {
        title: title ?? 'VGTab ASCII Preview',
        tuningHint,
        program: selectedVoice.program,
        feel,
      }),
    [rawContent, title, tuningHint, selectedVoice.program, feel],
  );

  const [bpm, setBpm] = useState(compiled.detectedBpm || 110);
  useEffect(() => {
    setBpm(compiled.detectedBpm || 110);
  }, [compiled.detectedBpm]);

  // Apply live BPM changes smoothly via playbackSpeed multiplier (no score reload!)
  useEffect(() => {
    if (!playerReady) return;
    const base = Math.max(40, compiled.detectedBpm || 110);
    synthRef.current?.setSpeed(bpm / base);
  }, [bpm, compiled.detectedBpm, playerReady]);

  const chunkYOffsetsRef = useRef<Record<string, number>>({});
  const lastScrolledChunkRef = useRef<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const maxScrollRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const speedRef = useRef(autoScrollSpeed);

  useEffect(() => {
    speedRef.current = autoScrollSpeed;
  }, [autoScrollSpeed]);

  // Keep-screen-awake effect (safely guarded on web)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (keepAwake || isPlayingAudio) {
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    } else {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [keepAwake, isPlayingAudio]);

  // Smooth requestAnimationFrame manual auto-scroll loop
  useEffect(() => {
    if (!isAutoScrolling) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const dtSec = Math.min(0.1, (now - lastFrameTimeRef.current) / 1000);
      lastFrameTimeRef.current = now;

      const maxOffset = Math.max(0, contentHeightRef.current - viewportHeightRef.current);
      maxScrollRef.current = maxOffset;

      const nextY = scrollOffsetRef.current + speedRef.current * dtSec;
      if (maxOffset > 0 && nextY >= maxOffset) {
        scrollOffsetRef.current = maxOffset;
        scrollRef.current?.scrollTo({ y: maxOffset, animated: false });
        setIsAutoScrolling(false);
        return;
      }

      scrollOffsetRef.current = nextY;
      scrollRef.current?.scrollTo({ y: nextY, animated: false });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isAutoScrolling]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0) {
      setContainerWidth(width);
      viewportHeightRef.current = event.nativeEvent.layout.height;
    }
  }, []);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  const effectiveWidth = Math.min(containerWidth, 920);
  const maxCharsPerLine = useMemo(
    () => calculateMaxCharsPerLine(effectiveWidth, fontSize, 52, 0.62),
    [effectiveWidth, fontSize],
  );

  const parsedBlocks = useMemo(() => parseAsciiTab(rawContent), [rawContent]);

  const renderedBlocks = useMemo(() => {
    type RenderedItem =
      | { key: string; type: 'text'; lines: string[]; blockIndex: number }
      | {
          key: string;
          type: 'staff';
          text: string;
          blockIndex: number;
          isFirstChunk: boolean;
          prefixWidth: number;
          totalCols: number;
          ranges: ReflowChunkMeasureRange[];
        };
    const out: RenderedItem[] = [];
    parsedBlocks.forEach((block, idx) => {
      if (block.type === 'text') {
        out.push({ key: `text-${idx}`, type: 'text', lines: block.lines, blockIndex: idx });
        return;
      }
      const chunks = reflowStaffWithRanges(block, maxCharsPerLine);
      chunks.forEach((chunk, chunkIdx) => {
        out.push({
          key: `staff-${idx}-${chunkIdx}`,
          type: 'staff',
          text: formatStaffBlock(chunk.staff),
          blockIndex: idx,
          isFirstChunk: chunkIdx === 0,
          prefixWidth: chunk.prefixWidth,
          totalCols: chunk.totalCols,
          ranges: chunk.ranges,
        });
      });
    });
    return out;
  }, [parsedBlocks, maxCharsPerLine]);

  // Resolve exact active chunk, measure range, and sliding horizontal playhead column
  const activeCursor = useMemo(() => {
    if (
      activeBarIndex < 0 ||
      activeBarIndex >= compiled.barToStaffMap.length ||
      (!isPlayingAudio && smoothPlayback.smoothTimeMs <= 0)
    ) {
      return null;
    }

    const mapping = compiled.barToStaffMap[activeBarIndex];
    const origCol =
      mapping.anchors && mapping.anchors.length > 0
        ? interpolateAnchorCol(mapping.anchors, smoothPlayback.smoothBarProgress)
        : mapping.startCol +
          smoothPlayback.smoothBarProgress * Math.max(1, mapping.endCol - mapping.startCol);

    for (const item of renderedBlocks) {
      if (item.type !== 'staff' || item.blockIndex !== mapping.staffIndex) continue;
      for (const range of item.ranges) {
        if (range.measureIndex !== mapping.measureIndex) continue;
        const isLastColInMeasure = origCol >= range.origEndCol && origCol <= mapping.endCol;
        if (
          (origCol >= range.origStartCol && origCol < range.origEndCol) ||
          (isLastColInMeasure && origCol === range.origEndCol)
        ) {
          const rangeSpan = Math.max(1, range.origEndCol - range.origStartCol);
          const localRatio = Math.max(0, Math.min(1, (origCol - range.origStartCol) / rangeSpan));
          const textCol = range.textStartCol + localRatio * (range.textEndCol - range.textStartCol);
          return {
            chunkKey: item.key,
            totalCols: Math.max(1, item.totalCols),
            rangeStartFraction: range.textStartCol / Math.max(1, item.totalCols),
            cursorFraction: textCol / Math.max(1, item.totalCols),
            measureProgress: localRatio,
          };
        }
      }
    }

    // Fallback: highlight the first chunk belonging to the active staff
    const fallback = renderedBlocks.find(
      (item) => item.type === 'staff' && item.blockIndex === mapping.staffIndex,
    );
    if (fallback && fallback.type === 'staff') {
      const startFrac = fallback.prefixWidth / Math.max(1, fallback.totalCols);
      return {
        chunkKey: fallback.key,
        totalCols: Math.max(1, fallback.totalCols),
        rangeStartFraction: startFrac,
        cursorFraction: startFrac + smoothPlayback.smoothBarProgress * (1 - startFrac),
        measureProgress: smoothPlayback.smoothBarProgress,
      };
    }

    return null;
  }, [
    activeBarIndex,
    compiled.barToStaffMap,
    isPlayingAudio,
    renderedBlocks,
    smoothPlayback.smoothBarProgress,
    smoothPlayback.smoothTimeMs,
  ]);

  const activeChunkKey = activeCursor?.chunkKey ?? null;

  // Auto-scroll smoothly only when the active chunk drifts outside the visible band
  useEffect(() => {
    if (!isPlayingAudio || !activeChunkKey) {
      if (!isPlayingAudio) lastScrolledChunkRef.current = null;
      return;
    }
    if (lastScrolledChunkRef.current === activeChunkKey) return;
    const targetY = chunkYOffsetsRef.current[activeChunkKey];
    if (typeof targetY === 'number') {
      lastScrolledChunkRef.current = activeChunkKey;
      const viewTop = scrollOffsetRef.current;
      const viewBottom = viewTop + Math.max(200, viewportHeightRef.current);
      if (targetY < viewTop + 24 || targetY > viewBottom - 160) {
        const desiredY = Math.max(0, targetY - 64);
        scrollRef.current?.scrollTo({ y: desiredY, animated: true });
      }
    }
  }, [isPlayingAudio, activeChunkKey]);

  const displayEndMs =
    smoothPlayback.smoothEndMs > 0
      ? smoothPlayback.smoothEndMs
      : compiled.estimatedDurationSec * 1000;
  const songProgress =
    displayEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / displayEndMs))
      : 0;

  const lineHeight = Math.round(fontSize * 1.42);
  const hasAudio = Boolean(compiled.alphaTex);

  const handleToggleAudio = () => {
    if (!hasAudio || !playerReady) return;
    if (!isPlayingAudio) {
      // Stop silent manual scroll so audio cursor owns scrolling cleanly
      setIsAutoScrolling(false);
      setAudioDrawerOpen(true);
    }
    synthRef.current?.playPause();
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]} onLayout={handleLayout}>
      {/* Headless alphaTab AlphaSynth audio engine */}
      {hasAudio ? (
        <HiddenSynthBridge
          ref={synthRef}
          alphaTex={compiled.alphaTex}
          looping={looping}
          metronome={metronome}
          countIn={countIn}
          onPlayerReady={setPlayerReady}
          onPlayingChange={setIsPlayingAudio}
          onCursorChange={smoothPlayback.updateFromEngine}
          onError={(msg) => setAudioError(msg)}
        />
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { maxWidth: 920 }]}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          if (isAutoScrolling) setIsAutoScrolling(false);
        }}
        onContentSizeChange={(_, h) => {
          contentHeightRef.current = h;
        }}
        testID="ascii-tab-scrollview"
      >
        {headerSlot}

        <View style={styles.tabMetaBar}>
          <Text style={[styles.tabMetaText, { color: palette.textMuted }]}>
            Reflow: {maxCharsPerLine} cols/line • {fontSize}px
          </Text>
          {hasAudio ? (
            <Text
              style={[
                styles.tabMetaText,
                { color: audioError ? palette.warning : palette.accentAlt },
              ]}
              numberOfLines={1}
            >
              {audioError
                ? `Audio error: ${audioError}`
                : playerReady
                  ? `Audio: ${compiled.totalBars} bars`
                  : 'Loading audio…'}
            </Text>
          ) : null}
        </View>

        <View style={styles.blocksWrap}>
          {renderedBlocks.map((item) => {
            if (item.type === 'text') {
              return (
                <View key={item.key} style={styles.textBlock}>
                  {item.lines.map((line, i) => {
                    const isHeader = isSectionHeader(line);
                    return (
                      <Text
                        key={i}
                        style={[
                          styles.proseLine,
                          {
                            color: isHeader ? palette.sectionHeader : palette.textSecondary,
                            fontSize: isHeader ? fontSize + 1 : fontSize,
                            fontWeight: isHeader ? '700' : '400',
                            lineHeight: Math.round((isHeader ? fontSize + 1 : fontSize) * 1.45),
                          },
                        ]}
                      >
                        {line.length > 0 ? line : ' '}
                      </Text>
                    );
                  })}
                </View>
              );
            }

            const isActiveChunk = activeCursor?.chunkKey === item.key;
            const innerW = chunkWidths[item.key] ?? 0;
            const sweepStartPx =
              isActiveChunk && innerW > 0 ? activeCursor.rangeStartFraction * innerW : 0;
            const cursorPx =
              isActiveChunk && innerW > 0 ? activeCursor.cursorFraction * innerW : 0;

            return (
              <View
                key={item.key}
                onLayout={(ev) => {
                  chunkYOffsetsRef.current[item.key] = ev.nativeEvent.layout.y;
                }}
                style={[
                  styles.staffCard,
                  {
                    backgroundColor: palette.tabStaffBg,
                    borderColor: isActiveChunk ? palette.accent : palette.border,
                    borderLeftColor: isActiveChunk
                      ? palette.accentAlt
                      : palette.tabStaffBorder,
                  },
                ]}
              >
                {isActiveChunk ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.chunkTopProgressTrack,
                      { backgroundColor: palette.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.chunkTopProgressFill,
                        {
                          width: `${Math.round(activeCursor.measureProgress * 1000) / 10}%`,
                          backgroundColor: palette.accentAlt,
                        },
                      ]}
                    />
                  </View>
                ) : null}

                <View
                  style={styles.staffInner}
                  onLayout={(ev) => {
                    const w = ev.nativeEvent.layout.width;
                    if (w > 0 && Math.abs((chunkWidths[item.key] ?? 0) - w) > 0.5) {
                      setChunkWidths((prev) => ({ ...prev, [item.key]: w }));
                    }
                  }}
                >
                  {isActiveChunk && innerW > 0 ? (
                    <>
                      <View
                        pointerEvents="none"
                        style={[
                          styles.playheadSweep,
                          {
                            left: sweepStartPx,
                            width: Math.max(0, cursorPx - sweepStartPx),
                            backgroundColor: isDarkMode
                              ? 'rgba(74, 222, 128, 0.14)'
                              : 'rgba(2, 132, 199, 0.12)',
                          },
                        ]}
                      />
                      <View
                        pointerEvents="none"
                        style={[
                          styles.playheadLine,
                          {
                            left: Math.max(0, cursorPx - 1),
                            backgroundColor: palette.accentAlt,
                            shadowColor: palette.accentAlt,
                          },
                        ]}
                      />
                    </>
                  ) : null}
                  <Text
                    selectable
                    style={[
                      styles.staffText,
                      {
                        color: palette.tabText,
                        fontSize,
                        lineHeight,
                        fontFamily: monoFontFamily,
                      },
                    ]}
                    testID="ascii-staff-chunk"
                  >
                    {item.text}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Reader Toolbar + Collapsible Audio Drawer */}
      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: palette.toolbarBg,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        {/* Always-visible smooth sliding song progress bar along the top edge of toolbar */}
        {hasAudio && (isPlayingAudio || smoothPlayback.smoothTimeMs > 0 || audioDrawerOpen) ? (
          <View
            pointerEvents="none"
            style={[styles.edgeProgressTrack, { backgroundColor: palette.border }]}
          >
            <View
              style={[
                styles.edgeProgressFill,
                {
                  width: `${Math.round(songProgress * 1000) / 10}%`,
                  backgroundColor: palette.accentAlt,
                },
              ]}
            />
          </View>
        ) : null}

        {audioDrawerOpen && hasAudio ? (
          <View
            style={[
              styles.audioDrawer,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.drawerHeader}>
              <Text style={[styles.drawerTitle, { color: palette.text }]}>
                Tab Audio Preview
              </Text>
              <Text style={[styles.drawerMeta, { color: palette.textMuted }]}>
                {activeBarIndex >= 0
                  ? `Bar ${activeBarIndex + 1}/${compiled.totalBars}`
                  : `${compiled.totalBars} bars`}
                {' • '}
                {formatMs(smoothPlayback.smoothTimeMs)} / {formatMs(displayEndMs)}
              </Text>
            </View>

            {/* Scrubbable song progress slider */}
            <View style={styles.scrubRow}>
              <Text style={[styles.scrubTime, { color: palette.textMuted }]}>
                {formatMs(smoothPlayback.smoothTimeMs)}
              </Text>
              <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={Math.max(1000, displayEndMs)}
                value={Math.min(smoothPlayback.smoothTimeMs, Math.max(1000, displayEndMs))}
                disabled={!playerReady}
                onSlidingStart={(val) => smoothPlayback.previewSeekMs(val)}
                onValueChange={(val) => smoothPlayback.previewSeekMs(val)}
                onSlidingComplete={(val) => {
                  synthRef.current?.seekTime(val);
                  smoothPlayback.finishSeek();
                }}
                minimumTrackTintColor={palette.accentAlt}
                maximumTrackTintColor={palette.border}
                thumbTintColor={palette.accentAlt}
                accessibilityLabel="Song playback progress"
              />
              <Text style={[styles.scrubTime, { color: palette.textMuted, textAlign: 'right' }]}>
                {formatMs(displayEndMs)}
              </Text>
            </View>

            {audioError ? (
              <Text style={{ fontSize: 11, color: palette.warning }} numberOfLines={2}>
                {audioError}
              </Text>
            ) : null}

            {/* Voice Picker */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipStrip}
            >
              {GUITAR_VOICES.map((v) => {
                const active = v.id === voiceId;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => setVoiceId(v.id)}
                    style={[
                      styles.miniChip,
                      {
                        borderColor: active ? palette.accent : palette.border,
                        backgroundColor: active ? palette.accentSoft : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: active ? palette.accent : palette.textSecondary,
                      }}
                    >
                      {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Feel & Playback Toggles */}
            <View style={styles.drawerControlsRow}>
              <View style={styles.feelGroup}>
                {([
                  ['half', 'Half'],
                  ['normal', '1×'],
                  ['double', '2×'],
                ] as const).map(([val, label]) => {
                  const active = feel === val;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => setFeel(val)}
                      style={[
                        styles.miniChip,
                        {
                          borderColor: active ? palette.accentAlt : palette.border,
                          backgroundColor: active
                            ? 'rgba(74, 222, 128, 0.14)'
                            : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: active ? palette.accentAlt : palette.textMuted,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.feelGroup}>
                <Pressable
                  onPress={() => {
                    synthRef.current?.stop();
                    smoothPlayback.reset();
                  }}
                  style={[styles.miniChip, { borderColor: palette.border }]}
                  accessibilityLabel="Stop audio"
                >
                  <Ionicons name="stop" size={13} color={palette.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={() => setLooping((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: looping ? palette.accent : palette.border,
                      backgroundColor: looping ? palette.accentSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel="Toggle loop"
                >
                  <Ionicons
                    name="repeat"
                    size={13}
                    color={looping ? palette.accent : palette.textMuted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => setMetronome((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: metronome ? palette.accentAlt : palette.border,
                      backgroundColor: metronome
                        ? 'rgba(74, 222, 128, 0.14)'
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: metronome ? palette.accentAlt : palette.textMuted,
                    }}
                  >
                    Met
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCountIn((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: countIn ? palette.accent : palette.border,
                      backgroundColor: countIn ? palette.accentSoft : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: countIn ? palette.accent : palette.textMuted,
                    }}
                  >
                    1-4
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* BPM Slider */}
            <View style={styles.sliderRow}>
              <Ionicons name="musical-note-outline" size={14} color={palette.accent} />
              <Text style={[styles.speedLabel, { color: palette.textMuted }]}>BPM</Text>
              <Slider
                style={styles.slider}
                minimumValue={40}
                maximumValue={220}
                step={2}
                value={bpm}
                onValueChange={setBpm}
                minimumTrackTintColor={palette.accentAlt}
                maximumTrackTintColor={palette.border}
                thumbTintColor={palette.accentAlt}
              />
              <Text style={[styles.speedValue, { color: palette.text }]}>{bpm}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.toolbarRow}>
          {/* Play Audio Button */}
          {hasAudio ? (
            <Pressable
              onPress={handleToggleAudio}
              disabled={!playerReady}
              style={[
                styles.playButton,
                {
                  backgroundColor: isPlayingAudio
                    ? palette.accentAlt
                    : 'rgba(74, 222, 128, 0.14)',
                  borderColor: palette.accentAlt,
                  opacity: playerReady ? 1 : 0.5,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={isPlayingAudio ? 'Pause tab audio' : 'Play tab audio'}
              testID="audio-play-toggle"
            >
              <Ionicons
                name={isPlayingAudio ? 'pause' : 'musical-notes'}
                size={15}
                color={isPlayingAudio ? '#0B0E14' : palette.accentAlt}
              />
              <Text
                style={[
                  styles.playButtonText,
                  { color: isPlayingAudio ? '#0B0E14' : palette.accentAlt },
                ]}
              >
                {isPlayingAudio ? 'Pause' : 'Play'}
              </Text>
            </Pressable>
          ) : null}

          {/* Manual Silent Auto-Scroll */}
          <Pressable
            onPress={() => {
              if (!isAutoScrolling && isPlayingAudio) {
                synthRef.current?.playPause();
              }
              setIsAutoScrolling((v) => !v);
            }}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: isAutoScrolling ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
              },
              pressed && { opacity: 0.8 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={isAutoScrolling ? 'Pause auto-scroll' : 'Play auto-scroll'}
            testID="autoscroll-toggle"
          >
            <Ionicons
              name={isAutoScrolling ? 'pause' : 'play'}
              size={14}
              color={isAutoScrolling ? '#0B0E14' : palette.accent}
            />
            <Text
              style={[
                styles.playButtonText,
                { color: isAutoScrolling ? '#0B0E14' : palette.accent },
              ]}
            >
              {isAutoScrolling ? 'Stop' : 'Scroll'}
            </Text>
          </Pressable>

          {/* Font size A- / A+ */}
          <View style={styles.fontControls}>
            <Pressable
              onPress={decrementFontSize}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Decrease font size"
              testID="font-decrease"
            >
              <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A−</Text>
            </Pressable>
            <Text
              style={[styles.fontSizeReadout, { color: palette.textMuted }]}
              testID="font-size-readout"
            >
              {fontSize}
            </Text>
            <Pressable
              onPress={incrementFontSize}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Increase font size"
              testID="font-increase"
            >
              <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A+</Text>
            </Pressable>
          </View>

          {/* Audio Drawer, Keep Awake & Theme */}
          <View style={styles.toggles}>
            {hasAudio ? (
              <Pressable
                onPress={() => setAudioDrawerOpen((v) => !v)}
                style={[
                  styles.toolIconBtn,
                  {
                    borderColor: audioDrawerOpen ? palette.accent : palette.border,
                    backgroundColor: audioDrawerOpen ? palette.accentSoft : 'transparent',
                  },
                ]}
                accessibilityLabel="Toggle audio settings drawer"
              >
                <Ionicons
                  name="options-outline"
                  size={15}
                  color={audioDrawerOpen ? palette.accent : palette.textSecondary}
                />
              </Pressable>
            ) : null}

            <Pressable
              onPress={toggleKeepAwake}
              style={[
                styles.toolIconBtn,
                {
                  borderColor: keepAwake ? palette.accentAlt : palette.border,
                  backgroundColor: keepAwake ? 'rgba(74, 222, 128, 0.14)' : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Toggle keep screen awake"
              testID="keep-awake-toggle"
            >
              <Ionicons
                name={keepAwake ? 'sunny' : 'sunny-outline'}
                size={15}
                color={keepAwake ? palette.accentAlt : palette.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={toggleDarkMode}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Toggle dark or light reader theme"
              testID="theme-toggle"
            >
              <Ionicons
                name={isDarkMode ? 'moon' : 'contrast-outline'}
                size={15}
                color={palette.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {/* Scroll speed slider row (hidden while audio drawer is open to save height) */}
        {!audioDrawerOpen ? (
          <View style={styles.sliderRow}>
            <Ionicons name="speedometer-outline" size={14} color={palette.textMuted} />
            <Text style={[styles.speedLabel, { color: palette.textMuted }]}>Speed</Text>
            <Slider
              style={styles.slider}
              minimumValue={10}
              maximumValue={100}
              step={2}
              value={autoScrollSpeed}
              onValueChange={setAutoScrollSpeed}
              minimumTrackTintColor={palette.accent}
              maximumTrackTintColor={palette.border}
              thumbTintColor={palette.accent}
              accessibilityLabel="Auto-scroll speed"
            />
            <Text style={[styles.speedValue, { color: palette.textSecondary }]}>
              {autoScrollSpeed}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  scrollView: { flex: 1, width: '100%' },
  scrollContent: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 24,
  },
  tabMetaBar: {
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tabMetaText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  blocksWrap: { gap: 12, width: '100%' },
  textBlock: { gap: 2, paddingHorizontal: 2 },
  proseLine: { fontWeight: '400' },
  staffCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingVertical: 10,
    paddingHorizontal: 10,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  chunkTopProgressTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  chunkTopProgressFill: {
    height: '100%',
  },
  staffInner: {
    alignSelf: 'flex-start',
    position: 'relative',
  },
  playheadSweep: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    borderRadius: 2,
  },
  playheadLine: {
    position: 'absolute',
    top: -5,
    bottom: -5,
    width: 2.5,
    borderRadius: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 4,
  },
  staffText: { includeFontPadding: false },
  bottomSpacer: { height: 140 },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 6,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
    zIndex: 5,
  },
  edgeProgressFill: {
    height: '100%',
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scrubTime: {
    fontSize: 10,
    fontWeight: '700',
    minWidth: 30,
  },
  audioDrawer: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drawerTitle: { fontSize: 12, fontWeight: '800' },
  drawerMeta: { fontSize: 11, fontWeight: '600' },
  chipStrip: { flexDirection: 'row', gap: 6 },
  drawerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  feelGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniChip: {
    height: 28,
    minWidth: 32,
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  playButtonText: { fontSize: 12, fontWeight: '700' },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fontSizeReadout: { fontSize: 11, fontWeight: '600', minWidth: 18, textAlign: 'center' },
  toggles: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  toolIconBtn: {
    height: 30,
    minWidth: 30,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontBtnLabel: { fontSize: 12, fontWeight: '700' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  speedLabel: { fontSize: 11, fontWeight: '600' },
  slider: { flex: 1, height: 26 },
  speedValue: { fontSize: 11, fontWeight: '700', minWidth: 28, textAlign: 'right' },
});

```


---
## FILE: `apps/mobile/src/components/DiscoveryCards.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  type ConsoleSummary,
} from '@vgtab/shared';
import { darkPalette } from '@/theme/tokens';

interface SystemsGridProps {
  consoles: ConsoleSummary[];
  numColumns: number;
  onSelectConsole: (name: string) => void;
}

export function SystemsGrid({
  consoles,
  numColumns,
  onSelectConsole,
}: SystemsGridProps) {
  const countMap = new Map<string, number>();
  for (const c of consoles) countMap.set(c.name.toLowerCase(), c.count);

  const cardWidth =
    numColumns >= 4 ? '23.5%' : numColumns === 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        All systems shown — tap any console to browse cached or live tabs.
      </Text>
      <View style={styles.grid}>
        {CONSOLE_CATALOG.map((def) => {
          const count = countMap.get(def.name.toLowerCase()) ?? 0;
          return (
            <Pressable
              key={def.name}
              onPress={() => onSelectConsole(def.name)}
              style={({ pressed }) => [
                styles.systemCard,
                { width: cardWidth, borderLeftColor: def.accentColor },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.cardTopRow}>
                <View
                  style={[
                    styles.systemPill,
                    { backgroundColor: `${def.accentColor}22`, borderColor: `${def.accentColor}66` },
                  ]}
                >
                  <Text style={[styles.systemPillText, { color: def.accentColor }]}>
                    {def.shortLabel}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={darkPalette.textMuted}
                />
              </View>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {def.name}
              </Text>
              <Text style={styles.cardMeta}>
                {count > 0 ? `${count} cached` : 'Tap to load live'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface SeriesGridProps {
  numColumns: number;
  seriesCounts: Record<string, number>;
  onSelectSeries: (seriesId: string) => void;
}

export function SeriesGrid({
  numColumns,
  seriesCounts,
  onSelectSeries,
}: SeriesGridProps) {
  const cardWidth =
    numColumns >= 4 ? '23.5%' : numColumns === 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        Jump straight into classic game franchises.
      </Text>
      <View style={styles.grid}>
        {SERIES_CATALOG.map((series) => {
          const count = seriesCounts[series.id] ?? 0;
          return (
            <Pressable
              key={series.id}
              onPress={() => onSelectSeries(series.id)}
              style={({ pressed }) => [
                styles.seriesCard,
                { width: cardWidth },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[styles.accentStripe, { backgroundColor: series.accentColor }]}
              />
              <View style={styles.seriesBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {series.shortLabel}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {count > 0 ? `${count} cached tabs` : 'Browse live'}
                </Text>
              </View>
              <Ionicons
                name="musical-note-outline"
                size={16}
                color={series.accentColor}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface GenresGridProps {
  numColumns: number;
  genreCounts: Record<string, number>;
  onSelectGenre: (genreId: string) => void;
}

export function GenresGrid({
  numColumns,
  genreCounts,
  onSelectGenre,
}: GenresGridProps) {
  const cardWidth = numColumns >= 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        Explore soundtracks by genre and vibe.
      </Text>
      <View style={styles.grid}>
        {GENRE_CATALOG.map((genre) => {
          const count = genreCounts[genre.id] ?? 0;
          return (
            <Pressable
              key={genre.id}
              onPress={() => onSelectGenre(genre.id)}
              style={({ pressed }) => [
                styles.genreCard,
                {
                  width: cardWidth,
                  backgroundColor: `${genre.accentColor}1C`,
                  borderColor: `${genre.accentColor}55`,
                },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.genreIconCircle,
                  { backgroundColor: `${genre.accentColor}2A` },
                ]}
              >
                <Ionicons
                  name={genre.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={genre.accentColor}
                />
              </View>
              <Text style={styles.genreTitle} numberOfLines={1}>
                {genre.name}
              </Text>
              <Text style={styles.genreDesc} numberOfLines={2}>
                {genre.description}
              </Text>
              <Text style={[styles.genreCount, { color: genre.accentColor }]}>
                {count > 0 ? `${count} cached` : 'Explore'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  gridWrap: {
    paddingBottom: 28,
    gap: 10,
  },
  sectionHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pressed: {
    opacity: 0.78,
  },
  systemCard: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderLeftWidth: 3,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  systemPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  systemPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: darkPalette.text,
  },
  cardMeta: {
    fontSize: 11,
    color: darkPalette.textMuted,
    fontWeight: '600',
  },
  seriesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  accentStripe: {
    width: 4,
    height: '100%',
    minHeight: 34,
    borderRadius: 2,
  },
  seriesBody: {
    flex: 1,
    gap: 2,
  },
  genreCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    minHeight: 132,
  },
  genreIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genreTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: darkPalette.text,
    marginTop: 2,
  },
  genreDesc: {
    fontSize: 11,
    lineHeight: 15,
    color: darkPalette.textSecondary,
    flex: 1,
  },
  genreCount: {
    fontSize: 11,
    fontWeight: '800',
  },
});

```


---
## FILE: `apps/mobile/src/components/FilterChips.tsx`
```
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { darkPalette } from '@/theme/tokens';

interface FilterChipsProps {
  items: string[];
  selected: string;
  onSelect: (item: string) => void;
  accessibilityLabel?: string;
}

export function FilterChips({
  items,
  selected,
  onSelect,
  accessibilityLabel,
}: FilterChipsProps) {
  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={accessibilityLabel}
      >
        {items.map((item) => {
          const active = item === selected;
          return (
            <Pressable
              key={item}
              onPress={() => onSelect(item)}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipActive,
                pressed && styles.chipPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.label, active && styles.labelActive]}>{item}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  chipActive: {
    backgroundColor: darkPalette.accentSoft,
    borderColor: darkPalette.accent,
  },
  chipPressed: {
    opacity: 0.78,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  labelActive: {
    color: darkPalette.accent,
  },
});

```


---
## FILE: `apps/mobile/src/components/FilterSheetModal.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DifficultyTier } from '@vgtab/shared';
import { darkPalette } from '@/theme/tokens';

const FORMAT_OPTIONS = ['All', 'ASCII', 'Guitar Pro'];
const DIFFICULTY_OPTIONS: DifficultyTier[] = [
  'All',
  'Beginner',
  'Intermediate',
  'Advanced',
];
const SORT_OPTIONS = ['Default', 'Easy → Hard', 'Hard → Easy', 'Top Rated'];

interface FilterSheetModalProps {
  visible: boolean;
  onClose: () => void;
  consoleOptions: string[];
  selectedConsole: string;
  onSelectConsole: (val: string) => void;
  selectedFormat: string;
  onSelectFormat: (val: string) => void;
  selectedDifficulty: DifficultyTier;
  onSelectDifficulty: (val: DifficultyTier) => void;
  selectedSortLabel: string;
  onSelectSortLabel: (val: string) => void;
  onReset: () => void;
}

export function FilterSheetModal({
  visible,
  onClose,
  consoleOptions,
  selectedConsole,
  onSelectConsole,
  selectedFormat,
  onSelectFormat,
  selectedDifficulty,
  onSelectDifficulty,
  selectedSortLabel,
  onSelectSortLabel,
  onReset,
}: FilterSheetModalProps) {
  const insets = useSafeAreaInsets();

  const renderChipGroup = (
    items: string[],
    selected: string,
    onSelect: (val: string) => void,
  ) => (
    <View style={styles.chipWrap}>
      {items.map((item) => {
        const active = item === selected;
        return (
          <Pressable
            key={item}
            onPress={() => onSelect(item)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>
              {item}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Filters &amp; Sort</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={darkPalette.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>Sort Order</Text>
            {renderChipGroup(SORT_OPTIONS, selectedSortLabel, onSelectSortLabel)}

            <Text style={styles.sectionLabel}>Format</Text>
            {renderChipGroup(FORMAT_OPTIONS, selectedFormat, onSelectFormat)}

            <Text style={styles.sectionLabel}>Difficulty</Text>
            {renderChipGroup(
              DIFFICULTY_OPTIONS,
              selectedDifficulty,
              (v) => onSelectDifficulty(v as DifficultyTier),
            )}

            <Text style={styles.sectionLabel}>System / Console</Text>
            {renderChipGroup(consoleOptions, selectedConsole, onSelectConsole)}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={onReset} style={styles.resetBtn}>
              <Text style={styles.resetText}>Reset All</Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.applyBtn}>
              <Text style={styles.applyText}>Show Results</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheet: {
    backgroundColor: darkPalette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: darkPalette.border,
    maxHeight: '82%',
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: darkPalette.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: darkPalette.text,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.bg,
  },
  chipActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  chipTextActive: {
    color: darkPalette.accent,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 6,
  },
  resetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    fontSize: 14,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  applyBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: darkPalette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#120F0C',
  },
});

```


---
## FILE: `apps/mobile/src/components/GuitarProViewer.native.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import { resolveApiAssetUrl } from '@/lib/api';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import type { GuitarProViewerProps } from './GuitarProViewer';

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Android/iOS Guitar Pro Viewer powered by bundled offline alphaTab + sonivox.sf3
 * inside react-native-webview (`WebAudioScriptProcessor` for reliable Android audio).
 */
export function GuitarProViewer({
  fileUrl,
  base64Data,
  title,
  isDarkMode,
}: GuitarProViewerProps) {
  const { palette, toggleDarkMode } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebView>(null);

  const [ready, setReady] = useState(false);
  const [loadingScore, setLoadingScore] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const smoothPlayback = useSmoothPlayback(playing);

  const inlineHtml = useMemo(() => buildAlphaTabHtml(isDarkMode, { headless: false }), []);

  const sendToWebView = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(JSON.stringify(payload));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabReceive && window.__vgtabReceive(${serialized}); true;`,
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (base64Data) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadBase64', payload: base64Data });
    } else if (fileUrl) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadUrl', payload: resolveApiAssetUrl(fileUrl) });
    } else {
      setLoadingScore(false);
      setError('No Guitar Pro file source provided.');
    }
  }, [ready, base64Data, fileUrl, sendToWebView]);

  useEffect(() => {
    if (!ready) return;
    sendToWebView({ type: 'setTheme', dark: isDarkMode });
  }, [ready, isDarkMode, sendToWebView]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        playing?: boolean;
        barIndex?: number;
        barProgress?: number;
        barDurationMs?: number;
        playbackSpeed?: number;
        totalBars?: number;
        currentTime?: number;
        endTime?: number;
        message?: string;
      };
      if (msg.type === 'ready') setReady(true);
      else if (msg.type === 'rendered') setLoadingScore(false);
      else if (msg.type === 'playerReady') setPlayerReady(true);
      else if (msg.type === 'playerState') setPlaying(Boolean(msg.playing));
      else if (msg.type === 'position') {
        smoothPlayback.updateFromEngine({
          currentTime: msg.currentTime ?? 0,
          endTime: msg.endTime ?? 0,
          barIndex: msg.barIndex ?? -1,
          barProgress: msg.barProgress ?? 0,
          barDurationMs: msg.barDurationMs ?? 2000,
          playbackSpeed: msg.playbackSpeed ?? 1,
          totalBars: msg.totalBars ?? 0,
        });
      } else if (msg.type === 'error') {
        setLoadingScore(false);
        setError(msg.message ?? 'Failed to render Guitar Pro file.');
      }
    } catch {
      // Ignore malformed messages
    }
  }, [smoothPlayback.updateFromEngine]);

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.webviewWrap}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          mediaPlaybackRequiresUserAction={false}
          source={{ html: inlineHtml, baseUrl: 'file:///android_asset/alphatab/' }}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="always"
          onMessage={handleMessage}
          style={{ flex: 1, backgroundColor: palette.bg }}
        />

        {loadingScore && !error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>
              Rendering {title}…
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <Ionicons name="alert-circle-outline" size={28} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Guitar Pro Preview Unavailable
            </Text>
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>{error}</Text>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: palette.toolbarBg,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[styles.edgeProgressTrack, { backgroundColor: palette.border }]}
        >
          <View
            style={[
              styles.edgeProgressFill,
              {
                width: `${Math.round(songProgress * 1000) / 10}%`,
                backgroundColor: palette.accentAlt,
              },
            ]}
          />
        </View>

        <View style={styles.progressRow}>
          <Text style={[styles.progressTime, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, smoothPlayback.smoothEndMs)}
            value={Math.min(
              smoothPlayback.smoothTimeMs,
              Math.max(1000, smoothPlayback.smoothEndMs),
            )}
            disabled={!playerReady}
            onSlidingStart={(v) => smoothPlayback.previewSeekMs(v)}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              sendToWebView({ type: 'seekTime', payload: v });
              smoothPlayback.finishSeek();
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
            accessibilityLabel="Guitar Pro playback progress"
          />
          <Text style={[styles.progressTime, { color: palette.textMuted, textAlign: 'right' }]}>
            {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={() => sendToWebView({ type: 'playPause' })}
            disabled={!playerReady}
            style={[
              styles.playBtn,
              {
                backgroundColor: playing ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
                opacity: playerReady ? 1 : 0.5,
              },
            ]}
          >
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={16}
              color={playing ? '#0B0E14' : palette.accent}
            />
            <Text style={[styles.playLabel, { color: playing ? '#0B0E14' : palette.accent }]}>
              {playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              sendToWebView({ type: 'stop' });
              smoothPlayback.reset();
            }}
            disabled={!playerReady}
            style={[styles.iconBtn, { borderColor: palette.border, opacity: playerReady ? 1 : 0.5 }]}
          >
            <Ionicons name="stop" size={15} color={palette.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !looping;
              setLooping(next);
              sendToWebView({ type: 'setLoop', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: looping ? palette.accent : palette.border,
                backgroundColor: looping ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !metronome;
              setMetronome(next);
              sendToWebView({ type: 'setMetronome', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: metronome ? palette.accentAlt : palette.border,
                backgroundColor: metronome ? 'rgba(74, 222, 128, 0.14)' : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !countIn;
              setCountIn(next);
              sendToWebView({ type: 'setCountIn', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: countIn ? palette.accent : palette.border,
                backgroundColor: countIn ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border, marginLeft: 'auto' }]}
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={15}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.tempoRow}>
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>
            {smoothPlayback.totalBars > 0 && smoothPlayback.barIndex >= 0
              ? `Bar ${smoothPlayback.barIndex + 1}/${smoothPlayback.totalBars}`
              : 'Tempo'}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              sendToWebView({ type: 'setSpeed', payload: v });
            }}
            minimumTrackTintColor={palette.accent}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accent}
          />
          <Text style={[styles.tempoValue, { color: palette.textSecondary }]}>
            {Math.round(tempoScale * 100)}%
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  webviewWrap: { flex: 1, position: 'relative' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  errorTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  overlayText: { fontSize: 13, textAlign: 'center' },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 4,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
  },
  edgeProgressFill: {
    height: '100%',
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressTime: { fontSize: 10, fontWeight: '700', minWidth: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  playLabel: { fontSize: 13, fontWeight: '700' },
  iconBtn: {
    height: 32,
    width: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tempoLabel: { fontSize: 11, fontWeight: '600', minWidth: 66 },
  slider: { flex: 1, height: 28 },
  tempoValue: { fontSize: 11, fontWeight: '700', minWidth: 36, textAlign: 'right' },
});

```


---
## FILE: `apps/mobile/src/components/GuitarProViewer.tsx`
```
export interface GuitarProViewerProps {
  fileUrl?: string | null;
  base64Data?: string | null;
  title: string;
  isDarkMode: boolean;
}

export { GuitarProViewer } from './GuitarProViewer.web';

```


---
## FILE: `apps/mobile/src/components/GuitarProViewer.web.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { resolveApiAssetUrl } from '@/lib/api';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import type { GuitarProViewerProps } from './GuitarProViewer';

let alphaTabScriptPromise: Promise<any> | null = null;

export function loadAlphaTabBrowserScript(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable'));
  }
  const win = window as any;
  if (win.alphaTab?.AlphaTabApi) {
    return Promise.resolve(win.alphaTab);
  }
  if (alphaTabScriptPromise) return alphaTabScriptPromise;

  alphaTabScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-vgtab-alphatab]');
    if (existing) {
      existing.addEventListener('load', () => resolve(win.alphaTab));
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load local alphaTab script')),
      );
      return;
    }

    const script = document.createElement('script');
    script.src = '/alphatab/alphaTab.min.js';
    script.async = true;
    script.setAttribute('data-vgtab-alphatab', '1');
    script.onload = () => {
      if (win.alphaTab?.AlphaTabApi) {
        resolve(win.alphaTab);
      } else {
        reject(new Error('alphaTab loaded without exposing window.alphaTab'));
      }
    };
    script.onerror = () => {
      alphaTabScriptPromise = null;
      reject(new Error('Failed to load /alphatab/alphaTab.min.js'));
    };
    document.head.appendChild(script);
  });

  return alphaTabScriptPromise;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Web Guitar Pro Viewer powered by local UMD alphaTab + bundled offline sonivox.sf3.
 */
export function GuitarProViewer({
  fileUrl,
  base64Data,
  title,
  isDarkMode,
}: GuitarProViewerProps) {
  const { palette, toggleDarkMode } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [scoreMeta, setScoreMeta] = useState<{ title?: string; tempo?: number } | null>(null);
  const smoothPlayback = useSmoothPlayback(playing);
  const updateSmoothRef = useRef(smoothPlayback.updateFromEngine);
  updateSmoothRef.current = smoothPlayback.updateFromEngine;
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let lastWidth = 0;

    async function mountAlphaTab() {
      if (!hostRef.current) return;
      setStatus('loading');
      setErrorMsg(null);
      setPlayerReady(false);
      setPlaying(false);

      try {
        const alphaTab = await loadAlphaTabBrowserScript();
        if (disposed || !hostRef.current) return;

        hostRef.current.innerHTML = '';

        const containerW = hostRef.current.clientWidth || 360;
        const responsiveScale = containerW < 500 ? 0.65 : 0.92;

        const api = new alphaTab.AlphaTabApi(hostRef.current, {
          core: {
            engine: 'svg',
            useWorkers: false,
            fontDirectory: '/alphatab/font/',
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: responsiveScale,
            stretchForce: 0.85,
            padding: [16, 8, 16, 8],
            resources: {
              mainGlyphColor: isDarkMode ? '#E2E8F0' : '#0F172A',
              secondaryGlyphColor: isDarkMode ? '#94A3B8' : '#475569',
              staffLineColor: isDarkMode ? '#475569' : '#64748B',
              barSeparatorColor: isDarkMode ? '#64748B' : '#334155',
              scoreInfoColor: isDarkMode ? '#F1F5F9' : '#0F172A',
              barNumberColor: isDarkMode ? '#38BDF8' : '#0284C7',
            },
          },
          player: {
            enablePlayer: true,
            enableCursor: true,
            enableUserInteraction: true,
            soundFont: '/alphatab/soundfont/sonivox.sf3',
            scrollMode: alphaTab.ScrollMode.Off,
          },
        });

        apiRef.current = api;

        api.renderFinished.on(() => {
          if (!disposed) setStatus('ready');
        });
        api.scoreLoaded.on((score: any) => {
          if (!disposed) setScoreMeta({ title: score.title, tempo: score.tempo });
          const mbs: any[] = score?.masterBars ?? [];
          barStartsRef.current = mbs.map((mb) => mb.start || 0);
          barDurationsRef.current = mbs.map((mb) => {
            try {
              return mb.calculateDuration ? mb.calculateDuration() : 3840;
            } catch {
              return 3840;
            }
          });
          if (mbs.length > 0) {
            const last = mbs.length - 1;
            totalTicksRef.current =
              (barStartsRef.current[last] || 0) + (barDurationsRef.current[last] || 3840);
          } else {
            totalTicksRef.current = 0;
          }
        });
        api.playerReady.on(() => {
          if (!disposed) setPlayerReady(true);
        });
        api.playerStateChanged.on((e: any) => {
          if (!disposed) setPlaying(e.state === 1);
        });
        api.playerPositionChanged.on((e: any) => {
          if (!disposed) {
            const currentTime = e.currentTime || 0;
            const endTime = e.endTime || 0;
            const tick = e.currentTick || 0;
            const endTick = e.endTick || totalTicksRef.current || 1;
            const starts = barStartsRef.current;
            let barIndex = -1;
            let barProgress = 0;
            let barDurationMs = 2000;
            if (starts.length > 0) {
              barIndex = 0;
              for (let i = 0; i < starts.length; i++) {
                if (starts[i] <= tick) barIndex = i;
                else break;
              }
              const startTick = starts[barIndex] || 0;
              const nextTick =
                barIndex + 1 < starts.length
                  ? starts[barIndex + 1]
                  : Math.max(endTick, totalTicksRef.current, startTick + (barDurationsRef.current[barIndex] || 3840));
              const spanTicks = Math.max(1, nextTick - startTick);
              barProgress = Math.max(0, Math.min(1, (tick - startTick) / spanTicks));
              if (endTime > 0 && endTick > 0) {
                barDurationMs = Math.max(200, (spanTicks / endTick) * endTime);
              }
            }
            updateSmoothRef.current({
              currentTime,
              endTime,
              barIndex,
              barProgress,
              barDurationMs,
              playbackSpeed: api.playbackSpeed || 1,
              totalBars: starts.length,
            });
          }
        });
        api.error.on((err: unknown) => {
          if (!disposed) {
            setStatus('error');
            setErrorMsg(err instanceof Error ? err.message : String(err));
          }
        });

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver((entries) => {
            const w = Math.round(entries[0]?.contentRect?.width ?? 0);
            if (w > 0 && Math.abs(w - lastWidth) > 8) {
              lastWidth = w;
              try {
                api.render();
              } catch {
                // Ignore transient resize errors
              }
            }
          });
          resizeObserver.observe(hostRef.current);
        }

        if (base64Data) {
          const binary = atob(base64Data);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          api.load(bytes);
        } else if (fileUrl) {
          const resolvedUrl = resolveApiAssetUrl(fileUrl);
          const res = await fetch(resolvedUrl);
          if (!res.ok) {
            throw new Error(`Failed to fetch Guitar Pro file (HTTP ${res.status})`);
          }
          const buffer = await res.arrayBuffer();
          api.load(new Uint8Array(buffer));
        } else {
          throw new Error('No Guitar Pro file source provided.');
        }
      } catch (err) {
        if (!disposed) {
          setStatus('error');
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }
    }

    mountAlphaTab();

    return () => {
      disposed = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (apiRef.current) {
        try {
          apiRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        apiRef.current = null;
      }
    };
  }, [fileUrl, base64Data, isDarkMode]);

  const handleTogglePlay = () => {
    const api = apiRef.current;
    if (!api || !playerReady) return;
    api.playPause();
  };

  const handleStop = () => {
    apiRef.current?.stop();
    smoothPlayback.reset();
  };

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  const handleToggleLoop = () => {
    const next = !looping;
    setLooping(next);
    if (apiRef.current) apiRef.current.isLooping = next;
  };

  const handleToggleMetronome = () => {
    const next = !metronome;
    setMetronome(next);
    if (apiRef.current) apiRef.current.metronomeVolume = next ? 1 : 0;
  };

  const handleToggleCountIn = () => {
    const next = !countIn;
    setCountIn(next);
    if (apiRef.current) apiRef.current.countInVolume = next ? 1 : 0;
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View
          style={[
            styles.metaBanner,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="musical-notes-outline" size={16} color={palette.accentAlt} />
          <Text style={[styles.metaText, { color: palette.textSecondary }]}>
            {scoreMeta?.title || title}
            {scoreMeta?.tempo ? ` • ${Math.round(scoreMeta.tempo * tempoScale)} BPM` : ''}
            {playerReady ? ' • Audio Ready' : ' • Loading SoundFont…'}
          </Text>
          <Text style={[styles.timeText, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)} / {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        {status === 'loading' ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.stateText, { color: palette.textMuted }]}>
              Rendering Guitar Pro score…
            </Text>
          </View>
        ) : null}

        {status === 'error' ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: palette.surface, borderColor: palette.warning },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={24} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Could not render Guitar Pro file
            </Text>
            <Text style={[styles.stateText, { color: palette.textMuted }]}>{errorMsg}</Text>
          </View>
        ) : null}

        <View
          style={[
            styles.scoreCard,
            { backgroundColor: palette.tabStaffBg, borderColor: palette.border },
          ]}
        >
          <div
            ref={hostRef}
            style={{ width: '100%', minHeight: 240, overflowX: 'hidden' }}
          />
        </View>
      </ScrollView>

      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: palette.toolbarBg,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[styles.edgeProgressTrack, { backgroundColor: palette.border }]}
        >
          <View
            style={[
              styles.edgeProgressFill,
              {
                width: `${Math.round(songProgress * 1000) / 10}%`,
                backgroundColor: palette.accentAlt,
              },
            ]}
          />
        </View>

        <View style={styles.progressRow}>
          <Text style={[styles.progressTime, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, smoothPlayback.smoothEndMs)}
            value={Math.min(
              smoothPlayback.smoothTimeMs,
              Math.max(1000, smoothPlayback.smoothEndMs),
            )}
            disabled={!playerReady}
            onSlidingStart={(v) => smoothPlayback.previewSeekMs(v)}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              if (apiRef.current) apiRef.current.timePosition = Math.max(0, v);
              smoothPlayback.finishSeek();
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
            accessibilityLabel="Guitar Pro playback progress"
          />
          <Text style={[styles.progressTime, { color: palette.textMuted, textAlign: 'right' }]}>
            {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={handleTogglePlay}
            disabled={!playerReady}
            style={[
              styles.playBtn,
              {
                backgroundColor: playing ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
                opacity: playerReady ? 1 : 0.5,
              },
            ]}
          >
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={16}
              color={playing ? '#0B0E14' : palette.accent}
            />
            <Text style={[styles.playLabel, { color: playing ? '#0B0E14' : palette.accent }]}>
              {playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleStop}
            disabled={!playerReady}
            style={[styles.iconBtn, { borderColor: palette.border, opacity: playerReady ? 1 : 0.5 }]}
            accessibilityLabel="Stop and reset"
          >
            <Ionicons name="stop" size={15} color={palette.textSecondary} />
          </Pressable>

          <Pressable
            onPress={handleToggleLoop}
            style={[
              styles.chipBtn,
              {
                borderColor: looping ? palette.accent : palette.border,
                backgroundColor: looping ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>

          <Pressable
            onPress={handleToggleMetronome}
            style={[
              styles.chipBtn,
              {
                borderColor: metronome ? palette.accentAlt : palette.border,
                backgroundColor: metronome ? 'rgba(74, 222, 128, 0.14)' : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle metronome"
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleCountIn}
            style={[
              styles.chipBtn,
              {
                borderColor: countIn ? palette.accent : palette.border,
                backgroundColor: countIn ? palette.accentSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle count-in"
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border, marginLeft: 'auto' }]}
            accessibilityLabel="Toggle dark or light reader theme"
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={15}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.tempoRow}>
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>Tempo</Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              if (apiRef.current) apiRef.current.playbackSpeed = v;
            }}
            minimumTrackTintColor={palette.accent}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accent}
          />
          <Text style={[styles.tempoValue, { color: palette.textSecondary }]}>
            {Math.round(tempoScale * 100)}%
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  scroll: { flex: 1 },
  scrollContent: {
    padding: 12,
    gap: 10,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  metaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaText: { fontSize: 12, fontWeight: '600', flex: 1 },
  timeText: { fontSize: 11, fontWeight: '700' },
  scoreCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
    width: '100%',
    overflow: 'hidden',
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  stateText: { fontSize: 13, textAlign: 'center' },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 15, fontWeight: '700' },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 4,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
  },
  edgeProgressFill: {
    height: '100%',
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressTime: { fontSize: 10, fontWeight: '700', minWidth: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  playLabel: { fontSize: 13, fontWeight: '700' },
  iconBtn: {
    height: 32,
    width: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tempoLabel: { fontSize: 11, fontWeight: '600' },
  slider: { flex: 1, height: 28 },
  tempoValue: { fontSize: 11, fontWeight: '700', minWidth: 36, textAlign: 'right' },
});

```


---
## FILE: `apps/mobile/src/components/HiddenSynthBridge.native.tsx`
```
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import type {
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps,
} from './HiddenSynthBridge';

/**
 * Headless Android/iOS AlphaSynth bridge powered by bundled `sonivox.sf3`.
 * Renders zero visible UI while playing compiled alphaTex from ASCII tabs
 * and streaming bar/time cursor updates back to `AsciiTabReader`.
 */
export const HiddenSynthBridge = forwardRef<
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps
>(function HiddenSynthBridge(
  {
    alphaTex,
    looping,
    metronome,
    countIn,
    onPlayerReady,
    onPlayingChange,
    onBarChange,
    onPositionChange,
    onCursorChange,
    onError,
  },
  ref,
) {
  const webViewRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);

  const inlineHtml = useMemo(
    () => buildAlphaTabHtml(true, { headless: true }),
    [],
  );

  const send = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(JSON.stringify(payload));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabReceive && window.__vgtabReceive(${serialized}); true;`,
    );
  }, []);

  useImperativeHandle(ref, () => ({
    playPause: () => send({ type: 'playPause' }),
    stop: () => send({ type: 'stop' }),
    seekTime: (ms: number) => send({ type: 'seekTime', payload: Math.max(0, ms) }),
    setLoop: (v: boolean) => send({ type: 'setLoop', payload: v }),
    setMetronome: (v: boolean) => send({ type: 'setMetronome', payload: v }),
    setCountIn: (v: boolean) => send({ type: 'setCountIn', payload: v }),
    setSpeed: (v: number) => send({ type: 'setSpeed', payload: v }),
  }));

  useEffect(() => {
    if (!ready || !alphaTex) return;
    send({ type: 'loadAlphaTex', payload: alphaTex });
  }, [ready, alphaTex, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setLoop', payload: looping });
  }, [ready, looping, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setMetronome', payload: metronome });
  }, [ready, metronome, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setCountIn', payload: countIn });
  }, [ready, countIn, send]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as {
          type: string;
          playing?: boolean;
          barIndex?: number;
          barProgress?: number;
          barDurationMs?: number;
          playbackSpeed?: number;
          totalBars?: number;
          currentTime?: number;
          endTime?: number;
          message?: string;
        };
        if (msg.type === 'ready') setReady(true);
        else if (msg.type === 'playerReady') onPlayerReady?.(true);
        else if (msg.type === 'playerState') onPlayingChange?.(Boolean(msg.playing));
        else if (msg.type === 'barChanged') onBarChange?.(msg.barIndex ?? -1);
        else if (msg.type === 'position') {
          onPositionChange?.(msg.currentTime ?? 0, msg.endTime ?? 0);
          onCursorChange?.({
            currentTime: msg.currentTime ?? 0,
            endTime: msg.endTime ?? 0,
            barIndex: msg.barIndex ?? -1,
            barProgress: msg.barProgress ?? 0,
            barDurationMs: msg.barDurationMs ?? 2000,
            playbackSpeed: msg.playbackSpeed ?? 1,
            totalBars: msg.totalBars ?? 0,
          });
        } else if (msg.type === 'error') {
          onError?.(msg.message ?? 'Synth error');
        }
      } catch {
        // Ignore malformed messages
      }
    },
    [onPlayerReady, onPlayingChange, onBarChange, onPositionChange, onCursorChange, onError],
  );

  if (!alphaTex) return null;

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        mediaPlaybackRequiresUserAction={false}
        source={{ html: inlineHtml, baseUrl: 'file:///android_asset/alphatab/' }}
        javaScriptEnabled
        domStorageEnabled
        onMessage={handleMessage}
        style={styles.webview}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -10,
    top: -10,
    overflow: 'hidden',
  },
  webview: {
    width: 1,
    height: 1,
  },
});

```


---
## FILE: `apps/mobile/src/components/HiddenSynthBridge.tsx`
```
export interface SynthCursorState {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  totalBars: number;
}

export interface HiddenSynthBridgeHandle {
  playPause: () => void;
  stop: () => void;
  seekTime: (ms: number) => void;
  setLoop: (loop: boolean) => void;
  setMetronome: (on: boolean) => void;
  setCountIn: (on: boolean) => void;
  setSpeed: (speed: number) => void;
}

export interface HiddenSynthBridgeProps {
  alphaTex: string | null;
  looping: boolean;
  metronome: boolean;
  countIn: boolean;
  onPlayerReady?: (ready: boolean) => void;
  onPlayingChange?: (playing: boolean) => void;
  onBarChange?: (barIndex: number) => void;
  onPositionChange?: (currentMs: number, endMs: number) => void;
  onCursorChange?: (cursor: SynthCursorState) => void;
  onError?: (message: string) => void;
}

export { HiddenSynthBridge } from './HiddenSynthBridge.web';

```


---
## FILE: `apps/mobile/src/components/HiddenSynthBridge.web.tsx`
```
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps,
} from './HiddenSynthBridge';
import { loadAlphaTabBrowserScript } from './GuitarProViewer.web';

/**
 * Headless Web AlphaSynth bridge using local UMD alphaTab + offline `sonivox.sf3`.
 */
export const HiddenSynthBridge = forwardRef<
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps
>(function HiddenSynthBridge(
  {
    alphaTex,
    looping,
    metronome,
    countIn,
    onPlayerReady,
    onPlayingChange,
    onBarChange,
    onPositionChange,
    onCursorChange,
    onError,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);
  const latestTexRef = useRef<string | null>(alphaTex);
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);
  const lastEndTimeRef = useRef<number>(0);

  latestTexRef.current = alphaTex;

  useImperativeHandle(ref, () => ({
    playPause: () => apiRef.current?.playPause(),
    stop: () => {
      apiRef.current?.stop();
      onBarChange?.(-1);
      onCursorChange?.({
        currentTime: 0,
        endTime: lastEndTimeRef.current,
        barIndex: -1,
        barProgress: 0,
        barDurationMs: 2000,
        playbackSpeed: apiRef.current?.playbackSpeed ?? 1,
        totalBars: barStartsRef.current.length,
      });
    },
    seekTime: (ms: number) => {
      if (apiRef.current) {
        apiRef.current.timePosition = Math.max(0, ms);
      }
    },
    setLoop: (v: boolean) => {
      if (apiRef.current) apiRef.current.isLooping = v;
    },
    setMetronome: (v: boolean) => {
      if (apiRef.current) apiRef.current.metronomeVolume = v ? 1 : 0;
    },
    setCountIn: (v: boolean) => {
      if (apiRef.current) apiRef.current.countInVolume = v ? 1 : 0;
    },
    setSpeed: (v: number) => {
      if (apiRef.current) apiRef.current.playbackSpeed = v;
    },
  }));

  useEffect(() => {
    let disposed = false;
    let lastBar = -1;
    let lastPosEmit = 0;

    async function mount() {
      if (!hostRef.current) return;
      try {
        const alphaTab = await loadAlphaTabBrowserScript();
        if (disposed || !hostRef.current) return;

        const api = new alphaTab.AlphaTabApi(hostRef.current, {
          core: {
            engine: 'svg',
            useWorkers: false,
            fontDirectory: '/alphatab/font/',
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: 0.5,
          },
          player: {
            enablePlayer: true,
            enableCursor: false,
            enableUserInteraction: false,
            soundFont: '/alphatab/soundfont/sonivox.sf3',
            scrollMode: alphaTab.ScrollMode.Off,
          },
        });

        apiRef.current = api;
        api.isLooping = looping;
        api.metronomeVolume = metronome ? 1 : 0;
        api.countInVolume = countIn ? 1 : 0;

        api.scoreLoaded.on((score: any) => {
          const mbs: any[] = score?.masterBars ?? [];
          barStartsRef.current = mbs.map((mb) => mb.start || 0);
          barDurationsRef.current = mbs.map((mb) => {
            try {
              return mb.calculateDuration ? mb.calculateDuration() : 3840;
            } catch {
              return 3840;
            }
          });
          if (mbs.length > 0) {
            const last = mbs.length - 1;
            totalTicksRef.current =
              (barStartsRef.current[last] || 0) + (barDurationsRef.current[last] || 3840);
          } else {
            totalTicksRef.current = 0;
          }
        });
        api.playerReady.on(() => {
          if (!disposed) onPlayerReady?.(true);
        });
        api.playerStateChanged.on((e: any) => {
          if (!disposed) onPlayingChange?.(e.state === 1);
        });
        api.playerPositionChanged.on((e: any) => {
          const now = Date.now();
          if (!disposed && now - lastPosEmit >= 50) {
            lastPosEmit = now;
            const currentTime = e.currentTime || 0;
            const endTime = e.endTime || 0;
            if (endTime > 0) lastEndTimeRef.current = endTime;
            const tick = e.currentTick || 0;
            const endTick = e.endTick || totalTicksRef.current || 1;
            const starts = barStartsRef.current;
            let barIndex = -1;
            let barProgress = 0;
            let barDurationMs = 2000;
            if (starts.length > 0) {
              barIndex = 0;
              for (let i = 0; i < starts.length; i++) {
                if (starts[i] <= tick) barIndex = i;
                else break;
              }
              const startTick = starts[barIndex] || 0;
              const nextTick =
                barIndex + 1 < starts.length
                  ? starts[barIndex + 1]
                  : Math.max(endTick, totalTicksRef.current, startTick + (barDurationsRef.current[barIndex] || 3840));
              const spanTicks = Math.max(1, nextTick - startTick);
              barProgress = Math.max(0, Math.min(1, (tick - startTick) / spanTicks));
              if (endTime > 0 && endTick > 0) {
                barDurationMs = Math.max(200, (spanTicks / endTick) * endTime);
              }
            }
            onPositionChange?.(currentTime, endTime);
            onCursorChange?.({
              currentTime,
              endTime,
              barIndex,
              barProgress,
              barDurationMs,
              playbackSpeed: api.playbackSpeed || 1,
              totalBars: starts.length,
            });
          }
        });
        api.playedBeatChanged.on((beat: any) => {
          if (disposed) return;
          const barIdx = beat?.voice?.bar?.index ?? -1;
          if (barIdx >= 0 && barIdx !== lastBar) {
            lastBar = barIdx;
            onBarChange?.(barIdx);
          }
        });
        api.error.on((err: unknown) => {
          if (!disposed) {
            onError?.(err instanceof Error ? err.message : String(err));
          }
        });

        if (latestTexRef.current) {
          api.tex(latestTexRef.current);
        }
      } catch (err) {
        if (!disposed) {
          onError?.(err instanceof Error ? err.message : String(err));
        }
      }
    }

    mount();

    return () => {
      disposed = true;
      if (apiRef.current) {
        try {
          apiRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        apiRef.current = null;
      }
    };
    // Mount once; alphaTex changes load via `api.tex()` below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (apiRef.current && alphaTex) {
      try {
        apiRef.current.tex(alphaTex);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    }
  }, [alphaTex, onError]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.isLooping = looping;
  }, [looping]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.metronomeVolume = metronome ? 1 : 0;
  }, [metronome]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.countInVolume = countIn ? 1 : 0;
  }, [countIn]);

  return (
    <div
      ref={hostRef}
      style={{
        position: 'fixed',
        width: 1,
        height: 1,
        opacity: 0,
        left: -9999,
        top: -9999,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    />
  );
});

```


---
## FILE: `apps/mobile/src/components/TabCard.tsx`
```
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getDifficultyLabel,
  isGuitarProFormat,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { darkPalette, getConsoleBadgeStyle, getDifficultyBadgeStyle } from '@/theme/tokens';

interface TabCardProps {
  tab: UnifiedTab | TabSummary;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  onDelete?: () => void;
  offlineBadge?: boolean;
  isRating?: boolean;
}

export function TabCard({
  tab,
  isFavorite,
  onPress,
  onToggleFavorite,
  onDelete,
  offlineBadge,
  isRating,
}: TabCardProps) {
  const consoleStyle = getConsoleBadgeStyle(tab.console);
  const diffStyle = getDifficultyBadgeStyle(tab.difficulty);
  const isGp = isGuitarProFormat(tab.format);
  const hasDifficulty = tab.difficulty !== null && tab.difficulty !== undefined;
  const hasQuality = tab.qualityRating !== null && tab.qualityRating !== undefined;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${tab.songTitle} from ${tab.game}`}
    >
      <View style={styles.topRow}>
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.consoleBadge,
              { backgroundColor: consoleStyle.bg, borderColor: consoleStyle.border },
            ]}
          >
            <Text style={[styles.consoleText, { color: consoleStyle.fg }]}>
              {tab.console}
            </Text>
          </View>

          <View style={[styles.formatBadge, isGp && styles.formatBadgeGp]}>
            <Text style={[styles.formatText, isGp && styles.formatTextGp]}>
              {isGp ? tab.format.toUpperCase() : 'ASCII'}
            </Text>
          </View>

          {offlineBadge ? (
            <View style={styles.offlineBadge}>
              <Ionicons name="cloud-done-outline" size={11} color={darkPalette.accentAlt} />
              <Text style={styles.offlineText}>Offline</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          {onDelete ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              hitSlop={10}
              style={styles.iconButton}
              accessibilityLabel={`Delete ${tab.songTitle}`}
            >
              <Ionicons name="trash-outline" size={18} color={darkPalette.danger} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            hitSlop={10}
            style={styles.iconButton}
            accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={20}
              color={isFavorite ? darkPalette.heart : darkPalette.textMuted}
            />
          </Pressable>
        </View>
      </View>

      <Text style={styles.songTitle} numberOfLines={2}>
        {tab.songTitle}
      </Text>
      <Text style={styles.gameTitle} numberOfLines={1}>
        {tab.game}
      </Text>

      <View style={styles.metaRow}>
        <Text style={styles.metaText} numberOfLines={1}>
          {tab.author}
        </Text>
        <Text style={styles.dot}>•</Text>
        <Text style={styles.sourceText} numberOfLines={1}>
          {tab.source}
        </Text>
      </View>

      {hasDifficulty || hasQuality || isRating ? (
        <View style={styles.ratingsRow}>
          {hasDifficulty ? (
            <View
              style={[
                styles.ratingPill,
                {
                  backgroundColor: diffStyle.bg,
                  borderColor: diffStyle.border,
                  borderStyle: tab.difficultyEstimated ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text style={[styles.ratingText, { color: diffStyle.fg }]}>
                {tab.difficultyEstimated ? '~' : ''}
                {tab.difficulty!.toFixed(1)}{' '}
                {getDifficultyLabel(tab.difficulty)}
                {tab.difficultyEstimated ? ' (Est.)' : ''}
              </Text>
            </View>
          ) : isRating ? (
            <View style={styles.estimatingPill}>
              <Text style={styles.estimatingText}>Estimating…</Text>
            </View>
          ) : null}

          {hasQuality ? (
            <View style={styles.qualityPill}>
              <Ionicons name="star" size={11} color="#FBBF24" />
              <Text style={styles.qualityText}>{tab.qualityRating!.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  cardPressed: {
    backgroundColor: darkPalette.surfaceElevated,
    borderColor: darkPalette.accent,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  consoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  consoleText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  formatBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  formatBadgeGp: {
    backgroundColor: 'rgba(74, 222, 128, 0.14)',
    borderColor: 'rgba(74, 222, 128, 0.35)',
  },
  formatText: {
    fontSize: 10,
    fontWeight: '700',
    color: darkPalette.textSecondary,
    letterSpacing: 0.5,
  },
  formatTextGp: {
    color: darkPalette.accentAlt,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(74, 222, 128, 0.1)',
  },
  offlineText: {
    fontSize: 10,
    fontWeight: '600',
    color: darkPalette.accentAlt,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    padding: 4,
  },
  songTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkPalette.text,
    marginTop: 2,
  },
  gameTitle: {
    fontSize: 13,
    color: darkPalette.accent,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    flexShrink: 1,
  },
  dot: {
    fontSize: 12,
    color: darkPalette.border,
  },
  sourceText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    flexShrink: 1,
  },
  ratingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  ratingPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
  },
  qualityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDE68A',
  },
  estimatingPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: darkPalette.border,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  estimatingText: {
    fontSize: 11,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
});

```


---
## FILE: `apps/mobile/src/context/LibraryContext.tsx`
```
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { TabSummary, UnifiedTab } from '@vgtab/shared';
import { fetchTabDetail } from '@/lib/api';
import {
  deleteBinaryForTab,
  loadBinaryForTab,
  loadStoredFavorites,
  loadStoredImports,
  saveBinaryForTab,
  saveStoredFavorites,
  saveStoredImports,
  type StoredTabRecord,
} from '@/lib/storage';

interface LibraryContextValue {
  hydrated: boolean;
  favorites: StoredTabRecord[];
  imports: StoredTabRecord[];
  isFavorite: (id: string) => boolean;
  toggleFavorite: (tabOrSummary: UnifiedTab | TabSummary) => Promise<void>;
  getOfflineTab: (id: string) => UnifiedTab | null;
  getOfflineBinary: (id: string) => Promise<string | null>;
  importTab: (tab: UnifiedTab, binaryBase64?: string) => Promise<void>;
  deleteImport: (id: string) => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function isFullTab(item: UnifiedTab | TabSummary): item is UnifiedTab {
  return 'rawContent' in item;
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [favoritesMap, setFavoritesMap] = useState<Record<string, StoredTabRecord>>({});
  const [importsMap, setImportsMap] = useState<Record<string, StoredTabRecord>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadStoredFavorites(), loadStoredImports()])
      .then(([favs, imps]) => {
        if (!active) return;
        setFavoritesMap(favs);
        setImportsMap(imps);
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const isFavorite = useCallback(
    (id: string) => Boolean(favoritesMap[id]),
    [favoritesMap],
  );

  const toggleFavorite = useCallback(
    async (tabOrSummary: UnifiedTab | TabSummary) => {
      const id = tabOrSummary.id;
      if (favoritesMap[id]) {
        const next = { ...favoritesMap };
        delete next[id];
        setFavoritesMap(next);
        await saveStoredFavorites(next);
        return;
      }

      // Ensure full content is cached locally for offline reading when favorited
      let fullTab: UnifiedTab;
      if (isFullTab(tabOrSummary) && (tabOrSummary.rawContent || tabOrSummary.fileUrl)) {
        fullTab = tabOrSummary;
      } else {
        const existingImport = importsMap[id];
        if (existingImport) {
          fullTab = existingImport.tab;
        } else {
          try {
            const detail = await fetchTabDetail(id);
            fullTab = detail.tab;
          } catch {
            fullTab = {
              id: tabOrSummary.id,
              source: tabOrSummary.source,
              sourceUrl: tabOrSummary.sourceUrl,
              game: tabOrSummary.game,
              console: tabOrSummary.console,
              songTitle: tabOrSummary.songTitle,
              author: tabOrSummary.author,
              tuning: tabOrSummary.tuning,
              format: tabOrSummary.format,
              difficulty: tabOrSummary.difficulty ?? null,
              qualityRating: tabOrSummary.qualityRating ?? null,
              rawContent: isFullTab(tabOrSummary) ? tabOrSummary.rawContent : null,
              fileUrl: tabOrSummary.fileUrl,
            };
          }
        }
      }

      const next = {
        ...favoritesMap,
        [id]: {
          tab: fullTab,
          savedAt: new Date().toISOString(),
          isImport: Boolean(importsMap[id]),
          hasLocalBinary: Boolean(importsMap[id]?.hasLocalBinary),
        },
      };
      setFavoritesMap(next);
      await saveStoredFavorites(next);
    },
    [favoritesMap, importsMap],
  );

  const getOfflineTab = useCallback(
    (id: string): UnifiedTab | null => {
      if (importsMap[id]?.tab) return importsMap[id].tab;
      if (favoritesMap[id]?.tab) {
        const t = favoritesMap[id].tab;
        if (t.rawContent || t.fileUrl || t.format !== 'ascii') return t;
      }
      return null;
    },
    [favoritesMap, importsMap],
  );

  const getOfflineBinary = useCallback(async (id: string): Promise<string | null> => {
    return loadBinaryForTab(id);
  }, []);

  const importTab = useCallback(
    async (tab: UnifiedTab, binaryBase64?: string) => {
      let hasLocalBinary = false;
      if (binaryBase64) {
        hasLocalBinary = await saveBinaryForTab(tab.id, binaryBase64);
      }

      const record: StoredTabRecord = {
        tab,
        savedAt: new Date().toISOString(),
        isImport: true,
        hasLocalBinary,
      };
      const next = {
        ...importsMap,
        [tab.id]: record,
      };
      setImportsMap(next);
      await saveStoredImports(next);
    },
    [importsMap],
  );

  const deleteImport = useCallback(
    async (id: string) => {
      const nextImports = { ...importsMap };
      delete nextImports[id];
      setImportsMap(nextImports);
      await saveStoredImports(nextImports);

      if (favoritesMap[id]?.isImport) {
        const nextFavs = { ...favoritesMap };
        delete nextFavs[id];
        setFavoritesMap(nextFavs);
        await saveStoredFavorites(nextFavs);
      }

      await deleteBinaryForTab(id);
    },
    [importsMap, favoritesMap],
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      hydrated,
      favorites: Object.values(favoritesMap).sort((a, b) =>
        b.savedAt.localeCompare(a.savedAt),
      ),
      imports: Object.values(importsMap).sort((a, b) =>
        b.savedAt.localeCompare(a.savedAt),
      ),
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
    }),
    [
      hydrated,
      favoritesMap,
      importsMap,
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used within LibraryProvider');
  return ctx;
}

```


---
## FILE: `apps/mobile/src/context/ReaderPrefsContext.tsx`
```
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { darkPalette, lightPalette, type ThemePalette } from '@/theme/tokens';

const PREFS_KEY = 'vgtab:reader-prefs:v1';

interface PersistedPrefs {
  fontSize: number;
  isDarkMode: boolean;
  keepAwake: boolean;
  autoScrollSpeed: number;
}

const DEFAULT_PREFS: PersistedPrefs = {
  fontSize: 13,
  isDarkMode: true,
  keepAwake: false,
  autoScrollSpeed: 32,
};

interface ReaderPrefsContextValue extends PersistedPrefs {
  palette: ThemePalette;
  setFontSize: (size: number) => void;
  incrementFontSize: () => void;
  decrementFontSize: () => void;
  toggleDarkMode: () => void;
  toggleKeepAwake: () => void;
  setAutoScrollSpeed: (speed: number) => void;
}

const ReaderPrefsContext = createContext<ReaderPrefsContextValue | null>(null);

export function ReaderPrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<PersistedPrefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PREFS_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
        setPrefs({
          fontSize:
            typeof parsed.fontSize === 'number'
              ? Math.min(22, Math.max(9, parsed.fontSize))
              : DEFAULT_PREFS.fontSize,
          isDarkMode:
            typeof parsed.isDarkMode === 'boolean'
              ? parsed.isDarkMode
              : DEFAULT_PREFS.isDarkMode,
          keepAwake:
            typeof parsed.keepAwake === 'boolean'
              ? parsed.keepAwake
              : DEFAULT_PREFS.keepAwake,
          autoScrollSpeed:
            typeof parsed.autoScrollSpeed === 'number'
              ? Math.min(120, Math.max(8, parsed.autoScrollSpeed))
              : DEFAULT_PREFS.autoScrollSpeed,
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => undefined);
  }, [prefs, hydrated]);

  const value = useMemo<ReaderPrefsContextValue>(
    () => ({
      ...prefs,
      palette: prefs.isDarkMode ? darkPalette : lightPalette,
      setFontSize: (size) =>
        setPrefs((p) => ({ ...p, fontSize: Math.min(22, Math.max(9, Math.round(size))) })),
      incrementFontSize: () =>
        setPrefs((p) => ({ ...p, fontSize: Math.min(22, p.fontSize + 1) })),
      decrementFontSize: () =>
        setPrefs((p) => ({ ...p, fontSize: Math.max(9, p.fontSize - 1) })),
      toggleDarkMode: () => setPrefs((p) => ({ ...p, isDarkMode: !p.isDarkMode })),
      toggleKeepAwake: () => setPrefs((p) => ({ ...p, keepAwake: !p.keepAwake })),
      setAutoScrollSpeed: (speed) =>
        setPrefs((p) => ({
          ...p,
          autoScrollSpeed: Math.min(120, Math.max(8, Math.round(speed))),
        })),
    }),
    [prefs],
  );

  return (
    <ReaderPrefsContext.Provider value={value}>
      {children}
    </ReaderPrefsContext.Provider>
  );
}

export function useReaderPrefs(): ReaderPrefsContextValue {
  const ctx = useContext(ReaderPrefsContext);
  if (!ctx) throw new Error('useReaderPrefs must be used within ReaderPrefsProvider');
  return ctx;
}

```


---
## FILE: `apps/mobile/src/lib/alphatabHtml.ts`
```
/**
 * Inline self-contained HTML page for alphaTab inside react-native-webview.
 *
 * Uses **zero-worker main-thread `alphaTab.synth.AlphaSynth`** +
 * `AlphaSynthScriptProcessorOutput` + `MidiFileGenerator` so audio synthesis
 * works 100% offline inside Android `file://` WebViews where `blob:` Web Workers
 * and `AudioWorklet` are blocked by Chromium security policy.
 */
export function buildAlphaTabHtml(
  isDarkMode: boolean,
  options: { headless?: boolean } = {},
): string {
  const headless = Boolean(options.headless);
  const bg = isDarkMode ? '#120F0C' : '#FBF6EC';
  const fg = isDarkMode ? '#FEF3C7' : '#22180F';
  const muted = isDarkMode ? '#A8947A' : '#7C6850';
  const mainGlyph = isDarkMode ? '#FDE68A' : '#22180F';
  const staffLine = isDarkMode ? '#574534' : '#9A8468';
  const barSep = isDarkMode ? '#7C634A' : '#574534';
  const accent = isDarkMode ? '#F59E0B' : '#D97706';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>VGTab Audio Engine</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      overflow-x: hidden;
      background: ${bg};
      color: ${fg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #status {
      padding: 18px;
      text-align: center;
      color: ${muted};
      font-size: 13px;
      display: ${headless ? 'none' : 'block'};
    }
    #alphaTab {
      width: 100%;
      padding: ${headless ? '0' : '8px 4px 28px'};
      ${headless ? 'height: 1px; overflow: hidden; opacity: 0;' : ''}
    }
  </style>
  <script src="file:///android_asset/alphatab/alphaTab.min.js"></script>
</head>
<body>
  <div id="status">Initializing Guitar Pro engine…</div>
  <div id="alphaTab"></div>
  <script>
    (function () {
      var statusEl = document.getElementById('status');
      var container = document.getElementById('alphaTab');
      var api = null;
      var output = null;
      var synth = null;
      var barStarts = [];
      var barDurations = [];
      var totalScoreTicks = 0;
      var lastEndTime = 0;
      var lastEndTick = 0;
      var lastBarIndex = -1;
      var lastPosEmit = 0;
      var playerReadySent = false;
      var soundFontLoaded = false;
      var midiLoaded = false;

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function checkReady() {
        if (soundFontLoaded && midiLoaded && !playerReadySent) {
          playerReadySent = true;
          post({ type: 'playerReady' });
        }
      }

      function findBarIndex(tick) {
        if (!barStarts.length) return -1;
        var idx = 0;
        for (var i = 0; i < barStarts.length; i++) {
          if (barStarts[i] <= tick) idx = i;
          else break;
        }
        return idx;
      }

      function applyTheme(dark) {
        document.body.style.background = dark ? '#120F0C' : '#FBF6EC';
        document.body.style.color = dark ? '#FEF3C7' : '#22180F';
        if (!api || ${headless ? 'true' : 'false'}) return;
        var res = api.settings.display.resources;
        res.mainGlyphColor = alphaTab.model.Color.fromJson(dark ? '#FDE68A' : '#22180F');
        res.secondaryGlyphColor = alphaTab.model.Color.fromJson(dark ? '#A8947A' : '#7C6850');
        res.staffLineColor = alphaTab.model.Color.fromJson(dark ? '#574534' : '#9A8468');
        res.barSeparatorColor = alphaTab.model.Color.fromJson(dark ? '#7C634A' : '#574534');
        res.scoreInfoColor = alphaTab.model.Color.fromJson(dark ? '#FEF3C7' : '#22180F');
        res.barNumberColor = alphaTab.model.Color.fromJson(dark ? '#F59E0B' : '#D97706');
        api.updateSettings();
        api.render();
      }

      function loadSoundFontLocal() {
        var url = 'file:///android_asset/alphatab/soundfont/sonivox.sf3';
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = function () {
          try {
            if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.byteLength > 0) {
              synth.loadSoundFont(new Uint8Array(xhr.response), false);
            } else {
              post({ type: 'error', message: 'SoundFont load empty (status ' + xhr.status + ')' });
            }
          } catch (e) {
            post({ type: 'error', message: 'SoundFont parse error: ' + (e.message || e) });
          }
        };
        xhr.onerror = function () {
          post({ type: 'error', message: 'Failed to read bundled sonivox.sf3' });
        };
        xhr.send();
      }

      function getBarMetrics(tick, endTick, endTime) {
        if (!barStarts.length) {
          return { barIndex: -1, barProgress: 0, barDurationMs: 2000 };
        }
        var idx = findBarIndex(tick);
        if (idx < 0) return { barIndex: -1, barProgress: 0, barDurationMs: 2000 };
        var startTick = barStarts[idx] || 0;
        var nextTick =
          idx + 1 < barStarts.length
            ? barStarts[idx + 1]
            : Math.max(endTick || 0, totalScoreTicks || 0, startTick + (barDurations[idx] || 3840));
        var spanTicks = Math.max(1, nextTick - startTick);
        var progress = (tick - startTick) / spanTicks;
        if (progress < 0) progress = 0;
        else if (progress > 1) progress = 1;
        var denomTicks = Math.max(1, endTick || totalScoreTicks || 1);
        var durMs = endTime > 0 ? (spanTicks / denomTicks) * endTime : 2000;
        return {
          barIndex: idx,
          barProgress: progress,
          barDurationMs: Math.max(200, durMs),
        };
      }

      function emitPosition(currentTime, endTime, currentTick, endTick, force) {
        var now = Date.now();
        if (!force && now - lastPosEmit < 50) return;
        lastPosEmit = now;
        if (endTime > 0) lastEndTime = endTime;
        if (endTick > 0) lastEndTick = endTick;
        var resolvedEndTime = endTime > 0 ? endTime : lastEndTime;
        var resolvedEndTick = endTick > 0 ? endTick : lastEndTick || totalScoreTicks;
        var metrics = getBarMetrics(currentTick || 0, resolvedEndTick || 0, resolvedEndTime || 0);
        post({
          type: 'position',
          currentTime: currentTime || 0,
          endTime: resolvedEndTime || 0,
          barIndex: metrics.barIndex,
          barProgress: metrics.barProgress,
          barDurationMs: metrics.barDurationMs,
          playbackSpeed: synth ? synth.playbackSpeed || 1 : 1,
          totalBars: barStarts.length,
        });
        if (metrics.barIndex >= 0 && metrics.barIndex !== lastBarIndex) {
          lastBarIndex = metrics.barIndex;
          post({ type: 'barChanged', barIndex: metrics.barIndex });
        }
      }

      function loadScoreIntoSynth(score) {
        try {
          midiLoaded = false;
          playerReadySent = false;
          lastBarIndex = -1;
          var mbs = score.masterBars || [];
          barStarts = mbs.map(function (mb) { return mb.start || 0; });
          barDurations = mbs.map(function (mb) {
            try { return mb.calculateDuration ? mb.calculateDuration() : 3840; } catch (e) { return 3840; }
          });
          totalScoreTicks = 0;
          if (mbs.length > 0) {
            var lastIdx = mbs.length - 1;
            totalScoreTicks = (barStarts[lastIdx] || 0) + (barDurations[lastIdx] || 3840);
          }

          var midiFile = new alphaTab.midi.MidiFile();
          var handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
          var gen = new alphaTab.midi.MidiFileGenerator(score, api.settings, handler);
          gen.generate();
          synth.loadMidiFile(midiFile);

          post({
            type: 'loaded',
            title: score.title || '',
            tempo: score.tempo || 120,
            bars: barStarts.length,
            tracks: (score.tracks || []).map(function (t) { return t.name; }),
          });
        } catch (e) {
          post({ type: 'error', message: 'MIDI build error: ' + (e.message || e) });
        }
      }

      function init() {
        if (!window.alphaTab) {
          statusEl.textContent = 'Offline alphaTab bundle unavailable.';
          post({ type: 'error', message: 'alphaTab failed to load from Android assets.' });
          return;
        }
        try {
          var viewportW = window.innerWidth || 360;
          var responsiveScale = viewportW < 500 ? 0.68 : 0.9;

          // Keep enablePlayer: false on AlphaTabApi so it NEVER tries to spawn blob: Web Workers!
          api = new alphaTab.AlphaTabApi(container, {
            core: {
              engine: 'svg',
              useWorkers: false,
              fontDirectory: 'file:///android_asset/alphatab/font/',
            },
            display: {
              layoutMode: alphaTab.LayoutMode.Page,
              scale: ${headless ? '0.5' : 'responsiveScale'},
              stretchForce: 0.85,
              padding: [12, 6, 12, 6],
              resources: {
                mainGlyphColor: '${mainGlyph}',
                secondaryGlyphColor: '${muted}',
                staffLineColor: '${staffLine}',
                barSeparatorColor: '${barSep}',
                scoreInfoColor: '${fg}',
                barNumberColor: '${accent}',
              }
            },
            player: {
              enablePlayer: false,
            }
          });

          // Main-thread zero-worker AlphaSynth engine (instant offline playback on Android!)
          output = new alphaTab.synth.AlphaSynthScriptProcessorOutput();
          synth = new alphaTab.synth.AlphaSynth(output, 500);

          synth.soundFontLoaded.on(function () {
            soundFontLoaded = true;
            checkReady();
          });
          synth.soundFontLoadFailed.on(function (err) {
            post({ type: 'error', message: 'SoundFont failed: ' + (err && err.message ? err.message : err) });
          });
          synth.midiLoaded.on(function () {
            midiLoaded = true;
            checkReady();
          });
          synth.midiLoadFailed.on(function (err) {
            post({ type: 'error', message: 'MIDI load failed: ' + (err && err.message ? err.message : err) });
          });
          synth.stateChanged.on(function (e) {
            post({ type: 'playerState', playing: e.state === 1 });
          });
          synth.positionChanged.on(function (e) {
            emitPosition(e.currentTime || 0, e.endTime || 0, e.currentTick || 0, e.endTick || 0, false);
          });

          api.renderStarted.on(function () {
            if (!${headless ? 'true' : 'false'}) {
              statusEl.textContent = 'Rendering tablature…';
              statusEl.style.display = 'block';
            }
          });
          api.renderFinished.on(function () {
            statusEl.style.display = 'none';
            post({ type: 'rendered' });
          });
          api.scoreLoaded.on(function (score) {
            loadScoreIntoSynth(score);
          });
          api.error.on(function (err) {
            statusEl.textContent = 'Unable to load audio/tablature.';
            post({ type: 'error', message: String(err && err.message ? err.message : err) });
          });

          loadSoundFontLocal();
          statusEl.textContent = 'Ready';
          post({ type: 'ready' });
        } catch (err) {
          statusEl.textContent = 'Renderer initialization failed.';
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      function resumeAudio() {
        try {
          if (output && output.activate) output.activate();
          var ctx = output && output.context;
          if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume();
        } catch (e) {}
      }

      function handleMessage(raw) {
        try {
          var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!msg || !msg.type || !api) return;
          if (msg.type === 'loadBase64') {
            var binary = atob(msg.payload);
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            api.load(bytes);
          } else if (msg.type === 'loadUrl') {
            api.load(msg.payload);
          } else if (msg.type === 'loadAlphaTex') {
            api.tex(msg.payload);
          } else if (msg.type === 'playPause') {
            resumeAudio();
            if (synth) synth.playPause();
          } else if (msg.type === 'stop') {
            if (synth) synth.stop();
            lastBarIndex = -1;
            post({ type: 'barChanged', barIndex: -1 });
            emitPosition(0, lastEndTime, 0, lastEndTick || totalScoreTicks, true);
          } else if (msg.type === 'seekTime') {
            if (synth) {
              var targetMs = Math.max(0, Number(msg.payload) || 0);
              synth.timePosition = targetMs;
              lastBarIndex = -1;
            }
          } else if (msg.type === 'setSpeed') {
            if (synth) {
              synth.playbackSpeed = Number(msg.payload) || 1;
              emitPosition(synth.timePosition || 0, lastEndTime, synth.tickPosition || 0, lastEndTick || totalScoreTicks, true);
            }
          } else if (msg.type === 'setLoop') {
            if (synth) synth.isLooping = Boolean(msg.payload);
          } else if (msg.type === 'setMetronome') {
            if (synth) synth.metronomeVolume = msg.payload ? 1 : 0;
          } else if (msg.type === 'setCountIn') {
            if (synth) synth.countInVolume = msg.payload ? 1 : 0;
          } else if (msg.type === 'setTheme') {
            applyTheme(Boolean(msg.dark));
          }
        } catch (err) {
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      window.addEventListener('message', function (e) { handleMessage(e.data); });
      document.addEventListener('message', function (e) { handleMessage(e.data); });
      window.__vgtabReceive = handleMessage;

      init();
    })();
  </script>
</body>
</html>`;
}

```


---
## FILE: `apps/mobile/src/lib/api.ts`
```
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  ConsoleSummary,
  DifficultyTier,
  GamesListResponse,
  SyncStatusResponse,
  TabSortOption,
  TabsSearchResponse,
  UnifiedTab,
} from '@vgtab/shared';
import { Platform } from 'react-native';
import { localMobileBackend } from './localBackend';

// Bumped to v2 so phones upgrading from the earlier PC-server build automatically
// switch to Standalone On-Device Mode instead of remaining stuck on an old LAN IP.
const API_URL_STORAGE_KEY = 'vgtab:remote-api-url:v2';

/**
 * Default backend mode:
 * - Native (Android / iOS): 'standalone' (runs on-device with persistent disk cache, no PC needed!)
 * - Web: 'remote' (uses apps/api Hono server because browser CORS blocks direct fetches)
 */
function resolveDefaultRemoteUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  return 'http://localhost:8787';
}

let customRemoteUrl: string | null =
  Platform.OS === 'web'
    ? resolveDefaultRemoteUrl()
    : process.env.EXPO_PUBLIC_API_URL
      ? process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')
      : null;

export function isStandaloneMode(): boolean {
  return Platform.OS !== 'web' && !customRemoteUrl;
}

export function getApiBaseUrl(): string {
  return customRemoteUrl ?? '';
}

export function getLocalFixtureBinary(tabId: string): string | null {
  if (Platform.OS === 'web') return null;
  return localMobileBackend.getLocalFixtureBinary(tabId);
}

export async function loadSavedApiBaseUrl(): Promise<string> {
  if (Platform.OS === 'web') {
    try {
      const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
      if (saved && /^https?:\/\/.+/i.test(saved.trim())) {
        customRemoteUrl = saved.trim().replace(/\/+$/, '');
      }
    } catch {
      // Keep default web URL
    }
    return customRemoteUrl ?? resolveDefaultRemoteUrl();
  }

  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && /^https?:\/\/.+/i.test(saved.trim())) {
      customRemoteUrl = saved.trim().replace(/\/+$/, '');
      return customRemoteUrl;
    }
  } catch {
    // Keep standalone mode
  }

  customRemoteUrl = process.env.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')
    : null;

  if (!customRemoteUrl) {
    await localMobileBackend.ensureInitialized();
  }
  return customRemoteUrl ?? '';
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '');
  if (!normalized) {
    await AsyncStorage.removeItem(API_URL_STORAGE_KEY).catch(() => undefined);
    if (Platform.OS === 'web') {
      customRemoteUrl = resolveDefaultRemoteUrl();
      return customRemoteUrl;
    }
    customRemoteUrl = null;
    await localMobileBackend.ensureInitialized();
    return '';
  }

  const withScheme = /^https?:\/\//i.test(normalized)
    ? normalized
    : `http://${normalized}`;
  customRemoteUrl = withScheme;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, withScheme).catch(() => undefined);
  return customRemoteUrl;
}

export function resolveApiAssetUrl(relativeOrAbsoluteUrl: string): string {
  if (/^https?:\/\//i.test(relativeOrAbsoluteUrl)) {
    return relativeOrAbsoluteUrl;
  }
  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  return `${base}${relativeOrAbsoluteUrl.startsWith('/') ? '' : '/'}${relativeOrAbsoluteUrl}`;
}

export interface SearchTabsParams {
  q?: string;
  console?: string;
  format?: string;
  source?: string;
  series?: string;
  genre?: string;
  difficulty?: DifficultyTier;
  sort?: TabSortOption;
  limit?: number;
  offset?: number;
}

export async function fetchTabs(params: SearchTabsParams = {}): Promise<TabsSearchResponse> {
  if (isStandaloneMode()) {
    return localMobileBackend.searchTabs(params);
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.console && params.console !== 'All') qs.set('console', params.console);
  if (params.format && params.format !== 'All') {
    qs.set('format', params.format === 'Guitar Pro' ? 'gp' : params.format.toLowerCase());
  }
  if (params.source && params.source !== 'All') qs.set('source', params.source);
  if (params.series) qs.set('series', params.series);
  if (params.genre) qs.set('genre', params.genre);
  if (params.difficulty && params.difficulty !== 'All') qs.set('difficulty', params.difficulty);
  if (params.sort && params.sort !== 'default') qs.set('sort', params.sort);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));

  const res = await fetch(`${base}/api/tabs?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading tabs`);
  }
  return (await res.json()) as TabsSearchResponse;
}

export async function fetchSyncStatus(): Promise<SyncStatusResponse> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    return localMobileBackend.getSyncStatus();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/sync/status`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while checking sync status`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function triggerSync(expandPages = 0): Promise<SyncStatusResponse> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    void localMobileBackend.runSync(expandPages);
    return localMobileBackend.getSyncStatus();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(expandPages > 0 ? { expandPages } : {}),
  });
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while starting sync`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function clearCacheAndResync(): Promise<SyncStatusResponse | null> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    void localMobileBackend.clearAndResync();
    return localMobileBackend.getSyncStatus();
  }
  return null;
}

export async function fetchTabDetail(id: string): Promise<{ tab: UnifiedTab; warning?: string | null }> {
  if (isStandaloneMode()) {
    return localMobileBackend.getTabDetail(id);
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/tabs/${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(`Tab not found (${res.status})`);
  }
  return (await res.json()) as { tab: UnifiedTab; warning?: string | null };
}

export async function fetchGames(consoleFilter?: string): Promise<GamesListResponse> {
  if (isStandaloneMode()) {
    return { games: [], warnings: [] };
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const qs = new URLSearchParams();
  if (consoleFilter && consoleFilter !== 'All') qs.set('console', consoleFilter);
  const res = await fetch(`${base}/api/games?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading games`);
  }
  return (await res.json()) as GamesListResponse;
}

export async function fetchConsoles(): Promise<ConsoleSummary[]> {
  if (isStandaloneMode()) {
    return localMobileBackend.listConsoles();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/consoles`);
  if (!res.ok) return [];
  const data = (await res.json()) as { consoles: ConsoleSummary[] };
  return data.consoles;
}

```


---
## FILE: `apps/mobile/src/lib/localBackend.ts`
```
import * as FileSystem from 'expo-file-system/legacy';
import {
  CONSOLE_CATALOG,
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  filterFuzzyGameMatches,
  getConsoleDefinition,
  getDifficultyRangeForTier,
  getGenreById,
  getSeriesById,
  isGuitarProFormat,
  matchesGenre,
  matchesSeries,
  normalizeConsole,
  normalizeDifficulty,
  normalizeQualityRating,
  resolveConsoleAlias,
  scoreSearchMatch,
  sortTabs,
  type ConsoleSummary,
  type DifficultyTier,
  type SyncStatusResponse,
  type TabFormat,
  type TabSortOption,
  type TabSummary,
  type TabsSearchResponse,
  type UnifiedTab,
} from '@vgtab/shared';
import { SAMPLE_VGM_GP5_BASE64 } from './sampleGp5';

const CACHE_DIR = `${FileSystem.documentDirectory ?? ''}vgtab-cache/`;
const TABS_DIR = `${CACHE_DIR}tabs/`;
const CATALOG_FILE = `${CACHE_DIR}catalog.json`;
const SYNC_STATE_FILE = `${CACHE_DIR}sync-state.json`;

const GT_BASE = 'https://gametabs.net';
const NES_WP_API = 'https://www.nesgametabs.com/guitar-tabs/wp-json/wp/v2';
const INITIAL_GT_PAGES = 12; // ~360 recent tabs (~12s polite trickle)
const MAX_INCREMENTAL_PAGES = 5;
const USER_AGENT = 'VGTab/0.1 (Standalone Mobile VGM Tab Reader)';

interface SourceState {
  initialComplete: boolean;
  lastSyncedAt: string | null;
  pagesIndexed: number;
}

interface PersistedSyncState {
  'gametabs.net': SourceState;
  'nesgametabs.com': SourceState;
}

const DEFAULT_SYNC_STATE: PersistedSyncState = {
  'gametabs.net': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
  'nesgametabs.com': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
};

const LOCAL_FIXTURES: UnifiedTab[] = [
  {
    id: 'local:zelda-oot-gerudo-valley',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley',
    game: 'The Legend of Zelda: Ocarina of Time',
    console: 'N64',
    songTitle: 'Gerudo Valley',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 4.0,
    qualityRating: 4.8,
    fileUrl: null,
    rawContent: [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley (Acoustic Fingerstyle Arrangement)',
      'Composer: Koji Kondo',
      'Tuning: Standard (E A D G B E) | Tempo: 128 BPM',
      '',
      '[Intro — Rasgueado Strum]',
      'Chords: F#m -> D -> E -> C#7',
      '',
      'e|---2-----2-2---|---2-----2-2---|---0-----0-0---|---4-----4-4---|',
      'B|---2-----2-2---|---3-----3-3---|---0-----0-0---|---2-----2-2---|',
      'G|---2-----2-2---|---2-----2-2---|---1-----1-1---|---4-----4-4---|',
      'D|---4-----4-4---|-0-------0-0---|---2-----2-2---|---3-----3-3---|',
      'A|---4-----4-4---|---------------|---2-----2-2---|-4-------4-4---|',
      'E|-2-------2-2---|---------------|-0-------0-0---|---------------|',
      '',
      '[Main Theme — Lead Melody + Bass]',
      'Play brightly near the bridge for flamenco attack.',
      '',
      'e|-----2-2-2-3-5-|--5h7p5-3-2----|--0-2-3-5-3-2--|---2-0---------|',
      'B|---2-----------|------------5--|---------------|-2-----3-2-0---|',
      'G|-2-------------|---------------|---------------|-------------2-|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|---------------|---------------|-4-------------|-2-------------|',
      'E|-2-------------|---------------|---------------|---------------|',
      '',
      '[Bridge — Fast Scale Run (Barless Section to Test Reflow)]',
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
      '',
      '[Outro — Harmonic Cadence]',
      'e|-------<12>----|---2-----------|',
      'B|-------<12>----|---2-----------|',
      'G|-------<12>----|---2-----------|',
      'D|---4-----------|---4-----------|',
      'A|---4-----------|---4-----------|',
      'E|-2-------------|-2-------------|',
    ].join('\n'),
  },
  {
    id: 'local:dkc2-stickerbush-symphony',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/donkey-kong-country-2/stickerbush-symphony',
    game: 'Donkey Kong Country 2',
    console: 'SNES',
    songTitle: 'Stickerbush Symphony',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E) — Capo 2',
    format: 'ascii',
    difficulty: 2.5,
    qualityRating: 4.6,
    fileUrl: null,
    rawContent: [
      "Game: Donkey Kong Country 2: Diddy's Kong Quest",
      'Song: Stickerbush Symphony (Bramble Blast)',
      'Composer: David Wise',
      'Capo on 2nd fret | Gentle ambient arpeggio',
      '',
      '[Ambient Intro]',
      'e|-------0-------|-------0-------|-------0-------|-------0-------|',
      'B|-----1---1-----|-----3---3-----|-----0---0-----|-----1---1-----|',
      'G|---2-------2---|---2-------2---|---1-------1---|---0-------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|---------------|-3-------------|',
      'E|---------------|---------------|-0-------------|---------------|',
      '',
      '[Melody Entry]',
      'e|-----0-3-5---3-|---5-7-8---7-5-|---3-1-0-------|-----0---------|',
      'B|---1-------1---|---------------|-1-------3-1---|---1---3-1-----|',
      'G|-2-------------|---------------|---------------|-0---------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|-3-------------|---------------|',
      'E|---------------|---------------|---------------|-3-------------|',
    ].join('\n'),
  },
  {
    id: 'local:castlevania-bloody-tears',
    source: 'local-fixtures',
    sourceUrl: 'https://www.nesgametabs.com/guitar-tabs/',
    game: "Castlevania II: Simon's Quest",
    console: 'NES',
    songTitle: 'Bloody Tears',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.5,
    qualityRating: 4.4,
    fileUrl: null,
    rawContent: [
      "Game: Castlevania II: Simon's Quest",
      'Song: Bloody Tears',
      'Composed by: Kenichi Matsubara',
      'Tempo: 152 BPM | Alternate picking throughout',
      '',
      '[Main Riff]',
      'e|-----------------------------------|-----------------------------------|',
      'B|-----------------------------------|-----------------------------------|',
      'G|---------5-4-----------------------|---------5-4-7-5-4-----------------|',
      'D|-7-7-5-7-----7-5-7---7-7-5-7-3-5-7-|-7-7-5-7-----------7-5-3-5-7-------|',
      'A|-----------------------------------|-----------------------------------|',
      'E|-----------------------------------|-----------------------------------|',
      '',
      '[Chorus Lead]',
      'e|-5--8--7--5----|-3--5--7--8----|-10--8--7--5---|-7h8p7--5----------|',
      'B|---------------|---------------|---------------|-----------8--6--5-|',
      'G|---------------|---------------|---------------|-------------------|',
      'D|---------------|---------------|---------------|-------------------|',
      'A|---------------|---------------|---------------|-------------------|',
      'E|---------------|---------------|---------------|-------------------|',
    ].join('\n'),
  },
  {
    id: 'local:sonic-green-hill-zone',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/sonic-the-hedgehog/green-hill-zone',
    game: 'Sonic the Hedgehog',
    console: 'Genesis',
    songTitle: 'Green Hill Zone',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 2.0,
    qualityRating: 4.2,
    fileUrl: null,
    rawContent: [
      'Game: Sonic the Hedgehog',
      'Song: Green Hill Zone',
      'Composer: Masato Nakamura',
      'Tuning: Standard | Upbeat swing feel',
      '',
      '[A Section — Bouncy Main Theme]',
      'e|-8---5-8-7-8---|-7-5-3-5-------|---8---5-8-7-8-|-10--8--7--5---|',
      'B|---------------|---------6-5---|---------------|---------------|',
      'G|---------------|-------------5-|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|-3-------------|-2-------------|-3-------------|-0-------------|',
      'E|---------------|---------------|---------------|---------------|',
      '',
      '[B Section — Climb]',
      'e|---7-8-10--8---|-7-5-7-8---5---|---7-8-10--12--|-10--8--7--3---|',
      'B|-8-------------|---------------|-8-------------|---------------|',
      'G|---------------|---------------|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|---------------|-0-------------|---------------|-2-------------|',
      'E|-3-------------|---------------|-3-------------|---------------|',
    ].join('\n'),
  },
  {
    id: 'local:zelda-lttp-overworld-gp5',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-a-link-to-the-past',
    game: 'The Legend of Zelda: A Link to the Past',
    console: 'SNES',
    songTitle: 'Hyrule Overworld (GP5 Demo)',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'gp5',
    difficulty: 1.5,
    qualityRating: 4.5,
    rawContent: null,
    fileUrl: null,
  },
];

// Simple per-host rate limiter (max 1 req/sec)
const hostLastAt = new Map<string, number>();
const hostQueues = new Map<string, Promise<unknown>>();

async function politeFetch(url: string, timeoutMs = 12_000): Promise<Response> {
  const host = url.match(/^https?:\/\/([^/]+)/i)?.[1]?.toLowerCase() ?? 'default';
  const prev = hostQueues.get(host) ?? Promise.resolve();

  const next = prev
    .catch(() => undefined)
    .then(async () => {
      const last = hostLastAt.get(host) ?? 0;
      const waitMs = Math.max(0, last + 1000 - Date.now());
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      hostLastAt.set(host, Date.now());

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} from ${host}`);
        return res;
      } finally {
        clearTimeout(timer);
      }
    });

  hostQueues.set(host, next);
  return next;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#039;|&#39;/g, "'")
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, ''));
}

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function safeFileKey(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function toSummary(tab: UnifiedTab, hasContent: boolean): TabSummary {
  const { rawContent: _unused, ...rest } = tab;
  return { ...rest, hasContent };
}

/**
 * Pure-TS parser for gametabs.net search/recent-tabs listing HTML (no DOM/Cheerio needed).
 */
function parseGameTabsListingHtml(html: string): TabSummary[] {
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  // Match anchor tags wrapping `.results-list-item` cards
  const cardRegex =
    /<a\b[^>]*href="([^"]*\/tabs\/([^/"?#]+)\/([^/"?#]+)\/?)"[^>]*>([\s\S]*?<div[^>]*class="[^"]*results-list-item[\s\S]*?)<\/a>/gi;

  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(html)) !== null) {
    const rawHref = m[1];
    const gameSlug = m[2];
    const songSlug = m[3];
    const cardHtml = m[4];
    const id = `gametabs:${gameSlug}/${songSlug}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const fullUrl = rawHref.startsWith('http')
      ? rawHref
      : `${GT_BASE}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;

    // Primary title line inside `.split-row-left`
    const firstSpan = cardHtml.match(/class="split-row-left"[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i);
    const primary = firstSpan ? stripTags(firstSpan[1]).replace(/\s+/g, ' ').trim() : '';

    let songTitle = primary;
    let game = '';
    const dashSplit = primary.match(/^(.+?)\s+-\s+(.+)$/);
    if (dashSplit) {
      songTitle = dashSplit[1].trim();
      game = dashSplit[2].trim();
    } else {
      game = slugToTitle(gameSlug);
      songTitle = primary || slugToTitle(songSlug);
    }

    const consoleMatch = cardHtml.match(/font-style:\s*italic[^>]*>([\s\S]*?)<\/span>/i);
    const rawConsole = consoleMatch ? stripTags(consoleMatch[1]).trim() : '';

    const tabberMatch = stripTags(cardHtml).match(/Tabber:\s*@?([^\n|·]+)/i);
    const author = tabberMatch ? tabberMatch[1].trim() : 'Community';

    let difficulty: number | null = null;
    let qualityRating: number | null = null;
    const pipRegex = /title="([^"]*rating[^"]*)"/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pipRegex.exec(cardHtml)) !== null) {
      const title = pm[1].trim();
      const dm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
      if (dm) difficulty = normalizeDifficulty(Number(dm[1]));
      const qm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
      if (qm) qualityRating = normalizeQualityRating(Number(qm[1]));
    }

    let format: TabFormat = 'ascii';
    const lowerCard = cardHtml.toLowerCase();
    if (lowerCard.includes('.gpx')) format = 'gpx';
    else if (lowerCard.includes('.gp5')) format = 'gp5';
    else if (lowerCard.includes('.gp4')) format = 'gp4';
    else if (lowerCard.includes('.gp3')) format = 'gp3';

    results.push({
      id,
      source: 'gametabs.net',
      sourceUrl: fullUrl,
      game: game || slugToTitle(gameSlug),
      console: normalizeConsole(rawConsole),
      songTitle: songTitle || slugToTitle(songSlug),
      author,
      tuning: 'Standard (E A D G B E)',
      format,
      difficulty,
      qualityRating,
      fileUrl: null,
      hasContent: false,
    });
  }

  return results;
}

/**
 * Pure-TS parser for a single gametabs.net tab page HTML.
 */
function parseGameTabsDetailHtml(html: string, id: string, sourceUrl: string): UnifiedTab | null {
  const preMatch =
    html.match(/<pre[^>]*id="tab-text-view-text"[^>]*>([\s\S]*?)<\/pre>/i) ??
    html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);

  let rawContent: string | null = null;
  if (preMatch) {
    const cleaned = decodeHtml(
      preMatch[1].replace(/<\/?span[^>]*class="[^"]*tab-print-break[^"]*"[^>]*>/gi, ''),
    )
      .replace(/<[^>]+>/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/^\n+|\n+$/g, '');
    if (cleaned.trim()) rawContent = cleaned;
  }

  // Detect downloadable GP file link if no <pre> block exists
  let gpUrl: string | null = null;
  let gpFormat: TabFormat | null = null;
  const gpMatch = html.match(/href="([^"]+\.(gpx|gp5|gp4|gp3|gp)(?:[?#"][^"]*)?)"/i);
  if (gpMatch) {
    const href = gpMatch[1];
    gpUrl = href.startsWith('http') ? href : `${GT_BASE}${href.startsWith('/') ? '' : '/'}${href}`;
    gpFormat = gpMatch[2].toLowerCase() as TabFormat;
  }

  if (!rawContent && !gpUrl) return null;

  const slugPath = id.replace(/^gametabs:/, '');
  const [gameSlug, songSlug] = slugPath.split('/');

  const h1Match = html.match(/<h1[^>]*id="tab-page-tab-name"[^>]*>([\s\S]*?)<\/h1>/i);
  let songTitle = h1Match ? stripTags(h1Match[1]).trim() : '';
  let game = '';
  let author = '';

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const titleText = stripTags(titleMatch[1]).trim();
    const parsed = titleText.match(
      /^(.+?)(?:\s+Guitar\s+Tab|\s+Bass\s+Tab|\s+Tab)?\s+-\s+(.+?)\s+\(by\s+([^)]+)\)\s*\|\s*Gametabs$/i,
    );
    if (parsed) {
      if (!songTitle) songTitle = parsed[1].trim();
      game = parsed[2].trim();
      author = parsed[3].trim();
    }
  }

  const platformMatch = stripTags(html).match(/Platform:\s*([^\n|]+)/i);
  const consoleName = normalizeConsole(platformMatch ? platformMatch[1].trim() : '');

  const tuningLinkMatch = html.match(/href="[^"]*tunings=\d+"[^>]*>([\s\S]*?)<\/a>/i);
  const rawTuning = tuningLinkMatch ? stripTags(tuningLinkMatch[1]).trim() : '';
  const tuning =
    !rawTuning || rawTuning.replace(/\s+/g, '').toUpperCase() === 'EADGBE'
      ? 'Standard (E A D G B E)'
      : rawTuning;

  // Authoritative embedded JSON ratings (never read `.how-ratings-work-dialog-example`)
  const decodedHtml = html.replace(/&quot;/g, '"');
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const diffJson = decodedHtml.match(/"average_difficulty_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i);
  const hasAuthDiff = Boolean(diffJson);
  if (diffJson && diffJson[1] !== 'null') {
    difficulty = normalizeDifficulty(Number(diffJson[1]));
  }
  const qualJson = decodedHtml.match(/"average_quality_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i);
  const hasAuthQual = Boolean(qualJson);
  if (qualJson && qualJson[1] !== 'null') {
    qualityRating = normalizeQualityRating(Number(qualJson[1]));
  }

  // Fallback to non-dialog rating pips only when embedded JSON fields are absent
  if (!hasAuthDiff || !hasAuthQual) {
    const strippedDialogs = html.replace(
      /<div[^>]*class="[^"]*(?:how-ratings-work-dialog-example|dialog)[^"]*"[\s\S]*?<\/div>/gi,
      '',
    );
    const pipRegex = /title="([^"]*rating[^"]*)"/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pipRegex.exec(strippedDialogs)) !== null) {
      const title = pm[1].trim();
      if (!hasAuthDiff && difficulty === null) {
        const dm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
        if (dm) difficulty = normalizeDifficulty(Number(dm[1]));
      }
      if (!hasAuthQual && qualityRating === null) {
        const qm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
        if (qm) qualityRating = normalizeQualityRating(Number(qm[1]));
      }
    }
  }

  return {
    id,
    source: 'gametabs.net',
    sourceUrl,
    game: game || slugToTitle(gameSlug || 'Unknown Game'),
    console: consoleName,
    songTitle: songTitle || slugToTitle(songSlug || 'Untitled'),
    author: author || 'Community',
    tuning,
    format: !rawContent && gpFormat ? gpFormat : 'ascii',
    difficulty,
    qualityRating,
    rawContent,
    fileUrl: gpUrl,
  };
}

function splitNesTitle(rawTitle: string): { game: string; songTitle: string; author: string } {
  const decoded = decodeHtml(rawTitle).replace(/\s+/g, ' ').trim();
  const parts = decoded.split(/\s*[–—-]\s*/).map((p) => p.trim()).filter(Boolean);
  let game = 'NES Classic';
  let songTitle = decoded;
  let author = 'Community';
  if (parts.length >= 3) {
    game = parts[0];
    const last = parts[parts.length - 1];
    if (/^by\s+/i.test(last)) {
      author = last.replace(/^by\s+/i, '').trim();
      songTitle = parts.slice(1, -1).join(' - ');
    } else {
      songTitle = parts.slice(1).join(' - ');
    }
  } else if (parts.length === 2) {
    game = parts[0];
    songTitle = parts[1];
  }
  return { game, songTitle, author };
}

function parseNesPreBlock(
  html: string,
  fallback: { game: string; songTitle: string; author: string },
): { game: string; songTitle: string; author: string; tuning: string; difficulty: number | null; qualityRating: number | null; rawContent: string } | null {
  const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (!preMatch) return null;
  const text = decodeHtml(preMatch[1].replace(/<[^>]+>/g, ''))
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ');

  const lines = text.split('\n');
  let startIdx = 0;
  while (startIdx < lines.length) {
    const t = lines[startIdx].trim();
    if (t === '' || (t.startsWith('#') && t.endsWith('#'))) startIdx += 1;
    else break;
  }
  const bodyLines = lines.slice(startIdx);
  const rawContent = bodyLines.join('\n').replace(/^\n+|\n+$/g, '');
  if (!rawContent.trim()) return null;

  let { game, songTitle, author } = fallback;
  let tuning = 'Standard (E A D G B E)';
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  for (const line of bodyLines.slice(0, 24)) {
    const gm = line.match(/^\s*Game:\s*(.+)$/i);
    if (gm) game = gm[1].trim();
    const sm = line.match(/^\s*(?:Song|Title|Track):\s*(.+)$/i);
    if (sm) songTitle = sm[1].trim();
    const am = line.match(/^\s*(?:Tabbed\s+by|Arranged\s+by|Author):\s*(.+)$/i);
    if (am && author === 'Community') author = am[1].trim();
    const dm = line.match(/^\s*Difficulty:\s*(.+)$/i);
    if (dm) difficulty = normalizeDifficulty(dm[1].trim());
    const qm = line.match(/^\s*(?:Quality|Rating):\s*(.+)$/i);
    if (qm) qualityRating = normalizeQualityRating(qm[1].trim());
    const tm = line.match(/^\s*(?:Tuning|Capo[^:\n]*):\s*(.+)$/i);
    if (tm) tuning = tm[1].trim();
    else if (/^\s*Capo\s+on\s+/i.test(line)) tuning = `Standard (E A D G B E) — ${line.trim()}`;
  }

  return { game, songTitle, author, tuning, difficulty, qualityRating, rawContent };
}

/**
 * Singleton persistent on-device backend for standalone Android/iOS builds.
 * Stores catalog metadata, sync timestamps, and opened tab bodies permanently
 * in `FileSystem.documentDirectory/vgtab-cache/`.
 */
class LocalMobileBackend {
  private initPromise: Promise<void> | null = null;
  private catalog = new Map<string, TabSummary>();
  private syncState: PersistedSyncState = { ...DEFAULT_SYNC_STATE };
  private syncStatus: SyncStatusResponse['state'] = 'idle';
  private syncMode: SyncStatusResponse['mode'] = null;
  private syncSource: string | null = null;
  private syncMessage: string | null = null;
  private gtPagesDone = 0;
  private gtPagesTarget = INITIAL_GT_PAGES;
  private activeSync: Promise<SyncStatusResponse> | null = null;

  async ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.loadFromDisk();
    }
    return this.initPromise;
  }

  private async loadFromDisk(): Promise<void> {
    await FileSystem.makeDirectoryAsync(TABS_DIR, { intermediates: true }).catch(() => undefined);

    // Seed local fixtures immediately
    for (const fixture of LOCAL_FIXTURES) {
      this.catalog.set(fixture.id, toSummary(fixture, true));
    }

    try {
      const catInfo = await FileSystem.getInfoAsync(CATALOG_FILE);
      if (catInfo.exists) {
        const raw = await FileSystem.readAsStringAsync(CATALOG_FILE);
        const list = JSON.parse(raw) as TabSummary[];
        for (const item of list) {
          if (item?.id) this.catalog.set(item.id, item);
        }
      }
    } catch {
      // Ignore corrupt cache
    }

    try {
      const syncInfo = await FileSystem.getInfoAsync(SYNC_STATE_FILE);
      if (syncInfo.exists) {
        const raw = await FileSystem.readAsStringAsync(SYNC_STATE_FILE);
        const parsed = JSON.parse(raw) as Partial<PersistedSyncState>;
        this.syncState = {
          'gametabs.net': {
            ...DEFAULT_SYNC_STATE['gametabs.net'],
            ...(parsed['gametabs.net'] ?? {}),
          },
          'nesgametabs.com': {
            ...DEFAULT_SYNC_STATE['nesgametabs.com'],
            ...(parsed['nesgametabs.com'] ?? {}),
          },
        };
      }
    } catch {
      // Keep default sync state
    }

    // Refresh stale/missing estimates across already-cached tab bodies on disk (zero network!)
    await this.backfillEstimatedDifficulties();

    // Kick off non-blocking background initial/incremental sync on app launch
    void this.runSync();
  }

  private attachEstimate(tab: UnifiedTab): UnifiedTab {
    if (
      tab.format === 'ascii' &&
      tab.rawContent &&
      (tab.difficulty === null ||
        (tab.difficultyEstimated &&
          (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION))
    ) {
      const est = estimateAsciiDifficulty(tab.rawContent);
      if (est !== null) {
        return {
          ...tab,
          difficulty: est,
          difficultyEstimated: true,
          estimatorVersion: DIFFICULTY_ESTIMATOR_VERSION,
        };
      }
    }
    return tab;
  }

  private async backfillEstimatedDifficulties(): Promise<void> {
    try {
      const files = await FileSystem.readDirectoryAsync(TABS_DIR);
      let changed = false;
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const fullPath = `${TABS_DIR}${file}`;
        try {
          const parsed = JSON.parse(await FileSystem.readAsStringAsync(fullPath)) as UnifiedTab;
          const enriched = this.attachEstimate(parsed);
          if (enriched !== parsed) {
            await FileSystem.writeAsStringAsync(fullPath, JSON.stringify(enriched)).catch(() => undefined);
            this.upsertMetadata([toSummary(enriched, true)]);
            changed = true;
          }
        } catch {
          // Skip unreadable entry
        }
      }
      if (changed) {
        await this.persistCatalog();
      }
    } catch {
      // Directory may not exist yet
    }
  }

  private async persistCatalog(): Promise<void> {
    const arr = Array.from(this.catalog.values());
    await FileSystem.writeAsStringAsync(CATALOG_FILE, JSON.stringify(arr)).catch(() => undefined);
  }

  private async persistSyncState(): Promise<void> {
    await FileSystem.writeAsStringAsync(
      SYNC_STATE_FILE,
      JSON.stringify(this.syncState),
    ).catch(() => undefined);
  }

  private upsertMetadata(items: TabSummary[]): number {
    let added = 0;
    for (const item of items) {
      const existing = this.catalog.get(item.id);
      if (!existing) {
        added += 1;
        this.catalog.set(item.id, item);
        continue;
      }
      // Preserve real community ratings, fresher estimates, and hasContent flag
      const existingIsCommunity = existing.difficulty !== null && !existing.difficultyEstimated;
      const incomingIsCommunity = item.difficulty !== null && !item.difficultyEstimated;
      const keepExistingDiff =
        (existingIsCommunity && !incomingIsCommunity) ||
        (item.difficulty === null && existing.difficulty !== null) ||
        (existing.difficultyEstimated &&
          item.difficultyEstimated &&
          (existing.estimatorVersion ?? 0) > (item.estimatorVersion ?? 0));
      this.catalog.set(item.id, {
        ...existing,
        ...item,
        difficulty: keepExistingDiff ? existing.difficulty : item.difficulty,
        difficultyEstimated: keepExistingDiff
          ? existing.difficultyEstimated
          : item.difficultyEstimated,
        estimatorVersion: keepExistingDiff
          ? existing.estimatorVersion
          : item.estimatorVersion,
        qualityRating: item.qualityRating ?? existing.qualityRating,
        hasContent: existing.hasContent || item.hasContent,
      });
    }
    return added;
  }

  getSyncStatus(): SyncStatusResponse {
    const gtCount = Array.from(this.catalog.values()).filter(
      (t) => t.source === 'gametabs.net',
    ).length;
    const nesCount = Array.from(this.catalog.values()).filter(
      (t) => t.source === 'nesgametabs.com',
    ).length;

    const gtState = this.syncState['gametabs.net'];
    const nesState = this.syncState['nesgametabs.com'];

    return {
      state: this.syncStatus,
      mode: this.syncMode,
      totalIndexed: this.catalog.size,
      currentSource: this.syncSource,
      message: this.syncMessage,
      sources: [
        {
          source: 'gametabs.net',
          count: gtCount,
          lastSyncedAt: gtState.lastSyncedAt,
          pagesDone:
            this.syncStatus === 'syncing' && this.syncSource === 'gametabs.net'
              ? this.gtPagesDone
              : gtState.pagesIndexed,
          pagesTarget:
            this.syncStatus === 'syncing' && this.syncSource === 'gametabs.net'
              ? this.gtPagesTarget
              : gtState.pagesIndexed || INITIAL_GT_PAGES,
        },
        {
          source: 'nesgametabs.com',
          count: nesCount,
          lastSyncedAt: nesState.lastSyncedAt,
          pagesDone: nesState.pagesIndexed,
          pagesTarget: 1,
        },
      ],
    };
  }

  async runSync(expandPages = 0): Promise<SyncStatusResponse> {
    if (this.activeSync) return this.activeSync;
    this.activeSync = this.executeSync(expandPages).finally(() => {
      this.activeSync = null;
    });
    return this.activeSync;
  }

  private async executeSync(expandPages: number): Promise<SyncStatusResponse> {
    const gtState = this.syncState['gametabs.net'];
    const nesState = this.syncState['nesgametabs.com'];
    const isInitial = !gtState.initialComplete || !nesState.initialComplete;

    this.syncStatus = 'syncing';
    this.syncMode = isInitial && expandPages === 0 ? 'initial' : 'incremental';
    this.syncMessage = isInitial ? 'Indexing catalogs…' : 'Checking for new tabs…';

    let added = 0;
    let firstError: string | null = null;

    // 1. nesgametabs.com (1 WP REST call for all 95 tabs initially, or `after=` incrementally)
    try {
      this.syncSource = 'nesgametabs.com';
      const qs = new URLSearchParams({
        per_page: nesState.initialComplete ? '50' : '100',
        orderby: 'date',
        order: 'desc',
        _fields: 'id,link,title',
      });
      if (nesState.initialComplete && nesState.lastSyncedAt) {
        qs.set('after', nesState.lastSyncedAt);
      }
      const res = await politeFetch(`${NES_WP_API}/posts?${qs.toString()}`);
      const posts = (await res.json()) as Array<{
        id: number;
        link: string;
        title: { rendered: string };
      }>;
      if (Array.isArray(posts) && posts.length > 0) {
        const summaries: TabSummary[] = posts.map((p) => {
          const parsed = splitNesTitle(p.title.rendered);
          return {
            id: `nesgametabs:${p.id}`,
            source: 'nesgametabs.com',
            sourceUrl: p.link,
            game: parsed.game,
            console: 'NES',
            songTitle: parsed.songTitle,
            author: parsed.author,
            tuning: 'Standard (E A D G B E)',
            format: 'ascii',
            difficulty: null,
            qualityRating: null,
            fileUrl: null,
            hasContent: false,
          };
        });
        added += this.upsertMetadata(summaries);
        await this.persistCatalog();
      }
      this.syncState['nesgametabs.com'] = {
        initialComplete: true,
        lastSyncedAt: new Date().toISOString(),
        pagesIndexed: 1,
      };
      await this.persistSyncState();
    } catch (err) {
      firstError = err instanceof Error ? err.message : String(err);
    }

    // 2. gametabs.net (initial: 1..INITIAL_GT_PAGES; subsequent: early-stop on 0 new IDs)
    try {
      this.syncSource = 'gametabs.net';
      const startedAt = new Date().toISOString();

      if (expandPages > 0 && gtState.initialComplete) {
        const start = Math.max(1, gtState.pagesIndexed + 1);
        const end = start + expandPages - 1;
        this.gtPagesDone = gtState.pagesIndexed;
        this.gtPagesTarget = end;
        let lastPage = gtState.pagesIndexed;
        for (let page = start; page <= end; page++) {
          const res = await politeFetch(`${GT_BASE}/recent-tabs?page=${page}`);
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          added += this.upsertMetadata(items);
          lastPage = page;
          this.gtPagesDone = page;
          await this.persistCatalog();
        }
        this.syncState['gametabs.net'] = {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        };
      } else if (!gtState.initialComplete) {
        this.gtPagesDone = 0;
        this.gtPagesTarget = INITIAL_GT_PAGES;
        let lastPage = 0;
        for (let page = 1; page <= INITIAL_GT_PAGES; page++) {
          const res = await politeFetch(
            page === 1 ? `${GT_BASE}/recent-tabs` : `${GT_BASE}/recent-tabs?page=${page}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          added += this.upsertMetadata(items);
          lastPage = page;
          this.gtPagesDone = page;
          // Persist every 2 pages so progress survives early app exit
          if (page % 2 === 0 || page === INITIAL_GT_PAGES) {
            await this.persistCatalog();
          }
        }
        this.syncState['gametabs.net'] = {
          initialComplete: lastPage > 0,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        };
      } else {
        this.gtPagesDone = 0;
        this.gtPagesTarget = MAX_INCREMENTAL_PAGES;
        for (let page = 1; page <= MAX_INCREMENTAL_PAGES; page++) {
          const res = await politeFetch(
            page === 1 ? `${GT_BASE}/recent-tabs` : `${GT_BASE}/recent-tabs?page=${page}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          const newlyAdded = this.upsertMetadata(items);
          added += newlyAdded;
          this.gtPagesDone = page;
          if (newlyAdded > 0) await this.persistCatalog();
          if (newlyAdded === 0) break;
        }
        this.syncState['gametabs.net'] = {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: gtState.pagesIndexed,
        };
      }
      await this.persistSyncState();
    } catch (err) {
      if (!firstError) firstError = err instanceof Error ? err.message : String(err);
    }

    this.syncSource = null;
    if (firstError && added === 0) {
      this.syncStatus = 'error';
      this.syncMessage = firstError;
    } else {
      this.syncStatus = 'idle';
      this.syncMessage = added > 0 ? `Added ${added} new tabs` : 'Up to date';
    }
    return this.getSyncStatus();
  }

  async listConsoles(): Promise<ConsoleSummary[]> {
    await this.ensureInitialized();
    const counts = new Map<string, number>();
    for (const tab of this.catalog.values()) {
      const k = tab.console.toLowerCase();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return CONSOLE_CATALOG.map((def) => ({
      name: def.name,
      count: counts.get(def.name.toLowerCase()) ?? 0,
    }));
  }

  getAllCatalogSummaries(): TabSummary[] {
    return Array.from(this.catalog.values());
  }

  private fetchedPlatforms = new Set<string>();
  private fetchedSeries = new Set<string>();
  private fetchedFuzzyQueries = new Set<string>();

  async searchTabs(params: {
    q?: string;
    console?: string;
    format?: string;
    series?: string;
    genre?: string;
    difficulty?: DifficultyTier;
    sort?: TabSortOption;
    limit?: number;
    offset?: number;
  }): Promise<TabsSearchResponse> {
    await this.ensureInitialized();
    const q = (params.q ?? '').trim();
    const warnings: string[] = [];
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const genreDef = params.genre ? getGenreById(params.genre) : undefined;

    // 1. Live on-demand fetch when user opens a system with < 5 cached tabs
    if (!q && params.console && params.console !== 'All') {
      const consoleDef = getConsoleDefinition(params.console);
      const cachedCount = Array.from(this.catalog.values()).filter(
        (t) => t.console.toLowerCase() === params.console!.toLowerCase(),
      ).length;
      if (
        cachedCount < 5 &&
        consoleDef?.gameTabsPlatformId &&
        !this.fetchedPlatforms.has(consoleDef.name.toLowerCase())
      ) {
        this.fetchedPlatforms.add(consoleDef.name.toLowerCase());
        try {
          const res = await politeFetch(
            `${GT_BASE}/tabs?platforms=${consoleDef.gameTabsPlatformId}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        } catch {
          warnings.push(`Could not load live ${consoleDef.name} tabs; showing cached matches.`);
        }
      }
    }

    // 2. Live on-demand fetch when user opens a sparse series card
    if (!q && seriesDef && !this.fetchedSeries.has(seriesDef.id)) {
      const cachedCount = Array.from(this.catalog.values()).filter((t) =>
        matchesSeries(t, seriesDef),
      ).length;
      if (cachedCount < 5) {
        this.fetchedSeries.add(seriesDef.id);
        try {
          const res = await politeFetch(
            `${GT_BASE}/tabs?search=${encodeURIComponent(seriesDef.searchQuery)}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        } catch {
          warnings.push(`Could not load live ${seriesDef.name} tabs; showing cached matches.`);
        }
      }
    }

    // 3. For keyword searches: augment with live keyword search, console alias fetch,
    //    AND gametabs.net /api/games/ fuzzy lookup ("baiten katos" -> "Baten Kaitos").
    if (q) {
      const lowerQ = q.toLowerCase();
      const consoleAlias = resolveConsoleAlias(q);
      const outcomes = await Promise.allSettled([
        (async () => {
          const res = await politeFetch(`${GT_BASE}/tabs?search=${encodeURIComponent(q)}`);
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        })(),
        !this.fetchedFuzzyQueries.has(lowerQ) && q.length >= 3
          ? (async () => {
              this.fetchedFuzzyQueries.add(lowerQ);
              const res = await politeFetch(
                `${GT_BASE}/api/games/?search=${encodeURIComponent(q)}`,
              );
              const data = (await res.json()) as {
                results?: Array<{ id: number; slug: string; name: string }>;
              };
              const matches = filterFuzzyGameMatches(
                q,
                (data.results ?? []).filter((g) => g.slug && g.name),
                2,
              );
              for (const g of matches) {
                const gameRes = await politeFetch(
                  `${GT_BASE}/tabs/${encodeURIComponent(g.slug)}`,
                );
                const gameHtml = await gameRes.text();
                const items = parseGameTabsListingHtml(gameHtml);
                if (items.length > 0) {
                  this.upsertMetadata(items);
                  await this.persistCatalog();
                }
              }
            })()
          : Promise.resolve(),
        consoleAlias && !this.fetchedPlatforms.has(consoleAlias.toLowerCase())
          ? (async () => {
              const def = getConsoleDefinition(consoleAlias);
              if (!def?.gameTabsPlatformId) return;
              this.fetchedPlatforms.add(consoleAlias.toLowerCase());
              const res = await politeFetch(
                `${GT_BASE}/tabs?platforms=${def.gameTabsPlatformId}`,
              );
              const html = await res.text();
              const items = parseGameTabsListingHtml(html);
              if (items.length > 0) {
                this.upsertMetadata(items);
                await this.persistCatalog();
              }
            })()
          : Promise.resolve(),
        params.console && params.console !== 'All' && params.console !== 'NES'
          ? Promise.resolve()
          : (async () => {
              const res = await politeFetch(
                `${NES_WP_API}/posts?search=${encodeURIComponent(q)}&per_page=30&_fields=id,link,title`,
              );
              const posts = (await res.json()) as Array<{
                id: number;
                link: string;
                title: { rendered: string };
              }>;
              if (Array.isArray(posts) && posts.length > 0) {
                const items: TabSummary[] = posts.map((p) => {
                  const parsed = splitNesTitle(p.title.rendered);
                  return {
                    id: `nesgametabs:${p.id}`,
                    source: 'nesgametabs.com',
                    sourceUrl: p.link,
                    game: parsed.game,
                    console: 'NES',
                    songTitle: parsed.songTitle,
                    author: parsed.author,
                    tuning: 'Standard (E A D G B E)',
                    format: 'ascii',
                    difficulty: null,
                    qualityRating: null,
                    fileUrl: null,
                    hasContent: false,
                  };
                });
                this.upsertMetadata(items);
                await this.persistCatalog();
              }
            })(),
      ]);

      for (const out of outcomes) {
        if (out.status === 'rejected') {
          warnings.push('Live search partially unavailable; showing cached matches.');
          break;
        }
      }
    }

    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};

    let list = Array.from(this.catalog.values()).filter((tab) => {
      if (params.console && params.console !== 'All') {
        if (tab.console.toLowerCase() !== params.console.toLowerCase()) return false;
      }
      if (params.format && params.format !== 'All') {
        if (params.format === 'Guitar Pro' || params.format === 'gp') {
          if (!isGuitarProFormat(tab.format)) return false;
        } else if (tab.format !== params.format.toLowerCase()) {
          return false;
        }
      }
      if (seriesDef && !matchesSeries(tab, seriesDef)) return false;
      if (genreDef && !matchesGenre(tab, genreDef)) return false;
      if (tierRange.min !== undefined) {
        if (tab.difficulty === null || tab.difficulty < tierRange.min) return false;
      }
      if (tierRange.max !== undefined) {
        if (tab.difficulty === null || tab.difficulty > tierRange.max) return false;
      }
      return true;
    });

    if (q) {
      const scored = list
        .map((tab) => ({ tab, score: scoreSearchMatch(q, tab) }))
        .filter((x) => x.score > 0);
      if (!params.sort || params.sort === 'default') {
        scored.sort((a, b) => b.score - a.score);
      }
      list = scored.map((x) => x.tab);
    } else if (!params.sort || params.sort === 'default') {
      list.sort((a, b) => {
        const aLocal = a.source === 'local-fixtures' ? 0 : 1;
        const bLocal = b.source === 'local-fixtures' ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return 0;
      });
    }

    if (params.sort && params.sort !== 'default') {
      list = sortTabs(list, params.sort);
    }

    const limit = params.limit ?? 60;
    const offset = params.offset ?? 0;
    const paged = list.slice(offset, offset + limit);

    return {
      tabs: paged,
      total: list.length,
      hasMore: offset + paged.length < list.length,
      warnings,
      sources: ['on-device-cache', 'gametabs.net', 'nesgametabs.com'],
    };
  }

  async getTabDetail(id: string): Promise<{ tab: UnifiedTab; warning?: string | null }> {
    await this.ensureInitialized();

    // 1. Check built-in local fixtures
    const fixture = LOCAL_FIXTURES.find((t) => t.id === id);
    if (fixture) {
      return { tab: fixture };
    }

    // 2. Check persistent on-device tab file cache (refresh stale v1 estimates automatically!)
    const tabFile = `${TABS_DIR}${safeFileKey(id)}.json`;
    try {
      const info = await FileSystem.getInfoAsync(tabFile);
      if (info.exists) {
        const cached = JSON.parse(await FileSystem.readAsStringAsync(tabFile)) as UnifiedTab;
        if (cached.rawContent || cached.fileUrl) {
          const enriched = this.attachEstimate(cached);
          if (enriched !== cached) {
            await FileSystem.writeAsStringAsync(tabFile, JSON.stringify(enriched)).catch(() => undefined);
            this.upsertMetadata([toSummary(enriched, true)]);
            await this.persistCatalog();
          }
          return { tab: enriched };
        }
      }
    } catch {
      // Refetch if cache file unreadable
    }

    // 3. Lazy-fetch live from source website directly on the device
    let fetched: UnifiedTab | null = null;
    if (id.startsWith('gametabs:')) {
      const slugPath = id.replace(/^gametabs:/, '');
      const url = `${GT_BASE}/tabs/${slugPath}`;
      const res = await politeFetch(url);
      const html = await res.text();
      fetched = parseGameTabsDetailHtml(html, id, url);
    } else if (id.startsWith('nesgametabs:')) {
      const postId = id.replace(/^nesgametabs:/, '');
      const res = await politeFetch(
        `${NES_WP_API}/posts/${postId}?_fields=id,link,title,content`,
      );
      const post = (await res.json()) as {
        id: number;
        link: string;
        title: { rendered: string };
        content: { rendered: string };
      };
      const fallback = splitNesTitle(post.title.rendered);
      const parsed = parseNesPreBlock(post.content.rendered, fallback);
      if (parsed) {
        fetched = {
          id,
          source: 'nesgametabs.com',
          sourceUrl: post.link,
          game: parsed.game,
          console: 'NES',
          songTitle: parsed.songTitle,
          author: fallback.author !== 'Community' ? fallback.author : parsed.author,
          tuning: parsed.tuning,
          format: 'ascii',
          difficulty: parsed.difficulty,
          qualityRating: parsed.qualityRating,
          rawContent: parsed.rawContent,
          fileUrl: null,
        };
      }
    }

    if (!fetched) {
      throw new Error(`Could not load tab ${id}`);
    }

    // Attach v2 algorithmic difficulty estimate when no community rating exists
    fetched = this.attachEstimate(fetched);

    // Persist full tab permanently across app starts + update catalog summary
    await FileSystem.writeAsStringAsync(tabFile, JSON.stringify(fetched)).catch(() => undefined);
    this.upsertMetadata([toSummary(fetched, true)]);
    await this.persistCatalog();

    return { tab: fetched };
  }

  getLocalFixtureBinary(tabId: string): string | null {
    if (tabId === 'local:zelda-lttp-overworld-gp5') {
      return SAMPLE_VGM_GP5_BASE64;
    }
    return null;
  }

  async clearAndResync(): Promise<SyncStatusResponse> {
    this.catalog.clear();
    for (const fixture of LOCAL_FIXTURES) {
      this.catalog.set(fixture.id, toSummary(fixture, true));
    }
    this.syncState = {
      'gametabs.net': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
      'nesgametabs.com': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
    };
    await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true }).catch(() => undefined);
    await FileSystem.makeDirectoryAsync(TABS_DIR, { intermediates: true }).catch(() => undefined);
    await this.persistCatalog();
    await this.persistSyncState();
    return this.runSync();
  }
}

export const localMobileBackend = new LocalMobileBackend();

```


---
## FILE: `apps/mobile/src/lib/ratingQueue.ts`
```
import { DIFFICULTY_ESTIMATOR_VERSION, type TabSummary } from '@vgtab/shared';
import { fetchTabDetail } from './api';

export interface RatingQueueProgress {
  active: boolean;
  done: number;
  total: number;
  currentId: string | null;
}

const MAX_PER_SEARCH = 15;
const attemptedIds = new Set<string>();

/**
 * Determine whether a tab card still needs a difficulty rating fetch/estimate.
 */
export function needsDifficultyEstimate(tab: TabSummary): boolean {
  if (tab.format !== 'ascii') return false;
  if (tab.source === 'local-fixtures') return false;
  if (attemptedIds.has(tab.id)) return false;
  if (tab.difficulty === null || tab.difficulty === undefined) return true;
  if (tab.difficultyEstimated && (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION) {
    return true;
  }
  return false;
}

/**
 * Sequentially fetch & estimate unrated visible ASCII tabs in the background.
 * Relies on the built-in <= 1 req/sec host rate limiter in `localBackend.ts` / `apps/api`
 * and caches results permanently on disk / SQLite so each tab is only ever fetched once.
 */
export async function runRatingQueue(
  tabs: TabSummary[],
  options: {
    signal: AbortSignal;
    onProgress: (progress: RatingQueueProgress) => void;
    onTabRated: () => void;
  },
): Promise<void> {
  const queue = tabs.filter(needsDifficultyEstimate).slice(0, MAX_PER_SEARCH);
  if (queue.length === 0) {
    options.onProgress({ active: false, done: 0, total: 0, currentId: null });
    return;
  }

  let done = 0;
  for (const tab of queue) {
    if (options.signal.aborted) break;
    attemptedIds.add(tab.id);
    options.onProgress({
      active: true,
      done,
      total: queue.length,
      currentId: tab.id,
    });

    try {
      await fetchTabDetail(tab.id);
      if (!options.signal.aborted) {
        options.onTabRated();
      }
    } catch {
      // Non-fatal: skip transient network errors / unparseable pages
    }

    done += 1;
    if (!options.signal.aborted) {
      options.onProgress({
        active: done < queue.length,
        done,
        total: queue.length,
        currentId: done < queue.length ? queue[done]?.id ?? null : null,
      });
    }
  }

  if (!options.signal.aborted) {
    options.onProgress({ active: false, done: queue.length, total: queue.length, currentId: null });
  }
}

export function clearAttemptedRatingsCache(): void {
  attemptedIds.clear();
}

```


---
## FILE: `apps/mobile/src/lib/storage.ts`
```
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { UnifiedTab } from '@vgtab/shared';

const FAVORITES_KEY = 'vgtab:favorites:v1';
const IMPORTS_KEY = 'vgtab:imports:v1';
const BINARY_PREFIX = 'vgtab:binary:v1:';

export interface StoredTabRecord {
  tab: UnifiedTab;
  savedAt: string;
  isImport: boolean;
  hasLocalBinary?: boolean;
}

/**
 * Web-only lightweight IndexedDB helper for larger binary Guitar Pro files.
 * Falls back cleanly to AsyncStorage if IndexedDB is unavailable.
 */
async function openWebBinaryDB(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const req = indexedDB.open('vgtab-binaries', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function getNativeBinaryPath(tabId: string): string {
  const safeName = tabId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = `${FileSystem.documentDirectory ?? ''}vgtab-files/`;
  return `${dir}${safeName}.bin`;
}

export async function saveBinaryForTab(tabId: string, base64Data: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').put(base64Data, tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        db.close();
        return true;
      }
      await AsyncStorage.setItem(`${BINARY_PREFIX}${tabId}`, base64Data);
      return true;
    }

    const dir = `${FileSystem.documentDirectory ?? ''}vgtab-files/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const filePath = getNativeBinaryPath(tabId);
    await FileSystem.writeAsStringAsync(filePath, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadBinaryForTab(tabId: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        const result = await new Promise<string | null>((resolve) => {
          const tx = db.transaction('files', 'readonly');
          const req = tx.objectStore('files').get(tabId);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        });
        db.close();
        if (result) return result;
      }
      return await AsyncStorage.getItem(`${BINARY_PREFIX}${tabId}`);
    }

    const filePath = getNativeBinaryPath(tabId);
    const info = await FileSystem.getInfoAsync(filePath);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(filePath, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return null;
  }
}

export async function deleteBinaryForTab(tabId: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').delete(tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        db.close();
      }
      await AsyncStorage.removeItem(`${BINARY_PREFIX}${tabId}`);
      return;
    }

    const filePath = getNativeBinaryPath(tabId);
    await FileSystem.deleteAsync(filePath, { idempotent: true });
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadStoredFavorites(): Promise<Record<string, StoredTabRecord>> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredTabRecord>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredFavorites(
  records: Record<string, StoredTabRecord>,
): Promise<void> {
  await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(records));
}

export async function loadStoredImports(): Promise<Record<string, StoredTabRecord>> {
  try {
    const raw = await AsyncStorage.getItem(IMPORTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredTabRecord>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredImports(
  records: Record<string, StoredTabRecord>,
): Promise<void> {
  await AsyncStorage.setItem(IMPORTS_KEY, JSON.stringify(records));
}

```


---
## FILE: `apps/mobile/src/lib/useSmoothPlayback.ts`
```
import { useCallback, useEffect, useRef, useState } from 'react';

export interface PlaybackSyncInput {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  totalBars?: number;
}

export interface SmoothPlaybackState {
  smoothTimeMs: number;
  smoothEndMs: number;
  smoothProgress: number;
  barIndex: number;
  smoothBarProgress: number;
  totalBars: number;
  updateFromEngine: (input: PlaybackSyncInput) => void;
  previewSeekMs: (ms: number) => void;
  finishSeek: () => void;
  reset: () => void;
}

interface Anchor {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  receivedAt: number;
}

function nowPerf(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 60fps playback cursor interpolator that bridges discrete alphaTab synth
 * position events into a silky-smooth sliding progress bar and playhead.
 */
export function useSmoothPlayback(isPlaying: boolean): SmoothPlaybackState {
  const anchorRef = useRef<Anchor>({
    currentTime: 0,
    endTime: 0,
    barIndex: -1,
    barProgress: 0,
    barDurationMs: 2000,
    playbackSpeed: 1,
    receivedAt: nowPerf(),
  });
  const isSeekingRef = useRef(false);

  const [state, setState] = useState({
    smoothTimeMs: 0,
    smoothEndMs: 0,
    smoothProgress: 0,
    barIndex: -1,
    smoothBarProgress: 0,
    totalBars: 0,
  });

  const updateFromEngine = useCallback((input: PlaybackSyncInput) => {
    const endTime = Math.max(0, input.endTime || 0);
    const currentTime = clamp(input.currentTime || 0, 0, endTime > 0 ? endTime : Number.MAX_SAFE_INTEGER);
    const barProgress = clamp(input.barProgress || 0, 0, 1);
    const barDurationMs = Math.max(200, input.barDurationMs || 2000);
    const playbackSpeed = Math.max(0.25, input.playbackSpeed || 1);

    anchorRef.current = {
      currentTime,
      endTime,
      barIndex: input.barIndex,
      barProgress,
      barDurationMs,
      playbackSpeed,
      receivedAt: nowPerf(),
    };

    if (!isSeekingRef.current) {
      setState((prev) => ({
        smoothTimeMs: currentTime,
        smoothEndMs: endTime > 0 ? endTime : prev.smoothEndMs,
        smoothProgress: endTime > 0 ? clamp(currentTime / endTime, 0, 1) : 0,
        barIndex: input.barIndex,
        smoothBarProgress: barProgress,
        totalBars: input.totalBars && input.totalBars > 0 ? input.totalBars : prev.totalBars,
      }));
    }
  }, []);

  const previewSeekMs = useCallback((ms: number) => {
    isSeekingRef.current = true;
    const end = anchorRef.current.endTime;
    const clamped = end > 0 ? clamp(ms, 0, end) : Math.max(0, ms);
    setState((prev) => ({
      ...prev,
      smoothTimeMs: clamped,
      smoothProgress: end > 0 ? clamp(clamped / end, 0, 1) : 0,
    }));
  }, []);

  const finishSeek = useCallback(() => {
    isSeekingRef.current = false;
    anchorRef.current.receivedAt = nowPerf();
  }, []);

  const reset = useCallback(() => {
    isSeekingRef.current = false;
    anchorRef.current = {
      currentTime: 0,
      endTime: anchorRef.current.endTime,
      barIndex: -1,
      barProgress: 0,
      barDurationMs: anchorRef.current.barDurationMs,
      playbackSpeed: anchorRef.current.playbackSpeed,
      receivedAt: nowPerf(),
    };
    setState((prev) => ({
      ...prev,
      smoothTimeMs: 0,
      smoothProgress: 0,
      barIndex: -1,
      smoothBarProgress: 0,
    }));
  }, []);

  useEffect(() => {
    if (!isPlaying) return;

    // Re-anchor right when resuming playback so elapsed doesn't jump
    anchorRef.current.receivedAt = nowPerf();
    let rafId: number | null = null;

    const frame = () => {
      if (!isSeekingRef.current) {
        const a = anchorRef.current;
        const elapsedMs = Math.max(0, nowPerf() - a.receivedAt);
        const scaledElapsed = elapsedMs * a.playbackSpeed;
        const nextTime =
          a.endTime > 0 ? clamp(a.currentTime + scaledElapsed, 0, a.endTime) : a.currentTime + scaledElapsed;
        const nextProgress = a.endTime > 0 ? clamp(nextTime / a.endTime, 0, 1) : 0;
        const nextBarProgress = clamp(a.barProgress + scaledElapsed / a.barDurationMs, 0, 1);

        setState((prev) => {
          if (
            Math.abs(prev.smoothTimeMs - nextTime) < 1 &&
            Math.abs(prev.smoothBarProgress - nextBarProgress) < 0.001 &&
            prev.barIndex === a.barIndex
          ) {
            return prev;
          }
          return {
            ...prev,
            smoothTimeMs: nextTime,
            smoothEndMs: a.endTime > 0 ? a.endTime : prev.smoothEndMs,
            smoothProgress: nextProgress,
            barIndex: a.barIndex,
            smoothBarProgress: nextBarProgress,
          };
        });
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return {
    ...state,
    updateFromEngine,
    previewSeekMs,
    finishSeek,
    reset,
  };
}

```


---
## FILE: `apps/mobile/src/theme/tokens.ts`
```
import { Platform } from 'react-native';

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentAlt: string;
  warning: string;
  warningSoft: string;
  danger: string;
  tabStaffBg: string;
  tabStaffBorder: string;
  tabText: string;
  sectionHeader: string;
  headerBg: string;
  toolbarBg: string;
  heart: string;
}

/**
 * Default VGTab theme: Warm Retro Amber & Charcoal-Espresso
 * matching the classic 16-bit cartridge + golden pixel guitar icon.
 */
export const darkPalette: ThemePalette = {
  bg: '#120F0C',
  surface: '#1C1712',
  surfaceElevated: '#261F18',
  border: '#3A2E22',
  text: '#FEF3C7',
  textSecondary: '#E7D5B8',
  textMuted: '#A8947A',
  accent: '#F59E0B',
  accentSoft: 'rgba(245, 158, 11, 0.16)',
  accentAlt: '#34D399',
  warning: '#FB923C',
  warningSoft: 'rgba(251, 146, 60, 0.16)',
  danger: '#F87171',
  tabStaffBg: '#16120E',
  tabStaffBorder: '#F59E0B',
  tabText: '#FDE68A',
  sectionHeader: '#FBBF24',
  headerBg: '#15110D',
  toolbarBg: '#18140F',
  heart: '#FB7185',
};

/**
 * Warm parchment / cream light theme for daytime outdoor reading.
 */
export const lightPalette: ThemePalette = {
  bg: '#FBF6EC',
  surface: '#FFFDF8',
  surfaceElevated: '#F3E9D6',
  border: '#D9C8AB',
  text: '#22180F',
  textSecondary: '#4A3928',
  textMuted: '#7C6850',
  accent: '#D97706',
  accentSoft: 'rgba(217, 119, 6, 0.14)',
  accentAlt: '#059669',
  warning: '#EA580C',
  warningSoft: 'rgba(234, 88, 12, 0.12)',
  danger: '#DC2626',
  tabStaffBg: '#F4ECDD',
  tabStaffBorder: '#D97706',
  tabText: '#22180F',
  sectionHeader: '#B45309',
  headerBg: '#FFFDF8',
  toolbarBg: '#FFFDF8',
  heart: '#E11D48',
};

export const monoFontFamily = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  web: "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
  default: 'monospace',
});

export const CONSOLE_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  NES: { bg: 'rgba(239, 68, 68, 0.15)', fg: '#FCA5A5', border: 'rgba(239, 68, 68, 0.35)' },
  SNES: { bg: 'rgba(168, 85, 247, 0.15)', fg: '#D8B4FE', border: 'rgba(168, 85, 247, 0.35)' },
  N64: { bg: 'rgba(245, 158, 11, 0.16)', fg: '#FCD34D', border: 'rgba(245, 158, 11, 0.38)' },
  GBA: { bg: 'rgba(99, 102, 241, 0.16)', fg: '#A5B4FC', border: 'rgba(99, 102, 241, 0.38)' },
  GB: { bg: 'rgba(132, 204, 22, 0.15)', fg: '#BEF264', border: 'rgba(132, 204, 22, 0.35)' },
  GBC: { bg: 'rgba(34, 197, 94, 0.15)', fg: '#86EFAC', border: 'rgba(34, 197, 94, 0.35)' },
  DS: { bg: 'rgba(148, 163, 184, 0.15)', fg: '#CBD5E1', border: 'rgba(148, 163, 184, 0.35)' },
  '3DS': { bg: 'rgba(251, 113, 133, 0.15)', fg: '#FDA4AF', border: 'rgba(251, 113, 133, 0.35)' },
  PS1: { bg: 'rgba(56, 189, 248, 0.15)', fg: '#7DD3FC', border: 'rgba(56, 189, 248, 0.35)' },
  PS2: { bg: 'rgba(59, 130, 246, 0.15)', fg: '#93C5FD', border: 'rgba(59, 130, 246, 0.35)' },
  PSP: { bg: 'rgba(14, 165, 233, 0.15)', fg: '#7DD3FC', border: 'rgba(14, 165, 233, 0.35)' },
  Genesis: { bg: 'rgba(249, 115, 22, 0.16)', fg: '#FDBA74', border: 'rgba(249, 115, 22, 0.38)' },
  Saturn: { bg: 'rgba(217, 119, 6, 0.16)', fg: '#FCD34D', border: 'rgba(217, 119, 6, 0.38)' },
  Dreamcast: { bg: 'rgba(251, 146, 60, 0.16)', fg: '#FED7AA', border: 'rgba(251, 146, 60, 0.38)' },
  GameCube: { bg: 'rgba(129, 140, 248, 0.16)', fg: '#C7D2FE', border: 'rgba(129, 140, 248, 0.38)' },
  Wii: { bg: 'rgba(56, 189, 248, 0.15)', fg: '#BAE6FD', border: 'rgba(56, 189, 248, 0.35)' },
  Switch: { bg: 'rgba(244, 63, 94, 0.16)', fg: '#FDA4AF', border: 'rgba(244, 63, 94, 0.35)' },
  PC: { bg: 'rgba(234, 179, 8, 0.15)', fg: '#FDE047', border: 'rgba(234, 179, 8, 0.35)' },
  Arcade: { bg: 'rgba(250, 204, 21, 0.16)', fg: '#FEF08A', border: 'rgba(250, 204, 21, 0.35)' },
};

export function getConsoleBadgeStyle(consoleName: string) {
  return (
    CONSOLE_COLORS[consoleName] ?? {
      bg: 'rgba(245, 158, 11, 0.12)',
      fg: '#E7D5B8',
      border: 'rgba(168, 148, 122, 0.32)',
    }
  );
}

export function getDifficultyBadgeStyle(difficulty: number | null | undefined) {
  if (difficulty === null || difficulty === undefined) {
    return {
      bg: 'rgba(168, 148, 122, 0.1)',
      fg: '#A8947A',
      border: 'rgba(168, 148, 122, 0.25)',
    };
  }
  if (difficulty < 2.5) {
    return {
      bg: 'rgba(52, 211, 153, 0.14)',
      fg: '#6EE7B7',
      border: 'rgba(52, 211, 153, 0.35)',
    };
  }
  if (difficulty < 3.75) {
    return {
      bg: 'rgba(245, 158, 11, 0.16)',
      fg: '#FCD34D',
      border: 'rgba(245, 158, 11, 0.38)',
    };
  }
  return {
    bg: 'rgba(248, 113, 113, 0.14)',
    fg: '#FCA5A5',
    border: 'rgba(248, 113, 113, 0.38)',
  };
}

```


---
## FILE: `apps/mobile/tsconfig.json`
```
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "paths": {
      "@/*": [
        "./src/*"
      ],
      "@vgtab/shared": [
        "../../packages/shared/src/index.ts"
      ]
    }
  },
  "include": [
    "**/*.ts",
    "**/*.tsx"
  ]
}

```


---
## FILE: `package.json`
```
{
  "name": "vgtab-monorepo",
  "private": true,
  "workspaces": [
    "packages/*",
    "apps/*"
  ],
  "scripts": {
    "dev:api": "npm run dev --workspace=@vgtab/api",
    "dev:web": "npm run web --workspace=@vgtab/mobile",
    "dev:mobile": "npm run start --workspace=@vgtab/mobile",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "npm run typecheck --workspace=@vgtab/shared && npm run typecheck --workspace=@vgtab/api && npm run typecheck --workspace=@vgtab/mobile"
  },
  "devDependencies": {
    "typescript": "^5.8.3",
    "vitest": "^3.2.4"
  }
}

```


---
## FILE: `packages/shared/package.json`
```
{
  "name": "@vgtab/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}

```


---
## FILE: `packages/shared/src/__tests__/asciiParser.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  calculateMaxCharsPerLine,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaff,
  reflowStaffWithRanges,
} from '../asciiParser';
import type { StaffBlock } from '../types';

/**
 * Helper: reconstruct the flat vertical column sequence (excluding barlines)
 * from a formatted staff chunk array so we can assert zero misalignment.
 */
function extractColumns(chunks: StaffBlock[]): string[][] {
  const columns: string[][] = [];
  for (const chunk of chunks) {
    for (const measure of chunk.measures) {
      const width = measure[0]?.length ?? 0;
      for (let col = 0; col < width; col++) {
        columns.push(measure.map((row) => row[col]));
      }
    }
  }
  return columns;
}

describe('parseAsciiTab', () => {
  it('parses a standard 6-string staff with barlines', () => {
    const raw = [
      'e|---0-2-3---|---5-3-2-0---|',
      'B|---1-3-5---|---5-3-1-0---|',
      'G|---0-2-4---|---5-4-2-0---|',
      'D|---2-4-5---|---5-5-3-2---|',
      'A|-3---------|-0-----------|',
      'E|-----------|-------------|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('staff');

    const staff = blocks[0] as StaffBlock;
    expect(staff.strings).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(staff.measures).toHaveLength(2);
    expect(staff.measures[0][0]).toBe('---0-2-3---');
    expect(staff.measures[1][0]).toBe('---5-3-2-0---');
  });

  it('parses staves with missing internal and trailing barlines', () => {
    const raw = [
      'e|---0---2---3---5---7---8---10---12---10---8---7---5',
      'B|---1---3---5---6---8---10--12---13---12---10--8---6',
      'G|---0---2---4---5---7---9---11---12---11---9---7---5',
      'D|---------------------------------------------------',
      'A|-3-------3-------5-------5-------7-------7-------5-',
      'E|---------------------------------------------------',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks).toHaveLength(1);
    const staff = blocks[0] as StaffBlock;
    expect(staff.type).toBe('staff');
    expect(staff.strings).toHaveLength(6);
    expect(staff.measures).toHaveLength(1);

    const reflowed = reflowStaff(staff, 30);
    expect(reflowed.length).toBeGreaterThanOrEqual(2);

    // Every line in every chunk must fit within 30 cols and stay aligned
    for (const chunk of reflowed) {
      const renderedLines = formatStaffBlock(chunk).split('\n');
      expect(renderedLines).toHaveLength(6);
      const firstLen = renderedLines[0].length;
      for (const line of renderedLines) {
        expect(line.length).toBe(firstLen);
        expect(line.length).toBeLessThanOrEqual(30);
      }
    }

    // Reconstructing columns must match the original note-for-note
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });

  it('handles alternating text, chord, lyric headers, and multiple staves', () => {
    const raw = [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley',
      '',
      '[Intro]  F#m7   Dmaj7   E',
      'Acoustic fingerstyle, rubato',
      '',
      'e|---2---0---|---2---0---|',
      'B|---2---2---|---3---0---|',
      'G|---2---2---|---2---1---|',
      'D|---4---2---|---0---2---|',
      'A|---4---0---|-------2---|',
      'E|-2---------|-------0---|',
      '',
      '[Verse] Walk through the canyon...',
      '',
      'e|---5---4---|---2---0---|',
      'B|---5---5---|---3---0---|',
      'G|---6---4---|---2---1---|',
      'D|---7---6---|---0---2---|',
      'A|---7---4---|-------2---|',
      'E|-5---------|-------0---|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks.map((b) => b.type)).toEqual(['text', 'staff', 'text', 'staff']);
    expect((blocks[0] as { lines: string[] }).lines.join('\n')).toContain('[Intro]');
    expect((blocks[2] as { lines: string[] }).lines).toEqual(['[Verse] Walk through the canyon...']);
  });

  it('reflows an 80-column tab down to 36 columns without misaligning any vertical notes', () => {
    // Exactly 80 columns wide including "e|" prefix and trailing "|"
    const raw80 = [
      'e|--0--2--3--5--|--7--8--10-12--|--12-10-8--7---|--5--3--2--0---|--0------------|',
      'B|--1--3--5--6--|--8--10-12-13--|--13-12-10-8---|--6--5--3--1---|--1------------|',
      'G|--0--2--4--5--|--7--9--11-12--|--12-11-9--7---|--5--4--2--0---|--0------------|',
      'D|--2--4--5--7--|--9--10-12-14--|--14-12-10-9---|--7--5--4--2---|--2------------|',
      'A|-3------------|---------------|-0-------------|---------------|-3-------------|',
      'E|--------------|-0-------------|---------------|-3-------------|---------------|',
    ].join('\n');

    expect(raw80.split('\n')[0].length).toBeGreaterThanOrEqual(79);

    const blocks = parseAsciiTab(raw80);
    expect(blocks).toHaveLength(1);
    const staff = blocks[0] as StaffBlock;

    const originalCols = extractColumns([staff]);
    const reflowed = reflowStaff(staff, 36);

    expect(reflowed.length).toBeGreaterThanOrEqual(3);

    for (const chunk of reflowed) {
      const rendered = formatStaffBlock(chunk).split('\n');
      expect(rendered).toHaveLength(6);
      const lineLen = rendered[0].length;
      for (const line of rendered) {
        expect(line.length).toBe(lineLen);
        expect(line.length).toBeLessThanOrEqual(36);
        expect(line.endsWith('|')).toBe(true);
      }
    }

    // Verify exact vertical column preservation across all 6 strings
    const reflowedCols = extractColumns(reflowed);
    expect(reflowedCols).toEqual(originalCols);
  });

  it('avoids splitting multi-digit frets or technique pairs when breaking barless staves', () => {
    const raw = [
      'e|---10h12p10---12/14---15b17---12h14p12---10---8---7---|',
      'B|------------------------------------------------------|',
      'G|------------------------------------------------------|',
      'D|------------------------------------------------------|',
      'A|------------------------------------------------------|',
      'E|------------------------------------------------------|',
    ].join('\n');

    const [staff] = parseAsciiTab(raw) as StaffBlock[];
    const reflowed = reflowStaff(staff, 24);
    expect(reflowed.length).toBeGreaterThanOrEqual(3);

    // Ensure no chunk starts or ends with a broken connector right next to a digit
    for (const chunk of reflowed.slice(0, -1)) {
      const topLine = chunk.measures[chunk.measures.length - 1][0];
      expect(topLine.endsWith('-')).toBe(true);
    }
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });

  it('handles CRLF line endings, tabs, and empty input gracefully', () => {
    expect(parseAsciiTab('')).toEqual([]);
    expect(parseAsciiTab('   \n\r\n  ')).toEqual([]);

    const crlf =
      'Header\r\n\r\ne|---0-2---|\r\nB|---1-3---|\r\nG|---0-2---|\r\nD|---2-4---|\r\nA|-3-------|\r\nE|---------|\r\n';
    const blocks = parseAsciiTab(crlf);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].type).toBe('text');
    expect(blocks[1].type).toBe('staff');
  });

  it('computes safe maxCharsPerLine for mobile and desktop viewports', () => {
    const mobile390 = calculateMaxCharsPerLine(390, 13);
    expect(mobile390).toBeGreaterThanOrEqual(36);
    expect(mobile390).toBeLessThanOrEqual(48);

    const smallerFont = calculateMaxCharsPerLine(390, 10);
    const largerFont = calculateMaxCharsPerLine(390, 18);
    expect(smallerFont).toBeGreaterThan(mobile390);
    expect(largerFont).toBeLessThan(mobile390);
  });

  it('reflowStaffWithRanges maps measure slices accurately onto formatted lines', () => {
    const raw = [
      'e|---0-2-3---|---5-3-2-0---|---7-5-3-2---|',
      'B|---1-3-5---|---5-3-1-0---|---8-6-5-3---|',
      'G|---0-2-4---|---5-4-2-0---|---7-5-4-2---|',
      'D|---2-4-5---|---5-5-3-2---|---9-7-5-4---|',
      'A|-3---------|-0-----------|-0-----------|',
      'E|-----------|-------------|-------------|',
    ].join('\n');

    const [staff] = parseAsciiTab(raw) as StaffBlock[];
    const chunks = reflowStaffWithRanges(staff, 30);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    for (const chunk of chunks) {
      const topLine = formatStaffBlock(chunk.staff).split('\n')[0];
      expect(topLine.length).toBe(chunk.totalCols);
      for (const r of chunk.ranges) {
        const expected = staff.measures[r.measureIndex][0].slice(r.origStartCol, r.origEndCol);
        const actual = topLine.slice(r.textStartCol, r.textEndCol);
        expect(actual).toBe(expected);
      }
    }

    // Wide barless measure should produce contiguous origStartCol..origEndCol ranges
    const wideRaw = [
      'e|---0---2---3---5---7---8---10---12---10---8---7---5',
      'B|---1---3---5---6---8---10--12---13---12---10--8---6',
      'G|---0---2---4---5---7---9---11---12---11---9---7---5',
      'D|---------------------------------------------------',
      'A|-3-------3-------5-------5-------7-------7-------5-',
      'E|---------------------------------------------------',
    ].join('\n');
    const [wideStaff] = parseAsciiTab(wideRaw) as StaffBlock[];
    const wideChunks = reflowStaffWithRanges(wideStaff, 26);
    expect(wideChunks.length).toBeGreaterThanOrEqual(2);
    const flatRanges = wideChunks.flatMap((c) => c.ranges);
    expect(flatRanges[0].origStartCol).toBe(0);
    for (let i = 1; i < flatRanges.length; i++) {
      expect(flatRanges[i].origStartCol).toBe(flatRanges[i - 1].origEndCol);
    }
    expect(flatRanges[flatRanges.length - 1].origEndCol).toBe(wideStaff.measures[0][0].length);
  });

  it('parses unlabeled 4-string mandolin/bass staves (Mandolin-Wild Kass Theme regression)', () => {
    const raw = [
      'The Legend of Zelda: Breath of the Wild',
      'Arr. MandolinWild',
      '',
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3-2-1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks.some((b) => b.type === 'staff')).toBe(true);
    const staff = blocks.find((b) => b.type === 'staff') as StaffBlock;
    expect(staff.strings.length).toBe(4);
    expect(staff.measures.length).toBe(2);

    const reflowed = reflowStaff(staff, 32);
    expect(reflowed.length).toBeGreaterThanOrEqual(2);
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });
});

```


---
## FILE: `packages/shared/src/__tests__/asciiPlayback.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  compileAsciiToAlphaTex,
  extractPlaybackMetadata,
} from '../asciiPlayback';

describe('asciiPlayback compiler', () => {
  it('extracts tempo, capo, and tuning from ASCII headers', () => {
    const meta = extractPlaybackMetadata(
      'Tempo: 152 BPM\nCapo on 3rd fret\nDrop D tuning\n',
    );
    expect(meta.bpm).toBe(152);
    expect(meta.capo).toBe(3);
    expect(meta.tuning[5]).toBe('D2');

    const defaults = extractPlaybackMetadata('Just a tab');
    expect(defaults.bpm).toBe(110);
    expect(defaults.capo).toBe(0);
    expect(defaults.tuning).toEqual(['E4', 'B3', 'G3', 'D3', 'A2', 'E2']);
  });

  it('returns null alphaTex for empty or prose-only content', () => {
    expect(compileAsciiToAlphaTex('').alphaTex).toBeNull();
    expect(compileAsciiToAlphaTex('No staves here, just chords G D C').alphaTex).toBeNull();
  });

  it('compiles chords, multi-digit frets, harmonics, dead notes, and techniques', () => {
    const raw = [
      'Tempo: 128 BPM',
      'e|---0-5h7p5-<12>-x-|--10/12---7b9---|',
      'B|---1--------------|----------------|',
      'G|---0--------------|----------------|',
      'D|---2--------------|----------------|',
      'A|-3----------------|----------------|',
      'E|------------------|----------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, {
      title: 'Test Song',
      program: 29,
    });

    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.detectedBpm).toBe(128);
    expect(compiled.totalBars).toBe(2);
    expect(compiled.barToStaffMap).toHaveLength(2);
    expect(compiled.estimatedDurationSec).toBeGreaterThan(0);

    const tex = compiled.alphaTex!;
    expect(tex).toContain('\\tempo 128');
    expect(tex).toContain('\\instrument 29');
    expect(tex).toContain('{h}');
    expect(tex).toContain('{nh}');
    expect(tex).toContain('x.1');
    expect(tex).toContain('{sl}');
    expect(tex).toContain('{b (0 4)}');
    expect(tex).toContain('10.1');
    expect(tex).toContain('12.1');
  });

  it('splits long barless runs into multiple alphaTex bars with contiguous column ranges', () => {
    const raw = [
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw);
    expect(compiled.totalBars).toBeGreaterThanOrEqual(2);
    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.barToStaffMap[0].startCol).toBe(0);
    for (let i = 1; i < compiled.barToStaffMap.length; i++) {
      expect(compiled.barToStaffMap[i].startCol).toBe(compiled.barToStaffMap[i - 1].endCol);
      expect(compiled.barToStaffMap[i].endCol).toBeGreaterThan(compiled.barToStaffMap[i].startCol);
    }
  });
});

```


---
## FILE: `packages/shared/src/__tests__/catalog.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  getGenreById,
  getSeriesById,
  matchesGenre,
  matchesSeries,
  resolveConsoleAlias,
} from '../catalog';
import { filterFuzzyGameMatches, scoreSearchMatch } from '../search';

describe('catalog and fuzzy discovery helpers', () => {
  it('includes all major VGM consoles with platform metadata', () => {
    const names = CONSOLE_CATALOG.map((c) => c.name);
    expect(names).toContain('NES');
    expect(names).toContain('SNES');
    expect(names).toContain('N64');
    expect(names).toContain('GameCube');
    expect(names).toContain('Wii');
    expect(names).toContain('Switch');
    expect(names).toContain('PS1');
    expect(names).toContain('PS2');
    expect(names).toContain('Dreamcast');
    expect(names).toContain('Genesis');
    expect(names).toContain('PC');
  });

  it('resolves common system aliases and matches them in search', () => {
    expect(resolveConsoleAlias('game cube')).toBe('GameCube');
    expect(resolveConsoleAlias('gc')).toBe('GameCube');
    expect(resolveConsoleAlias('psx')).toBe('PS1');
    expect(resolveConsoleAlias('mega drive')).toBe('Genesis');
    expect(resolveConsoleAlias('sfc')).toBe('SNES');

    const gcTab = {
      songTitle: 'The True Mirror',
      game: 'Baten Kaitos',
      author: 'Arranger',
      console: 'GameCube',
    };
    expect(scoreSearchMatch('game cube', gcTab)).toBeGreaterThan(0);
    expect(scoreSearchMatch('gcn', gcTab)).toBeGreaterThan(0);
  });

  it('filters fuzzy game API candidates cleanly (baiten katos -> Baten Kaitos)', () => {
    const candidates = [
      { id: 233, slug: 'baten-kaitos', name: 'Baten Kaitos' },
      { id: 231, slug: 'bartender', name: 'Bartender' },
      { id: 777, slug: 'kill-me-baby', name: 'Kill Me Baby' },
      { id: 227, slug: 'banjo-kazooie', name: 'Banjo-Kazooie' },
    ];
    const matched = filterFuzzyGameMatches('baiten katos', candidates);
    expect(matched.map((g) => g.slug)).toEqual(['baten-kaitos']);
  });

  it('matches game series and genres cleanly', () => {
    const zelda = getSeriesById('zelda')!;
    const rpg = getGenreById('rpg')!;
    expect(SERIES_CATALOG.length).toBeGreaterThanOrEqual(15);
    expect(GENRE_CATALOG.length).toBeGreaterThanOrEqual(6);

    expect(
      matchesSeries(
        { game: 'The Legend of Zelda: Ocarina of Time', songTitle: 'Gerudo Valley' },
        zelda,
      ),
    ).toBe(true);
    expect(
      matchesGenre(
        { game: 'Baten Kaitos', songTitle: 'The True Mirror' },
        rpg,
      ),
    ).toBe(true);
  });
});

```


---
## FILE: `packages/shared/src/__tests__/difficultyEstimator.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  estimateAsciiDifficulty,
  estimateAsciiDifficultyDetails,
} from '../difficultyEstimator';

describe('estimateAsciiDifficulty', () => {
  it('returns null for empty text or prose without enough tab notes', () => {
    expect(estimateAsciiDifficulty('')).toBeNull();
    expect(estimateAsciiDifficulty('Just some chords: G  D  Em  C')).toBeNull();
    expect(
      estimateAsciiDifficulty('e|-0-2-|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|'),
    ).toBeNull();
  });

  it('scores simple slow single-note melodies lower than complex fingerstyle/shred tabs', () => {
    const simpleMelody = [
      'e|--0-------2---|--3-------2---|--0-------2---|--3-------0---|',
      'B|--------------|--------------|--------------|--------------|',
      'G|--------------|--------------|--------------|--------------|',
      'D|--------------|--------------|--------------|--------------|',
      'A|--------------|--------------|--------------|--------------|',
      'E|--------------|--------------|--------------|--------------|',
    ].join('\n');

    const fingerstyle = [
      'e|---2---0---2--|---5---3---2--|---0-2-3-5-7--|---5h7p5-3-2--|',
      'B|---3---2---3--|---5---3---3--|---1-3-5-6-8--|---5-----3-3--|',
      'G|---2---2---2--|---5---4---2--|---0-2-4-5-7--|---5-----4-2--|',
      'D|-0-----2---0--|--------------|-2------------|-0------------|',
      'A|-------0------|---3---2---0--|--------------|--------------|',
      'E|--------------|--------------|--------------|--------------|',
    ].join('\n');

    const complexShred = [
      'e|-12h15p12-10-12-14b16r14-12/17-19p15-12-|-10h14p10-8-12-15-17t22p17-15-12-|',
      'B|----------------------------------------|---------------------------------|',
      'G|------12-14-----------------------------|-----11-14-----------------------|',
      'D|---14-------10-14-12/16-----------------|---12-------9-12-16/19-----------|',
      'A|-10---------------------14-10-----------|-9----------------------12-17----|',
      'E|---------------------------------8-13---|---------------------------------|',
    ].join('\n');

    const easyScore = estimateAsciiDifficulty(simpleMelody)!;
    const midScore = estimateAsciiDifficulty(fingerstyle)!;
    const hardScore = estimateAsciiDifficulty(complexShred)!;

    expect(easyScore).toBeGreaterThanOrEqual(1.0);
    expect(easyScore).toBeLessThan(2.5);
    expect(midScore).toBeGreaterThan(easyScore);
    expect(hardScore).toBeGreaterThan(midScore);
    expect(hardScore).toBeLessThanOrEqual(5.0);
  });

  it('detects wide chord stretches and technique markers in details', () => {
    const stretchTab = [
      'e|---7---7---7--|---8---8---8--|',
      'B|---5---5---5--|---5---5---5--|',
      'G|---4h5-4h5-4--|---4---4---4--|',
      'D|---2---2---2--|---2---2---2--|',
      'A|--------------|--------------|',
      'E|--------------|--------------|',
    ].join('\n');

    const details = estimateAsciiDifficultyDetails(stretchTab);
    expect(details).not.toBeNull();
    expect(details!.maxStretch).toBeGreaterThanOrEqual(5);
    expect(details!.chordRatio).toBeGreaterThan(0.5);
    expect(details!.techniqueRatio).toBeGreaterThan(0);
  });

  it('estimates unlabeled 4-string mandolin tabs and counts uppercase techniques', () => {
    const mandolin = [
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3H2P1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    const details = estimateAsciiDifficultyDetails(mandolin);
    expect(details).not.toBeNull();
    expect(details!.version).toBe(2);
    expect(details!.score).toBeGreaterThan(1.5);
    expect(details!.techniqueRatio).toBeGreaterThan(0);
  });
});

```


---
## FILE: `packages/shared/src/__tests__/ratings.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  getDifficultyLabel,
  getDifficultyRangeForTier,
  getDifficultyTier,
  normalizeDifficulty,
  normalizeQualityRating,
  sortTabs,
} from '../ratings';

describe('ratings helpers', () => {
  it('normalizes numeric, fractional, and descriptive difficulty values', () => {
    expect(normalizeDifficulty(3)).toBe(3);
    expect(normalizeDifficulty(4.56)).toBe(4.6);
    expect(normalizeDifficulty(99)).toBe(5);
    expect(normalizeDifficulty(0)).toBeNull();
    expect(normalizeDifficulty('3/5')).toBe(3);
    expect(normalizeDifficulty('7/10')).toBe(3.5);
    expect(normalizeDifficulty('Very Easy')).toBe(1.0);
    expect(normalizeDifficulty('Beginner')).toBe(1.5);
    expect(normalizeDifficulty('Easy')).toBe(2.0);
    expect(normalizeDifficulty('Intermediate')).toBe(3.0);
    expect(normalizeDifficulty('Hard')).toBe(4.0);
    expect(normalizeDifficulty('Expert')).toBe(5.0);
    expect(normalizeDifficulty('★★★☆☆')).toBe(3.0);
    expect(normalizeDifficulty('N/A')).toBeNull();
    expect(normalizeDifficulty(null)).toBeNull();
  });

  it('normalizes quality ratings into 1.0–5.0', () => {
    expect(normalizeQualityRating(4.82)).toBe(4.8);
    expect(normalizeQualityRating('4.5/5')).toBe(4.5);
    expect(normalizeQualityRating('8/10')).toBe(4.0);
    expect(normalizeQualityRating('4.142857 average quality rating')).toBe(4.1);
    expect(normalizeQualityRating(null)).toBeNull();
  });

  it('maps difficulty numbers into tiers, labels, and ranges', () => {
    expect(getDifficultyTier(1.5)).toBe('Beginner');
    expect(getDifficultyTier(3.0)).toBe('Intermediate');
    expect(getDifficultyTier(4.5)).toBe('Advanced');
    expect(getDifficultyTier(null)).toBeNull();

    expect(getDifficultyLabel(1.0)).toBe('Very Easy');
    expect(getDifficultyLabel(2.0)).toBe('Easy');
    expect(getDifficultyLabel(3.0)).toBe('Intermediate');
    expect(getDifficultyLabel(4.0)).toBe('Advanced');
    expect(getDifficultyLabel(5.0)).toBe('Expert');
    expect(getDifficultyLabel(null)).toBe('Unrated');

    expect(getDifficultyRangeForTier('Beginner')).toEqual({ max: 2.49 });
    expect(getDifficultyRangeForTier('Intermediate')).toEqual({ min: 2.5, max: 3.74 });
    expect(getDifficultyRangeForTier('Advanced')).toEqual({ min: 3.75 });
  });

  it('sorts tabs by difficulty and quality while pushing unrated tabs last', () => {
    const items = [
      { id: 'unrated', difficulty: null, qualityRating: null },
      { id: 'hard', difficulty: 4.5, qualityRating: 4.9 },
      { id: 'easy', difficulty: 1.5, qualityRating: 3.8 },
      { id: 'mid', difficulty: 3.0, qualityRating: 4.4 },
    ];

    expect(sortTabs(items, 'difficulty_asc').map((t) => t.id)).toEqual([
      'easy',
      'mid',
      'hard',
      'unrated',
    ]);

    expect(sortTabs(items, 'difficulty_desc').map((t) => t.id)).toEqual([
      'hard',
      'mid',
      'easy',
      'unrated',
    ]);

    expect(sortTabs(items, 'quality_desc').map((t) => t.id)).toEqual([
      'hard',
      'mid',
      'easy',
      'unrated',
    ]);
  });
});

```


---
## FILE: `packages/shared/src/__tests__/search.test.ts`
```
import { describe, expect, it } from 'vitest';
import {
  damerauLevenshtein,
  normalizeSearchText,
  scoreSearchMatch,
} from '../search';

describe('lenient & fuzzy search', () => {
  it('strips apostrophes, smart quotes, accents, and punctuation', () => {
    expect(normalizeSearchText("Majora's Mask")).toBe('majoras mask');
    expect(normalizeSearchText("Link’s Awakening")).toBe('links awakening');
    expect(normalizeSearchText('Pokémon Ruby/Sapphire')).toBe('pokemon ruby sapphire');
    expect(normalizeSearchText('Zelda: Ocarina - Gerudo!')).toBe('zelda ocarina gerudo');
  });

  it('computes Damerau-Levenshtein distance including transpositions', () => {
    expect(damerauLevenshtein('zelda', 'zleda', 2)).toBe(1);
    expect(damerauLevenshtein('majoras', 'majroas', 2)).toBe(1);
    expect(damerauLevenshtein('castlevania', 'castelvaina', 2)).toBe(2);
    expect(damerauLevenshtein('mario', 'sonic', 2)).toBeGreaterThan(2);
  });

  it('matches "majoras mask" against "Majora\'s Mask" and tolerates typos', () => {
    const songOfHealing = {
      songTitle: 'Song of Healing',
      game: "The Legend of Zelda: Majora's Mask",
      author: 'LinkFan',
      console: 'N64',
    };

    expect(scoreSearchMatch('majoras mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('majroas mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('majora mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('healing zleda', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('metroid prime', songOfHealing)).toBe(0);
  });

  it('matches accented titles and merged words', () => {
    const pokemon = {
      songTitle: 'Littleroot Town',
      game: 'Pokémon Ruby/Sapphire/Emerald',
      author: 'birdbard',
      console: 'GBA',
    };

    expect(scoreSearchMatch('pokemon ruby', pokemon)).toBeGreaterThan(0);
    expect(scoreSearchMatch('littleroot', pokemon)).toBeGreaterThan(0);
    expect(scoreSearchMatch('litleroot twn', pokemon)).toBeGreaterThan(0);
  });

  it('ranks exact phrase matches above fuzzy matches', () => {
    const exact = {
      songTitle: 'Gerudo Valley',
      game: 'The Legend of Zelda: Ocarina of Time',
      author: 'Arranger',
      console: 'N64',
    };
    const loose = {
      songTitle: 'Gerudo Town',
      game: 'Breath of the Wild',
      author: 'Arranger',
      console: 'Switch',
    };

    expect(scoreSearchMatch('gerudo valley', exact)).toBeGreaterThan(
      scoreSearchMatch('gerudo', loose),
    );
  });
});

```


---
## FILE: `packages/shared/src/asciiParser.ts`
```
import type { StaffBlock, TabBlock, TextBlock } from './types';

/**
 * Regex matching a labeled guitar/bass tab line such as:
 *   e|---0-2-3---|
 *   Eb|---0-2-3---|
 *   1|---0-2-3---|
 *   F#|---2---
 */
const LABELED_STAFF_REGEX = /^\s*([A-Ga-g][#b]?|[1-8])\s*\|(.*)$/;

/**
 * Characters allowed inside a valid ASCII tablature line body.
 */
const TAB_BODY_CHARS_REGEX = /^[-\d|hpbvrsxtTPMHN<>()[\]/\\~^.*:+oX\s'";,=!?]+$/;

/**
 * Characters that represent a "quiet" separator column safe to split on when
 * barlines are missing (dashes or whitespace).
 */
const QUIET_CHAR_REGEX = /^[-\s]$/;

/**
 * Characters that belong to a technique connector between frets (hammer-on,
 * pull-off, bend, slide, harmonic bracket).
 */
const TECHNIQUE_CHAR_REGEX = /^[hpbrs/\\~<>()^]$/;

const DIGIT_REGEX = /^\d$/;

function expandTabs(line: string, tabWidth = 4): string {
  if (!line.includes('\t')) return line;
  let result = '';
  for (const ch of line) {
    if (ch === '\t') {
      const spaces = tabWidth - (result.length % tabWidth);
      result += ' '.repeat(spaces);
    } else {
      result += ch;
    }
  }
  return result;
}

function isPlausibleTabBody(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length < 3) return false;
  if (!trimmed.includes('-') && !trimmed.includes('|')) return false;

  // Reject prose sentences that happen to start with a single letter + pipe
  const dashOrPipeCount = (trimmed.match(/[-|]/g) ?? []).length;
  const digitCount = (trimmed.match(/\d/g) ?? []).length;
  if (dashOrPipeCount + digitCount < 3) return false;

  // Ensure the body predominantly consists of tablature characters
  if (!TAB_BODY_CHARS_REGEX.test(trimmed)) {
    const validMatches = trimmed.match(/[-\d|hpbvrsxt<>()[\]/\\~^.*:\s]/g) ?? [];
    if (validMatches.length / trimmed.length < 0.75) return false;
  }

  return true;
}

function parseLabeledStaffLine(line: string): { label: string; body: string } | null {
  const match = LABELED_STAFF_REGEX.exec(line);
  if (!match) return null;
  const label = match[1];
  const body = match[2];
  if (!isPlausibleTabBody(body)) return null;
  return { label, body };
}

function defaultLabelsForCount(count: number): string[] {
  if (count === 4) return ['1', '2', '3', '4'];
  if (count === 5) return ['1', '2', '3', '4', '5'];
  if (count === 6) return ['e', 'B', 'G', 'D', 'A', 'E'];
  if (count === 7) return ['e', 'B', 'G', 'D', 'A', 'E', 'B'];
  if (count === 8) return ['e', 'B', 'G', 'D', 'A', 'E', 'B', 'F#'];
  return Array.from({ length: count }, (_, idx) => String(idx + 1));
}

function looksLikeAlignedUnlabeledStaff(group: string[]): boolean {
  if (group.length < 4) return false;
  // Require similar lengths so random consecutive dash lines aren't merged
  const lengths = group.map((l) => l.trim().length);
  const minLen = Math.min(...lengths);
  const maxLen = Math.max(...lengths);
  if (minLen < 8 || maxLen - minLen > 12) return false;

  // If lines start with '|' (e.g. Mandolin-Wild's 4-string Kass' Theme), it's unmistakably a staff
  if (group.every((l) => l.trimStart().startsWith('|'))) return true;

  // Otherwise require at least one digit or shared barline column
  const hasDigit = group.some((l) => /\d/.test(l));
  const hasPipe = group.every((l) => l.includes('|'));
  return hasDigit || hasPipe;
}
function isUnlabeledStaffLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 10) return false;
  if (/^[#=*_-]+$/.test(trimmed) && !trimmed.includes('|')) {
    // Reject divider banners like "---------------" or "#---------#"
    return false;
  }
  if (!trimmed.includes('-')) return false;
  const dashCount = (trimmed.match(/-/g) ?? []).length;
  if (dashCount / trimmed.length < 0.35) return false;
  const validMatches = trimmed.match(/[-\d|hpbvrsxt<>()[\]/\\~^.*:\s]/g) ?? [];
  return validMatches.length / trimmed.length >= 0.85;
}

function padRows(rows: string[], fillChar = '-'): string[] {
  let maxLen = 0;
  for (const row of rows) {
    if (row.length > maxLen) maxLen = row.length;
  }
  return rows.map((row) => {
    if (row.length >= maxLen) return row;
    return row + fillChar.repeat(maxLen - row.length);
  });
}

/**
 * Trim any trailing trailing inline text/comment past the last barline only when
 * all rows share an identical barline ending structure, keeping alignment intact.
 */
function stripLeadingAndTrailingBarlines(bodies: string[]): {
  cleaned: string[];
  hadTrailingBar: boolean;
} {
  const trimmedRight = bodies.map((b) => b.replace(/\s+$/, ''));
  const maxLen = Math.max(...trimmedRight.map((b) => b.length), 0);
  const padded = trimmedRight.map((b) => b.padEnd(maxLen, '-'));

  let end = maxLen;
  while (end > 0 && padded.every((row) => row[end - 1] === '|')) {
    end -= 1;
  }

  let start = 0;
  while (start < end && padded.every((row) => row[start] === '|')) {
    start += 1;
  }

  return {
    cleaned: padded.map((row) => row.slice(start, end)),
    hadTrailingBar: end < maxLen,
  };
}

/**
 * Split aligned staff row bodies into measures using consensus barline columns.
 * Collapses consecutive barline columns (e.g. "||") so we never emit empty measures.
 */
function splitIntoMeasures(rawBodies: string[]): string[][] {
  if (rawBodies.length === 0) return [];
  const { cleaned } = stripLeadingAndTrailingBarlines(rawBodies);
  const width = cleaned[0]?.length ?? 0;
  if (width === 0) return [];

  // Identify columns where a majority (or all) of strings have a barline '|'
  // Requiring >= ceil(rows * 0.75) handles occasional typos in community tabs.
  const barCols: number[] = [];
  const threshold = Math.max(2, Math.ceil(cleaned.length * 0.75));
  for (let col = 0; col < width; col++) {
    let pipeCount = 0;
    for (const row of cleaned) {
      if (row[col] === '|') pipeCount += 1;
    }
    if (pipeCount >= threshold) {
      barCols.push(col);
    }
  }

  const measures: string[][] = [];
  let cursor = 0;

  for (const col of barCols) {
    if (col > cursor) {
      const slice = cleaned.map((row) => row.slice(cursor, col));
      if (slice.some((s) => s.length > 0)) {
        measures.push(slice);
      }
    }
    cursor = col + 1;
  }

  if (cursor < width) {
    const slice = cleaned.map((row) => row.slice(cursor, width));
    if (slice.some((s) => s.length > 0)) {
      measures.push(slice);
    }
  }

  if (measures.length === 0) {
    return [cleaned];
  }

  return measures;
}

function buildStaffBlock(strings: string[], rawBodies: string[]): StaffBlock {
  const padded = padRows(rawBodies.map((b) => b.replace(/\s+$/, '')), '-');
  const measures = splitIntoMeasures(padded);
  return {
    type: 'staff',
    strings,
    measures,
  };
}

/**
 * Parse raw ASCII tablature text into typed blocks of prose text and 6-string
 * (or 4/7/8-string) staves split into aligned measures.
 *
 * Pure TypeScript with zero DOM or Node dependencies.
 */
export function parseAsciiTab(raw: string): TabBlock[] {
  if (!raw || raw.trim().length === 0) return [];

  const normalized = raw.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n').map((line) => expandTabs(line, 4));

  const blocks: TabBlock[] = [];
  let pendingText: string[] = [];

  const flushText = () => {
    // Trim leading/trailing empty lines from text block boundaries while keeping internal blank lines
    while (pendingText.length > 0 && pendingText[0].trim() === '') {
      pendingText.shift();
    }
    while (pendingText.length > 0 && pendingText[pendingText.length - 1].trim() === '') {
      pendingText.pop();
    }
    if (pendingText.length > 0) {
      blocks.push({ type: 'text', lines: pendingText } satisfies TextBlock);
      pendingText = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    // 1. Check for a labeled staff starting at line i
    const labeledFirst = parseLabeledStaffLine(lines[i]);
    if (labeledFirst) {
      const strings: string[] = [labeledFirst.label];
      const bodies: string[] = [labeledFirst.body];
      let j = i + 1;
      while (j < lines.length) {
        const next = parseLabeledStaffLine(lines[j]);
        if (!next) break;
        strings.push(next.label);
        bodies.push(next.body);
        j += 1;
      }

      // Require at least 4 consecutive strings to be treated as a staff
      // (covers 4-string bass, 6-string guitar, 7/8-string guitar).
      if (strings.length >= 4) {
        flushText();
        // If someone stacked two 6-string staves back-to-back without a blank line,
        // split evenly into chunks of 6 when count is a multiple of 6 >= 12.
        if (strings.length >= 12 && strings.length % 6 === 0) {
          for (let offset = 0; offset < strings.length; offset += 6) {
            blocks.push(
              buildStaffBlock(strings.slice(offset, offset + 6), bodies.slice(offset, offset + 6)),
            );
          }
        } else {
          blocks.push(buildStaffBlock(strings, bodies));
        }
        i = j;
        continue;
      }
    }

    // 2. Check for an unlabeled staff (4–8 lines, e.g. mandolin, bass, guitar, 7-string)
    if (isUnlabeledStaffLine(lines[i])) {
      let j = i;
      while (j < lines.length && isUnlabeledStaffLine(lines[j])) {
        j += 1;
      }
      const runLength = j - i;
      if (runLength >= 4) {
        const groupSizes: number[] = [];
        if (runLength >= 6 && runLength % 6 === 0) {
          for (let offset = 0; offset < runLength; offset += 6) groupSizes.push(6);
        } else if (runLength >= 4 && runLength <= 8) {
          groupSizes.push(runLength);
        } else if (runLength >= 8 && runLength % 4 === 0) {
          for (let offset = 0; offset < runLength; offset += 4) groupSizes.push(4);
        }

        if (groupSizes.length > 0) {
          let cursor = i;
          let allValid = true;
          const groups: string[][] = [];
          for (const sz of groupSizes) {
            const group = lines.slice(cursor, cursor + sz).map((l) => l.trimEnd());
            if (!looksLikeAlignedUnlabeledStaff(group)) {
              allValid = false;
              break;
            }
            groups.push(group);
            cursor += sz;
          }

          if (allValid && groups.length > 0) {
            flushText();
            for (const group of groups) {
              const minIndent = Math.min(...group.map((l) => (l.match(/^\s*/) ?? [''])[0].length));
              const dedented = group.map((l) => l.slice(minIndent));
              blocks.push(buildStaffBlock(defaultLabelsForCount(group.length), dedented));
            }
            i = j;
            continue;
          }
        }
      }
    }

    pendingText.push(lines[i]);
    i += 1;
  }

  flushText();
  return blocks;
}

/**
 * Compute the prefix width for a staff's string labels plus the opening '|' barline.
 * Example: ['e', 'B', 'G', 'D', 'A', 'E'] -> 2 ("e|")
 *          ['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'] -> 3 ("Eb|")
 */
export function getStaffPrefixWidth(strings: string[]): number {
  const maxLabel = Math.max(...strings.map((s) => s.length), 1);
  return maxLabel + 1;
}

/**
 * Choose a safe column index to break a wide/barless measure without slicing
 * across multi-digit frets (e.g. "12") or technique connectors (e.g. "5h7").
 */
function findSafeSplitColumn(measure: string[], maxContentWidth: number): number {
  const width = measure[0]?.length ?? 0;
  if (width <= maxContentWidth) return width;

  const minSearch = Math.max(1, Math.floor(maxContentWidth * 0.4));

  // Priority 1: every string has '-' or whitespace at `col`
  for (let col = maxContentWidth; col >= minSearch; col--) {
    if (measure.every((row) => QUIET_CHAR_REGEX.test(row[col - 1] ?? '-') && QUIET_CHAR_REGEX.test(row[col] ?? '-'))) {
      return col;
    }
  }

  // Priority 2: every string has '-' or whitespace immediately on the split edge (right before `col`)
  for (let col = maxContentWidth; col >= minSearch; col--) {
    if (measure.every((row) => QUIET_CHAR_REGEX.test(row[col] ?? '-'))) {
      return col;
    }
  }

  // Priority 3: do not split between two digits or across a technique connector
  for (let col = maxContentWidth; col >= minSearch; col--) {
    const splitsToken = measure.some((row) => {
      const left = row[col - 1] ?? '';
      const right = row[col] ?? '';
      if (DIGIT_REGEX.test(left) && DIGIT_REGEX.test(right)) return true;
      if (TECHNIQUE_CHAR_REGEX.test(left) || TECHNIQUE_CHAR_REGEX.test(right)) return true;
      if ((left === '<' || right === '>')) return true;
      return false;
    });
    if (!splitsToken) return col;
  }

  // Last resort: hard split at exact width so we never overflow
  return maxContentWidth;
}

/**
 * Exact character-column range for a portion of a measure placed inside a
 * reflowed staff chunk. Used to sync sliding playheads with rendered ASCII.
 */
export interface ReflowChunkMeasureRange {
  measureIndex: number;
  /** Inclusive start column within the original measure */
  origStartCol: number;
  /** Exclusive end column within the original measure */
  origEndCol: number;
  /** Inclusive start character index in the formatted chunk line (after `label|`) */
  textStartCol: number;
  /** Exclusive end character index in the formatted chunk line */
  textEndCol: number;
}

export interface ReflowedStaffChunk {
  staff: StaffBlock;
  prefixWidth: number;
  totalCols: number;
  ranges: ReflowChunkMeasureRange[];
}

function splitMeasureSafelyWithRanges(
  measure: string[],
  maxContentWidth: number,
): Array<{ rows: string[]; origStartCol: number; origEndCol: number }> {
  const padded = padRows(measure, '-');
  const totalWidth = padded[0]?.length ?? 0;
  if (totalWidth <= maxContentWidth) {
    return [{ rows: padded, origStartCol: 0, origEndCol: totalWidth }];
  }

  const chunks: Array<{ rows: string[]; origStartCol: number; origEndCol: number }> = [];
  let offset = 0;

  while (totalWidth - offset > maxContentWidth) {
    const remaining = padded.map((row) => row.slice(offset));
    const splitCol = findSafeSplitColumn(remaining, maxContentWidth);
    chunks.push({
      rows: remaining.map((row) => row.slice(0, splitCol)),
      origStartCol: offset,
      origEndCol: offset + splitCol,
    });
    offset += splitCol;
  }

  if (offset < totalWidth) {
    chunks.push({
      rows: padded.map((row) => row.slice(offset)),
      origStartCol: offset,
      origEndCol: totalWidth,
    });
  }

  return chunks;
}

/**
 * Reflow a StaffBlock so that every emitted chunk renders within
 * `maxCharsPerLine` columns, returning exact original-to-rendered column maps
 * so audio playback cursors can slide accurately across reflowed ASCII staves.
 */
export function reflowStaffWithRanges(
  staff: StaffBlock,
  maxCharsPerLine: number,
): ReflowedStaffChunk[] {
  if (staff.strings.length === 0 || staff.measures.length === 0) {
    return [];
  }

  const prefixWidth = getStaffPrefixWidth(staff.strings);
  // Reserve 1 column for the trailing closing '|'
  const budget = Math.max(8, Math.floor(maxCharsPerLine) - prefixWidth - 1);

  const chunks: ReflowedStaffChunk[] = [];
  let currentMeasures: string[][] = [];
  let currentRanges: ReflowChunkMeasureRange[] = [];
  let currentWidth = 0;

  const flushChunk = () => {
    if (currentMeasures.length > 0) {
      chunks.push({
        staff: {
          type: 'staff',
          strings: staff.strings,
          measures: currentMeasures,
        },
        prefixWidth,
        totalCols: prefixWidth + currentWidth + 1,
        ranges: currentRanges,
      });
      currentMeasures = [];
      currentRanges = [];
      currentWidth = 0;
    }
  };

  for (let measureIndex = 0; measureIndex < staff.measures.length; measureIndex++) {
    const rawMeasure = staff.measures[measureIndex];
    const measure = padRows(rawMeasure, '-');
    const measureWidth = measure[0]?.length ?? 0;
    if (measureWidth === 0) continue;

    if (measureWidth > budget) {
      // Flush any measures already queued so this wide measure starts cleanly
      flushChunk();
      const splitPieces = splitMeasureSafelyWithRanges(measure, budget);
      for (const piece of splitPieces) {
        const pieceWidth = piece.rows[0]?.length ?? 0;
        chunks.push({
          staff: {
            type: 'staff',
            strings: staff.strings,
            measures: [piece.rows],
          },
          prefixWidth,
          totalCols: prefixWidth + pieceWidth + 1,
          ranges: [
            {
              measureIndex,
              origStartCol: piece.origStartCol,
              origEndCol: piece.origEndCol,
              textStartCol: prefixWidth,
              textEndCol: prefixWidth + pieceWidth,
            },
          ],
        });
      }
      continue;
    }

    // Account for the '|' separator between measures in the same chunk
    const separatorWidth = currentMeasures.length > 0 ? 1 : 0;
    if (currentWidth + separatorWidth + measureWidth > budget) {
      flushChunk();
    }

    const activeSeparator = currentMeasures.length > 0 ? 1 : 0;
    const textStartCol = prefixWidth + currentWidth + activeSeparator;
    currentMeasures.push(measure);
    currentRanges.push({
      measureIndex,
      origStartCol: 0,
      origEndCol: measureWidth,
      textStartCol,
      textEndCol: textStartCol + measureWidth,
    });
    currentWidth += activeSeparator + measureWidth;
  }

  flushChunk();
  return chunks;
}

/**
 * Reflow a StaffBlock so that every emitted chunk renders within
 * `maxCharsPerLine` columns (including string label prefix and closing barline).
 * Preserves exact vertical column alignment across all strings in every chunk.
 */
export function reflowStaff(staff: StaffBlock, maxCharsPerLine: number): StaffBlock[] {
  return reflowStaffWithRanges(staff, maxCharsPerLine).map((chunk) => chunk.staff);
}

/**
 * Render a StaffBlock back into a crisp aligned multiline ASCII string.
 */
export function formatStaffBlock(staff: StaffBlock): string {
  const maxLabel = Math.max(...staff.strings.map((s) => s.length), 1);
  return staff.strings
    .map((label, stringIdx) => {
      const paddedLabel = label.padStart(maxLabel, ' ');
      const body = staff.measures.map((m) => m[stringIdx] ?? '').join('|');
      return `${paddedLabel}|${body}|`;
    })
    .join('\n');
}

/**
 * Calculate the safe maximum characters per line for a monospace tab reader.
 * Uses a conservative 0.62 char-width-to-font-size ratio to prevent accidental
 * horizontal wrapping/overflow across iOS, Android, and desktop/mobile web fonts.
 */
export function calculateMaxCharsPerLine(
  containerWidthPx: number,
  fontSizePx: number,
  horizontalPaddingPx = 24,
  charWidthRatio = 0.62,
): number {
  const usableWidth = Math.max(120, containerWidthPx - horizontalPaddingPx);
  const charWidth = Math.max(4, fontSizePx * charWidthRatio);
  return Math.max(20, Math.floor(usableWidth / charWidth));
}

```


---
## FILE: `packages/shared/src/asciiPlayback.ts`
```
import { parseAsciiTab } from './asciiParser';
import type { StaffBlock } from './types';

export type PlaybackFeel = 'half' | 'normal' | 'double';

export interface GuitarVoiceOption {
  id: 'steel' | 'nylon' | 'clean' | 'overdrive' | 'bass';
  label: string;
  program: number;
}

export const GUITAR_VOICES: readonly GuitarVoiceOption[] = [
  { id: 'steel', label: 'Steel', program: 25 },
  { id: 'nylon', label: 'Nylon', program: 24 },
  { id: 'clean', label: 'Clean', program: 27 },
  { id: 'overdrive', label: 'Overdrive', program: 29 },
  { id: 'bass', label: 'Bass', program: 33 },
] as const;

export type PlaybackTechnique =
  | 'normal'
  | 'hammer'
  | 'pull'
  | 'slide'
  | 'tap'
  | 'bend'
  | 'bend_release'
  | 'harmonic'
  | 'pinch_harmonic'
  | 'dead'
  | 'vibrato'
  | 'ghost';

export interface PlaybackNote {
  /** 0-based index into staff.strings (0 = top/highest string e.g. high e) */
  stringIndex: number;
  /** 1-based alphaTab string number (1 = highest string, 6 = lowest E) */
  alphaString: number;
  fret: number;
  technique: PlaybackTechnique;
  /** Quarter-tones for bend/release targets (e.g. whole step = 4, half step = 2) */
  bendValue?: number;
  /** True when palm-muted (from `PM---|` annotation row above staff) */
  palmMute?: boolean;
  /** True when allowed to ring (from `L` / `let ring---|` marker) */
  letRing?: boolean;
}

export interface PlaybackEvent {
  columnIndex: number;
  /** Quantized alphaTex duration denominator: 1, 2, 4, 8, 16, or 32 */
  durationDenom: 1 | 2 | 4 | 8 | 16 | 32;
  /** True when event is a dotted duration (e.g. :4 r{d} = 3 eighth notes) */
  dotted?: boolean;
  /** Duration in exact 1/16th-note units (1..16) */
  sixteenthUnits?: number;
  /** True when event is a rest (leading dash gap before first note in a bar) */
  isRest: boolean;
  notes: PlaybackNote[];
}

export interface PlaybackMeasure {
  staffIndex: number;
  measureIndex: number;
  width: number;
  events: PlaybackEvent[];
}

export interface PlaybackMetadata {
  bpm: number;
  capo: number;
  tuning: string[];
}

export interface BarCursorAnchor {
  /** Normalized progress within the bar (0..1) */
  progress: number;
  /** Exact character column in the original measure */
  col: number;
}

export interface BarStaffMapping {
  staffIndex: number;
  measureIndex: number;
  /** Inclusive start column within the original measure */
  startCol: number;
  /** Exclusive end column within the original measure */
  endCol: number;
  /** Exact event-synced tick-to-column anchors preventing jumps across blank space */
  anchors: BarCursorAnchor[];
}

export interface CompiledAsciiPlayback {
  alphaTex: string | null;
  measures: PlaybackMeasure[];
  /** Maps alphaTex 0-based bar index -> { staffIndex, measureIndex, startCol, endCol } */
  barToStaffMap: BarStaffMapping[];
  totalBars: number;
  detectedBpm: number;
  detectedCapo: number;
  tuning: string[];
  estimatedDurationSec: number;
}

export interface CompileAsciiOptions {
  title?: string;
  tuningHint?: string;
  bpmOverride?: number;
  program?: number;
  feel?: PlaybackFeel;
}

const STANDARD_6_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'];
const DROP_D_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'D2'];
const HALF_STEP_DOWN_TUNING = ['Eb4', 'Bb3', 'Gb3', 'Db3', 'Ab2', 'Eb2'];
const D_STANDARD_TUNING = ['D4', 'A3', 'F3', 'C3', 'G2', 'D2'];
const STANDARD_4_BASS_TUNING = ['G2', 'D2', 'A1', 'E1'];
const STANDARD_7_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2', 'B1'];

/**
 * Extract BPM tempo, capo fret, and guitar tuning from ASCII tab headers.
 */
export function extractPlaybackMetadata(
  rawContent: string,
  tuningHint?: string,
  stringCount = 6,
): PlaybackMetadata {
  const combinedHeader = `${tuningHint ?? ''}\n${rawContent.slice(0, 1200)}`;

  // 1. Tempo / BPM
  let bpm = 110;
  const tempoMatch =
    combinedHeader.match(/(?:tempo|bpm)\s*[:=≈~]?\s*(\d{2,3})/i) ??
    combinedHeader.match(/(\d{2,3})\s*bpm\b/i);
  if (tempoMatch) {
    const parsed = Number(tempoMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 40 && parsed <= 240) {
      bpm = parsed;
    }
  }

  // 2. Capo
  let capo = 0;
  const capoMatch =
    combinedHeader.match(/capo\s+(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?/i) ??
    combinedHeader.match(/capo\s*[:=]\s*(\d{1,2})/i);
  if (capoMatch) {
    const parsed = Number(capoMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 12) {
      capo = parsed;
    }
  }

  // 3. Tuning
  const lower = combinedHeader.toLowerCase();
  let tuning: string[];
  if (stringCount === 4) {
    tuning = [...STANDARD_4_BASS_TUNING];
  } else if (stringCount === 7) {
    tuning = [...STANDARD_7_TUNING];
  } else if (/drop\s*d\b|d\s*a\s*d\s*g\s*b\s*e/i.test(lower)) {
    tuning = [...DROP_D_TUNING];
  } else if (/eb\s*standard|half[\s-]*step\s*down|d#\s*standard/i.test(lower)) {
    tuning = [...HALF_STEP_DOWN_TUNING];
  } else if (/d\s*standard|whole[\s-]*step\s*down/i.test(lower)) {
    tuning = [...D_STANDARD_TUNING];
  } else {
    tuning = [...STANDARD_6_TUNING];
  }

  return { bpm, capo, tuning };
}

interface RawMeasureEvent {
  columnIndex: number;
  notes: PlaybackNote[];
}

interface ParsedFullMeasure {
  staffIndex: number;
  staff: StaffBlock;
  measureIndex: number;
  width: number;
  rawEvents: RawMeasureEvent[];
}

/**
 * Supported single-token durations expressed in exact 1/16th-note units:
 * 1 (:16), 2 (:8), 3 (:8{d}), 4 (:4), 6 (:4{d}), 8 (:2), 12 (:2{d}), 16 (:1)
 */
const SUPPORTED_SIXTEENTH_UNITS: ReadonlyArray<{
  units: number;
  denom: 1 | 2 | 4 | 8 | 16;
  dotted: boolean;
}> = [
  { units: 1, denom: 16, dotted: false },
  { units: 2, denom: 8, dotted: false },
  { units: 3, denom: 8, dotted: true },
  { units: 4, denom: 4, dotted: false },
  { units: 6, denom: 4, dotted: true },
  { units: 8, denom: 2, dotted: false },
  { units: 12, denom: 2, dotted: true },
  { units: 16, denom: 1, dotted: false },
];

const MAX_BAR_UNITS = 16;
const MAX_ALPHA_TS_NUMERATOR = 32;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return Math.max(1, x);
}

/**
 * Reduce a bar's total 1/16th-note units to an exact alphaTex time signature
 * `num / denom` that alphaTab guarantees will neither overflow nor pad silence.
 */
function exactTimeSignatureForUnits(totalUnits: number): { num: number; denom: number } {
  const safeUnits = Math.max(1, Math.round(totalUnits));
  const divisor = gcd(safeUnits, 16);
  let num = safeUnits / divisor;
  let denom = 16 / divisor;
  // alphaTab supports time signature numerators up to 32
  while (num > MAX_ALPHA_TS_NUMERATOR && denom > 1 && num % 2 === 0) {
    num /= 2;
    denom /= 2;
  }
  // Keep at least quarter-note beat subdivision so metronome & count-in click naturally (4/4 instead of 1/1)
  while (denom < 4 && num * 2 <= MAX_ALPHA_TS_NUMERATOR) {
    num *= 2;
    denom *= 2;
  }
  if (num > MAX_ALPHA_TS_NUMERATOR) {
    num = MAX_ALPHA_TS_NUMERATOR;
  }
  return { num, denom };
}

function quantizeToSixteenthUnits(
  deltaCols: number,
  colsPerBeat: number,
  feel: PlaybackFeel,
): { units: number; denom: 1 | 2 | 4 | 8 | 16; dotted: boolean } {
  // feel = 'double' plays 2x faster (half the beat value); 'half' plays 2x slower (double the beat value)
  const feelDivisor = feel === 'half' ? 0.5 : feel === 'double' ? 2 : 1;
  const beats = deltaCols / Math.max(1, colsPerBeat) / feelDivisor;
  const targetUnits = Math.max(1, Math.min(16, beats * 4));

  let best = SUPPORTED_SIXTEENTH_UNITS[0];
  let bestDiff = Math.abs(targetUnits - best.units);
  for (let i = 1; i < SUPPORTED_SIXTEENTH_UNITS.length; i++) {
    const candidate = SUPPORTED_SIXTEENTH_UNITS[i];
    const diff = Math.abs(targetUnits - candidate.units);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

interface StaffAnnotationSpans {
  palmMute: Array<[number, number]>;
  letRing: Array<[number, number]>;
  naturalHarmonic: Array<[number, number]>;
  pinchHarmonic: Array<[number, number]>;
}

function emptyAnnotations(): StaffAnnotationSpans {
  return { palmMute: [], letRing: [], naturalHarmonic: [], pinchHarmonic: [] };
}

function isColumnInSpans(col: number, spans: Array<[number, number]>): boolean {
  return spans.some(([s, e]) => col >= s && col < e);
}

/**
 * Scan prose lines immediately above a staff block for aligned expression spans
 * such as `PM------|`, `P.M.----|`, `let ring----|`, `L------|`, `NH---|`, `PH---|`.
 */
function parseAnnotationLine(
  line: string,
  target: StaffAnnotationSpans,
  prefixWidth = 2,
): void {
  // Don't mistake prose lines like "Tempo: 128 BPM" for palm-mute/harmonic rows
  if (/^\s*(tempo|bpm|tuning|capo|song|game|artist|composer|arranged|transcribed|tabbed|title)\s*[:=]/i.test(line)) {
    return;
  }
  const pipeIdx = line.indexOf('|');
  const isStaffAligned = pipeIdx >= 0 && pipeIdx <= 4;
  const startShift = isStaffAligned ? -(pipeIdx + 1) : -prefixWidth;

  const patterns: Array<{ regex: RegExp; bucket: keyof StaffAnnotationSpans }> = [
    { regex: /(?:^|[\s|])(P\.?M\.?[-_~=.]{1,}\|?)/gi, bucket: 'palmMute' },
    { regex: /(?:^|[\s|])(let\s+ring[-_~=.]{0,}\|?)/gi, bucket: 'letRing' },
    { regex: /(?:^|[\s|])(L[-_~=.]{2,}\|?)/g, bucket: 'letRing' },
    { regex: /(?:^|[\s|])(N\.?H\.?[-_~=.]{1,}\|?)/gi, bucket: 'naturalHarmonic' },
    { regex: /(?:^|[\s|])((?:P\.?H\.?|A\.?H\.?)[-_~=.]{1,}\|?)/gi, bucket: 'pinchHarmonic' },
  ];
  for (const { regex, bucket } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(line)) !== null) {
      const token = m[1];
      const tokenOffset = m.index + m[0].indexOf(token);
      const start = Math.max(0, tokenOffset + startShift);
      const end = Math.max(start + 1, tokenOffset + token.length + startShift);
      target[bucket].push([start, end]);
    }
  }
}

function detectTechnique(
  row: string,
  startCol: number,
  endCol: number,
  fret: number,
): { technique: PlaybackTechnique; bendValue?: number; letRing?: boolean } {
  const before = startCol > 0 ? row[startCol - 1] ?? '' : '';
  const before2 = startCol > 1 ? row[startCol - 2] ?? '' : '';
  const after = row[endCol] ?? '';
  const afterRest = row.slice(endCol);

  const letRing = after === 'L' || after === 'l' || (afterRest.length >= 2 && afterRest.startsWith('~L'));

  // Harmonics: natural `<12>` or pinch/artificial `[5]` / `*`
  if (before === '<' && after === '>') return { technique: 'harmonic', letRing };
  if (before === '[' && after === ']') return { technique: 'pinch_harmonic', letRing };
  if (after === '*') return { technique: 'pinch_harmonic', letRing };

  // Right-hand tapping: `t12` or `5t12`
  if (before === 't' || before === 'T') return { technique: 'tap', letRing };

  // Ghost / grace note: `g5` or `(5)`
  if (before === 'g' || before === 'G' || (before === '(' && after === ')' && before2 !== ' ')) {
    return { technique: 'ghost', letRing };
  }

  // Bend & optional target / release: `7b9r7`, `7b9`, `7b`
  if (after === 'b' || after === 'B') {
    const targetMatch = afterRest.match(/^[bB](\d{1,2})(r\d{1,2})?/i);
    if (targetMatch) {
      const targetFret = Number(targetMatch[1]);
      const diff = Number.isFinite(targetFret) ? targetFret - fret : 2;
      const bendValue = Math.max(1, Math.min(8, Math.abs(diff) * 2 || 4));
      if (targetMatch[2]) {
        return { technique: 'bend_release', bendValue, letRing };
      }
      return { technique: 'bend', bendValue, letRing };
    }
    return { technique: 'bend', bendValue: 4, letRing };
  }

  if (after === 'h' || after === 'H') return { technique: 'hammer', letRing };
  if (after === 'p' || after === 'P') return { technique: 'pull', letRing };
  if (after === '/' || after === '\\' || after === 's' || after === 'S') {
    return { technique: 'slide', letRing };
  }
  if (after === 't' || after === 'T') return { technique: 'tap', letRing };
  if (after === '~' || after === 'v' || after === 'V') return { technique: 'vibrato', letRing };
  return { technique: 'normal', letRing };
}

function extractRawMeasureEvents(
  staff: StaffBlock,
  measure: string[],
  annotations: StaffAnnotationSpans,
  measureOffsetCols: number,
): { rawEvents: RawMeasureEvent[]; width: number } {
  const numStrings = staff.strings.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) return { rawEvents: [], width: 0 };

  const rawEvents: RawMeasureEvent[] = [];
  let col = 0;

  while (col < width) {
    const notes: PlaybackNote[] = [];
    let maxStep = 1;
    const globalCol = measureOffsetCols + col;
    const isPalmMuted = isColumnInSpans(globalCol, annotations.palmMute);
    const isLetRingSpan = isColumnInSpans(globalCol, annotations.letRing);
    const isNhSpan = isColumnInSpans(globalCol, annotations.naturalHarmonic);
    const isPhSpan = isColumnInSpans(globalCol, annotations.pinchHarmonic);

    for (let s = 0; s < numStrings; s++) {
      const row = measure[s] ?? '';
      const ch = row[col] ?? '-';

      // Dead / muted note ('x' or 'X')
      if (ch === 'x' || ch === 'X') {
        notes.push({
          stringIndex: s,
          alphaString: s + 1,
          fret: 0,
          technique: 'dead',
          palmMute: isPalmMuted || undefined,
        });
        continue;
      }

      // Fret number (ignore continuation digits of a multi-digit fret)
      if (ch >= '0' && ch <= '9') {
        const prev = col > 0 ? row[col - 1] ?? '-' : '-';
        if (prev >= '0' && prev <= '9') continue;

        let end = col + 1;
        while (end < row.length && row[end] >= '0' && row[end] <= '9') {
          end += 1;
        }
        const fret = Number(row.slice(col, end));
        if (Number.isFinite(fret) && fret >= 0 && fret <= 24) {
          const detected = detectTechnique(row, col, end, fret);
          const technique =
            detected.technique === 'normal' && isNhSpan
              ? 'harmonic'
              : detected.technique === 'normal' && isPhSpan
                ? 'pinch_harmonic'
                : detected.technique;
          notes.push({
            stringIndex: s,
            alphaString: s + 1,
            fret,
            technique,
            bendValue: detected.bendValue,
            palmMute: isPalmMuted || undefined,
            letRing: detected.letRing || isLetRingSpan || undefined,
          });
          if (end - col > maxStep) maxStep = end - col;
        }
      }
    }

    if (notes.length > 0) {
      rawEvents.push({ columnIndex: col, notes });
    }
    col += maxStep;
  }

  return { rawEvents, width };
}

/**
 * Estimate a single consistent column-to-beat scale across the whole tab
 * from median inter-note spacing so sparse bars don't crawl and dense riffs
 * don't race.
 */
function estimateGlobalTiming(measures: ParsedFullMeasure[]): {
  colsPerBeat: number;
  medianGap: number;
} {
  const gaps: number[] = [];
  for (const m of measures) {
    for (let i = 1; i < m.rawEvents.length; i++) {
      const delta = m.rawEvents[i].columnIndex - m.rawEvents[i - 1].columnIndex;
      if (delta >= 1 && delta <= 16) {
        gaps.push(delta);
      }
    }
  }
  if (gaps.length === 0) return { colsPerBeat: 4, medianGap: 2 };
  gaps.sort((a, b) => a - b);
  const medianGap = gaps[Math.floor(gaps.length / 2)];
  // Dense tabs (typical gap 2–5 cols) treat median gap as an 8th note (0.5 beat).
  // Sparse chord tabs (median gap >= 6 cols) treat it as a quarter note (1 beat).
  const rawColsPerBeat = medianGap >= 6 ? medianGap : medianGap * 2;
  return {
    colsPerBeat: Math.max(3, Math.min(10, rawColsPerBeat)),
    medianGap,
  };
}

function buildMeasureEvents(
  parsed: ParsedFullMeasure,
  colsPerBeat: number,
  medianGap: number,
  nextMeasureFirstCol: number | null,
  feel: PlaybackFeel,
): PlaybackEvent[] {
  const { rawEvents, width } = parsed;
  if (rawEvents.length === 0) return [];

  const events: PlaybackEvent[] = [];
  const marginThreshold = Math.max(3, medianGap + 2);

  // Only emit a leading rest when opening dash space is unmistakably wider
  // than standard ASCII tab padding (`e|---0`), preventing pauses at line wraps.
  const firstCol = rawEvents[0].columnIndex;
  if (firstCol > marginThreshold) {
    const trimmedLeading = Math.max(1, firstCol - Math.min(2, medianGap));
    const restQ = quantizeToSixteenthUnits(
      Math.min(trimmedLeading, colsPerBeat * 1.5),
      colsPerBeat,
      feel,
    );
    events.push({
      columnIndex: 0,
      durationDenom: restQ.denom,
      dotted: restQ.dotted,
      sixteenthUnits: restQ.units,
      isRest: true,
      notes: [],
    });
  }

  let maxInternalGap = medianGap;
  for (let i = 1; i < rawEvents.length; i++) {
    const g = rawEvents[i].columnIndex - rawEvents[i - 1].columnIndex;
    if (g > maxInternalGap) maxInternalGap = g;
  }

  for (let i = 0; i < rawEvents.length; i++) {
    const curr = rawEvents[i];
    const hasNext = i + 1 < rawEvents.length;
    const rawDelta = hasNext
      ? rawEvents[i + 1].columnIndex - curr.columnIndex
      : width - curr.columnIndex;

    let delta: number;
    if (hasNext) {
      delta = Math.max(1, rawDelta);
    } else {
      const prevDelta =
        i > 0 ? curr.columnIndex - rawEvents[i - 1].columnIndex : medianGap;
      const nextStartsImmediately =
        nextMeasureFirstCol !== null && nextMeasureFirstCol <= marginThreshold;
      const isModestTrailingPadding = rawDelta <= Math.round(medianGap * 2.2);
      const hasBigInternalHold = maxInternalGap >= Math.max(6, Math.round(medianGap * 2.5));

      if (isModestTrailingPadding) {
        // Normal bar/line wrap margin: snap cleanly to the measure's rhythmic pulse
        // so the last note doesn't drag before the next line's downbeat.
        delta = Math.max(1, Math.min(rawDelta, Math.max(medianGap, prevDelta)));
      } else if (nextStartsImmediately && !hasBigInternalHold && rawEvents.length > 1) {
        // Uniform phrase padded out to a right margin before an immediate continuation
        delta = Math.max(1, Math.min(colsPerBeat, Math.max(medianGap, prevDelta)));
      } else {
        // Genuine held note at the end of a phrase (capped so transitions stay responsive)
        delta = Math.max(1, Math.min(rawDelta, Math.round(colsPerBeat * 1.5)));
      }
    }
    const q = quantizeToSixteenthUnits(delta, colsPerBeat, feel);

    const nextNotes = hasNext ? rawEvents[i + 1].notes : [];
    const notes: PlaybackNote[] = curr.notes.map((n) => {
      if (n.technique === 'hammer' || n.technique === 'pull') {
        const sameStringFollows =
          hasNext &&
          rawDelta <= colsPerBeat * 1.1 &&
          nextNotes.some((nn) => nn.alphaString === n.alphaString);
        if (!sameStringFollows) {
          return { ...n, technique: 'normal' };
        }
      }
      return n;
    });

    events.push({
      columnIndex: curr.columnIndex,
      durationDenom: q.denom,
      dotted: q.dotted,
      sixteenthUnits: q.units,
      isRest: false,
      notes,
    });
  }

  return events;
}

/**
 * Partition a measure's quantized events into one or more bars without ever
 * slicing inside a note sustain or exceeding alphaTab's bar-length limits.
 */
function partitionMeasureIntoBars(
  events: PlaybackEvent[],
  measureWidth: number,
): Array<{ events: PlaybackEvent[]; startCol: number; endCol: number; totalUnits: number }> {
  if (events.length === 0) return [];

  const totalMeasureUnits = events.reduce((sum, ev) => sum + (ev.sixteenthUnits ?? 4), 0);
  // Keep normal measures (up to 24 sixteenth units = 6 beats) together as a single exact-duration bar
  if (totalMeasureUnits <= 24) {
    return [{ events, startCol: 0, endCol: measureWidth, totalUnits: totalMeasureUnits }];
  }

  const bars: Array<{ events: PlaybackEvent[]; startCol: number; endCol: number; totalUnits: number }> = [];
  let current: PlaybackEvent[] = [];
  let currentUnits = 0;
  let barStartCol = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const units = ev.sixteenthUnits ?? 4;

    if (current.length > 0 && currentUnits + units > MAX_BAR_UNITS) {
      // Clear dangling hammer-on/pull-off across the bar split boundary
      const lastEv = current[current.length - 1];
      const cleanedLast: PlaybackEvent = {
        ...lastEv,
        notes: lastEv.notes.map((n) =>
          n.technique === 'hammer' || n.technique === 'pull' ? { ...n, technique: 'normal' } : n,
        ),
      };
      current[current.length - 1] = cleanedLast;

      bars.push({
        events: current,
        startCol: barStartCol,
        endCol: ev.columnIndex,
        totalUnits: currentUnits,
      });
      barStartCol = ev.columnIndex;
      current = [];
      currentUnits = 0;
    }

    current.push(ev);
    currentUnits += units;
  }

  if (current.length > 0) {
    bars.push({
      events: current,
      startCol: barStartCol,
      endCol: measureWidth,
      totalUnits: currentUnits,
    });
  }

  return bars;
}

function formatNoteToken(note: PlaybackNote): string {
  const fretToken = note.technique === 'dead' ? 'x' : String(note.fret);
  const base = `${fretToken}.${note.alphaString}`;
  const effects: string[] = [];

  if (note.technique === 'hammer' || note.technique === 'pull') effects.push('h');
  else if (note.technique === 'slide') effects.push('sl');
  else if (note.technique === 'tap') effects.push('tt');
  else if (note.technique === 'harmonic') effects.push('nh');
  else if (note.technique === 'pinch_harmonic') effects.push('ph');
  else if (note.technique === 'vibrato') effects.push('v');
  else if (note.technique === 'ghost') effects.push('g');
  else if (note.technique === 'bend') effects.push(`b (0 ${note.bendValue ?? 4})`);
  else if (note.technique === 'bend_release') effects.push(`b (0 ${note.bendValue ?? 4} 0)`);

  if (note.palmMute) effects.push('pm');
  if (note.letRing) effects.push('lr');

  if (effects.length === 0) return base;
  return `${base}{${effects.join(' ')}}`;
}

function formatEventToken(ev: PlaybackEvent): string {
  const durPrefix = `:${ev.durationDenom}`;
  const dotSuffix = ev.dotted ? '{d}' : '';
  if (ev.isRest) return `${durPrefix} r${dotSuffix}`;
  if (ev.notes.length === 1) {
    return `${durPrefix} ${formatNoteToken(ev.notes[0])}${dotSuffix}`;
  }
  // Chord group :dur (note.string note.string ...){d?}
  const inside = ev.notes
    .map((n) => (n.technique === 'dead' ? `x.${n.alphaString}` : `${n.fret}.${n.alphaString}`))
    .join(' ');
  return `${durPrefix} (${inside})${dotSuffix}`;
}

/**
 * Pure-TS compiler converting raw ASCII guitar tablature into an alphaTex
 * score playable by alphaTab's AlphaSynth + `sonivox.sf3` SoundFont.
 */
export function compileAsciiToAlphaTex(
  rawContent: string | null | undefined,
  options: CompileAsciiOptions = {},
): CompiledAsciiPlayback {
  const empty: CompiledAsciiPlayback = {
    alphaTex: null,
    measures: [],
    barToStaffMap: [],
    totalBars: 0,
    detectedBpm: options.bpmOverride ?? 110,
    detectedCapo: 0,
    tuning: [...STANDARD_6_TUNING],
    estimatedDurationSec: 0,
  };

  if (!rawContent || !rawContent.trim()) return empty;

  const blocks = parseAsciiTab(rawContent);
  const staves: Array<{ staffIndex: number; staff: StaffBlock; annotations: StaffAnnotationSpans }> = [];
  blocks.forEach((b, idx) => {
    if (b.type === 'staff') {
      const annotations = emptyAnnotations();
      const prev = idx > 0 ? blocks[idx - 1] : null;
      if (prev && prev.type === 'text') {
        const prefixWidth = Math.max(...b.strings.map((s) => s.length), 1) + 1;
        // Inspect the last 2 text lines immediately above the staff for aligned markers
        for (const line of prev.lines.slice(-2)) {
          parseAnnotationLine(line, annotations, prefixWidth);
        }
      }
      staves.push({ staffIndex: idx, staff: b, annotations });
    }
  });

  if (staves.length === 0) return empty;

  const firstStringCount = staves[0].staff.strings.length;
  const meta = extractPlaybackMetadata(rawContent, options.tuningHint, firstStringCount);
  const bpm = options.bpmOverride ?? meta.bpm;
  const feel = options.feel ?? 'normal';
  const program = options.program ?? GUITAR_VOICES[0].program;

  const parsedMeasures: ParsedFullMeasure[] = [];
  for (const { staffIndex, staff, annotations } of staves) {
    // Only compile staves matching primary string count so alphaTex stays valid
    if (staff.strings.length !== firstStringCount) continue;

    let runningOffset = 0;
    for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
      const { rawEvents, width } = extractRawMeasureEvents(
        staff,
        staff.measures[mIdx],
        annotations,
        runningOffset,
      );
      runningOffset += width + 1; // +1 for '|' bar separator
      if (rawEvents.length === 0) continue;
      parsedMeasures.push({
        staffIndex,
        staff,
        measureIndex: mIdx,
        width,
        rawEvents,
      });
    }
  }

  if (parsedMeasures.length === 0) return empty;

  const { colsPerBeat, medianGap } = estimateGlobalTiming(parsedMeasures);
  const playbackMeasures: PlaybackMeasure[] = [];
  const barToStaffMap: BarStaffMapping[] = [];
  const barStrings: string[] = [];
  let totalBeats = 0;
  let lastTsKey = '4/4';

  for (let pmIdx = 0; pmIdx < parsedMeasures.length; pmIdx++) {
    const pm = parsedMeasures[pmIdx];
    const nextMeasureFirstCol =
      pmIdx + 1 < parsedMeasures.length
        ? parsedMeasures[pmIdx + 1].rawEvents[0].columnIndex
        : null;
    const events = buildMeasureEvents(pm, colsPerBeat, medianGap, nextMeasureFirstCol, feel);
    const bars = partitionMeasureIntoBars(events, pm.width);

    for (const bar of bars) {
      const ts = exactTimeSignatureForUnits(bar.totalUnits);
      const tsKey = `${ts.num}/${ts.denom}`;
      const tsPrefix = tsKey !== lastTsKey ? `\\ts ${ts.num} ${ts.denom} ` : '';
      lastTsKey = tsKey;

      // Build exact tick-to-column anchors so the playhead locks onto each note
      // and never rockets across trailing blank space at the end of a sparse line.
      const totalUnitsSafe = Math.max(1, bar.totalUnits);
      const anchors: BarCursorAnchor[] = [];
      let cumUnits = 0;
      for (const ev of bar.events) {
        anchors.push({
          progress: cumUnits / totalUnitsSafe,
          col: ev.columnIndex,
        });
        cumUnits += ev.sixteenthUnits ?? 4;
      }
      const lastEventCol = bar.events[bar.events.length - 1]?.columnIndex ?? bar.startCol;
      const activeEndCol = Math.min(
        bar.endCol,
        Math.max(lastEventCol + 1, lastEventCol + Math.max(2, medianGap * 2)),
      );
      anchors.push({ progress: 1, col: activeEndCol });

      playbackMeasures.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        width: Math.max(1, bar.endCol - bar.startCol),
        events: bar.events,
      });
      barToStaffMap.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        startCol: bar.startCol,
        endCol: bar.endCol,
        anchors,
      });

      const tokens = bar.events.map(formatEventToken).join(' ');
      barStrings.push(`${tsPrefix}${tokens}`);
      totalBeats += bar.totalUnits / 4;
    }
  }

  if (barStrings.length === 0) return empty;

  const safeTitle = (options.title ?? 'VGTab ASCII Preview').replace(/["\\\r\n]/g, ' ').trim();
  const headerLines = [
    `\\title "${safeTitle}"`,
    `\\tempo ${Math.round(Math.min(240, Math.max(40, bpm)))}`,
    `\\instrument ${program}`,
    `\\tuning (${meta.tuning.join(' ')})`,
  ];
  if (meta.capo > 0) {
    headerLines.push(`\\capo ${meta.capo}`);
  }

  // Group into readable lines (trailing barline optional in alphaTex 1.6)
  const formattedBars = barStrings.join(' |\n');
  const alphaTex = `${headerLines.join('\n')}\n${formattedBars}\n`;

  const estimatedDurationSec = Math.round(((totalBeats / bpm) * 60) * 10) / 10;

  return {
    alphaTex,
    measures: playbackMeasures,
    barToStaffMap,
    totalBars: barStrings.length,
    detectedBpm: meta.bpm,
    detectedCapo: meta.capo,
    tuning: meta.tuning,
    estimatedDurationSec,
  };
}

```


---
## FILE: `packages/shared/src/catalog.ts`
```
import type { TabSummary } from './types';

export interface ConsoleDefinition {
  name: string;
  shortLabel: string;
  accentColor: string;
  aliases: string[];
  gameTabsPlatformId: number | null;
}

export interface SeriesDefinition {
  id: string;
  name: string;
  shortLabel: string;
  searchQuery: string;
  keywords: string[];
  genres: string[];
  accentColor: string;
}

export interface GenreDefinition {
  id: string;
  name: string;
  icon: string;
  accentColor: string;
  description: string;
  keywords: string[];
}

/**
 * Full canonical console catalog so every system appears on initial launch
 * even before songs for that platform have been cached locally.
 */
export const CONSOLE_CATALOG: readonly ConsoleDefinition[] = [
  { name: 'NES', shortLabel: 'NES', accentColor: '#EF4444', aliases: ['nes', 'nintendo entertainment system', 'famicom'], gameTabsPlatformId: 7 },
  { name: 'SNES', shortLabel: 'SNES', accentColor: '#A855F7', aliases: ['snes', 'super nintendo', 'super famicom', 'sfc'], gameTabsPlatformId: 5 },
  { name: 'N64', shortLabel: 'N64', accentColor: '#F59E0B', aliases: ['n64', 'nintendo 64'], gameTabsPlatformId: 24 },
  { name: 'GameCube', shortLabel: 'GC', accentColor: '#818CF8', aliases: ['gamecube', 'game cube', 'gc', 'gcn', 'ngc', 'nintendo gamecube'], gameTabsPlatformId: 12 },
  { name: 'Wii', shortLabel: 'Wii', accentColor: '#38BDF8', aliases: ['wii', 'nintendo wii'], gameTabsPlatformId: 13 },
  { name: 'Wii U', shortLabel: 'Wii U', accentColor: '#0EA5E9', aliases: ['wii u', 'wiiu', 'nintendo wii u'], gameTabsPlatformId: 30 },
  { name: 'Switch', shortLabel: 'Switch', accentColor: '#F43F5E', aliases: ['switch', 'nintendo switch', 'ns'], gameTabsPlatformId: 14 },
  { name: 'GB', shortLabel: 'GB', accentColor: '#84CC16', aliases: ['gb', 'game boy', 'gameboy'], gameTabsPlatformId: 27 },
  { name: 'GBC', shortLabel: 'GBC', accentColor: '#22C55E', aliases: ['gbc', 'game boy color', 'gameboy color'], gameTabsPlatformId: null },
  { name: 'GBA', shortLabel: 'GBA', accentColor: '#6366F1', aliases: ['gba', 'game boy advance', 'gameboy advance'], gameTabsPlatformId: 6 },
  { name: 'DS', shortLabel: 'DS', accentColor: '#94A3B8', aliases: ['ds', 'nds', 'nintendo ds'], gameTabsPlatformId: 3 },
  { name: '3DS', shortLabel: '3DS', accentColor: '#FB7185', aliases: ['3ds', 'n3ds', 'nintendo 3ds'], gameTabsPlatformId: 8 },
  { name: 'PS1', shortLabel: 'PS1', accentColor: '#60A5FA', aliases: ['ps1', 'psx', 'playstation', 'playstation 1', 'play station'], gameTabsPlatformId: 11 },
  { name: 'PS2', shortLabel: 'PS2', accentColor: '#3B82F6', aliases: ['ps2', 'playstation 2', 'play station 2'], gameTabsPlatformId: 4 },
  { name: 'PS3', shortLabel: 'PS3', accentColor: '#64748B', aliases: ['ps3', 'playstation 3', 'play station 3'], gameTabsPlatformId: 15 },
  { name: 'PS4', shortLabel: 'PS4', accentColor: '#2563EB', aliases: ['ps4', 'playstation 4', 'play station 4'], gameTabsPlatformId: 20 },
  { name: 'PSP', shortLabel: 'PSP', accentColor: '#0284C7', aliases: ['psp', 'playstation portable'], gameTabsPlatformId: 25 },
  { name: 'Genesis', shortLabel: 'GEN', accentColor: '#F97316', aliases: ['genesis', 'sega genesis', 'mega drive', 'sega mega drive', 'megadrive'], gameTabsPlatformId: 17 },
  { name: 'Saturn', shortLabel: 'SAT', accentColor: '#D97706', aliases: ['saturn', 'sega saturn'], gameTabsPlatformId: 21 },
  { name: 'Dreamcast', shortLabel: 'DC', accentColor: '#FB923C', aliases: ['dreamcast', 'sega dreamcast'], gameTabsPlatformId: 18 },
  { name: 'Xbox', shortLabel: 'XBOX', accentColor: '#4ADE80', aliases: ['xbox', 'og xbox'], gameTabsPlatformId: 28 },
  { name: 'Xbox 360', shortLabel: 'X360', accentColor: '#16A34A', aliases: ['xbox 360', 'x360', '360'], gameTabsPlatformId: 19 },
  { name: 'Xbox One', shortLabel: 'XONE', accentColor: '#15803D', aliases: ['xbox one', 'xb1'], gameTabsPlatformId: 33 },
  { name: 'PC', shortLabel: 'PC', accentColor: '#EAB308', aliases: ['pc', 'windows', 'dos', 'ms-dos', 'steam'], gameTabsPlatformId: 2 },
  { name: 'Arcade', shortLabel: 'ARC', accentColor: '#FACC15', aliases: ['arcade', 'mame', 'neogeo', 'neo geo'], gameTabsPlatformId: 10 },
  { name: 'Other', shortLabel: 'OTH', accentColor: '#A8A29E', aliases: ['other', 'misc', 'commodore 64', 'atari'], gameTabsPlatformId: 23 },
] as const;

export const SERIES_CATALOG: readonly SeriesDefinition[] = [
  { id: 'zelda', name: 'The Legend of Zelda', shortLabel: 'Zelda', searchQuery: 'zelda', keywords: ['zelda', 'ocarina', 'majora', 'wind waker', 'twilight princess', 'link to the past', 'breath of the wild', 'skyward sword', 'hyrule'], genres: ['action-adventure', 'rpg'], accentColor: '#10B981' },
  { id: 'final-fantasy', name: 'Final Fantasy', shortLabel: 'Final Fantasy', searchQuery: 'final fantasy', keywords: ['final fantasy', 'ff7', 'ffvi', 'ffvii', 'ffviii', 'ffix', 'ffx', 'ffiv', 'chocobo'], genres: ['rpg'], accentColor: '#60A5FA' },
  { id: 'mario', name: 'Super Mario', shortLabel: 'Mario', searchQuery: 'mario', keywords: ['mario', 'luigi', 'yoshi', 'paper mario', 'mario kart', 'mario galaxy'], genres: ['platformer', 'racing-sports'], accentColor: '#EF4444' },
  { id: 'chrono', name: 'Chrono Series', shortLabel: 'Chrono', searchQuery: 'chrono', keywords: ['chrono trigger', 'chrono cross', 'chrono'], genres: ['rpg'], accentColor: '#F59E0B' },
  { id: 'pokemon', name: 'Pokémon', shortLabel: 'Pokémon', searchQuery: 'pokemon', keywords: ['pokemon', 'pokémon', 'kanto', 'johto', 'hoenn'], genres: ['rpg'], accentColor: '#FACC15' },
  { id: 'castlevania', name: 'Castlevania', shortLabel: 'Castlevania', searchQuery: 'castlevania', keywords: ['castlevania', 'symphony of the night', 'bloody tears', 'dracula'], genres: ['horror-gothic', 'action-adventure', 'platformer'], accentColor: '#DC2626' },
  { id: 'megaman', name: 'Mega Man', shortLabel: 'Mega Man', searchQuery: 'mega man', keywords: ['mega man', 'megaman', 'rockman', 'mega man x'], genres: ['platformer', 'action-adventure'], accentColor: '#38BDF8' },
  { id: 'sonic', name: 'Sonic the Hedgehog', shortLabel: 'Sonic', searchQuery: 'sonic', keywords: ['sonic'], genres: ['platformer'], accentColor: '#3B82F6' },
  { id: 'donkey-kong', name: 'Donkey Kong', shortLabel: 'Donkey Kong', searchQuery: 'donkey kong', keywords: ['donkey kong', 'dkc', 'stickerbush', 'diddy'], genres: ['platformer'], accentColor: '#D97706' },
  { id: 'metroid', name: 'Metroid', shortLabel: 'Metroid', searchQuery: 'metroid', keywords: ['metroid', 'super metroid', 'samus', 'brinstar'], genres: ['action-adventure'], accentColor: '#EA580C' },
  { id: 'kingdom-hearts', name: 'Kingdom Hearts', shortLabel: 'Kingdom Hearts', searchQuery: 'kingdom hearts', keywords: ['kingdom hearts', 'kh2', 'dearly beloved'], genres: ['rpg', 'action-adventure'], accentColor: '#818CF8' },
  { id: 'fire-emblem', name: 'Fire Emblem', shortLabel: 'Fire Emblem', searchQuery: 'fire emblem', keywords: ['fire emblem', 'three houses', 'awakening'], genres: ['rpg'], accentColor: '#F97316' },
  { id: 'persona', name: 'Persona / SMT', shortLabel: 'Persona', searchQuery: 'persona', keywords: ['persona', 'shin megami', 'smt'], genres: ['rpg'], accentColor: '#E11D48' },
  { id: 'metal-gear', name: 'Metal Gear', shortLabel: 'Metal Gear', searchQuery: 'metal gear', keywords: ['metal gear', 'mgs'], genres: ['action-adventure'], accentColor: '#78716C' },
  { id: 'silent-hill', name: 'Silent Hill', shortLabel: 'Silent Hill', searchQuery: 'silent hill', keywords: ['silent hill'], genres: ['horror-gothic'], accentColor: '#94A3B8' },
  { id: 'resident-evil', name: 'Resident Evil', shortLabel: 'Resident Evil', searchQuery: 'resident evil', keywords: ['resident evil', 'biohazard'], genres: ['horror-gothic', 'action-adventure'], accentColor: '#B91C1C' },
  { id: 'baten-kaitos', name: 'Baten Kaitos', shortLabel: 'Baten Kaitos', searchQuery: 'baten kaitos', keywords: ['baten kaitos'], genres: ['rpg'], accentColor: '#0EA5E9' },
  { id: 'xenoblade', name: 'Xenoblade / Xeno', shortLabel: 'Xeno', searchQuery: 'xenoblade', keywords: ['xenoblade', 'xenogears', 'xenosaga'], genres: ['rpg'], accentColor: '#22C55E' },
  { id: 'tales', name: 'Tales Series', shortLabel: 'Tales of', searchQuery: 'tales of', keywords: ['tales of symphonia', 'tales of vesperia', 'tales of the abyss', 'tales of'], genres: ['rpg'], accentColor: '#A855F7' },
  { id: 'undertale', name: 'Undertale / Deltarune', shortLabel: 'Undertale', searchQuery: 'undertale', keywords: ['undertale', 'deltarune', 'megalovania'], genres: ['indie', 'rpg'], accentColor: '#F43F5E' },
  { id: 'hollow-knight', name: 'Hollow Knight', shortLabel: 'Hollow Knight', searchQuery: 'hollow knight', keywords: ['hollow knight', 'silksong'], genres: ['indie', 'action-adventure', 'platformer'], accentColor: '#CBD5E1' },
  { id: 'touhou', name: 'Touhou Project', shortLabel: 'Touhou', searchQuery: 'touhou', keywords: ['touhou'], genres: ['indie', 'arcade'], accentColor: '#FB7185' },
] as const;

export const GENRE_CATALOG: readonly GenreDefinition[] = [
  {
    id: 'rpg',
    name: 'RPG / JRPG',
    icon: 'sparkles-outline',
    accentColor: '#F59E0B',
    description: 'Epics, town themes & battle anthems',
    keywords: ['final fantasy', 'chrono', 'pokemon', 'pokémon', 'kingdom hearts', 'persona', 'dragon quest', 'earthbound', 'mother', 'fire emblem', 'baten kaitos', 'xenoblade', 'xenogears', 'tales of', 'suikoden', 'octopath', 'nier', 'undertale', 'deltarune', 'skyrim', 'elder scrolls', 'dark souls', 'elden ring', 'golden sun', 'star ocean', 'lufia', 'breath of fire', 'mana', 'paper mario', 'mario rpg', 'witcher', 'baldur'],
  },
  {
    id: 'action-adventure',
    name: 'Action & Adventure',
    icon: 'compass-outline',
    accentColor: '#10B981',
    description: 'Quests, dungeons & exploration',
    keywords: ['zelda', 'metroid', 'metal gear', 'god of war', 'okami', 'shadow of the colossus', 'assassin', 'uncharted', 'tomb raider', 'banjo', 'spyro', 'devil may cry', 'bayonetta', 'monster hunter', 'hollow knight', 'castlevania', 'ninja gaiden', 'kid icarus', 'star fox', 'halo', 'doom', 'half-life', 'portal'],
  },
  {
    id: 'platformer',
    name: 'Platformer',
    icon: 'layers-outline',
    accentColor: '#EA580C',
    description: 'Bouncy retro stages & chiptune leads',
    keywords: ['mario', 'sonic', 'donkey kong', 'dkc', 'mega man', 'megaman', 'kirby', 'yoshi', 'rayman', 'crash bandicoot', 'shovel knight', 'celeste', 'ducktales', 'cuphead', 'warioland', 'wario', 'banjo', 'spyro', 'cave story'],
  },
  {
    id: 'horror-gothic',
    name: 'Horror & Gothic',
    icon: 'skull-outline',
    accentColor: '#DC2626',
    description: 'Dark acoustic, organ & tense riffs',
    keywords: ['castlevania', 'silent hill', 'resident evil', 'biohazard', 'bloodborne', 'alan wake', 'dead space', 'majora', 'luigi\'s mansion', 'fatal frame', 'clock tower', 'parasite eve'],
  },
  {
    id: 'racing-sports',
    name: 'Racing & Sports',
    icon: 'speedometer-outline',
    accentColor: '#3B82F6',
    description: 'Fast riffs, F-Zero & Mario Kart',
    keywords: ['mario kart', 'f-zero', 'gran turismo', 'need for speed', 'burnout', 'tony hawk', 'fifa', 'madden', 'punch-out', 'wii sports', 'wave race', 'excitebike', 'outrun', 'initial d'],
  },
  {
    id: 'fighting',
    name: 'Fighting',
    icon: 'flash-outline',
    accentColor: '#A855F7',
    description: 'Street Fighter, Guilty Gear & Smash',
    keywords: ['street fighter', 'guilty gear', 'tekken', 'mortal kombat', 'smash bros', 'super smash', 'blazblue', 'king of fighters', 'soulcalibur', 'marvel vs', 'killer instinct'],
  },
  {
    id: 'indie',
    name: 'Indie & Modern',
    icon: 'heart-outline',
    accentColor: '#F43F5E',
    description: 'Undertale, Hollow Knight & Celeste',
    keywords: ['undertale', 'deltarune', 'hollow knight', 'celeste', 'stardew', 'shovel knight', 'cuphead', 'hades', 'ori', 'cave story', 'touhou', 'bastion', 'transistor', 'omori', 'outer wilds', 'minecraft', 'terraria'],
  },
  {
    id: 'arcade',
    name: 'Classic Arcade',
    icon: 'game-controller-outline',
    accentColor: '#EAB308',
    description: 'Tetris, Pac-Man, contra & shoot-\'em-ups',
    keywords: ['tetris', 'pac-man', 'contra', 'gradius', 'galaga', 'bomberman', 'bubble bobble', 'double dragon', 'battletoads', 'streets of rage', 'metal slug', 'touhou', 'ikaruga', 'r-type'],
  },
] as const;

export function getConsoleDefinition(name: string): ConsoleDefinition | undefined {
  const lower = name.trim().toLowerCase();
  return CONSOLE_CATALOG.find(
    (c) => c.name.toLowerCase() === lower || c.aliases.includes(lower),
  );
}

export function resolveConsoleAlias(query: string): string | null {
  const norm = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;
  for (const def of CONSOLE_CATALOG) {
    if (def.name.toLowerCase() === norm) return def.name;
    if (def.aliases.includes(norm)) return def.name;
  }
  return null;
}

export function getSeriesById(id: string): SeriesDefinition | undefined {
  return SERIES_CATALOG.find((s) => s.id === id);
}

export function getGenreById(id: string): GenreDefinition | undefined {
  return GENRE_CATALOG.find((g) => g.id === id);
}

export function matchesSeries(tab: Pick<TabSummary, 'game' | 'songTitle'>, series: SeriesDefinition): boolean {
  const hay = `${tab.game} ${tab.songTitle}`.toLowerCase();
  return series.keywords.some((kw) => hay.includes(kw));
}

export function matchesGenre(tab: Pick<TabSummary, 'game' | 'songTitle'>, genre: GenreDefinition): boolean {
  const hay = `${tab.game} ${tab.songTitle}`.toLowerCase();
  return genre.keywords.some((kw) => hay.includes(kw));
}

```


---
## FILE: `packages/shared/src/difficultyEstimator.ts`
```
import { parseAsciiTab } from './asciiParser';

/**
 * Increment whenever scoring weights or parsing logic change so cached
 * estimated ratings automatically recompute (community ratings are never touched).
 */
export const DIFFICULTY_ESTIMATOR_VERSION = 2;

export interface DifficultyEstimateDetails {
  /** Estimated difficulty on a 1.0–5.0 scale rounded to 0.1 */
  score: number;
  version: number;
  noteCount: number;
  measureCount: number;
  avgNotesPerMeasure: number;
  chordRatio: number;
  maxStretch: number;
  largeShiftRatio: number;
  techniqueRatio: number;
}

// Case-insensitive technique markers (dead notes x/X tracked separately)
const TECHNIQUE_REGEX = /[hpbrstHPBRST/\\~^<>[\]]/g;
const DEAD_NOTE_REGEX = /[xX]/g;

interface ColumnAnalysis {
  frettedFrets: number[];
  hasOpen: boolean;
  noteCount: number;
}

/**
 * Analyze a single measure slice across all strings, extracting note positions
 * and technique markers while keeping multi-digit frets (e.g. "12") intact.
 */
function analyzeMeasure(measure: string[]): {
  columns: ColumnAnalysis[];
  techniqueHits: number;
  deadHits: number;
  width: number;
} {
  const numStrings = measure.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) {
    return { columns: [], techniqueHits: 0, deadHits: 0, width: 0 };
  }

  let techniqueHits = 0;
  let deadHits = 0;
  for (const row of measure) {
    const matches = row.match(TECHNIQUE_REGEX);
    if (matches) techniqueHits += matches.length;
    const deadMatches = row.match(DEAD_NOTE_REGEX);
    if (deadMatches) deadHits += deadMatches.length;
  }

  const columns: ColumnAnalysis[] = [];
  let col = 0;
  while (col < width) {
    const frettedFrets: number[] = [];
    let hasOpen = false;
    let noteCount = 0;
    let maxTokenLen = 1;

    for (let s = 0; s < numStrings; s++) {
      const row = measure[s];
      const ch = row[col] ?? '-';
      if (ch >= '0' && ch <= '9') {
        const prev = col > 0 ? row[col - 1] ?? '-' : '-';
        if (prev >= '0' && prev <= '9') continue;

        let end = col + 1;
        while (end < row.length && row[end] >= '0' && row[end] <= '9') {
          end += 1;
        }
        const fret = Number(row.slice(col, end));
        if (Number.isFinite(fret) && fret <= 28) {
          noteCount += 1;
          if (fret === 0) hasOpen = true;
          else frettedFrets.push(fret);
          if (end - col > maxTokenLen) maxTokenLen = end - col;
        }
      }
    }

    if (noteCount > 0) {
      columns.push({ frettedFrets, hasOpen, noteCount });
    }
    col += maxTokenLen;
  }

  return { columns, techniqueHits, deadHits, width };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

/**
 * Pure-TS heuristic difficulty estimator for ASCII guitar/mandolin/bass tablature (1.0–5.0).
 * Uses parsed staves only (headers/lyrics are ignored).
 * Calibrated against real gametabs.net community ratings so scores span 1.0–5.0
 * rather than clustering tightly in 1.5–3.0.
 */
export function estimateAsciiDifficultyDetails(
  rawContent: string | null | undefined,
): DifficultyEstimateDetails | null {
  if (!rawContent || !rawContent.trim()) return null;

  const blocks = parseAsciiTab(rawContent);
  const staves = blocks.filter((b) => b.type === 'staff');
  if (staves.length === 0) return null;

  let activeMeasureCount = 0;
  let totalNoteColumns = 0;
  let totalNotes = 0;
  let chordColumns = 0;
  let richChordColumns = 0;
  let maxStretch = 0;
  const stretchSamples: number[] = [];
  const activeNotesPerMeasure: number[] = [];
  let shiftCount = 0;
  let largeShifts = 0;
  let totalTechniques = 0;
  let totalDeadNotes = 0;
  let totalActiveWidth = 0;
  let prevAvgFret: number | null = null;
  let highFretNotes = 0;

  for (const staff of staves) {
    for (const measure of staff.measures) {
      const analyzed = analyzeMeasure(measure);
      const measureNotes = analyzed.columns.reduce((acc, c) => acc + c.noteCount, 0);
      if (measureNotes === 0) continue;

      activeMeasureCount += 1;
      activeNotesPerMeasure.push(measureNotes);
      totalActiveWidth += analyzed.width;
      totalTechniques += analyzed.techniqueHits;
      totalDeadNotes += analyzed.deadHits;

      for (const col of analyzed.columns) {
        totalNoteColumns += 1;
        totalNotes += col.noteCount;
        if (col.noteCount >= 2) chordColumns += 1;
        if (col.noteCount >= 3) richChordColumns += 1;

        if (col.frettedFrets.length > 0) {
          const minF = Math.min(...col.frettedFrets);
          const maxF = Math.max(...col.frettedFrets);
          if (maxF >= 10) highFretNotes += 1;

          if (col.frettedFrets.length >= 2) {
            const span = maxF - minF;
            stretchSamples.push(span);
            if (span > maxStretch) maxStretch = span;
          }

          const avgF =
            col.frettedFrets.reduce((a, b) => a + b, 0) / col.frettedFrets.length;
          if (prevAvgFret !== null) {
            const jump = Math.abs(avgF - prevAvgFret);
            shiftCount += 1;
            if (jump >= 4) largeShifts += 1;
          }
          prevAvgFret = avgF;
        }
      }
    }
  }

  if (totalNotes < 6 || activeMeasureCount === 0) return null;

  activeNotesPerMeasure.sort((a, b) => a - b);
  stretchSamples.sort((a, b) => a - b);

  const avgNotesPerMeasure = totalNotes / activeMeasureCount;
  const p90NotesPerMeasure = percentile(activeNotesPerMeasure, 0.9);
  const chordRatio = chordColumns / Math.max(1, totalNoteColumns);
  const richChordRatio = richChordColumns / Math.max(1, totalNoteColumns);
  const largeShiftRatio = shiftCount > 0 ? largeShifts / shiftCount : 0;
  const techniqueRatio = totalTechniques / Math.max(1, totalNotes);
  const deadRatio = totalDeadNotes / Math.max(1, totalNotes);
  const highFretRatio = highFretNotes / Math.max(1, totalNoteColumns);
  const avgDensityPerChar = totalNotes / Math.max(1, totalActiveWidth);
  const p90Stretch = percentile(stretchSamples, 0.9);

  // Measure active musical demand (avoiding sparse bar-padding dilution)
  const densityScore = clamp01(
    Math.max(
      (avgNotesPerMeasure - 2) / 9,
      (p90NotesPerMeasure - 3.5) / 13,
    ),
  );
  const charDensityScore = clamp01((avgDensityPerChar - 0.08) / 0.34);
  const polyphonyScore = clamp01(chordRatio * 1.25 + richChordRatio * 0.7);
  const stretchScore = clamp01(Math.max(p90Stretch / 4.5, maxStretch / 6));
  const shiftScore = clamp01(largeShiftRatio * 2.4);
  const techScore = clamp01(techniqueRatio * 2.2 + deadRatio * 0.35);
  const upperNeckScore = clamp01(highFretRatio * 2.0);

  // Distinct difficulty archetypes:
  //  1) Fingerstyle / chord-melody complexity (polyphony + wide stretches)
  //  2) Technical lead / shred complexity (speed + techniques + upper neck + shifts)
  const fingerstylePeak =
    polyphonyScore * 0.55 + stretchScore * 0.35 + densityScore * 0.1;
  const leadPeak =
    techScore * 0.4 + upperNeckScore * 0.25 + shiftScore * 0.25 + densityScore * 0.1;
  const peakStyleScore = Math.max(fingerstylePeak, leadPeak);

  const composite =
    densityScore * 0.18 +
    charDensityScore * 0.1 +
    peakStyleScore * 0.46 +
    polyphonyScore * 0.08 +
    stretchScore * 0.08 +
    shiftScore * 0.05 +
    techScore * 0.05;

  // Slightly convex curve (power 0.88) spreads intermediate/advanced tabs cleanly into 2.5–4.9
  const curved = Math.pow(clamp01(composite), 0.88);
  const rawScore = 1.0 + curved * 4.0;
  const score = Math.round(Math.min(5.0, Math.max(1.0, rawScore)) * 10) / 10;

  return {
    score,
    version: DIFFICULTY_ESTIMATOR_VERSION,
    noteCount: totalNotes,
    measureCount: activeMeasureCount,
    avgNotesPerMeasure: Math.round(avgNotesPerMeasure * 10) / 10,
    chordRatio: Math.round(chordRatio * 100) / 100,
    maxStretch,
    largeShiftRatio: Math.round(largeShiftRatio * 100) / 100,
    techniqueRatio: Math.round(techniqueRatio * 100) / 100,
  };
}

/**
 * Convenience helper returning just the 1.0–5.0 estimated score (or null).
 */
export function estimateAsciiDifficulty(
  rawContent: string | null | undefined,
): number | null {
  return estimateAsciiDifficultyDetails(rawContent)?.score ?? null;
}

```


---
## FILE: `packages/shared/src/index.ts`
```
export * from './types';
export * from './catalog';
export * from './ratings';
export * from './search';
export * from './difficultyEstimator';
export * from './asciiParser';
export * from './asciiPlayback';

```


---
## FILE: `packages/shared/src/ratings.ts`
```
import type { DifficultyTier, TabSortOption, TabSummary } from './types';

function clampRating(value: number): number {
  const clamped = Math.min(5, Math.max(1, value));
  return Math.round(clamped * 10) / 10;
}

/**
 * Normalize difficulty values from heterogeneous VGM tab sources into a
 * consistent 1.0–5.0 scale (or `null` when absent/unparseable).
 *
 * Accepts:
 *  - Numbers in 1..5 (e.g. `3.0`, `4.5`)
 *  - Fractions (e.g. `"3/5"`, `"7/10"`)
 *  - Descriptive labels (e.g. `"Easy"`, `"Intermediate"`, `"Advanced"`, `"Expert"`)
 */
export function normalizeDifficulty(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? clampRating(raw) : null;
  }

  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'n/a' || trimmed === 'unknown' || trimmed === 'unrated') {
    return null;
  }

  // Handle fraction like "3/5", "3.5 / 5", or "7/10"
  const fracMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const denom = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(denom) && denom > 0 && num > 0) {
      const scaled = denom === 5 ? num : (num / denom) * 5;
      return clampRating(scaled);
    }
  }

  // Plain numeric string
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? clampRating(num) : null;
  }

  // Compound/descriptive text labels
  if (/very\s+easy|novice|super\s+easy/.test(trimmed)) return 1.0;
  if (/beginner/.test(trimmed)) return 1.5;
  if (/easy\s*[-/to]+\s*(?:int|med)/.test(trimmed)) return 2.5;
  if (/easy/.test(trimmed)) return 2.0;
  if (/(?:int|med)\w*\s*[-/to]+\s*(?:adv|hard)/.test(trimmed)) return 3.5;
  if (/intermediate|medium|moderate|average/.test(trimmed)) return 3.0;
  if (/very\s+hard|expert|master|insane|extreme/.test(trimmed)) return 5.0;
  if (/hard|advanced|difficult|challenging/.test(trimmed)) return 4.0;

  // Star symbols e.g. "★★★☆☆"
  const filledStars = (trimmed.match(/★/g) ?? []).length;
  if (filledStars >= 1 && filledStars <= 5) {
    return clampRating(filledStars);
  }

  return null;
}

/**
 * Normalize quality ratings (e.g. 1.0–5.0 floats or fractions) into a
 * consistent 1.0–5.0 scale rounded to one decimal place.
 */
export function normalizeQualityRating(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? clampRating(raw) : null;
  }

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fracMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const denom = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(denom) && denom > 0 && num > 0) {
      return clampRating(denom === 5 ? num : (num / denom) * 5);
    }
  }

  const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    return Number.isFinite(num) && num > 0 ? clampRating(num) : null;
  }

  return null;
}

export function getDifficultyTier(
  difficulty: number | null | undefined,
): Exclude<DifficultyTier, 'All'> | null {
  if (difficulty === null || difficulty === undefined || !Number.isFinite(difficulty)) {
    return null;
  }
  if (difficulty < 2.5) return 'Beginner';
  if (difficulty < 3.75) return 'Intermediate';
  return 'Advanced';
}

export function getDifficultyLabel(difficulty: number | null | undefined): string {
  const tier = getDifficultyTier(difficulty);
  if (!tier || difficulty === null || difficulty === undefined) return 'Unrated';
  if (difficulty <= 1.25) return 'Very Easy';
  if (difficulty < 2.25) return 'Easy';
  if (difficulty < 3.25) return 'Intermediate';
  if (difficulty < 4.25) return 'Advanced';
  return 'Expert';
}

export function getDifficultyRangeForTier(tier: DifficultyTier): {
  min?: number;
  max?: number;
} {
  if (tier === 'Beginner') return { max: 2.49 };
  if (tier === 'Intermediate') return { min: 2.5, max: 3.74 };
  if (tier === 'Advanced') return { min: 3.75 };
  return {};
}

/**
 * Sort tabs by difficulty or quality rating.
 * Unrated (`null`) items are always placed at the end regardless of sort direction.
 */
export function sortTabs<T extends Pick<TabSummary, 'difficulty' | 'qualityRating'>>(
  tabs: T[],
  sort: TabSortOption,
): T[] {
  if (sort === 'default') return tabs;

  const copy = [...tabs];
  copy.sort((a, b) => {
    if (sort === 'difficulty_asc' || sort === 'difficulty_desc') {
      const aNull = a.difficulty === null || a.difficulty === undefined;
      const bNull = b.difficulty === null || b.difficulty === undefined;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      return sort === 'difficulty_asc'
        ? a.difficulty! - b.difficulty!
        : b.difficulty! - a.difficulty!;
    }

    if (sort === 'quality_desc') {
      const aNull = a.qualityRating === null || a.qualityRating === undefined;
      const bNull = b.qualityRating === null || b.qualityRating === undefined;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      return b.qualityRating! - a.qualityRating!;
    }

    return 0;
  });

  return copy;
}

```


---
## FILE: `packages/shared/src/search.ts`
```
import { CONSOLE_CATALOG } from './catalog';
import type { TabSummary } from './types';

/**
 * Normalize text for lenient matching:
 * - Lowercase
 * - Strip diacritics/accents ("Pokémon" -> "pokemon")
 * - Strip apostrophes/smart quotes ("Majora's" -> "majoras", "Diddy’s" -> "diddys")
 * - Replace remaining punctuation with single spaces
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Fast Damerau-Levenshtein distance (supports insertions, deletions,
 * substitutions, and adjacent transpositions like "zleda" -> "zelda")
 * with early exit once every cell in a row exceeds `maxDist`.
 */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prevPrev = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);

  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];

    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost, // substitution
      );

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, prevPrev[j - 2] + 1); // transposition
      }

      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lb];
}

function getAllowedTypos(tokenLength: number): number {
  if (tokenLength <= 2) return 0;
  if (tokenLength <= 7) return 1;
  return 2;
}

function scoreTokenAgainstField(
  qToken: string,
  fieldNormalized: string,
  fieldTokens: string[],
  weight: number,
): number {
  if (!fieldNormalized) return 0;

  // Exact word match
  for (const ft of fieldTokens) {
    if (ft === qToken) return 20 * weight;
  }

  // Prefix match (great for partial typing like "gerud" or "ocar")
  for (const ft of fieldTokens) {
    if (ft.startsWith(qToken)) return 14 * weight;
  }

  // Substring match inside normalized field (handles merged words like "supermario")
  if (qToken.length >= 3 && fieldNormalized.includes(qToken)) {
    return 10 * weight;
  }

  // Fuzzy Damerau-Levenshtein match against individual words
  const maxDist = getAllowedTypos(qToken.length);
  if (maxDist > 0) {
    let bestDist = maxDist + 1;
    for (const ft of fieldTokens) {
      if (ft.length < 2) continue;
      // Allow fuzzy matching against full token OR matching-length prefix (e.g. "majro" -> "majoras")
      const dist = damerauLevenshtein(qToken, ft, maxDist);
      if (dist < bestDist) bestDist = dist;
      if (ft.length > qToken.length + maxDist && qToken.length >= 4) {
        const prefixDist = damerauLevenshtein(
          qToken,
          ft.slice(0, qToken.length),
          maxDist,
        );
        if (prefixDist < bestDist) bestDist = prefixDist;
      }
      if (bestDist === 1) break;
    }

    if (bestDist <= maxDist) {
      return Math.max(2, (11 - bestDist * 4) * weight);
    }
  }

  return 0;
}

export type SearchableTabFields = Pick<
  TabSummary,
  'songTitle' | 'game' | 'author' | 'console'
>;

/**
 * Score how well a tab matches a user query (0 = no match, higher = stronger).
 * Tolerates missing apostrophes ("majoras mask" -> "Majora's Mask"),
 * accents ("pokemon" -> "Pokémon"), punctuation, reordered words, and typos.
 */
export function scoreSearchMatch(query: string, tab: SearchableTabFields): number {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return 1;

  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return 1;

  const titleNorm = normalizeSearchText(tab.songTitle);
  const gameNorm = normalizeSearchText(tab.game);
  const authorNorm = normalizeSearchText(tab.author);
  const consoleNorm = normalizeSearchText(tab.console);

  const combinedNorm = `${titleNorm} ${gameNorm} ${authorNorm} ${consoleNorm}`;
  const compactQuery = normQuery.replace(/\s+/g, '');
  const compactCombined = combinedNorm.replace(/\s+/g, '');

  const titleTokens = titleNorm ? titleNorm.split(' ') : [];
  const gameTokens = gameNorm ? gameNorm.split(' ') : [];
  const authorTokens = authorNorm ? authorNorm.split(' ') : [];
  const consoleTokens = consoleNorm ? consoleNorm.split(' ') : [];
  const consoleDef = CONSOLE_CATALOG.find(
    (c) => c.name.toLowerCase() === tab.console.toLowerCase(),
  );
  const consoleAliasNorm = consoleDef ? normalizeSearchText(consoleDef.aliases.join(' ')) : '';
  const consoleAliasTokens = consoleAliasNorm ? consoleAliasNorm.split(' ') : [];

  let totalScore = 0;

  // Big boost for exact normalized phrase match
  if (titleNorm.includes(normQuery)) totalScore += 80;
  else if (gameNorm.includes(normQuery)) totalScore += 60;
  else if (consoleAliasNorm && consoleAliasNorm.includes(normQuery)) totalScore += 45;
  else if (combinedNorm.includes(normQuery)) totalScore += 40;
  else if (compactQuery.length >= 5 && compactCombined.includes(compactQuery)) {
    totalScore += 35;
  }

  // Every query token must match at least one field (exact, prefix, or fuzzy)
  let matchedAll = true;
  for (const qt of queryTokens) {
    const titleScore = scoreTokenAgainstField(qt, titleNorm, titleTokens, 1.5);
    const gameScore = scoreTokenAgainstField(qt, gameNorm, gameTokens, 1.2);
    const authorScore = scoreTokenAgainstField(qt, authorNorm, authorTokens, 0.7);
    const consoleScore = Math.max(
      scoreTokenAgainstField(qt, consoleNorm, consoleTokens, 0.8),
      consoleAliasNorm ? scoreTokenAgainstField(qt, consoleAliasNorm, consoleAliasTokens, 0.85) : 0,
    );

    const best = Math.max(titleScore, gameScore, authorScore, consoleScore);
    if (best === 0) {
      matchedAll = false;
      break;
    }
    totalScore += best;
  }

  if (matchedAll) {
    return totalScore;
  }

  // Fallback for merged single-word query like "supermario" or "zeldaoot"
  if (
    queryTokens.length === 1 &&
    compactQuery.length >= 5 &&
    compactCombined.includes(compactQuery)
  ) {
    return 30;
  }

  return 0;
}

/**
 * Filter and rank fuzzy game candidates (e.g. returned from gametabs.net /api/games/?search=)
 * strictly so genuine typos like "baiten katos" -> "Baten Kaitos" pass while
 * unrelated noise like "Bartender" or "Kill Me Baby" are rejected.
 */
export function filterFuzzyGameMatches<T extends { name: string; slug: string }>(
  query: string,
  candidates: T[],
  limit = 2,
): T[] {
  const normQuery = normalizeSearchText(query);
  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return [];

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of candidates) {
    const nameNorm = normalizeSearchText(item.name);
    const nameTokens = nameNorm ? nameNorm.split(' ') : [];
    if (nameTokens.length === 0) continue;

    let score = 0;
    let allMatched = true;
    for (const qt of queryTokens) {
      const s = scoreTokenAgainstField(qt, nameNorm, nameTokens, 1);
      if (s === 0) {
        allMatched = false;
        break;
      }
      score += s;
    }

    if (!allMatched) continue;
    if (nameNorm === normQuery) score += 100;
    else if (nameNorm.includes(normQuery)) score += 40;
    else {
      // Bonus for tight overall edit distance
      const wholeDist = damerauLevenshtein(
        normQuery.replace(/\s+/g, ''),
        nameNorm.replace(/\s+/g, ''),
        Math.max(2, queryTokens.length * 2),
      );
      if (wholeDist <= queryTokens.length * 2) {
        score += Math.max(0, 30 - wholeDist * 6);
      }
    }

    // Require strong confidence so random partial hits don't waste requests
    if (score >= queryTokens.length * 7) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.item);
}

```


---
## FILE: `packages/shared/src/types.ts`
```
export type TabFormat = 'ascii' | 'gp3' | 'gp4' | 'gp5' | 'gpx' | 'gp';

export type TabSortOption =
  | 'default'
  | 'difficulty_asc'
  | 'difficulty_desc'
  | 'quality_desc';

export type DifficultyTier = 'All' | 'Beginner' | 'Intermediate' | 'Advanced';

export interface UnifiedTab {
  id: string;
  source: string;
  sourceUrl: string;
  game: string;
  console: string;
  songTitle: string;
  author: string;
  tuning: string;
  format: TabFormat;
  /** Normalized 1.0–5.0 difficulty rating (null when source has no rating) */
  difficulty: number | null;
  /** True when `difficulty` was algorithmically estimated from tab content rather than community-rated */
  difficultyEstimated?: boolean;
  /** Version of `difficultyEstimator` used to compute an estimated rating */
  estimatorVersion?: number;
  /** Normalized 1.0–5.0 quality rating (null when source has no rating) */
  qualityRating: number | null;
  rawContent: string | null;
  fileUrl: string | null;
}

export interface TabSummary extends Omit<UnifiedTab, 'rawContent'> {
  hasContent: boolean;
  cachedAt?: string;
}

export interface GameSummary {
  slug: string;
  name: string;
  console: string;
  source: string;
  tabCount?: number;
}

export interface ConsoleSummary {
  name: string;
  count: number;
}

export interface TabsSearchResponse {
  tabs: TabSummary[];
  total: number;
  hasMore?: boolean;
  warnings: string[];
  sources: string[];
}

export interface SourceSyncState {
  source: string;
  count: number;
  lastSyncedAt: string | null;
  pagesDone: number;
  pagesTarget: number;
}

export interface SyncStatusResponse {
  state: 'idle' | 'syncing' | 'error';
  mode: 'initial' | 'incremental' | null;
  totalIndexed: number;
  currentSource: string | null;
  message: string | null;
  sources: SourceSyncState[];
}

export interface GamesListResponse {
  games: GameSummary[];
  warnings: string[];
}

export interface TextBlock {
  type: 'text';
  lines: string[];
}

export interface StaffBlock {
  type: 'staff';
  /** String labels in order (typically ['e', 'B', 'G', 'D', 'A', 'E']) */
  strings: string[];
  /** measures[measureIndex][stringIndex] = exact aligned slice without prefix or outer barlines */
  measures: string[][];
}

export type TabBlock = TextBlock | StaffBlock;

export const GUITAR_PRO_FORMATS: readonly TabFormat[] = ['gp3', 'gp4', 'gp5', 'gpx', 'gp'];

export function isGuitarProFormat(format: TabFormat): boolean {
  return GUITAR_PRO_FORMATS.includes(format);
}

/**
 * Normalize various console names into concise, consistent labels.
 */
export function normalizeConsole(raw: string | null | undefined): string {
  if (!raw) return 'Other';
  const cleaned = raw.split(',')[0].trim();
  const lower = cleaned.toLowerCase();

  if (lower === 'nintendo entertainment system' || lower === 'nes' || lower === 'famicom') return 'NES';
  if (lower === 'super nintendo entertainment system' || lower === 'super nintendo' || lower === 'snes' || lower === 'super famicom') return 'SNES';
  if (lower === 'nintendo 64' || lower === 'n64') return 'N64';
  if (lower === 'game boy' || lower === 'gb') return 'GB';
  if (lower === 'game boy color' || lower === 'gbc') return 'GBC';
  if (lower === 'game boy advance' || lower === 'gba') return 'GBA';
  if (lower === 'nintendo ds' || lower === 'nds' || lower === 'ds') return 'DS';
  if (lower === 'nintendo 3ds' || lower === '3ds') return '3DS';
  if (lower === 'nintendo gamecube' || lower === 'gamecube' || lower === 'gc' || lower === 'gcn') return 'GameCube';
  if (lower === 'nintendo wii' || lower === 'wii') return 'Wii';
  if (lower === 'nintendo wii u' || lower === 'wii u') return 'Wii U';
  if (lower === 'nintendo switch' || lower === 'switch' || lower === 'nintendo switch 2') return 'Switch';
  if (lower === 'playstation' || lower === 'playstation 1' || lower === 'ps1' || lower === 'psx') return 'PS1';
  if (lower === 'playstation 2' || lower === 'ps2') return 'PS2';
  if (lower === 'playstation 3' || lower === 'ps3') return 'PS3';
  if (lower === 'playstation 4' || lower === 'ps4') return 'PS4';
  if (lower === 'playstation 5' || lower === 'ps5') return 'PS5';
  if (lower === 'psp' || lower === 'playstation portable') return 'PSP';
  if (lower === 'sega genesis' || lower === 'genesis' || lower === 'mega drive' || lower === 'sega mega drive') return 'Genesis';
  if (lower === 'sega saturn' || lower === 'saturn') return 'Saturn';
  if (lower === 'dreamcast' || lower === 'sega dreamcast') return 'Dreamcast';
  if (lower === 'windows' || lower === 'pc' || lower === 'ms-dos' || lower === 'dos') return 'PC';
  if (lower === 'xbox' || lower === 'xbox 360' || lower === 'xbox one') return cleaned;
  if (lower === 'arcade') return 'Arcade';

  return cleaned.length > 16 ? cleaned.slice(0, 16).trim() : cleaned;
}

```


---
## FILE: `packages/shared/tsconfig.json`
```
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022"],
    "types": ["vitest/globals"]
  },
  "include": ["src/**/*.ts"]
}

```


---
## FILE: `tsconfig.base.json`
```
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true
  }
}

```


---
## FILE: `vitest.config.ts`
```
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@vgtab/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: [
      'packages/shared/src/__tests__/**/*.test.ts',
      'apps/api/test/**/*.test.ts',
    ],
  },
});

```
