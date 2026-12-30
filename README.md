# ChronoCore

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-3f6e5c.svg)](./LICENSE)
[![Platform: Android 8.0+](https://img.shields.io/badge/Platform-Android%208.0%2B-364552.svg)](https://github.com/ruting2819/ChronoCore/releases/latest)
[![Global APK: 277 KB](https://img.shields.io/badge/Global%20APK-277%20KB-b45d1f.svg)](https://github.com/ruting2819/ChronoCore/releases/latest)
[![Version: v2.4.0](https://img.shields.io/badge/Version-v2.4.0-5b4936.svg)](./CHANGELOG.md)

**English** | [简体中文](./README.zh-CN.md)

> **An offline-first personal time database for active self-tracking** — combining a 5-view calendar, overnight timeline, 3-tier planning, memos, countdowns, and a bring-your-own-key (BYOK) AI scheduling assistant protected by a permanent hard approval gate.

![ChronoCore Global Edition Banner](./docs/images/readme-hero.png)

`Android 8.0+` · `v2.4.0` · **Global APK: `277 KB` (`283,331` B)** · **Chinese APK: `269 KB` (`275,139` B)** · `Apache-2.0` · **No ads · No account · No developer server**

> **Two Monolingual Editions (Install Side-by-Side):** The Global Edition (`com.ruting.chronocore.global`, 100% English UI) and Chinese Edition (`com.ruting.chronocore`, Simplified Chinese UI) share the same offline-first core and use distinct Android package IDs.

---

## Why ChronoCore?

Many calendar, to-do, and habit apps break down at the same four friction points:

1. **High manual input friction**: Adding every event through nested date/time/category pickers quickly becomes tiring.
2. **Disconnected to-dos and time blocks**: Long task lists do not tell you whether today actually has open hours left.
3. **Goals detached from daily schedules**: Quarterly plans sit inside separate documents instead of landing inside real calendar gaps.
4. **No long-term personal archive**: Reviewing where your year went usually requires separate manual logging.

ChronoCore takes a restrained approach: **scheduling becomes your log, you stay in control, AI reduces friction, and all data remains on your device.**

---

## Core Features (Global Edition)

| Module | Highlights |
| :--- | :--- |
| **100% English UI & Clean Calendar** | Monolingual English interface across all 5 views, onboarding, settings, and built-in User Guide. No Chinese lunar dates or regional shift badges; **Sunday / Monday week-start toggle** (Global defaults to Sunday). |
| **5-View Calendar + Quick-Add** | Split (Month + Bottom Axis), Month (Compact / All), 7-Day Vertical Week, Day Timeline, and Agenda. Supports English AM/PM syntax: `9am-10:30am Deep work #WORK`, `3pm 1.5h Gym #HEALTH`, `14:00 45m Sync #MEET`. |
| **Overnight Horizontal Timeline** | Schedule up to `03:00` the next day (`+1`), toggle between `30px/h` detail and Fit-All view, auto-advancing 5-minute current-time marker, overlap layout, and 5-second delete undo. |
| **BYOK AI + Hard Approval Gate** | 6 international OpenAI-compatible presets (**OpenAI**, **OpenRouter**, **Google Gemini**, **Groq**, **DeepSeek**, and **local Ollama / LM Studio**). AI **cannot write directly to SQLite**; every action waits in a diff preview queue for manual approval. |
| **Controlled Read-Only AI Queries** | 7 whitelisted read-only query tools with strict row/size caps, query trace pills, and an optional strict read-approval toggle. |
| **Memo Pipeline** | Multi-line quick capture and `- [ ]` checklists, tag grouping, multi-term AND search, recurring review cycles, batch tag cleanup, and one-tap conversion to To-Do, Event, Routine, Plan, or Countdown. |
| **3-Tier Planning & Rollover** | Daily/weekly `Routine` rhythms, short/long-term `Plan` items, draft approval, and one-tap rollover for unfinished tasks from the last 7 days. |
| **Dual-Mode Countdowns** | One-time countdowns (linkable to tasks or plans) and recurring countdowns (reset `+N` days after completion or on a fixed cycle). |
| **Analytics & Full-Year Heatmap** | `365/366`-day flowing activity heatmap, 12-month trends, `Interval Union` deduplication for overlapping tasks, and `Category → Project` time breakdown. |
| **5 Built-In Themes** | Warm Paper, Mist Blue, Obsidian Slate, Everforest, and Warm Charcoal plus `85%–120%` font scaling across phones, foldables, and tablets. |
| **Built-In Guide & 15 AI Prompts** | Includes an English in-app User Guide and 15 copy-paste AI scheduling self-test prompts. |

---

## Interface Preview (Real v2.4.0 Global Edition · 100% English UI)

### Adaptive Desktop & Tablet Layout — Light & Dark Themes
![Desktop Overview](./docs/images/en-desktop-overview.png)

### Mobile Workspace — Calendar & Unified Review Hub
![Mobile Calendar and Review Hub](./docs/images/en-mobile-calendar-review.png)

### Mobile Workspace — AI Hard Approval Gate & Memo Pipeline
![Mobile AI Approval Gate and Memos](./docs/images/en-mobile-ai-memos.png)

### Personal Time Analytics — Full-Year Heatmap & Deduplicated Breakdown
![Mobile Analytics and Year Heatmap](./docs/images/en-mobile-analytics.png)

---

## Downloads & Quick Start

Download verified APKs from [GitHub Releases (`v2.4.0`)](https://github.com/ruting2819/ChronoCore/releases/tag/v2.4.0) (Android 8.0+ / API 26+):

| Edition | File | Package ID | Size | SHA-256 |
| :--- | :--- | :--- | ---: | :--- |
| **Global (English)** | `ChronoCore-v2.4.0-global.apk` | `com.ruting.chronocore.global` | `283,331` B (~`277 KB`) | `25aa66c1cfa7c3150533aa74d0557591858fda9406b618354175212a05249756` |
| **Chinese (简体中文)** | `ChronoCore-v2.4.0.apk` | `com.ruting.chronocore` | `275,139` B (~`269 KB`) | `d0d3f4d259448fb0a881a9452bdf8ba67c8370988d5165a04d83e85f7d62fbc1` |

- **Documentation**:
  - [Global Edition Quick Start (`PUBLISH-EXPLANATION.en.md`)](./PUBLISH-EXPLANATION.en.md)
  - [Install & 3-Step BYOK AI Guide (`docs/install-and-api-guide.md`)](./docs/install-and-api-guide.md)
  - [Developer Technical Q&A (`TECHNICAL-QA.md`)](./TECHNICAL-QA.md)
  - [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)
  - [Chinese Edition Guide (`PUBLISH-EXPLANATION.md`)](./PUBLISH-EXPLANATION.md) · [iOS Notes (`INSTALL-IOS.txt`)](./INSTALL-IOS.txt)

### Offline-First & Optional BYOK AI

- **100% Offline Mode**: Skip step 3 during onboarding to use calendar views, timeline, planning, memos, countdowns, analytics, search, and JSON/ICS import-export with zero network calls.
- **Optional BYOK AI**: Pre-configured presets for **OpenAI (default)**, **OpenRouter**, **Google Gemini (OpenAI-compat)**, **Groq**, **DeepSeek**, and **local Ollama / LM Studio**. Paste your own API key to connect directly from your device.

---

## Privacy, Security & Minimal Architecture

1. **Compact APKs (`277 KB` / `269 KB`)**: Zero ad, analytics, or tracking SDKs.
2. **Local-First by Default**: No accounts, no developer backend server, and no telemetry. All records stay in your device's local SQLite database.
3. **Minimal Android Permissions**: Declares only `android.permission.INTERNET` (used only when you configure and send BYOK AI requests). Does **not** request contacts, location, camera, microphone, or broad storage permissions. System cloud auto-backup is disabled (`android:allowBackup="false"`).
4. **Hardware-Encrypted API Key**: `llm_api_key` is encrypted via `AndroidKeyStore` (`AES-256-GCM`) in private storage and is never written to SQLite, logs, or exported backups.
5. **WebView Isolation**: Runs on a locked `https://chrono.local` virtual origin with a strict CSP. Public AI endpoints require `https://` (`http://` is permitted only for local LAN models such as Ollama).
6. **Permanent Hard Approval Gate**: All AI write actions are intercepted into `ai_change_proposals` and require explicit manual confirmation in the UI before executing.

> **Known Boundaries (`v2.4.0`):** `FLAG_SECURE` screenshot blocking is not enabled so users can capture schedules easily, and the SQLite database file itself does not use SQLCipher full-database encryption (only the API key is hardware-encrypted). See [`TECHNICAL-QA.md`](./TECHNICAL-QA.md) for details.

---

## Tech Stack & Build from Source

- **Shared Zero-Dependency Core**: `core/` and `ai/` contain zero `node:*` imports and are reused 1:1 by `offline_engine.ts`.
- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide (`--mode global` builds strictly monolingual `web/dist-global`).
- **Android Shell**: Dependency-free native WebView shell (`minSdk 26` / `targetSdk 35`, with JS fallback when SQLite `JSON1` is absent on Android 8–10).

```bash
# Install frontend dependencies and build (Node.js 22.5+)
npm --prefix web install
npm --prefix web run build:global   # dist-global (English)
npm --prefix web run build          # dist (Chinese)

# Build and sign Android APKs without Gradle (JDK 17+ / 21 + Android SDK 34/35 + local keystore)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition global
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition cn
```

---

## Backup & Migration

- Because cloud auto-backup is disabled and there are no accounts, export a full `.json` backup (API keys excluded) from **Settings → Data & Trash** before uninstalling or changing devices.
- Both onboarding and Settings support importing `.json` backups and standard `.ics` calendars with an interactive category color calibrator.

---

## License & Attribution

- **License**: [`Apache-2.0`](./LICENSE) (see [`NOTICE`](./NOTICE) and [`REUSE.toml`](./REUSE.toml))
- **Package IDs**: `com.ruting.chronocore.global` (Global) · `com.ruting.chronocore` (CN) · `versionCode: 20400`
- **Author**: Ruting <ruting2819@gmail.com>
- **Issues**: https://github.com/ruting2819/ChronoCore/issues
