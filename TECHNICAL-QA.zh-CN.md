# ChronoCore v2.4.0 技术实现 Q&A（面向开发者）

[English](./TECHNICAL-QA.md) | **简体中文**

> **版本**：`v2.4.0`（`versionCode: 20400`）· **海外版**：`com.ruting.chronocore.global`（`283,331` B）· **中文版**：`com.ruting.chronocore`（`275,139` B）  
> **协议**：`Apache-2.0`（详见 `LICENSE`、`NOTICE` 与 `REUSE.toml`）  
> **维护者**：Ruting（<ruting2819@gmail.com>）

普通用户使用说明请看 [`PUBLISH-EXPLANATION.md`](./PUBLISH-EXPLANATION.md)。

---

## Q1：为什么双语包只分别有 `277 KB` / `269 KB`？

核心取舍是**零多余运行时 + 单一共享核心**：不引入广告/埋点/跨平台引擎运行时；UI 为静态编译的 React + Vite 资源，经原生 WebView `https://chrono.local` 虚拟源加载；`core/` 与 `ai/` 保持零 `node:*` 依赖，在端侧 `offline_engine.ts` 中 1:1 复用。

## Q2：海外英文版和中文版如何做到单仓双包不长期分叉？

- `web/src/lib/edition.ts` 提供 `EDITION`、`IS_GLOBAL`、`APP_PACKAGE_ID` 与 `L(zh, en)`。
- `vite.config.ts` 支持 `--mode global` 独立输出至 `web/dist-global`（不覆盖 `web/dist`）。
- `scripts/build-apk.ps1 -Edition cn|global` 仅改写临时 manifest 注入独立包名，实现同机双装共存。

## Q3：AI 读写权限如何约束？

- 7 类只读白名单工具（单轮最多 4 条、单次对话最多 3 轮、单结果上限 `18,000` 字符），支持「严格读审批」开关与查询溯源胶囊。
- 永久硬审批闸门：AI 所有写动作均先进入 `ai_change_proposals`，代码显式拦截 AI 自行审批或丢弃提案。

## Q4：API Key 如何保护？有哪些已知边界？

- 通过 `AndroidKeyStore`（`AES-256-GCM`）独立加密存放，绝不写入 SQLite、`localStorage`、日志或导出备份。
- 仅声明唯一权限 `android.permission.INTERNET`，关闭云端静默备份（`android:allowBackup="false"`）。
- 已知边界：`v2.4.0` 未启用 `FLAG_SECURE`；本地 SQLite 文件本身未使用 SQLCipher 全库加密。

## Q5：如何无 Gradle 离线构建？

```powershell
npm --prefix web install
npm --prefix web run build          # 中文版 dist/
npm --prefix web run build:global   # 海外英文版 dist-global/

powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition cn
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-apk.ps1 -Edition global
```
