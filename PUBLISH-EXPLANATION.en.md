# ChronoCore — Product Overview & Quick Start (Global Edition)

**Your offline-first personal calendar, timeline, planning workspace, memos, countdowns, and approval-gated AI assistant.**

- **Version**: `v2.4.0` (Global Edition · `com.ruting.chronocore.global`)
- **Platform**: Android 8.0+ (can be installed side-by-side with the Chinese edition)
- **License**: Apache License 2.0
- **Developer**: Ruting (<ruting2819@gmail.com>)

---

## Why ChronoCore?

1. **100% Offline & Local-First**
   No account required. No subscription. No cloud server. All your events, to-dos, memos, plans, and countdowns live in a local SQLite database on your device.
2. **Five Practical Calendar Views**
   Switch smoothly between **Split** (Month grid + bottom horizontal timeline), **Month**, **Week** (7-day vertical timeline), **Day**, and **Agenda**. Toggle **Sunday or Monday** week start anytime in Settings.
3. **Clean International Experience**
   Built specifically for English-speaking users with international category presets (`WORK`, `MEET`, `STUDY`, `HEALTH`, `LIFE`, `FUN`, `DDL`), no Chinese lunar dates or regional holiday shift badges, and English quick-add syntax such as:
   - `9am-10:30am Deep work #WORK`
   - `3pm 1.5h Gym #HEALTH`
   - `14:00 45m Team sync #MEET`
4. **Three-Tier Planning & Time Breakdown**
   Organize daily/weekly routines, short-term plans, and long-term goals. Track real time spent per category and per linked project using interval-merged wall-clock totals (overlapping events are never double-counted).
5. **Bring Your Own AI Key (BYOK) + Hard Approval Gate**
   - Pre-configured presets for **OpenAI**, **OpenRouter**, **Google Gemini (OpenAI-compatible)**, **Groq**, **DeepSeek**, and **local Ollama / LM Studio**.
   - Your API key is encrypted by **Android KeyStore (`AES-256-GCM`)** and never written into SQLite, logs, or exported files.
   - AI **cannot** edit your data directly. Every proposed change appears as a diff preview card requiring your manual tap on **Approve**.
   - If you skip adding an API key, every calendar, planning, memo, countdown, and analytics feature still works 100% offline.

---

## Privacy & Permissions

- **Minimal Android Permission**: Declares only `android.permission.INTERNET`, used solely when you configure an API key and send an AI chat message directly to your chosen provider.
- **No Silent Cloud Backup**: `android:allowBackup="false"` keeps your local database off automatic cloud backups.
- **Data Portability**: Export full JSON backups or import `.json` / `.ics` schedules with interactive category & color mapping anytime under **Settings → Data & Trash**.

---

## Quick Start

1. Download **`ChronoCore-v2.4.0-global.apk`** from the GitHub Release page and verify its SHA-256 checksum against `SHA256SUMS.txt`.
2. Install the APK on your Android device (Android 8.0 / API 26 or newer).
3. Complete the 4-step setup wizard (choose a category preset, set your wake/sleep hours, optionally add an AI API key, or skip straight to offline use).
4. Open **User Guide** from the left menu anytime for quick syntax tips and 15 copy-paste AI self-test prompts.
