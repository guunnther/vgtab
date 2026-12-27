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
│           ├── interpolation.test.ts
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
│   │       ├── app-routes.test.ts
│   │       ├── gametabs.test.ts
│   │       ├── indexer.test.ts
│   │       ├── localBackend-parsers.test.ts
│   │       ├── nesgametabs.test.ts
│   │       ├── rateLimiter.test.ts
│   │       ├── ratingQueue.test.ts
│   │       └── sample-gp5.test.ts
│   └── mobile/
│       ├── app.json                 # Expo SDK 54 config (dark theme, Expo Router)
│       ├── metro.config.js          # Monorepo watchFolders + nodeModulesPaths
│       ├── babel.config.js
│       ├── public/alphatab/         # Local UMD alphaTab.min.js + Bravura.woff2 + sonivox.sf3 (offline web)
│       └── src/
│           ├── app/
│           │   ├── _layout.tsx      # QueryClient, ReaderPrefsProvider, LibraryProvider, Stack
│           │   ├── (tabs)/
│           │   │   ├── _layout.tsx  # Bottom tab bar (Browse, Favorites, Import)
│           │   │   ├── index.tsx    # Browse, Search, Filters, Sort, Sync pill, useInfiniteQuery paging
│           │   │   ├── favorites.tsx# Offline Favorites & Imported tabs (delete confirm, accurate Offline badge)
│           │   │   └── import.tsx   # Local file import (.txt/.tab/.gp3/.gp4/.gp5/.gpx/.gp, size caps, reset)
│           │   └── tab/[id].tsx     # Unified Reader route (ASCII or Guitar Pro)
│           ├── components/
│           │   ├── TabCard.tsx      # Card UI (console/format/offline/difficulty/quality badges)
│           │   ├── FilterSheetModal.tsx # Slide-up Filters & Sort bottom sheet
│           │   ├── DiscoveryCards.tsx   # Systems, Series & Genres responsive grids
│           │   ├── AsciiTabReader.tsx      # Reflow reader (memoized chunks), A-/A+, Auto-Scroll, Awake, Theme
│           │   ├── GuitarProViewer.tsx     # Type surface / fallback re-export
│           │   ├── GuitarProViewer.native.tsx # Inline HTML WebView alphaTab (Android-safe, keepAwake, throttled speed)
│           │   └── GuitarProViewer.web.tsx    # Local UMD alphaTab SVG+Audio viewer (non-teardown theme switch)
│           ├── context/
│           │   ├── LibraryContext.tsx      # Persistent favorites + imported tabs (functional updates + GP binary cache)
│           │   └── ReaderPrefsContext.tsx  # Font size, dark/light, keepAwake, scroll speed
│           ├── lib/
│           │   ├── api.ts           # Typed API client (EXPO_PUBLIC_API_URL / localhost / standalone)
│           │   ├── gameTabsHtmlParsers.ts # Pure-TS HTML parsers & slug/ID validators (Vitest-tested)
│           │   ├── localBackend.ts  # Standalone on-device backend (TTL search cache, atomic persist)
│           │   ├── ratingQueue.ts   # Polite abortable background rating queue (retry cap, cache patch)
│           │   ├── sampleGp5.ts     # Embedded base64 sample-vgm.gp5
│           │   ├── storage.ts       # AsyncStorage + FileSystem/legacy (native) / IndexedDB (web)
│           │   ├── useSmoothPlayback.ts # 60fps requestAnimationFrame cursor/progress interpolator (finishSeek)
│           │   └── alphatabHtml.ts  # Self-contained inline HTML builder for native WebView
│           └── theme/
│               └── tokens.ts        # Warm retro dark/light palettes (incl. onAccent, accentAltSoft, qualityText)
```

---

## 4. Implemented Features & Exact Code Locations

| Feature | Key Symbols / Behavior | Locations |
|---|---|---|
| **Unified Tab Schema** | `UnifiedTab`, `TabSummary`, `TabFormat`, `GameSummary`, `ConsoleSummary`, `SyncStatusResponse`, `normalizeConsole()` | `packages/shared/src/types.ts` |
| **ASCII Tab Parser & Mobile Reflow** | `parseAsciiTab()` (labeled 4–8 string + **unlabeled 4–8 line** staves incl. mandolin/bass/ukulele, CRLF/tab norm, prose separation), `reflowStaffWithRanges()` / `reflowStaff()` (splits at barlines or safe non-note boundaries preserving alignment and returning exact original-to-rendered column maps), `formatStaffBlock()`, `calculateMaxCharsPerLine()` (0.62 ratio) | `packages/shared/src/asciiParser.ts` |
| **Difficulty & Quality Normalization** | `normalizeDifficulty()` (`1–5` floats, `x/5`, `x/10`, words, stars), `normalizeQualityRating()`, `getDifficultyTier()` (`Beginner`/`Intermediate`/`Advanced`), `getDifficultyLabel()`, `getDifficultyRangeForTier()`, `sortTabs()` (nulls always last) | `packages/shared/src/ratings.ts` |
| **Estimated Difficulty (v3 Heuristic + Background Queue)** | `DIFFICULTY_ESTIMATOR_VERSION = 3`; `estimateAsciiDifficulty()` / `estimateAsciiDifficultyDetails()` — parses staves only (incl. unlabeled 4–8 string mandolin/bass tabs), scans with `col += 1` so staggered notes are never skipped, uses **active non-empty measure density + p90**, case-insensitive technique markers, and convex `1.0–5.0` scaling. `estimator_version` column, downgrade-safe `ON CONFLICT` SQL, & startup backfill recompute stale estimates without touching community votes. Polite abortable `ratingQueue.ts` tracks `completedIds` + `failureCounts` (max 2 retries), caps at 15 unrated ASCII tabs/query (≤ 1 req/sec), and patches React Query `InfiniteData` cache in-place. | `packages/shared/src/difficultyEstimator.ts`, `apps/api/src/db.ts`, `apps/api/src/aggregator.ts`, `apps/mobile/src/lib/localBackend.ts`, `apps/mobile/src/lib/ratingQueue.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/components/TabCard.tsx` |
| **Lenient & Fuzzy Search** | `normalizeSearchText()` (strips apostrophes, smart quotes, accents, punctuation), `damerauLevenshtein()` (supports transpositions), `scoreSearchMatch()` (handles `"majoras mask"` → `"Majora's Mask"`, `"pokemon ruby"` → `"Pokémon Ruby"`, typos like `"majroas"`, reordered/merged words). Ranks by relevance when `sort === 'default'`. | `packages/shared/src/search.ts`, `apps/api/src/db.ts` (`queryCatalog`) |
| **Pluggable Source Adapters & Rate Limiting** | `TabSourceAdapter` interface (`name`, `search`, `listGames`, `fetchTab`); `HostRateLimiter` / `politeFetch()` enforcing ≤ **1 req/sec per host** with 10s abort timeout and descriptive `User-Agent`. | `apps/api/src/adapters/types.ts`, `apps/api/src/rateLimiter.ts` |
| **`gametabs.net` Adapter** | Parses `/tabs?search=` & `/recent-tabs?page=N` (parent `<a href="/tabs/...">` wrapper, `Tabber: @name`, italic console span, `.tab-rating-pips` difficulty & quality titles); fetches up to 2 search pages (60 hits). Detail parser strips `<span class="tab-print-break">`, handles downloadable GP files without `<pre>`, reads authoritative `"average_difficulty_rating"` / `"average_quality_rating"` JSON (treats JSON `null` as authoritative; ignores `.how-ratings-work-dialog-example`). | `apps/api/src/adapters/gametabs.ts` |
| **`nesgametabs.com` Adapter** | Uses WP REST API (`wp-json/wp/v2/posts` & `/categories`, 95 tabs total). `fetchCatalog(afterIso?)` fetches all 95 in 1 call initially, or only newer posts incrementally. Parses `<pre>` OLGA headers (`Game:`, `Song:`, `Capo`, optional `Difficulty:`/`Quality:`), decodes HTML entities, includes archive HTML fallback. | `apps/api/src/adapters/nesgametabs.ts` |
| **Local Offline Fixtures** | 5 seeded demo tabs: *Gerudo Valley* (N64, ASCII, 4.0/4.8), *Stickerbush Symphony* (SNES, ASCII, 2.5/4.6), *Bloody Tears* (NES, ASCII, 3.5/4.4), *Green Hill Zone* (Genesis, ASCII, 2.0/4.2), *Hyrule Overworld (GP5 Demo)* (SNES, `gp5`, 1.5/4.5 → `/api/fixtures/sample-vgm.gp5`). | `apps/api/src/adapters/localFixtures.ts`, `apps/api/fixtures/sample-vgm.gp5`, `apps/api/scripts/generate-gp5.mjs` |
| **Metadata-First Incremental Indexer** | Non-blocking background sync on API startup. **Initial run:** all 95 `nesgametabs.com` tabs (1 call) + 20 pages of `gametabs.net` `/recent-tabs` (~380–600 tabs). **Subsequent runs:** `after=` check on `nesgametabs.com` + `/recent-tabs` early-stop on first page with 0 new IDs (usually 1 request). Never overwrites cached `raw_content`. Supports manual expand via `POST /api/sync { expandPages }`. | `apps/api/src/indexer.ts`, `apps/api/src/db.ts` (`sync_state`, `upsertCatalogMetadata`) |
| **SQLite Cache & Query Engine** | Plain `better-sqlite3` (WAL mode) with safe `PRAGMA table_info` forward migrations. Tables: `tabs` (with `difficulty`, `difficulty_estimated`, `quality_rating`), `search_cache`, `games_cache`, `sync_state`. Instant filtering (console, format, game, source, difficulty tier/range), sorting (`difficulty_asc`, `difficulty_desc`, `quality_desc`, nulls last), and pagination (`limit`/`offset`/`hasMore`). | `apps/api/src/db.ts` |
| **API Server & Routes** | Hono + CORS (`GET`, `POST`, `OPTIONS`), binds `0.0.0.0:8787` (`HOST`/`PORT` env override): `/health`, `/api/tabs`, `/api/tabs/:id`, `/api/games`, `/api/consoles`, `/api/sync/status`, `/api/sync`, `/api/fixtures/:filename` (path-traversal guarded). | `apps/api/src/app.ts`, `apps/api/src/aggregator.ts`, `apps/api/src/index.ts` |
| **Android Safe Area & Edge-to-Edge** | Root `<SafeAreaProvider>` in `_layout.tsx`; `SafeAreaView` from `react-native-safe-area-context` (`edges={['top', 'left', 'right']}`) on Browse, Favorites, and Import; `useSafeAreaInsets().bottom` applied to bottom tab bar, `AsciiTabReader` toolbar, and `GuitarProViewer.native` toolbar so content never cuts into the status bar or gesture home bar. | `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(tabs)/_layout.tsx`, `index.tsx`, `favorites.tsx`, `import.tsx`, `AsciiTabReader.tsx`, `GuitarProViewer.native.tsx` |
| **Standalone On-Device Backend (Android/iOS)** | Runs natively inside the mobile app with **zero PC server required**: pure-TS `gameTabsHtmlParsers.ts` (harmonic `<12>` preservation, balanced nested-`<div>` dialog stripping, case-sensitive `formatTuningLabel`, slug/ID validation), ≤ 1 req/sec per-host rate limiter (`Promise<void>` queue, `AbortSignal`), 5-min TTL `searchCache`, debounced atomic `persistCatalog()` (`.tmp` + `moveAsync`) via `expo-file-system/legacy` (`documentDirectory/vgtab-cache/`), gated non-blocking backfill, `getDiscoveryCounts()`, `source`/`game` filters, and embedded base64 `sample-vgm.gp5`. Expo Web stays in remote API mode (CORS). Settings modal (tap-backdrop dismissible) shows active mode, optional PC URL override, and **Clear Cache & Re-index**. | `apps/mobile/src/lib/gameTabsHtmlParsers.ts`, `apps/mobile/src/lib/localBackend.ts`, `apps/mobile/src/lib/sampleGp5.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/tab/[id].tsx` |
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
- `GET /api/consoles` — Distinct console counts merged with `CONSOLE_CATALOG`
- `GET /api/discovery/counts` — Full-catalog counts `{ series, genres, consoles }` computed without loading `raw_content`
- `GET /api/sync/status` — `{ state, mode, totalIndexed, currentSource, message, sources[] }`
- `POST /api/sync` — Triggers incremental sync (`{ expandPages?: number }` to index deeper `gametabs.net` pages)
- `GET /api/fixtures/:filename` — Serves whitelisted files from `apps/api/fixtures/`

---

## 6. SQLite Schema (`apps/api/data/vgtab.sqlite`)

- **`tabs`:** `id PK, source, source_url, game, console, song_title, author, tuning, format, difficulty REAL, difficulty_estimated INTEGER (0|1), estimator_version INTEGER (default 0), quality_rating REAL, raw_content TEXT, file_url TEXT, fetched_at INTEGER, expires_at INTEGER`
  - Indexes on `console`, `format`, `source`, `difficulty`, `quality_rating`, plus `COLLATE NOCASE` indexes `idx_tabs_console_nc` and `idx_tabs_source_nc`
  - `queryCatalog()` selects `(raw_content IS NOT NULL AND raw_content != '') AS has_raw` instead of full `raw_content`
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
- **Expo Web Audio Playback for GP files:** Both SVG tablature and offline `sonivox.sf3` audio playback run locally on web (`GuitarProViewer.web.tsx` & `HiddenSynthBridge.web.tsx`); theme switching calls `updateSettings(); render()` without tearing down the synth. Native WebView uses Android-specific `file:///android_asset/alphatab/` paths copied by `withAlphaTabAssets.js` (which now fails fast if required assets are missing); iOS native bundle paths are not yet configured.
- **Bottom Tab Bar Labels (Web):** `tabBarItemStyle: { height: 46 }` currently renders clean icon-only tabs on Expo Web to avoid bottom clipping; adjust if text labels are desired alongside icons.
- **Android Autolinking (`expo-font`):** Do not let npm hoist `expo-font@58.x` — Expo SDK 54 requires `expo-font@~14.0.12` (`apps/mobile/package.json`) or Gradle fails in `settings.gradle` with missing `Publication.version`.
- **Android Build Environment:** Set `ANDROID_HOME="$HOME/Android/Sdk"`, `JAVA_HOME="$HOME/.local/opt/jdk-17"`, and `apps/mobile/android/local.properties` (`sdk.dir=/home/gunther/Android/Sdk`). Generated `apps/mobile/android/` and `*.apk`/`*.aab` are gitignored.
- **No unauthorized scraping:** Do not scrape Cloudflare/paywall-gated sites (Ultimate Guitar, Songsterr, Patreon). Keep all site-specific HTML parsing isolated in `apps/api/src/adapters/`.

