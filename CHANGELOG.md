# Changelog — ChronoCore Release Edition

**English** | [简体中文](./CHANGELOG.zh-CN.md)

## v2.4.0 — Global Edition (2026-12-30)

### 100% English Monolingual Build (`com.ruting.chronocore.global`)
- **Build-time monolingual architecture**: Added `edition.ts` (`EDITION` / `IS_GLOBAL` / `L(zh, en)`), Vite `--mode global` (`web/dist-global`), and `build-apk.ps1 -Edition global` producing a standalone `283,331`-byte APK that installs side-by-side with the unchanged Chinese APK (`275,139` bytes).
- **International UI & calendar localization**: Completed English UI across all 18 components, `App.tsx`, onboarding, and built-in English `UserGuideViewEn.tsx` (with 15 English AI self-test prompts). Removed Chinese lunar dates/shift badges in Global builds and added a **Sunday / Monday week-start toggle** (Global defaults to Sunday).
- **English quick-add & global AI presets**: Extended `parser.mjs` with AM/PM and duration syntax (`9am-10:30am Deep work #WORK`, `3pm 1.5h Gym #HEALTH`). Added `AGENTS.en.md` and 6 OpenAI-compatible presets: **OpenAI (default)**, **OpenRouter**, **Google Gemini**, **Groq**, **DeepSeek**, and **local Ollama / LM Studio**.
- **Global documentation**: Published `PUBLISH-EXPLANATION.en.md`, `README.md` (with real 100% English UI screenshots), and updated `BUILD-MANIFEST.json` / `SHA256SUMS.txt`.

## v2.4.0 (2026-12-25)

### 5-View Calendar, Controlled Read-Only AI Queries, Memos & Analytics
- **5-view calendar & offline holidays**: Combined, Month (Compact/All), 7-Day Vertical Week, Day Timeline, and Agenda views with 1900–2100 offline lunar calendar and statutory rest-day badges (CN edition).
- **Live timeline refresh & draft sync**: 5-minute auto-advancing time marker, foreground resume, midnight anchor rollover, and draft syncing when editing Routines/Plans.
- **Interval Union analytics**: Deduplicated wall-clock time stats across Analytics and Review Hub with expandable `Category → Project` breakdown.
- **Memo upgrades & Android 8–10 compatibility**: Checklist mode, recurring review reminders, multi-term AND search, batch tag cleanup, Trash empty/permanent delete, one-tap conversions, and SQLite `JSON1` detection with JS fallback.
- **Controlled read-only AI queries & import calibrator**: 7 whitelisted read-only tools, strict read-approval toggle, query trace pills, and category color calibration on `.json`/`.ics` import.

## v2.0.0 (2026-12-24)

### Offline On-Device Engine & Android APK Release
- Shipped on-device SQLite storage, 3-tier planning, memos, countdowns, analytics heatmap, and BYOK AI hard approval gate with `AndroidKeyStore` (`AES-256-GCM`) encryption under `Apache-2.0`.
