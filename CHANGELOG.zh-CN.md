# Changelog — ChronoCore Release Edition

[English](./CHANGELOG.md) | **简体中文**

## v2.4.0 — Global 海外英文版（2026-12-30）

- **构建期单语双包**：新增 `edition.ts` 与 `--mode global` / `build-apk.ps1 -Edition global`，输出独立包名 `com.ruting.chronocore.global`（`283,331` B），可与原中文版（`com.ruting.chronocore`，`275,139` B，哈希未改动）同机共存。
- **全英文界面与国际日历**：完成全部视图、冷启动引导、内置英文使用手册（含 15 条英文 AI 自测指令）英文化；隐藏农历与法定休班徽标，新增周日 / 周一周起始切换（Global 默认周日）。
- **英文快录与 6 大海外 AI 预设**：支持 `9am-10:30am Deep work #WORK`、`3pm 1.5h Gym #HEALTH` 等语法；预置 OpenAI（默认）/ OpenRouter / Google Gemini / Groq / DeepSeek / 本地 Ollama。

## v2.4.0（2026-12-25）

### 日历五视图、AI 受控只读查询与备忘/统计全面升级
- **日历五视图与纯离线农历节假日**：支持组合/纯月/7 天周视图/单日日视图/日程清单视图；中文版内置 1900–2100 农历与法定休班徽标。
- **时间轴实时推进与草案联动**：三视图时间红线每 5 分钟自动推进并支持前台唤醒与跨午夜刷新；修改 Routine/Plan 时长或偏好时间自动同步未确认草案。
- **Interval Union 去重统计与项目二级复盘**：重叠时段自动去重不重复累加，支持展开「分类 → 项目」二级明细。
- **备忘录升级与 Android 8–10 兼容**：清单模式、循环复查、多词 AND 检索、批量标签整理、回收站清空/彻底删除及一键转 Routine/计划/倒计时；内置 SQLite `JSON1` 探测与 JS 回退。
- **AI 全时段受控只读查询与导入配色校准**：7 类只读白名单工具、`严格读审批` 开关、查询溯源胶囊及导入分类配色校准面板。

## v2.0.0（2026-12-24）

### 端侧离线引擎与 Android 安装包封板
- 打通端侧 SQLite、三层规划、备忘录、倒计时、热力图与 BYOK AI 硬审批全链路，`AndroidKeyStore`（`AES-256-GCM`）硬件加密 API Key，采用 `Apache-2.0` 开源协议。
