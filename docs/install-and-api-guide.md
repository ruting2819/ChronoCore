# ChronoCore Install, 3-Step BYOK AI & Privacy Guide

**English** | [简体中文](./install-and-api-guide.zh-CN.md)

**Version**: `ChronoCore v2.4.0` Global Edition (`com.ruting.chronocore.global`, 100% English UI)  
**APK Size**: **`277 KB` (`283,331` bytes)**  
**Platform**: Android 8.0+ (API 26+) phones, foldables, and tablets — installable side-by-side with the Chinese edition (`com.ruting.chronocore`, `275,139` bytes)  
**Cost & Account**: Free · No account required · No ads · 100% usable offline without AI

---

## 1. Download & Install

### Download Source
- **GitHub Releases**: https://github.com/ruting2819/ChronoCore/releases/tag/v2.4.0
- Verify integrity against `SHA256SUMS.txt` in the same release:
  - `ChronoCore-v2.4.0-global.apk` (`283,331` bytes) SHA-256: `25aa66c1cfa7c3150533aa74d0557591858fda9406b618354175212a05249756`
  - `ChronoCore-v2.4.0.apk` (`275,139` bytes) SHA-256: `d0d3f4d259448fb0a881a9452bdf8ba67c8370988d5165a04d83e85f7d62fbc1`

```powershell
# Windows PowerShell
Get-FileHash .\ChronoCore-v2.4.0-global.apk -Algorithm SHA256
```

```bash
# macOS / Linux
sha256sum -c SHA256SUMS.txt
```

### Android Installation Steps
1. Download `ChronoCore-v2.4.0-global.apk` and open it on your device.
2. If Android prompts you to allow installation from this source ("Unknown apps"), this is normal for open-source APKs distributed outside commercial app stores. Verify the SHA-256 checksum first, then proceed.
3. Complete the **4-step onboarding wizard**:
   - Start fresh or import an existing `.json` / `.ics` file;
   - Pick an international category preset (`WORK`, `MEET`, `STUDY`, `HEALTH`, `LIFE`, `FUN`, `DDL`) and default waking hours;
   - **Optional AI configuration**: paste your own API key, or skip to stay 100% offline;
   - Review the quick-start tips and enter the main workspace.

---

## 2. Offline Mode & 3-Step BYOK AI Setup

### Zero-Friction Offline Option
- You do **not** need an API key to use ChronoCore. All 5 calendar views, Sunday/Monday week-start toggle, overnight timeline, memos, checklists, 3-tier planning, countdowns, analytics heatmap, search, and JSON/ICS import-export work completely offline with zero network calls.

### Optional 3-Step AI Setup (BYOK Direct)
1. **Pick a provider**: Global Edition ships with 6 pre-configured OpenAI-compatible presets — **OpenAI (default)**, **OpenRouter**, **Google Gemini (OpenAI-compat)**, **Groq**, **DeepSeek**, and **local Ollama / LM Studio**.
2. **Create an API key**: Sign in to the official provider dashboard, create a key, and copy it. Keep it private and never share it in public chats or screenshots.
3. **Paste into ChronoCore**: Open onboarding step 3 (or **Settings → AI & Approval** later), choose the preset, paste your key, confirm the privacy notices, and save.

### Cost Notes
- Billing is pay-as-you-go directly through your chosen provider (no app subscription).
- Daily scheduling prompts typically cost a tiny fraction of a dollar per day, or zero with a local LAN Ollama instance.
- Open **User Guide** from the left menu anytime for 15 copy-paste AI self-test prompts.

---

## 3. Privacy & Security Design

1. **Compact Footprint (`277 KB` Global / `269 KB` CN)**: Zero ad SDKs, zero analytics trackers, and zero background daemons.
2. **Minimal Permissions**: Only `android.permission.INTERNET` is declared (used strictly for optional BYOK AI requests). No contacts, location, camera, microphone, or broad external storage permissions.
3. **No Developer Server + Hardware-Encrypted Key**: Requests go directly from your device to your chosen endpoint with no author relay. Your API key is stored via `AndroidKeyStore` (`AES-256-GCM`) and excluded from SQLite and exported backups.
4. **Hard Approval Gate + No Silent Cloud Backup**: AI cannot modify your database directly; every change becomes a diff preview card requiring manual confirmation. `android:allowBackup="false"` prevents silent OS cloud backups.

---

## 4. Backup, Device Migration & Support

- **Before uninstalling or switching phones**: Export a `.json` backup (without API keys) from **Settings → Data & Trash**. Import it on your new device via onboarding or Settings.
- **AI privacy reminder**: When chatting with a cloud AI model, a concise summary of tasks around the selected date is sent to that provider. Avoid entering passwords, IDs, or bank details in memos or chat.
- **Support & Feedback**: Open an issue at https://github.com/ruting2819/ChronoCore/issues or email Ruting at <ruting2819@gmail.com>.
