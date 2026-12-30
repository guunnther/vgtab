# 🎸 VGTab

**Video game guitar tabs, actually readable on your phone.**

VGTab is a cross-platform mobile and web app that brings video game guitar tabs from classic VGM tab archives into one fast, offline-capable library and practice studio. No more pinching, zooming, or fighting scrambled ASCII lines on a small screen—just pick a game, grab your guitar, and play.

> **Current Version:** **`v0.3.1`** (`versionCode 9`, standalone `arm64-v8a` Android build, **70 MB**, no PC server required, bundled HD guitar/bass audio, **0 bytes of bundled AI model weights**).

---

## ✨ What VGTab Offers

### 📱 Built for Phones, Tablets & Foldables

* **Smart ASCII Reflow:** Automatically wraps labeled and unlabeled **4–8 string** text tabs (guitar, bass, mandolin, ukulele) to fit your exact screen width without breaking chords, multi-digit frets, or vertical alignment.
* **Foldable-Friendly & Two-Pane Studio Layout:** Preserves your place and active playback when folding or unfolding devices like the Galaxy Z Fold. On wide screens (`≥ 600px` / `≥ 920px`), a docked right-hand **Studio Panel** hosts *Practice*, *Fretboard*, and *Notes & OST* tabs—plus a Master-Detail Browse preview pane on tablets/desktops.
* **Comfortable Practice View:** Warm retro amber/espresso dark theme by default (plus a daytime light mode), adjustable font sizes (`A−` / `A+`), and a **Keep Screen Awake** toggle.

### 🔊 Offline Audio Playback & Practice Engine (ASCII + Guitar Pro)

Powered by **`alphaTab` (`v1.9.0`)**, bundled offline **`sonivox.sf3`** (`955 KB`) layered with **`vgtab-guitars-hd.sf3`** (`7.6 MB`, FreePats guitar/bass banks encoded with Polyphone 2.7.4), and a zero-dependency **Web Audio DSP Tone Rack**—zero internet or backend server required:

* **Play Any Tab Out Loud:** Listen to **Guitar Pro / score** files (`.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`, `.musicxml`, `.xml`, `.mxl`, `.capx`, `.tex`) *and* plain-text **ASCII** tabs completely offline.
* **Synced Visual Playhead:** Follow along with a 60fps sliding progress bar, event-anchored vertical ASCII playhead, measure progress strip, scrubbable timeline, **Tap-to-Seek**, and automatic page scrolling.
* **8 Voices, Amp/Cab DSP & Humanization:** Parses ASCII techniques (`h`/`p`, slides, bends & releases `7b9r7`, natural & pinch harmonics, palm muting, let ring, tapping, vibrato, ghost notes). Switch between **8 voices** (*Steel, Nylon, Clean, Jazz, Overdrive, Lead, Bass, Pick Bass*), each paired with a matched **Studio DSP** tone profile (*Room, Clean Amp, Overdrive, Lead, Bass Amp, Dry*) using bundled cabinet/room IRs (`acoustic-room.wav`, `cab-2x12.wav`, `cab-bass-4x10.wav`) and a persisted **Studio DSP: On / Dry** toggle. Multi-track and percussion Guitar Pro scores auto-default to *Room* so drums stay clean. Optional MIDI humanization (on by default) adds chord strum spread, beat-level dynamics, and cross-string arpeggio sustain. Includes `Half` / `1×` / `2×` feel, **40–240 BPM** slider, **Loop**, **Metronome**, **1–4 Count-In**, and hands-free **Auto-Scroll**.
* **A–B Section Looping & Speed Trainer:** Tap measures in ASCII tabs (or step Bar A/B in Guitar Pro) to loop sections and automatically step tempo up toward a target %.
* **Guitar Pro Multi-Track Mixer & Backing-Track Mode:** Mute, solo, and mix individual tracks (`0–200%`), toggle **Backing** mode to mute the displayed instrument, or switch which track renders on screen.
* **Live Fretboard, Chord Diagrams & Left-Handed Mode:** Expandable 12-fret sliding **Live Fretboard**, a 120-voicing **Chord Diagram Strip** extracted from tab headers, and a persisted **Left-Handed (LH)** mirror toggle.
* **OST & YouTube Reference Audio Sync:** Attach local MP3/M4A/WAV/OGG/FLAC/AAC files (`0.5–1.25×` speed) or YouTube / YT Music links with timestamped section bookmarks and automatic mutual-exclusion pause against `AlphaSynth`.

