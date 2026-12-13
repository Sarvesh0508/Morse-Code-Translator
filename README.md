# MorseFlix — Morse Code Translator & Audio Studio

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000?logo=vercel)](https://morse-code-translator-khaki.vercel.app/)
[![Built with](https://img.shields.io/badge/Built%20with-HTML%20%7C%20CSS%20%7C%20JavaScript-E34F26)](https://developer.mozilla.org/en-US/docs/Web)
[![Audio](https://img.shields.io/badge/Audio-Web%20Audio%20API-blue)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)

**MorseFlix** is a client-side Morse code translator and audio studio. It converts text and International Morse code as you type, lets you listen with adjustable audio controls, and exports a WAV file directly from the browser.

> **Live project:** [morse-code-translator-khaki.vercel.app](https://morse-code-translator-khaki.vercel.app/)

## Features

### Translation
- Live conversion between English text and Morse code.
- Automatic input-mode detection.
- Character mapping for A–Z, digits 0–9 and supported punctuation.
- Unknown characters are skipped during text-to-Morse conversion; unknown Morse groups decode as `?`.
- Searchable and filterable Morse reference grid.

### Audio studio
- Real-time playback using the Web Audio API.
- Adjustable speed from 10 to 45 words per minute (WPM).
- Adjustable pitch from 300 to 1000 Hz.
- Adjustable playback volume.
- Synchronized visual signal indicator and stop control.
- WAV export rendered locally with `OfflineAudioContext`.

### Personal workspace
- Save up to 10 recent translations in browser LocalStorage.
- Reload saved entries into the translator.
- Copy or delete individual saved entries.
- Dark/light theme preference saved locally.

## Technology

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Responsive layout, themes and controls |
| Vanilla JavaScript | Translation, history and application logic |
| Web Audio API | Oscillator-based Morse playback |
| OfflineAudioContext | WAV rendering |
| LocalStorage | Local translation history and theme preference |
| GSAP 3.12.5 | Interface animations |
| Font Awesome 6.4.0 | Interface icons |
| Google Fonts | Bebas Neue and Outfit |
| Vercel | Static hosting and Git-based deployment |

## Run locally

No package manager, API key, backend or database is required.

```bash
git clone https://github.com/Sarvesh0508/Morse-Code-Translator.git
cd Morse-Code-Translator
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000), or open `index.html` in a modern browser.

## How audio timing works

The playback engine derives timing from the selected WPM:

- Dot duration = `1.2 / WPM` seconds.
- Dash duration = three dot durations.
- Intra-character gap = one dot duration.
- Inter-character gap = three dot durations.
- Inter-word gap = seven dot durations.

The audio engine schedules oscillator and gain nodes on the Web Audio timeline. Short gain ramps reduce clicks at tone boundaries. WAV export uses an `OfflineAudioContext` to render a mono, 16-bit PCM WAV file without recording microphone input.

## Privacy and security

- No API keys, server credentials or backend endpoints are required.
- Translation runs locally in the browser.
- Saved translations and theme preference remain in LocalStorage on that device and browser profile.
- Clearing the site's browser storage removes saved history and preferences.
- Saved history is rendered as text nodes, not interpreted as HTML.

Do not store passwords or sensitive information in browser history. Anyone with access to the same browser profile may be able to view saved entries.

## Development and tests

Node.js 22 or newer is recommended for the zero-dependency quality checks. No runtime package installation is required.

```bash
npm test
```

GitHub Actions runs the same test command on pushes to the default branch and the upgrade branch, and on pull requests targeting the default branch. The automated suite is a regression check; it does not replace browser testing.

## Vercel deployment

This is a static HTML application. Recommended settings:

- **Framework Preset:** Other
- **Root Directory:** repository root (`./`)
- **Build Command:** none
- **Output Directory:** default static output
- **Install Command:** none

Connect the GitHub repository and deploy the `main` branch. Use preview deployments to validate changes before production.

## Manual verification checklist

- [ ] Enter ordinary text and verify Morse output updates as you type.
- [ ] Enter Morse groups and verify decoded text appears.
- [ ] Test letters, numbers, punctuation, spaces and newlines.
- [ ] Change WPM, pitch and volume and verify playback.
- [ ] Play, stop and replay a message.
- [ ] Export a WAV file and open it in an audio player.
- [ ] Save a translation, reload and confirm it persists.
- [ ] Copy, reload and delete saved entries.
- [ ] Switch themes and reload the page.
- [ ] Test on a narrow/mobile viewport.
- [ ] Confirm the browser console has no uncaught errors.

## Known limitations

- Automatic detection treats input made only of dots, dashes, slashes and whitespace as Morse code; some plain-text strings made only from those characters are ambiguous.
- Translation and history are local to one browser profile; there is no cloud sync or user account.
- External CDN assets require an internet connection.
- The automated suite covers selected regression checks. The checklist above covers additional browser behaviour that still requires manual verification.

## Planned improvements

- Improve keyboard navigation and screen-reader announcements.
- Add a dedicated settings panel for playback and history controls.
- Capture genuine application screenshots and a short demo walkthrough.

## Contributing

This is a personal portfolio project. Keep proposed changes focused, explain the user-facing reason, and avoid adding dependencies without a clear need. Before opening a pull request, run `npm test`, check the browser console, and test the affected feature at desktop and mobile widths. Update the manual checklist when behaviour changes.

## Reporting a problem

Include your browser and device, clear reproduction steps, expected behaviour and actual behaviour. Do not include credentials, private data or personal information in an issue.

## License

No open-source license is currently included. Until one is added, the source remains subject to the repository owner's rights; do not assume unrestricted reuse.
