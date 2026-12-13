# MorseFlix — Morse Code Translator & Audio Studio

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000?logo=vercel)](https://morse-code-translator-khaki.vercel.app/)
[![Built with](https://img.shields.io/badge/Built%20with-HTML%20%7C%20CSS%20%7C%20JavaScript-E34F26)](https://developer.mozilla.org/en-US/docs/Web)
[![Audio](https://img.shields.io/badge/Audio-Web%20Audio%20API-blue)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)

**MorseFlix** is a lightweight, zero-runtime-dependency, client-side International Morse code translator and Web Audio synthesizer. It supports bidirectional translation between English text and Morse code, manual mode locking, live audio synthesis with synchronized LED feedback, local history & theme persistence, and deterministic 16-bit PCM WAV export.

> **Live deployment:** [morse-code-translator-khaki.vercel.app](https://morse-code-translator-khaki.vercel.app/)

## Screenshots

| Desktop (`1366×768`) | Mobile (`390×844`) |
|---|---|
| ![MorseFlix Desktop View](docs/desktop-dark.png) | ![MorseFlix Mobile View](docs/mobile-dark.png) |

## Features

### Translation Engine
- Bidirectional conversion between English text (`A–Z`, `0–9`, and 18 International Morse punctuation characters) and Morse code.
- Three translation modes: **Auto**, **Text → Morse**, and **Morse → Text** so users can lock direction when encoding punctuation strings like `.`, `-`, or `/`.
- Consistent handling of multiple spaces, leading/trailing whitespace, and single or blank newlines (`\n` / `\r\n`).
- Explicit validation notices: unsupported text characters are marked with `\uFFFD` and surfaced in a status notice (never silently merged), and unrecognized Morse groups decode as `?` with diagnostic feedback.
- Interactive, searchable, category-filtered 54-item Morse dictionary (`All`, `A-Z`, `0-9`, `Punctuation`) with keyboard-accessible insert cards and an empty-search state.

### Audio Studio & WAV Export
- Real-time sine-wave synthesis via the **Web Audio API** (`AudioContext`, `OscillatorNode`, `GainNode`).
- Adjustable playback speed (`10–45 WPM`), pitch (`300–1000 Hz`), and volume (`0–100%`, including live volume updates during playback).
- Hardware-clock-synchronized visual LED indicator (`requestAnimationFrame` tracking `audioCtx.currentTime`).
- Safe playback lifecycle: prevents overlapping sessions, ramps envelopes cleanly to avoid clicks, handles rapid Play/Stop clicks, and reuses a single `AudioContext`.
- Client-side **16-bit mono PCM WAV export** (`44.1 kHz`) generated directly from the timeline without external encoders or server calls.

### Workspace, Accessibility & Security
- Up to 10 saved translations persisted locally in `localStorage` with deduplication, malformed-payload sanitization, reload, copy, and delete actions.
- Dark and light themes persisted in `localStorage`, meeting WCAG 2.2 AA contrast targets in both modes.
- Full keyboard navigation, visible `:focus-visible` outlines, semantic landmarks (`<header>`, `<main>`, `<section>`, `<h1>`/`<h2>`), proper `<label>` associations, live regions (`aria-live="polite"`), and `prefers-reduced-motion` support.
- Zero `innerHTML` usage on dynamic content, zero runtime third-party JavaScript libraries, and inline SVG icons so the UI renders cleanly offline.

## Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Semantic structure, accessible form controls, inline SVG icons |
| CSS3 | Responsive grid layout, dark/light themes, `:focus-visible` & reduced-motion rules |
| Vanilla JavaScript (ES6+) | Modular core (`morse-core.js`) and UI controller (`app.js`) |
| Web Audio API | Real-time oscillator playback and gain envelope shaping |
| Typed Arrays / `DataView` | Deterministic PCM audio synthesis and RIFF/WAVE WAV encoding |
| `localStorage` | Sanitized client-side history (max 10 entries) and theme preference |
| Google Fonts (`Bebas Neue`, `Outfit`) | Display and UI typography with system font fallbacks |
| Node.js (`node:test`) | Zero-dependency unit and DOM-integration automated test suite |
| GitHub Actions & Vercel | CI quality checks and static production hosting |

## Project Architecture

```text
Morse-Code-Translator/
├── index.html                  # Semantic markup, accessibility landmarks, inline SVG icons
├── styles.css                  # Responsive design, WCAG AA theme tokens, focus & motion rules
├── morse-core.js               # UMD pure module: maps, translation, ITU timing, PCM/WAV, storage sanitizers
├── wav-worker.js               # Dedicated Web Worker for non-blocking PCM synthesis & WAV encoding
├── app.js                      # Browser UI controller: DOM events, Web Audio playback, LED sync, Worker client
├── tests/
│   ├── morse-core.test.js      # Unit tests for mappings, round-trips, timing, WAV headers, sanitization
│   └── app-integration.test.js # Integration tests running app.js & wav-worker.js in a Node DOM harness
├── e2e/
│   ├── morseflix.spec.js       # Real-browser Chromium Playwright suite (translation, audio, Worker WAV, a11y, 7 viewports)
│   └── server.js               # Lightweight static server for Playwright tests
├── playwright.config.js        # Playwright Chromium config (screenshots & traces retained on failure)
├── .github/workflows/quality.yml
├── docs/                       # Verified desktop and mobile screenshots
└── package.json                # Node test/check scripts & Playwright devDependency
```

`morse-core.js` is packaged as a UMD module (`module.exports` in Node.js, `window.MorseCore` in the browser) so the exact translation, timing, WAV synthesis, and storage validation functions run directly under Node's test runner without a build step or bundler.

## Translation Algorithm

1. **Line normalization**: `\r\n` and `\r` are normalized to `\n`, and input is processed line by line.
2. **Text → Morse (`translateTextDetailed`)**:
   - Each line is trimmed and split on horizontal whitespace (`/[ \t]+/`) so consecutive spaces collapse cleanly into a single word separator (` / `).
   - Words are iterated by Unicode code points (`Array.from(word)`) so multi-byte characters (such as emojis) are never split into broken UTF-16 surrogates.
   - Supported characters map via `morseMap`; unsupported characters emit `\uFFFD` and are collected in `unsupported` so the UI warns the user rather than silently producing misleading output.
3. **Morse → Text (`translateMorseDetailed`)**:
   - Empty or whitespace-only lines decode to `""` without emitting spurious `?`.
   - Tokens split by `/\s+/` map `/` to a single space between words (collapsing consecutive or dangling slashes) and look up dot/dash sequences in `revMap`, mapping unrecognized groups to `?` and recording them in `invalidGroups`.
4. **Automatic Detection (`isMorse`)**:
   - Returns `true` only for non-empty strings containing `.`, `-`, `/`, and whitespace with at least one signal character (`.` or `-`).
   - Users can override detection anytime with **Auto**, **Text → Morse**, or **Morse → Text**.

## Morse Timing Formula

All durations follow standard International Morse (PARIS) timing derived from the selected Words Per Minute (`WPM`):

$$\text{dot} = \frac{1.2}{\text{WPM}} \text{ seconds}$$

- **Dash duration**: `3 × dot`
- **Intra-character gap** (between dots/dashes in the same letter): `1 × dot`
- **Inter-character gap** (between letters in the same word): `3 × dot`
- **Inter-word gap** (across `/` or newline boundaries): `7 × dot`

`getMorseTimeline(value, speed)` validates that `WPM` is a finite positive number, skips non-signal tokens and redundant `/` boundaries, and emits exact `{ time, duration, symbol }` intervals.

## Web Audio API Playback

`app.js` manages a single lazily created `AudioContext` reused across plays:

1. Clicking **Play Audio** cancels any active playback session (`playbackSessionId`), ramps down any active gain cleanly, and awaits `audioCtx.resume()` if suspended.
2. Each timeline event schedules an `OscillatorNode` (`sine` wave at the selected frequency) routed through a per-tone `GainNode` into a shared `masterGain` node (`volume * 0.25`).
3. Short linear gain ramps (`min(5 ms, 25% of tone duration)`) at tone start and end eliminate speaker clicks across all WPM settings.
4. A `requestAnimationFrame` loop compares `audioCtx.currentTime - startTime` against the timeline so the visual LED stays locked to the audio hardware clock.

## WAV Export

To keep the UI responsive even on long messages, WAV generation runs inside a dedicated Web Worker ([`wav-worker.js`](wav-worker.js)):

1. `app.js` computes the timeline and posts serializable parameters to `wav-worker.js`, displaying progress percentages (`Generating WAV (%)...`) and locking the export button against duplicate clicks.
2. `wav-worker.js` calls `MorseCore.renderMorsePcm` (`44100 Hz`, anti-click linear ramps, 300-second / 50,000-character caps) and `MorseCore.encodeWavPcm16` (standard **44-byte RIFF/WAVE header** + 16-bit mono signed PCM), transferring the resulting `ArrayBuffer` back to the main thread with zero copy overhead.
3. If `Worker` creation is unavailable or fails, `app.js` falls back seamlessly to main-thread synthesis; navigating away terminates any active worker cleanly.
4. `app.js` wraps the bytes in an `audio/wav` `Blob`, triggers download, and revokes the object URL after 1500 ms.

## Local Setup

No build tools, package installation, backend, or API keys are required.

```bash
git clone https://github.com/Sarvesh0508/Morse-Code-Translator.git
cd Morse-Code-Translator
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a modern browser (or use any static file server).

## Testing

Node.js 22+ is recommended:

```bash
npm test         # Run Node unit & integration tests (tests/*.test.js)
npm run check    # Run syntax checks (app.js, morse-core.js, wav-worker.js) + npm test
npm run test:e2e # Run Chromium Playwright real-browser tests (after npm install && npx playwright install chromium)
```

GitHub Actions runs `npm test`, `npm run check`, and `npm run test:e2e` automatically on pushes and pull requests to `main`, uploading screenshots and traces if any browser test fails.

## Deployment (Vercel)

This repository is a static web application ready for Vercel Git integration:

- **Framework Preset:** Other
- **Root Directory:** `./`
- **Build Command:** none
- **Output Directory:** `./` (default static output)
- **Install Command:** none

Merging into `main` automatically triggers a production deployment to `https://morse-code-translator-khaki.vercel.app/`.

## Known Limitations

- In **Auto** mode, strings composed strictly of `.`, `-`, `/`, and whitespace (such as `...` or `---`) are inherently ambiguous between Morse signals and plain-text punctuation; select **Text → Morse** when you intend literal punctuation.
- Translation history and theme preference are stored locally in one browser profile (`localStorage`) with no cloud sync.
- WAV export enforces a 300-second maximum duration to prevent excessive client-side memory allocation.
- Google Fonts (`Bebas Neue` and `Outfit`) require internet access; offline environments gracefully fall back to system fonts while keeping all translation, icons, audio playback, and WAV export functional.
