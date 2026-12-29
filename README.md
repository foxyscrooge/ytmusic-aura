# YT Music Aura v0.16

[![Install from Chrome Web Store](https://img.shields.io/badge/Install%20from-Chrome%20Web%20Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/yt-music-aura/edghackoepfgobkfjfgelkcfbmgclmbo)

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/edghackoepfgobkfjfgelkcfbmgclmbo?logo=googlechrome&logoColor=white&label=Chrome%20Web%20Store&color=4285F4)](https://chromewebstore.google.com/detail/yt-music-aura/edghackoepfgobkfjfgelkcfbmgclmbo)
[![Chrome Web Store Users](https://img.shields.io/chrome-web-store/users/edghackoepfgobkfjfgelkcfbmgclmbo?label=Users&color=34A853)](https://chromewebstore.google.com/detail/yt-music-aura/edghackoepfgobkfjfgelkcfbmgclmbo)
[![Chrome Web Store Rating](https://img.shields.io/chrome-web-store/rating/edghackoepfgobkfjfgelkcfbmgclmbo?label=Rating&color=FBBC05)](https://chromewebstore.google.com/detail/yt-music-aura/edghackoepfgobkfjfgelkcfbmgclmbo)

> **[Русская версия (README.ru.md)](README.ru.md)**

A zero-dependency Chromium extension (Manifest V3) that transforms **YouTube Music** (`music.youtube.com`, designed with the PWA in mind) into a unified **Liquid Glass** music player with synced karaoke lyrics, Document Picture-in-Picture, audio-reactive lighting, and built-in playback utilities.

## Preview

![Full-Tab Player & Synced Karaoke Lyrics](docs/screenshots/player-lyrics.jpg)

| Discover: Similar, Albums & Radio | In-Player Home Feed |
| :---: | :---: |
| ![Discover Bar](docs/screenshots/player-discover.jpg) | ![In-Player Home Feed](docs/screenshots/player-home.jpg) |

| Live Track Search | 3-Mode Romanization & Inline Translation |
| :---: | :---: |
| ![Live Track Search](docs/screenshots/player-search.jpg) | ![Romanization & Translation](docs/screenshots/lyrics-romanize.jpg) |

| Up Next Queue | Session History |
| :---: | :---: |
| ![Up Next Queue](docs/screenshots/queue-up-next.jpg) | ![Session History](docs/screenshots/queue-history.jpg) |

| Manual Lyrics Search (Mashups, Remixes & Covers) | Player-First Start Screen |
| :---: | :---: |
| ![Manual Lyrics Search](docs/screenshots/lyrics-manual-search.jpg) | ![Player-First Start Screen](docs/screenshots/player-empty.jpg) |

### Adaptive Floating Mini-Player (Document PiP)

| Compact + Live Karaoke Line | Expanded Synced Lyrics | Large Cover View |
| :---: | :---: | :---: |
| ![PiP Compact](docs/screenshots/pip-compact.jpg) | ![PiP Lyrics](docs/screenshots/pip-lyrics.jpg) | ![PiP Cover](docs/screenshots/pip-cover.jpg) |

## Features

### Visuals & Glass Interface
- **Unified Liquid Glass theme**: Frosted glass panels with specular rims, inner depth, cursor-reactive highlights, and spring micro-animations across the main YouTube Music UI, full-tab player, Document PiP window, and extension popup.
- **Fine-grained glass controls**: Live sliders for **Glass opacity**, **Specular glow**, and **Background blur** with instant preview.
- **Live audio-reactive background**: Smooth crossfading blurred cover art, 3 drifting palette-matched aurora orbs, anti-banding film grain, and subtle bass-driven breathing via non-invasive `captureStream()` analysis (never mutes audio, with a graceful fallback for DRM streams).
- **Vinyl record mode**: Optional spinning vinyl disc peeking out behind the album cover.
- **GPU optimizations & GPU Eco Mode (`ecoMode`)**:
  - Always-on optimizations: disables duplicate background layers in full-tab mode, replaces heavy `filter: blur(56px)` with soft radial gradients, removes `mix-blend-mode` on grain, avoids redundant `will-change` GPU layers on lyric lines, and caches highlight geometry on `pointerenter`.
  - Toggleable **GPU Eco Mode** in both popup and in-page settings: reduces blur and `backdrop-filter`, pauses background animations and the audio visualizer, and turns off inactive-line blur and specular highlights.

### Player-First Experience & Built-in Discovery
- **Player-First mode (`playerFirstMode`)**: Uses the full-tab player as your main screen (hiding the default YouTube Music home clutter) while keeping navigation accessible right from the player.
- **In-player Discover, Search & Home Feed drawers**: Hover-accessible glass panels for **Related tracks**, **Library albums**, **Live search**, and your **YouTube Music Home feed** (with mood/genre chips and continuation loading) directly inside the player.
- **Edge queues**: Hover the left edge for previous tracks / session history, and the right edge for upcoming tracks in the queue.
- **Zen mode**: Automatically hides top bars and secondary controls during inactivity, leaving only the track title and progress bar.
- **Clean bottom bar**: Replaces the legacy 4-tab bar with compact **Queue** and **Lyrics** triggers.

### Synced Lyrics, Karaoke & Translation
- **Multi-source time-synced lyrics**: Queries **LRCLIB**, **LastWave**, **Karalyr**, **NetEase**, and **Lyrics.ovh** with smart caching (transient network errors are never cached as "no lyrics"), click-to-seek on any line, manual timing offset (`±0.5s`), force-refresh button, and fallback to native YouTube Music lyrics.
- **Manual lyrics search for mashups, remixes & unofficial uploads**: Search lyrics databases manually by custom title/artist query, pick synced or plain lyrics, permanently bind them to that specific track (saved locally and included in backup), fine-tune timing offset (`±0.5s`), or reset anytime.
- **Karaoke word fill**: Supports enhanced word-timed LRC as well as smooth interpolated word fill on the active line.
- **Inline translation & romanization**: Displays translations (EN/RU depending on selected UI language) and romanization for Japanese, Korean, and Chinese below each line, with adaptive batch splitting and caching (toggle in lyrics header or press `T`).

### Playback Tools & Mini-Player
- **Track Moments menu (3 tabs)**:
  - **Seek**: Precision scrubber, quick percentage jumps (`0%–90%`), `-30s / +30s` step buttons, exact `mm:ss` jump, and playback speed (`0.5×–2×`).
  - **Bookmarks & A–B loop**: Loop any A–B segment with highlights across all progress bars, plus saved timestamp bookmarks (yellow markers also appear on the native YouTube Music scrubber).
  - **Sleep timer**: `15 / 30 / 45 / 60 min` presets, **End of track** (smooth fade-out and pause before the next track starts), custom duration, and clean restoration of manual volume.
- **Long-mix position memory (15+ min)**: Remembers where you left off in long mixes/sets and auto-resumes with a toast offering a **Start over** button.
- **Adaptive Document Picture-in-Picture**: Always-on-top mini-player that adapts smoothly to any window aspect ratio, with karaoke word fill and bass-reactive background.
- **Unified settings, i18n & backup**: Built-in **English** and **Russian** UI; popup and in-page settings share a single schema with JSON export/import (settings, bookmarks, mix positions, lyrics offsets) and two-click reset to defaults.

## Installation (Chrome / Edge / Brave)

1. Open **[YT Music Aura in the Chrome Web Store](https://chromewebstore.google.com/detail/yt-music-aura/edghackoepfgobkfjfgelkcfbmgclmbo)** and click **Add to Chrome** (works in Chrome, Edge, Brave, and other Chromium-based browsers with automatic updates).
2. Open or reload **YouTube Music** (`https://music.youtube.com`) with `Ctrl + R`.

> **Tip:** For a standalone desktop-app feel, install YouTube Music as a **PWA** from your browser's address bar (**Install YouTube Music**). The extension works automatically inside the app window.

## How to Use

### Side Menus (Left & Right Edges)

In the full-tab player, **hover near a screen edge** (or click the small translucent tab on the border) to slide open a glass overlay without leaving the player:

| Edge Position | Menu | What It Does |
| --- | --- | --- |
| **Top-left** (`<`) | **Discover: Similar, Albums & Radio** | Browse tracks similar to the current song, open **Albums** from your library (plays in album context so shuffle works properly), or start **Radio**. Hover any card to like/dislike or click **Play next**. |
| **Middle-left** (`🔍`) | **Track Search** (`/` or `Ctrl + K`) | Live search across YouTube Music tracks and artists directly over the player. |
| **Bottom-left** (`<`) | **Previous Tracks / Session History** | Recently played tracks from the queue and current session — click any track to return to it. |
| **Top-right** (`>`) | **Home Feed** | Your YouTube Music Home page (*Listen again*, mixes, recommendations) with mood/genre chips and *Show more picks*. |
| **Bottom-right** (`>`) | **Up Next Queue** | Upcoming tracks in the current playback queue — click any track to play it immediately. |

### Top Bar Controls

- **Top-left badges**: `YT Music Aura` label plus clickable status pills whenever an **A–B loop** or **Sleep timer** is active.
- **Top-right buttons** (left to right):
  - **Lyrics** (`L`) — show or hide synced lyrics.
  - **Clear track** (`⏏`) — returns to the *Empty player* start screen with quick **Search tracks**, **My albums**, and **Home** buttons.
  - **Floating mini-player (PiP)** — opens the always-on-top Document Picture-in-Picture window. Resizing it automatically switches between compact view with a live karaoke line, expanded synced lyrics, and large cover art (includes Like, Lyrics toggle, and Return-to-YT-Music buttons).
  - **Monitor fullscreen** (`F`) — toggles browser fullscreen mode.
  - **Aura Settings** (`✦`) — opens live glass/opacity/blur sliders, GPU Eco mode, language switcher, and JSON backup/restore.
  - **Close** (`×` or `Esc`) — returns to the standard YouTube Music interface.

### Lyrics Bar & Manual Search

- Click any **lyric line** to seek right to that moment; click the **album cover** to Play/Pause.
- Use **`-0.5s` / `0.0s` / `+0.5s`** to fine-tune timing sync (click the middle value to reset to `0.0s`).
- **Translate** (`T`) — toggles inline translation & romanization below each line.
- **🔍 Manual Search** — search lyrics databases by custom artist/title query to bind synced or plain lyrics to **mashups, remixes, covers**, or unofficial uploads (with a button to reset saved binding).
- **↻ Refresh** — clears the cache and re-fetches lyrics for the current track.

### Bottom Bar & Track Moments

- Includes **Shuffle**, **Repeat**, **`-10s` / `+10s`** quick jumps, **Play/Pause**, **Volume**, and **Moments** (`M` — 3 tabs: *Seek & Speed*, *Bookmarks & A–B loop*, and *Sleep timer*).
- When using the standard YouTube Music view, the bottom bar also provides buttons to reopen the **Full-Tab Player**, **Moments**, **Aura Settings**, **Queue**, and **Lyrics**.

## Keyboard Shortcuts (Full-Tab Player)

| Key | Action |
| --- | --- |
| `Esc` | Close open popover / drawer or exit full-tab player |
| `/` or `Ctrl + K` | Open track search |
| `Space` | Play / Pause |
| `←` / `→` | Seek `-5s` / `+5s` |
| `↑` / `↓` | Volume `+5%` / `-5%` |
| `L` | Toggle synced lyrics |
| `T` | Toggle lyrics translation & romanization |
| `M` | Open / close Track Moments menu |
| `B` | Save a bookmark at the current timestamp |
| `F` | Toggle browser fullscreen |

## Architecture

Vanilla JavaScript (Manifest V3) with zero external build tools or runtime dependencies, split into focused modules:

- `background/service-worker.js` — Multi-source lyrics lookup (**LRCLIB**, **LastWave**, **Karalyr**, **NetEase**, **Lyrics.ovh**) and Google Translate proxy with timeouts and adaptive line-aligned chunking.
- `content/aura-preloader.js` — Early `document_start` preloader preventing unstyled flashes while YouTube Music initializes.
- `content/aura-page-bridge.js` — `MAIN`-world bridge reading player metadata and interfacing with YouTube Music's internal APIs for queues, search, albums, and home feed.
- `content/aura-*.js` — Modular UI & logic (`aura-discover.js`, `aura-pip.js`, `aura-lyrics.js`, `aura-lyrics-ui.js`, `aura-visualizer.js`, `aura-vinyl.js`, `aura-playback-tools.js`, `aura-queues.js`, `aura-popovers.js`, `aura-covers.js`, `aura-side-panel.js`, `aura.js`).
- `shared/` — Shared i18n dictionary (`aura-i18n.js`) and settings schema / backup validation (`aura-settings-schema.js`).
- `styles/` — Liquid Glass stylesheets (`aura-preloader.css`, `aura.css`).
- `popup/` — Extension toolbar popup (`popup.html`, `popup.css`, `popup.js`) synced with the shared settings schema.
- `_locales/` — Localized extension metadata (`en`, `ru`).

## Permissions & Privacy

- **`storage`**: Stores user preferences, UI language, bookmarks, A–B loops, long-mix playback positions, lyrics timing offsets, and manual lyrics bindings locally in browser storage.
- **`https://music.youtube.com/*`**: Injects the Liquid Glass theme, full-tab player, overlays, and `MAIN`-world bridge on YouTube Music.
- **`https://lrclib.net/*`, `https://clashgram.org/*`, `https://karalyr.com/*`, `https://www.karalyr.com/*`, `https://music.163.com/*`, `https://api.lyrics.ovh/*`**: Fetches synced and plain song lyrics (sends only track metadata such as title, artist, album, and duration).
- **`https://translate.googleapis.com/*`, `https://translate.google.com/*`, `https://www.bing.com/*`, `https://cn.bing.com/*`**: Translates and romanizes lyrics on demand when translation or romanization is enabled (sends only lyric text lines).

No telemetry, analytics, tracking, or account credentials are collected or sent to any third-party server.

## Known Limitations

- **YouTube Music internal APIs & DOM**: Features like in-player Discover, Home Feed, Search, and queue metadata rely on YouTube Music's internal Polymer DOM and InnerTube endpoints. Upstream UI or API changes by Google may occasionally break parts of these features until updated.
- **Keyless translation endpoint**: Lyrics translation uses Google Translate's public keyless endpoint (`client=gtx`), which can occasionally rate-limit requests (`HTTP 429`) on shared IPs or heavy usage.
- **Document Picture-in-Picture**: Requires a Chromium-based browser supporting the Document Picture-in-Picture API (Chrome/Edge 116+).

## Disclaimer

**YT Music Aura** is an independent open-source project and is not affiliated with, endorsed by, or associated with **Google LLC** or **Apple Inc.** The visual design is inspired by Liquid Glass aesthetics, with all styles and components implemented independently.

**AI-assisted development:** This project was designed, built, and refined with the assistance of AI coding tools. All features were tested in a real browser environment, though edge cases may still occur — bug reports and pull requests are welcome.

## License

Released under the [MIT License](LICENSE).
