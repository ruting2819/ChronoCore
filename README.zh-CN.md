# ChronoCore

[English](./README.md) | **简体中文**

**离线优先的个人时间数据库（五视图日历 · 跨夜时间轴 · 三层规划 · 备忘录 · 倒计时 · 硬审批 BYOK AI 排程）**

![ChronoCore 中文主视觉横幅](./docs/images/readme-hero-zh.png)

`Android 8.0+` · `v2.4.0` · **中文版 APK：`269 KB`（`275,139` B）** · **海外英文版 APK：`277 KB`（`283,331` B）** · `Apache-2.0` · **零广告 · 零账号 · 零开发者服务器**

> **双单语包可同机共存**：海外英文版（`com.ruting.chronocore.global`）与简体中文版（`com.ruting.chronocore`）共用同一离线核心，使用独立 Android 包名，互不覆盖。

---

## 下载与校验（Android 8.0+ / API 26+）

前往 [GitHub Releases (`v2.4.0`)](https://github.com/ruting2819/ChronoCore/releases/tag/v2.4.0) 下载：

| 发行版 | 文件名 | Android 包名 | 大小 | SHA-256 |
| :--- | :--- | :--- | ---: | :--- |
| **简体中文版** | `ChronoCore-v2.4.0.apk` | `com.ruting.chronocore` | `275,139` B（约 `269 KB`） | `d0d3f4d259448fb0a881a9452bdf8ba67c8370988d5165a04d83e85f7d62fbc1` |
| **海外英文版（Global）** | `ChronoCore-v2.4.0-global.apk` | `com.ruting.chronocore.global` | `283,331` B（约 `277 KB`） | `25aa66c1cfa7c3150533aa74d0557591858fda9406b618354175212a05249756` |

- **文档入口**：
  - [简体中文使用说明（`PUBLISH-EXPLANATION.md`）](./PUBLISH-EXPLANATION.md)
  - [安装与 3 步开启 AI 指南（`docs/install-and-api-guide.zh-CN.md`）](./docs/install-and-api-guide.zh-CN.md)
  - [开发者技术 Q&A（`TECHNICAL-QA.zh-CN.md`）](./TECHNICAL-QA.zh-CN.md)
  - [更新日志（`CHANGELOG.zh-CN.md`）](./CHANGELOG.zh-CN.md)
  - [海外版英文说明（`PUBLISH-EXPLANATION.en.md`）](./PUBLISH-EXPLANATION.en.md) · [iOS 侧载说明（`INSTALL-IOS.txt`）](./INSTALL-IOS.txt)

---

## 核心特性一览

1. **100% 离线端侧运行**：内置原生 SQLite（WAL 模式，自动兼容 Android 8–10 无 `JSON1` 机型），不配 AI 也能零联网使用全部核心功能。
2. **日历五视图 + 离线农历/周起始切换**：组合（月历+底轴）/ 纯月 / 7 天纵向周视图 / 单日精细日视图 / 日程清单视图；支持跨夜排程至凌晨 `03:00`（`+1`）；中文版内置 1900–2100 农历与法定休班徽标，海外版提供无农历国际界面及周日/周一起始切换。
3. **三层规划与区间去重统计**：Routine 固定节律 + 长短期计划 + 近 7 天未完成顺延；重叠时段采用 Interval Union 自动去重，支持「分类 → 项目」二级精力复盘。
4. **增强备忘录与双模式倒计时**：清单勾选、循环复查提醒、多词 AND 检索、一键转待办/日程/Routine/计划/倒计时，以及单次与周期倒计时。
5. **BYOK 直连 AI + 永久硬审批**：API Key 经 `AndroidKeyStore`（`AES-256-GCM`）硬件加密独立存储；AI 所有写操作一律先进入 Diff 预览卡片，经手动点击「确认落库」才写入。

---

## 界面预览（100% 脱敏演示数据 · 中文版）

| 桌面 / 宽屏总览（暖纸米白） | 桌面深色对照（曜石青灰） |
| :---: | :---: |
| ![Calendar Warm](./docs/images/desktop-calendar-warm.png) | ![Calendar Dark](./docs/images/desktop-calendar-dark.png) |

| **手机月历与跨夜时间轴** | **统一审核总控台** | **AI 排程与硬审批提案** | **备忘录与清单** | **年度热力图与二级占比** |
| :---: | :---: | :---: | :---: | :---: |
| ![Phone Calendar](./docs/images/phone-calendar-warm.png) | ![Phone Review](./docs/images/phone-review-warm.png) | ![Phone AI Approval](./docs/images/phone-ai-proposal-warm.png) | ![Phone Memos](./docs/images/phone-memos-warm.png) | ![Phone Analytics](./docs/images/phone-analytics-expanded.png) |

---

## 从源码构建

```bash
# 构建前端（需 Node.js 22.5+）
npm --prefix web install
npm --prefix web run build          # 中文版 dist/
npm --prefix web run build:global   # 海外英文版 dist-global/

# 零 Gradle 离线编译签名 APK（需 JDK 17+/21 + Android SDK 34/35 + 本地签名密钥）
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition cn
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition global
```

---

## 开源协议与署名

- **开源协议**：[`Apache-2.0`](./LICENSE)（详见 [`NOTICE`](./NOTICE) 与 [`REUSE.toml`](./REUSE.toml)）
- **作者**：Ruting <ruting2819@gmail.com>
- **问题反馈**：https://github.com/ruting2819/ChronoCore/issues
