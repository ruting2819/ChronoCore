# ChronoCore v2.4.0

**English** | [简体中文](./README.zh-CN.md)

**Offline-first personal timeline, 5-view calendar, 3-tier planning, memos, countdowns & approval-gated BYOK AI planner (Android / iOS).**

- **Version**: `v2.4.0` (Android `versionCode: 20400`)
- **Packages**: Global `com.ruting.chronocore.global` (`ChronoCore-v2.4.0-global.apk`) · CN `com.ruting.chronocore` (`ChronoCore-v2.4.0.apk`)
- **Platforms**: Android 8.0+ (API 26+) · iOS / iPadOS 16.4+ Universal
- **License**: `Apache-2.0` (see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE))
- **Author**: Ruting (<ruting2819@gmail.com>)
- **User Guides**: [English Guide (`PUBLISH-EXPLANATION.en.md`)](./PUBLISH-EXPLANATION.en.md) · [中文说明 (`PUBLISH-EXPLANATION.md`)](./PUBLISH-EXPLANATION.md)

---

## Key Features

1. **100% Offline Local-First**: Native SQLite storage (WAL mode) with zero required accounts, servers, or subscriptions.
2. **Five Calendar Views**: Split (Month + horizontal timeline), Month, Week (7-day vertical), Day, and Agenda — with Sunday / Monday week-start toggle and overnight (`+1d`) slot support.
3. **Global & CN Monolingual Builds**: Single codebase built into strictly monolingual English (`com.ruting.chronocore.global`) and Simplified Chinese (`com.ruting.chronocore`) APKs that can be installed side-by-side.
4. **Three-Tier Planning & Interval-Union Analytics**: Daily/weekly routines, short-term plans, long-term goals, and project-linked wall-clock time stats (overlaps never double-counted).
5. **BYOK AI + Hard Approval Gate**: Direct API presets for OpenAI, OpenRouter, Google Gemini (OpenAI-compat), Groq, DeepSeek, and local Ollama. Keys are hardware-encrypted in Android KeyStore (`AES-256-GCM`). Every AI edit enters a diff preview card requiring manual approval.
6. **Build from Source**:
   ```bash
   npm --prefix web install
   npm --prefix web run build:global   # dist-global (English)
   npm --prefix web run build          # dist (Chinese)
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition global
   ```

## License

Copyright © 2026 Ruting (<ruting2819@gmail.com>). Licensed under the **Apache License, Version 2.0**.