### 🎙️ On-Device Offline AI Audio-to-Tab (Optional, 0 Bytes Bundled)

Launch from **Import → Transcribe Audio / Video to Tab (Offline AI)** to convert `.mp3`, `.m4a`, `.wav`, `.aac`, `.ogg`, `.mp4`, or recorded mic riffs straight into editable ASCII `.txt` or multi-track interactive `.tex` / `.gp` scores using **`DamRsn/muscriptor.cpp`** (C++/ggml, Vulkan GPU + CPU):

* **Zero Bundled Weights:** Fresh installs ship **0 bytes** of AI model weights. Download only what you want in **Settings → Offline AI Transcription (Optional)** (or from the first-time setup card inside the Transcribe modal) and delete anytime to reclaim 100% of disk space.
* **Two MuScriptor Tiers** (pinned `DamRsn/muscriptor-gguf`, SHA-256 verified, CC BY-NC 4.0):
  * **`MuScriptor Medium`** (*Recommended*): **590 MiB** download, `~1.12 GB` peak RAM — best accuracy for modern phones (2023+ / 8+ GB RAM).
  * **`MuScriptor Small`** (*Older phones — 2022 & earlier*): **200 MiB** download, `~430 MB` peak RAM — lighter option for lower-RAM devices (automatic non-blocking hint if free RAM `< 1.5 GB`).
* **Guitar Focus or Full Multi-Track Band:** Isolate guitar/bass conditioning or transcribe Guitar + Bass + Keys + Drums into a single score ready for VGTab's Multi-Track Mixer & `.gp` / `.mid` export.
* **Optional Add-On Models:**
  * **Guitar Bend & Vibrato Enricher (`nmp.onnx`, 230 KB, Apache-2.0):** Auto-fetched alongside your first MuScriptor download (separately deletable). Runs strictly on CPU FP32 to add `{b (0 N)}`, `{b (0 N 0)}`, and `{v}` contour tags *without* altering MuScriptor's note pitches or timings.
  * **Beat This! Small (`14.3 MiB`, MIT):** Optional manual download for neural rubato and odd/mixed-meter beat & downbeat tracking (`3/4`, `4/4`, `5/4`, `6/8`, `7/8`), with automatic fallback to VGTab's built-in onset autocorrelation tracker.
  * **Fretting-Transformer (optional local ONNX import):** Side-load exported `open-fret-tab` ONNX weights via `scripts/export-open-fret-onnx.py`. Always wrapped in a deterministic playability guardrail backed by VGTab's zero-download **Viterbi** solver.
* **Resumable & Instant Review:** Long transcriptions save checkpoints every 5 seconds so interrupted runs can resume instead of restarting from `0%`. On the review screen, tweak **Tuning**, **Capo**, **BPM**, **Meter**, **Track Filter**, **Bends & Vibrato**, **Beat Grid**, **Fingering Engine**, and **Output Format** live with `HiddenSynthBridge` preview—without re-running MuScriptor.

### 🕹️ Discover & Search Classic VGM

