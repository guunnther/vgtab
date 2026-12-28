# VGTab

**VGTab** is a cross-platform mobile app (Android, iOS-ready architecture, and Expo Web preview) that aggregates video game guitar tabs from public VGM tab sites into a single, mobile-readable, offline-capable library — complete with dynamic ASCII tab reflow and built-in offline audio playback.

> **Latest Release:** [VGTab v0.1.2](https://github.com/guunnther/vgtab/releases/tag/v0.1.2) (`VGTab-v0.1.2-arm64.apk`, standalone `arm64-v8a` Android build — no PC server required).

---

## Features

### Browse, Discovery & Fuzzy Search
- **Multi-source aggregation:** Pulls public tabs from [`gametabs.net`](https://gametabs.net) and [`nesgametabs.com`](https://www.nesgametabs.com/guitar-tabs/), plus **5 built-in offline demo tabs** (4 ASCII + 1 synthetic `.gp5`) so the app is usable immediately on first launch.
- **Discovery views:** Compact segmented switcher for **All Tabs**, **Series** (22 major franchises), **Systems** (26 consoles visible on launch with on-demand live fetching for sparse platforms), and **Genres** (8 categories), backed by full-catalog counts (`GET /api/discovery/counts` and on-device equivalent).
- **Typo-tolerant search:** Normalized, accent/apostrophe-insensitive search with Damerau–Levenshtein distance (`"majoras mask"` → *Majora's Mask*, `"pokemon ruby"` → *Pokémon Ruby*, `"baiten katos"` → *Baten Kaitos* via `gametabs.net`'s `/api/games/` directory + console alias lookup).
- **Filtering & sorting:** Slide-up **Filters & Sort** bottom sheet with removable active chips for Console, Format (`ASCII` / `Guitar Pro`), Difficulty Tier (`Beginner`, `Intermediate`, `Advanced`), and Sort (`Default`, `Easy → Hard`, `Hard → Easy`, `Top Rated`).
- **Infinite pagination:** Powered by TanStack `useInfiniteQuery` with 60-tab pages.

### Mobile ASCII Tab Reader & Reflow
- **Zero awkward wrapping:** Pure TypeScript parser (`packages/shared/src/asciiParser.ts`) separates prose/headers from labeled and unlabeled **4–8 string staves** (guitar, bass, mandolin, ukulele) and reflows chunks at barlines (`|`) or safe column boundaries while keeping vertical alignment intact.
- **Dynamic recalculation:** Automatically recalculates line width when switching devices, resizing font (`A−` / `A+`, 9–22px), or folding/unfolding screens (e.g., Galaxy Z Fold).
- **Reading comfort:** Warm retro amber/espresso dark theme by default (plus light mode toggle), smooth `requestAnimationFrame` **Auto-Scroll** with speed slider, **keep-screen-awake** toggle, author/tuning metadata, and safe clickable source attribution links.
- **Memoized rendering:** `StaffChunkCard` components are memoized so 60fps playback cursor updates stay smooth on long tabs.

### Built-In Offline Audio Playback (ASCII & Guitar Pro)
Powered by **alphaTab** (`AlphaSynth`) + a bundled offline **`sonivox.sf3`** SoundFont (955 KB) — works with zero internet connection on both Android and Web:
- **ASCII-to-alphaTex compiler (`packages/shared/src/asciiPlayback.ts`):** Converts raw ASCII tabs into playable scores with:
  - Full-measure timing inference (median inter-note spacing, exact sixteenth-unit durations, dotted notes `{d}`, and dynamic `\ts num denom` bar sizing to avoid cross-bar collisions).
  - Support for common ASCII techniques: hammer-ons/pull-offs (`h`/`p`), slides (`s`/`S`), bends & releases (`7b9r7`), natural harmonics (`<12>`), pinch harmonics (`[5]`/`PH`/`AH`), palm muting (`PM---|`), let ring (`L`/`let ring`), tapping (`T`/`t`), vibrato (`~`/`v`), and ghost notes (`g5`/`(5)`).
  - Automatic detection of tuning across standard/drop/open guitar, 4/5-string bass, mandolin, ukulele, and 7/8-string guitar, plus capo metadata.
- **Guitar Pro viewer:** Renders and plays `.gp3`, `.gp4`, `.gp5`, `.gpx`, and `.gp` files (platform-split: inline Android-safe WebView on native; local UMD `alphaTab.min.js` + `Bravura.woff2` on Web).
- **Playback controls:** Play/Pause, Stop, **60fps sliding progress bar & scrubbable seek slider**, **event-anchored vertical ASCII playhead** + top measure progress strip + per-chunk auto-scroll, 5 guitar voices (**Steel**, **Nylon**, **Clean**, **Overdrive**, **Bass**), BPM/tempo slider, `Half` / `1×` / `2×` feel chips, Loop, Metronome, and Count-In (`1-4`).

### Difficulty & Quality Ratings
- **Unified 1.0–5.0 scale:** Normalizes community difficulty and quality ratings across sources (`Beginner` / `Intermediate` / `Advanced` tiers and aligned labels from `Very Easy` to `Expert`, nulls always sorted last).
- **Algorithmic Difficulty Estimator (`v3`):** Computes estimated difficulty locally for unrated ASCII tabs using active non-empty measure density, p90 peaks, polyphony/chord spread, fret stretches, and technique density. Estimated ratings render with a **dashed border** (`~X.X (Est.)`) so they are always distinguishable from community votes.
- **Versioned upgrades & polite background queue:** Tracks `estimator_version` (never overwrites real community votes). While searching or sorting by difficulty, a polite abortable queue fetches and estimates up to 15 unrated visible ASCII tabs per query (≤ 1 req/sec, cached permanently, max 2 retries) and patches the React Query cache in-place.

### Offline Library, Local Import & Standalone Architecture
- **Standalone On-Device Mode (Android):** Native builds run completely independently with no PC or backend server needed — parsing, ≤ 1 req/sec rate limiting, TTL search caching, metadata indexing, and persistent disk caching (`expo-file-system/legacy` with debounced atomic `.tmp` writes) all happen on the phone.
- **Incremental background sync:** Indexes all ~95 `nesgametabs.com` tabs (1 WP REST call) plus recent `gametabs.net` pages on first launch; subsequent launches only check for newly added tabs (`after=` on WordPress, early-stop on `/recent-tabs`).
- **Offline Favorites:** Persists full tab contents (and attempts to cache remote Guitar Pro binaries up to 10 MB) with accurate `Offline` badges.
- **Local File Import:** Import `.txt`, `.tab`, `.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`, `.musicxml`, `.xml` (MusicXML validated), `.mxl`, `.capx`, or `.tex` (alphaTex) files from device storage (2 MB text / 10 MB binary caps) with optional 1–5 difficulty selector (auto-estimates ASCII when left unset), delete confirmation, and IndexedDB (Web) / FileSystem (native) binary storage.
- **One-Tap Export:** Export any ASCII tab or alphaTab score to **`.gp`** (Guitar Pro 7+), **`.mid`** (multi-track MIDI), or **`.tex`** (alphaTex) via `expo-sharing` on native or Blob download on Web.
- **Cache & Sync Settings:** Header pill triggers manual sync; Settings modal lets native users **Clear Cache & Re-index**.

---

## Scope & Architecture

This is an **npm workspaces monorepo** organized into three packages:

| Package | Stack | Role |
|---|---|---|
| `packages/shared` | Pure TypeScript (zero DOM / Node deps) | Unified schema, ASCII parser & reflow engine, ASCII→alphaTex compiler, difficulty estimator, ratings, fuzzy search, console/series/genre catalogs, playhead interpolation |
| `apps/api` | Hono + `better-sqlite3` + Cheerio | Lightweight backend server for Expo Web preview (and optional API usage): CORS, SQLite WAL cache, background incremental indexer, polite ≤ 1 req/sec rate limiter, source adapters |
| `apps/mobile` | Expo SDK 54 + Expo Router + TanStack Query | Cross-platform UI; runs standalone on Android with pure-TS parsers & persistent disk cache, and uses `apps/api` on Web (due to browser CORS) |

### Explicit Scope Boundaries
- **Public sources only:** Only integrates with open, non-paywalled sources (`gametabs.net`, `nesgametabs.com`) and user-imported local files. Does **not** scrape or bypass Cloudflare, paywalls, or logins (Ultimate Guitar, Songsterr, Patreon-gated sites).
- **Polite traffic:** Rate-limited to at most **1 request/second per host** with descriptive `User-Agent`, timeouts, abort propagation, and persistent caching so tab bodies are fetched lazily on open.
- **Isolated parsing:** All site-specific HTML parsing stays in `apps/api/src/adapters/` (and its pure-TS standalone mirror in `apps/mobile/src/lib/gameTabsHtmlParsers.ts`), never inside React components.

---

## What Isn't Perfect Yet (Known Limitations)

An honest list of rough edges and current trade-offs:

1. **ASCII Audio Is Best-Effort, Not a True Sheet-Music Transcription**
   - Plain `.txt` guitar tabs don't encode exact note durations, ties, triplets, swing, or tempo changes. The compiler infers rhythm from horizontal character spacing and bar lengths — which works remarkably well on clean, evenly spaced tabs, but **unevenly formatted, sparse, or heavily annotated ASCII tabs can still sound slightly rushed, robotic, or off-beat**.
   - Single-instrument MIDI synthesis (`sonivox.sf3` GM SoundFont) is great for learning melodies and checking fret positions, not for replacing real recordings or multi-track Guitar Pro scores.
   - Complex stacked text notations (mixed chords, lyrics colliding with tab lines, unusual repeat/DS al coda directives) are only partially interpreted.

2. **Estimated Difficulty Scores Are Heuristics**
   - Many older `gametabs.net` tabs have zero community votes, so VGTab estimates difficulty from physical/density heuristics (`v3`). While calibrated against real ratings, heuristics can't fully capture **musicality, tempo feel, barre-chord endurance, or tricky picking patterns** that aren't explicitly written in ASCII.
   - The background rating queue caps at **15 tabs per query** (at ≤ 1 req/sec) to stay polite to upstream servers, so huge result lists won't all be rated instantly on the first scroll.

3. **Upstream HTML Fragility & Rate Limits**
   - `gametabs.net` doesn't provide a complete public tab-body API, so parsing relies on its current HTML structure. If the site redesigns its markup or tightens rate limiting, parsers in `gametabs.ts` / `gameTabsHtmlParsers.ts` will need updates.
   - First-time indexing takes a brief trickle in the background (~12–20 seconds depending on network and page count) because requests are intentionally capped at 1 req/sec.

4. **Android Release Signing & Distribution**
   - The distributed `v0.1.2` APK is **`arm64-v8a` only** (covers modern Android phones/tablets, not 32-bit `armeabi-v7a` or x86 emulators) and is **debug-signed** rather than signed with a production Play Store keystore. Expect Android's standard "unknown app / sideload" prompt on install, and note that updating later with a different keystore requires uninstalling first.

5. **iOS Native Asset Paths Not Configured Yet**
   - The shared React Native codebase targets Android and Expo Web today. Native `alphaTab` WebView asset URLs in `apps/mobile/src/lib/alphatabHtml.ts` currently reference Android's `file:///android_asset/alphatab/`; running offline audio on a native iOS build requires copying those assets into the Xcode bundle and resolving their path via `Platform.OS === 'ios'`.

6. **Minor UX & Platform Rough Edges**
   - **Guitar Pro downloads from remote listings:** Some `gametabs.net` tabs point to external/downloadable GP files whose hosts may block direct mobile downloads or require manual import into the **Import** tab.
   - **Web bottom tab labels:** Expo Web currently uses compact icon-only tab heights to avoid clipping at narrow viewport sizes.
   - **No cloud sync / accounts:** Favorites, imports, and cached ratings live strictly on the local device (no cross-device sync or backup/export yet).
   - **No automated UI/E2E test suite yet:** Core parsers, playback compiler, chord dictionary, Speed Trainer state machine, API routes, rate limiter, rating queue, exporters, and interpolation helpers are covered by 87 Vitest unit/integration tests, while visual/mobile UI flows are verified manually.
   - **API test fixture & catalog polish:** `nesgametabs.com` catalog entries don't expose difficulty ratings at listing time (they are estimated once opened or queued).

---

## Getting Started

### Option 1: Install on Android
Download `VGTab-v0.1.2-arm64.apk` from the [Releases](https://github.com/guunnther/vgtab/releases/tag/v0.1.2) page and install it on any modern 64-bit (`arm64-v8a`) Android device.

### Option 2: Run Locally (Web Preview + API)
Requires **Node.js 22+**.

```bash
npm install

# Terminal 1 — Start the Hono + SQLite API (http://localhost:8787)
npm run dev:api

# Terminal 2 — Start Expo Web preview (http://localhost:8081)
npm run dev:web
```

Other useful scripts:
```bash
npm run dev:mobile     # Start Expo dev server (iOS / Android)
npm run typecheck      # tsc --noEmit across @vgtab/shared, @vgtab/api, @vgtab/mobile
npm test               # Run all Vitest suites (19 files, 87 tests)
npm run test:watch     # Watch mode for Vitest
```

### Building the Standalone Android APK
Requires JDK 17, Android SDK 36, and NDK 27.1 (`ANDROID_HOME` & `JAVA_HOME` configured):

```bash
cd apps/mobile
npx expo prebuild --platform android
cd android
./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a
# Output: apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

---

## Project Documentation
- **[`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md)** — Detailed architecture map, API endpoints, SQLite schema, implemented feature table, known quirks, verification status, and full changelog.
- **[`AGENTS.md`](./AGENTS.md)** — Guidelines and conventions for contributors and AI coding assistants.

---

## Credits & Third-Party Assets
- Tab rendering, export, and audio synthesis powered by [**alphaTab**](https://alphatab.net/) (`@coderline/alphatab`, currently resolved & bundled at **`v1.9.0`**).
- Musical notation font: **Bravura** (SIL Open Font License — see `apps/mobile/public/alphatab/font/Bravura-OFL.txt`).
- Bundled GM SoundFont: **`sonivox.sf3`** (bundled with alphaTab).
- All video game tabs remain the property of their respective transcribers and source sites (`gametabs.net`, `nesgametabs.com`); VGTab always links back to the original source.
