# ChronoCore v2.4.0 Technical Q&A (For Developers)

**English** | [简体中文](./TECHNICAL-QA.zh-CN.md)

> **Version**: `v2.4.0` (`versionCode: 20400`) · **Global**: `com.ruting.chronocore.global` (`283,331` B) · **CN**: `com.ruting.chronocore` (`275,139` B)  
> **License**: `Apache-2.0` (see `LICENSE`, `NOTICE`, and `REUSE.toml`)  
> **Maintainer**: Ruting (<ruting2819@gmail.com>)

This document covers internal architecture, dual-edition builds, security boundaries, and Gradle-free Android builds. For end-user instructions, see [`PUBLISH-EXPLANATION.en.md`](./PUBLISH-EXPLANATION.en.md).

---

## Q1: Why are the APKs only `277 KB` / `269 KB` instead of using Flutter or React Native?

The trade-off is **zero redundant runtime + one shared core**:

- **Zero third-party native SDKs**: No ad, telemetry, push, hot-update, or cross-platform engine runtime.
- **System WebView + static bundle**: Compiled React + Vite assets served from APK `assets/www/` via `MainActivity` intercepting the virtual `https://chrono.local` origin.
- **Zero `node:*` dependencies in core logic**: Modules under `core/` and `ai/` use plain JavaScript, running unchanged on Node.js 22+ (`node:sqlite`) and bundled into `offline_engine.ts` for Android.

---

## Q2: How do the Global (English) and Chinese editions share one codebase without branching?

Build-time monolingual selection keeps both APKs strictly single-language and installable side-by-side:

- `web/src/lib/edition.ts` exposes `EDITION`, `IS_GLOBAL`, `APP_PACKAGE_ID`, and `L(zh, en)`.
- `vite.config.ts` supports `--mode global` (`VITE_EDITION=global`), writing independently to `web/dist-global` with `<html lang="en">` and English metadata without overwriting `web/dist`.
- `scripts/build-apk.ps1 -Edition cn|global` rewrites a staged manifest copy to inject `com.ruting.chronocore.global` and `EDITION=global` while keeping the launcher name `ChronoCore`.

---

## Q3: How do SQLite and business logic run offline on Android (including Android 8–10)?

```text
React UI
  └─ offline_engine.ts (reuses core/*.mjs + ai/proposals.mjs + ai/query_tools.mjs + ai/router.mjs)
       └─ window.ChronoNative (JSBridge)
            └─ ChronoBridge.java
                 └─ Android native SQLiteDatabase (WAL mode + PRAGMA foreign_keys = ON)
```

On Android 8–10 (API 26–29) where system SQLite may lack `JSON1`, `ai/query_tools.mjs` probes via `supportsSqliteJson(db)` and falls back to base SQL filtering plus in-memory JS filtering.

---

## Q4: How is AI read and write access restricted?

- **7 whitelisted read-only tools** (`query_tasks`, `query_stats`, `search_memos`, `query_plans_routines`, `query_countdowns`, `query_day_records`, `query_life_events`), capped at 4 queries/round, 3 rounds/turn, and `18,000` JSON chars/result.
- **Optional strict read approval** (`ai_strict_read_approval`) + visible query trace pills.
- **Permanent hard approval gate**: AI write actions never mutate business tables directly; they enter `ai_change_proposals` for manual confirmation (`BLOCKED_AI_ACTIONS` rejects self-approval).

---

## Q5: How is the API key protected, and what are the security boundaries?

### Implemented Protections
- **Hardware-encrypted API key**: Stored via `AndroidKeyStore` (`chronocore_aes_gcm_v1`, `AES-256-GCM`) in `Context.MODE_PRIVATE` preferences — never SQLite, `localStorage`, logs, or exported JSON.
- **Minimal surface**: Only `android.permission.INTERNET` is declared; no `ContentProvider`, `Service`, or `BroadcastReceiver`; `android:allowBackup="false"`.
- **WebView hardening**: Locked `https://chrono.local` virtual origin, strict CSP, `setAllowFileAccess(false)`, `setDatabaseEnabled(false)`, and `MIXED_CONTENT_NEVER_ALLOW`.

### Known Boundaries (Disclosed Plainly)
- `v2.4.0` does **not** set `FLAG_SECURE` (screenshots, screen recording, and recents previews remain enabled).
- The local SQLite database file itself is **not** encrypted with SQLCipher (only the API key is hardware-encrypted).

---

## Q6: How do I build signed APKs without Gradle?

```powershell
# 1. Build web bundles (Node.js 22.5+)
npm --prefix web install
npm --prefix web run build:global   # English -> web/dist-global
npm --prefix web run build          # Chinese -> web/dist

# 2. Build & sign APKs (JDK 17+ / 21 + Android SDK 34/35 + local keystore)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition global
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition cn
```

---

## Q7: How are overnight blocks and overlap deduplication implemented?

- **Overnight timeline**: Extends past midnight to `03:00` (`+1`) with clean date + minute offsets.
- **Interval Union deduplication**: `core/time_stats.mjs` merges overlapping intervals before totaling hours so parallel 1-hour blocks count as 1 wall-clock hour instead of 2.

---

## Q8: How do I verify releases or report issues?

- Verify downloaded files against `SHA256SUMS.txt` and `BUILD-MANIFEST.json`.
- Report bugs or feedback at https://github.com/ruting2819/ChronoCore/issues or email <ruting2819@gmail.com>.