* **Multi-Source Library:** Aggregates public tabs from [GameTabs.net](https://gametabs.net), [NESGameTabs.com](https://www.nesgametabs.com), [VideoGameJam.com](https://videogamejam.com), and [GProTab.net](https://gprotab.net), plus **5 built-in offline demo tabs** (4 ASCII + 1 synthetic `.gp5`).
* **Browse Your Way:** Explore by **26 Consoles/Systems**, **22 Game Series**, **18 Composers**, or **8 Genres**—backed by full-catalog counts and an optional **Group Versions** switch to collapse duplicate arrangements of the same song.
* **Typo-Tolerant Search:** Search by song, game, or console nickname—forgiving of missing apostrophes, accents, and typos (e.g., *"majoras mask"*, *"pokemon ruby"*, or *"baiten katos"*).
* **Difficulty & Quality Ratings:** Filter and sort by Beginner, Intermediate, or Advanced (`1.0–5.0` scale, nulls last). Unrated ASCII tabs are automatically estimated locally (`v3` heuristic) and marked with a dashed `~X.X (Est.)` pill—never overwriting real community votes.

### 💾 Offline Library, Personal Edits & Export

* **Standalone on Mobile:** Android (and iOS-ready architecture) caches the catalog index and opened tabs directly on your device—no PC server required. (Expo Web uses the local `apps/api` server due to browser CORS.)
* **Library, Setlists & Practice Log:** Organize Favorites, custom **Setlists** (create, rename, reorder), **Mastery** status chips, and a **Recently Practiced** strip that tracks sessions automatically.
* **Personal Tab Edits & Notes:** Edit local copies of ASCII tabs with live reflow preview (plus one-tap revert to original) and save per-song notes & playback settings.
* **Broader Imports & One-Tap Export:** Import `.txt`, `.tab`, `.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`, `.musicxml`, `.xml`, `.mxl`, `.capx`, and `.tex` files, and export any tab to **Guitar Pro (`.gp`)**, **multi-track MIDI (`.mid`)**, or **alphaTex (`.tex`)**.

---

## 📸 Screenshots

> *Add screenshots of Browse, Discovery, the ASCII Tab Reader, Guitar Pro Studio, and Audio-to-Tab here.*

| Browse & Discovery | ASCII Reader + Audio | Guitar Pro Studio |
| :---: | :---: | :---: |
| *(coming soon)* | *(coming soon)* | *(coming soon)* |

---

## 🚀 Getting Started (Developers)

### Prerequisites

* **Node.js 22 LTS** & **npm**
* For Android native builds: **JDK 17**, **Android SDK 36**, **NDK 27+**, and **CMake 3.31.6+** (`minSdkVersion 28` for Vulkan 1.1)

### 1. Install Dependencies

```bash
git clone https://github.com/guunnther/vgtab.git
cd vgtab
npm install
```

### 2. Run Locally

* **Web Preview** (uses the local API server for live fetching & CORS-safe GP proxying):

  ```bash
  # Terminal 1 — Start the local API (http://localhost:8787)
  npm run dev:api

  # Terminal 2 — Start the Expo Web app (http://localhost:8081)
  npm run dev:web
  ```

* **Mobile Dev Server:**

  ```bash
  npm run dev:mobile
  ```

  *Note: Native Android builds run strictly in **Standalone On-Device Mode** (no PC server required). Local native modules (`vgtab-muscriptor`) require a dev or release build rather than Expo Go.*

### 3. Tests & Typecheck

```bash
npm run typecheck   # tsc --noEmit across @vgtab/shared, @vgtab/api, @vgtab/mobile
npm test            # Vitest suites (35 files, 159 tests)
```

### 4. Build Standalone Android Release APK

```bash
cd apps/mobile
npx expo prebuild --platform android
cd android
# Ensure $ANDROID_HOME/cmake/3.31.6/bin is on PATH so vulkan-shaders-gen finds ninja
./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a
# Output: apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

---

## 🛠️ Tech Stack

VGTab is a TypeScript monorepo (`npm` workspaces):

* **Mobile & Web (`apps/mobile`):** Expo SDK 54 (React Native), Expo Router, TanStack Query, `alphaTab` (`v1.9.0`), `expo-audio`, `expo-sharing`, local native Expo module `vgtab-muscriptor` (`DamRsn/muscriptor.cpp` / `ggml-vulkan` + `ggml-cpu`, plain CPU `onnxruntime-android:1.32.0`)
* **API & Cache (`apps/api`):** Hono, SQLite (`better-sqlite3`), Cheerio
* **Shared Core (`packages/shared`):** Pure TypeScript (zero DOM/Node deps) for ASCII parsing/reflow, audio compilation, chords, song grouping, difficulty estimation, fuzzy search, and MuScriptor symbolic transcription (`muscriptorAdapter`, `bendEnricher`, `beatTracker`, `tabFingering`, `alphaTexEmitter`)

For the full architecture map, file locations, SQLite schema, model checksums, and changelog, see [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) (and [`AGENTS.md`](./AGENTS.md) for contributor guidelines).

---

## 🤝 Source Etiquette

VGTab is built to be a respectful citizen of the VGM tab community:

* Requests to external tab archives are strictly rate-limited (`≤ 1 req/sec` per host) and cached locally.
* Every tab credits its original transcriber and links back to the source page.
* `robots.txt` exclusions (such as `gprotab.net/uploads`) are strictly enforced in both the mobile parsers and the web proxy.
* Paywalled or anti-bot-protected sites are never scraped; users can import their own local files instead.

---

## ⚠️ Honest Known Limitations

* **Android-first native builds:** The `v0.3.1` release APK is `arm64-v8a` only, `minSdkVersion 28`, and debug-signed for sideloading. iOS native bindings (`alphaTab` asset paths + `vgtab-muscriptor` Metal/`onnxruntime-c` linking) are structurally complete but require macOS/Xcode compilation.
* **Web offline AI:** Expo Web avoids downloading the 412 MB FP32 browser build of MuScriptor; offline audio-to-tab runs natively on Android/iOS.
* **AI transcription & ASCII audio are drafts, not perfection:** MuScriptor and ASCII spacing-based timing work cleanly on clear arrangements, while heavily distorted guitars, dense mixes, or unevenly spaced ASCII tabs may still benefit from live review tweaking or manual edits.
* **No cloud sync / accounts:** Favorites, edits, setlists, practice logs, and cached ratings stay strictly on the local device.
* **Optional upstream model caveats:** `Fretting-Transformer` (`mylonasc/open-fret-tab`) ships `.safetensors` only with upstream dataset-rights caveats, so VGTab keeps it as a user-side import (`scripts/export-open-fret-onnx.py`) rather than redistributing weights.

---

## 📜 Credits & Third-Party Licenses

* **Tab rendering, export & playback:** [alphaTab](https://alphatab.net/) (`@coderline/alphatab`, `v1.9.0`), **Bravura** font (SIL OFL), **`sonivox.sf3`** GM SoundFont, and bundled **`vgtab-guitars-hd.sf3`** (FreePats Spanish Classical, FSBS Clean/Jazz/Direct, FingerBassYR, PickedBassYR — CC0 1.0; FSS Steel-String Acoustic Guitar — GPLv3+ with FreePats special exception; full attribution in `apps/mobile/public/alphatab/soundfont/SOUNDFONT_LICENSES.txt`) plus original CC0 IR WAVs (`scripts/generate-ir-wavs.py`).
* **Offline AI Transcription (optional on-demand downloads, 0 bytes bundled):**
  * **MuScriptor** by **Mirelo** and **Kyutai** (GGUF conversion by [`DamRsn/muscriptor.cpp`](https://github.com/DamRsn/muscriptor.cpp) / [`DamRsn/muscriptor-gguf`](https://huggingface.co/DamRsn/muscriptor-gguf)) — weights licensed under **CC BY-NC 4.0** (non-commercial use only; verbatim notice & upstream conditions shown inside **Settings → Offline AI Transcription (Optional)**).
  * **Basic Pitch** (`nmp.onnx`) by **Spotify AB** — **Apache-2.0** (used optionally, contour-only on CPU FP32).
  * **Beat This! Small** (`nilsbc/beat-this-onnx`) — **MIT**.
* All video game tabs remain the property of their respective transcribers and source sites (`gametabs.net`, `nesgametabs.com`, `videogamejam.com`, `gprotab.net`); VGTab always links back to the original source.