---

## 8. Current Verification Status

- **Typecheck:** `npm run typecheck` — **0 errors** (`@vgtab/shared`, `@vgtab/api`, `@vgtab/mobile`)
- **Unit Tests:** `npm test` — **16 test files, 70/70 passing**
  - `asciiParser.test.ts` (9), `asciiPlayback.test.ts` (4), `catalog.test.ts` (4), `difficultyEstimator.test.ts` (4), `interpolation.test.ts` (3), `ratings.test.ts` (4), `search.test.ts` (5), `app-routes.test.ts` (5), `asciiPlayback-alphatab.test.ts` (6), `gametabs.test.ts` (5), `indexer.test.ts` (4), `localBackend-parsers.test.ts` (5), `nesgametabs.test.ts` (4), `rateLimiter.test.ts` (3), `ratingQueue.test.ts` (3), `sample-gp5.test.ts` (2)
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
- **2026-12-27 (Engineering Audit Refactoring — PR 1–5):**
  - **PR 1 (`39bc6d5`):** Extracted pure-TS `apps/mobile/src/lib/gameTabsHtmlParsers.ts` (safe HTML decoding, `<12>` harmonic preservation, balanced nested-`<div>` stripping, parent/child `<a>` listing parity, case-sensitive `formatTuningLabel`, slug/ID validation); added TTL `searchCache`, `Promise<void>` rate-limiter queue with `AbortSignal`, debounced atomic `persistCatalog()`, gated non-blocking backfill, retry-capped `ratingQueue.ts`, and in-place React Query cache patching.
  - **PR 2 (`3d3525c`):** Fixed `col += 1` staggered-note skipping in `asciiPlayback.ts` & `difficultyEstimator.ts` (bumped `DIFFICULTY_ESTIMATOR_VERSION = 3`), bend-release `skipUntilCol` dedup, alphaTex chord per-note effects `(12.1{nh} 12.2{nh}){d}`, mandolin/ukulele/5-bass/8-guitar tuning lengths, `runLength === 8` stacked-4-string preference, aligned `getDifficultyLabel()` with `getDifficultyTier()`, secondary sort tie-breakers, word-boundary `catalog.ts` matching, and `CONSOLE_CATALOG`-backed `normalizeConsole()`.
  - **PR 3 (`ddf518a`):** Added `finishSeek(targetMs)` snap-back fix in `useSmoothPlayback.ts` + `alphatabHtml.ts` `seekTime` emit + synth stop on reload; memoized `StaffChunkCard` + `blocksWrapYRef` + `allowFontScaling={false}` + `alphaTex` reload reset in `AsciiTabReader.tsx`; split non-teardown `isDarkMode` effect in `GuitarProViewer.web.tsx`; added `keepAwake` & throttled speed slider in `GuitarProViewer.native.tsx`; added warm retro tokens (`onAccent`, `accentAltSoft`, `qualityText`) across readers & `TabCard.tsx`.
  - **PR 4 (`254770e`):** Dropped `raw_content` from `queryCatalog()` list queries, added `COLLATE NOCASE` indexes, fixed `ON CONFLICT` estimator downgrade guard & custom-tuning preservation in `db.ts`; added slug/host allowlist validation & case-sensitive `formatTuningLabel` in `gametabs.ts`/`nesgametabs.ts`; checkpointed `indexer.ts` progress on mid-sync error; stopped `rateLimiter.ts` from retaining resolved `Response` promises; added safe `decodeURIComponent` (`400`) in `app.ts` & `tab/[id].tsx`; made `withAlphaTabAssets.js` fail fast on missing assets; switched `LibraryContext.tsx` to functional state updates + remote GP binary caching + accurate `Offline` badges; added delete confirmation in `favorites.tsx`, file-size caps + form reset + `estimatorVersion` in `import.tsx`, and `http(s)://` `Linking.openURL` guard in `tab/[id].tsx`.
  - **PR 5:** Added `GET /api/discovery/counts` + `localMobileBackend.getDiscoveryCounts()` replacing the `limit: 200` sample; migrated Browse pagination to TanStack `useInfiniteQuery`; moved `setViewMode('all')` into `onChangeText` and added backdrop-tap dismiss on the Settings modal; extracted `interpolateAnchorCol()` to `@vgtab/shared`; documented Android-only asset paths in `alphatabHtml.ts`; deleted dead `FilterChips.tsx`, `aggregator.matchesFilters`, and ~3.3 MB of redundant legacy Bravura font formats (keeping `Bravura.woff2` + `Bravura-OFL.txt`); added `rateLimiter`, `app-routes`, `ratingQueue`, and `interpolation` test suites (**16 files, 70/70 passing**).
- **2026-12-27 (Release Cleanup & v0.1.2 APK):** Removed the testing-only non-local API server URL field, `Use On-Device Mode`, and `Server URL` buttons from the Settings modal and offline error state in `index.tsx` (retaining `Cache & Sync Settings` + `Clear Cache & Re-index` on native); updated `loadSavedApiBaseUrl()` in `api.ts` so native release builds always run in Standalone On-Device Mode; bumped version to `0.1.2` (`versionCode 3`).
- **2026-12-27 (README):** Added root `README.md` covering application overview, features, architecture/scope boundaries, honest known limitations, local dev/build instructions, and third-party asset credits.
