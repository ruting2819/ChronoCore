# ChronoCore v2.4.0

**离线优先的个人时间轴、五视图日历、三层规划、备忘录、倒计时与硬审批 AI 排程应用（Android / iOS 独立端侧版）**

- **当前版本**：`v2.4.0`（Android `versionCode: 20400`）
- **应用包名**：`com.ruting.chronocore`（Android 8.0 / API 26+；iOS / iPadOS 16.4+ Universal）
- **开源协议**：`Apache-2.0`（详见 [`LICENSE`](./LICENSE) 与 [`NOTICE`](./NOTICE)）
- **开发者**：Ruting（<ruting2819@gmail.com>）
- **普通用户上手指南**：[`PUBLISH-EXPLANATION.md`](./PUBLISH-EXPLANATION.md) · **iOS 侧载与防丢数据指南**：[`INSTALL-IOS.txt`](./INSTALL-IOS.txt)

---

## 核心特性

1. **100% 纯离线端侧运行**：内置原生 SQLite（WAL 模式，自动兼容 Android 8–10 无 JSON1 扩展机型）与完整规划引擎，安装即用，无需账号注册、无需自建服务器。
2. **日历五视图 + 纯离线农历与节假日**：支持「组合（月历+底轴）/ 纯月 / 纵向×7 天周视图 / 单日精细日视图 / 日程清单视图」，内置 1900–2100 纯离线农历与中西方常见节日/法定休班徽标，自动定位当前时间并每 5 分钟推进时间红线，原生兼容次日凌晨跨夜任务（`+1`）。
3. **三层规划与二级精力复盘**：支持每日/每周 `Routine`、短期计划与长期目标拆解，一键生成草案或顺延近 7 天未完成事项；任务支持关联项目并按实际墙钟区间去重（Interval Union）展示「分类 → 项目」二级精力投入统计。
4. **增强备忘录与双模倒计时**：支持清单勾选模式、循环复查提醒、批量标签管理与多词 AND 精确检索、一键转待办/日程/Routine/计划/倒计时，以及单次截止日与周期循环倒计时。
5. **BYOK 直连 AI + 硬审批与受控只读查询**：
   - 预置 DeepSeek、硅基流动、阿里云百炼、智谱、月之暗面、火山方舟及 OpenAI/Ollama 等 7 类兼容端点，自填 API Key 直连官方接口，软件作者零中转、零收集。
   - **Android 硬件级密钥保护**：API Key 经系统 `AndroidKeyStore`（`AES-256-GCM`）加密独立存储，绝不明文写入 SQLite 或导出文件。
   - **永久硬审批 + 受控只读查询**：AI 可通过 7 类只读白名单工具查询跨时段历史数据（支持「严格读审批」开关与查询溯源胶囊）；所有写入动作一律先进入提案 Diff 预览卡片，经用户手动点击「确认落库」才生效。
6. **内置 5 套主题、导入配色校准与使用说明**：支持 5 套明暗主题与字号缩放，`.json` / `.ics` 导入自动支持分类配色校准，内置详尽使用手册与 15 条 AI 模型排程自测指令。

---

## 安装与权限说明

- 直接在 Android 设备上安装 `ChronoCore-v2.4.0.apk` 即可开始使用（首次启动自动进入 4 步初始化向导，支持本地 `.json` / `.ics` 日程导入）。
- **最小权限原则**：安装包仅声明唯一一项 `android.permission.INTERNET` 权限（仅在你主动配置 API Key 并发送 AI 排程对话时直连你所选的模型接口；不配置 Key 时全程零联网）。不申请通讯录、定位、相机、麦克风或全局外部存储读写权限，且已关闭系统云端自动备份（`android:allowBackup="false"`）。

---

## 从源码构建

1. 构建前端静态资源（需 Node.js 22.5+）：
   ```powershell
   cd web
   npm install
   npm run build
   ```
2. 编译并签名 Android APK（需 JDK 17+ 与 Android SDK 34/35）：
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1
   ```
3. 构建未签名 iOS / iPadOS 安装包（`macos-latest` GitHub Actions 或本地 macOS + XcodeGen）：
   - 推送本仓库后，在 **Actions → Build Unsigned iOS IPA** 手动触发（`workflow_dispatch`），自动编译并产出 `ChronoCore-v2.4.0-unsigned.ipa` 与 `.sha256` 校验文件。
   - 本地 macOS 可在执行 `npm --prefix web run build` 后将 `web/dist` 复制至 `ios/ChronoCore/www/`，再运行 `xcodegen generate --spec ios/project.yml` 使用 Xcode 编译。
   - 安装与 7 天免费签防丢数据续签详见 [`INSTALL-IOS.txt`](./INSTALL-IOS.txt)。

---

## 许可证

本项目基于 **Apache License, Version 2.0** 开源，版权所有 © 2026 Ruting (<ruting2819@gmail.com>)。
