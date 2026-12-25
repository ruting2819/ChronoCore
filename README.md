# ChronoCore

**AI 时代主动自我记录的个人时间数据库（Offline-First · BYOK AI · Hard Approval Gate）**

用自然语言和 AI 对话低摩擦地维护日常日程与长期事项，沉淀完全归属你自己的个人时间档案，并通过可视化复盘看清每一小时的投入与节奏。

![ChronoCore Banner](./docs/images/readme-hero.png)

`Android 8.0+` · `v2.4.0` · **安装包仅 `269 KB`（`275,139` 字节）** · `Apache-2.0` · **零广告 · 零账号 · 零开发者服务器**

---

## 为什么做 ChronoCore？

很多人试过不少日历、待办清单和打卡 App，但常常卡在这 4 个断层里：

1. **手动填表单门槛高**：每次加日程都要反复点滚轮选日期、时间、分类，坚持几天就放弃。
2. **待办与时间轴割裂**：写了一长串清单，却不知道今天到底还有没有空档做得完。
3. **长期目标与每天脱节**：宏大的季度目标总是停留在文档里，很少自然落到每天的日历空档中。
4. **缺少能复盘自己的长期数据**：想回看过去一年时间花在了哪里，往往还要额外“记一笔”，负担太重。

ChronoCore 的答案很克制：**排程即记录，人主导，AI 降摩擦，数据主权归个人。**

---

## 核心特性一览

| 模块 | 亮点 |
| :--- | :--- |
| **日历五视图 + 离线农历** | 组合（月历+底轴）/ 纯月 / 7 天纵向周视图 / 单日精细日视图 / 日程清单视图；内置 1900–2100 纯离线农历、中西方节日与法定休班标记 |
| **跨夜横向时间轴** | 支持排程至次日凌晨 `03:00`、`30px/小时 ↔ 全天一屏总览` 一键切换、当前时间红线每 5 分钟推进、重叠并排与误删 5 秒撤销 |
| **AI 副驾与永久硬审批闸门** | 像聊天一样说句话即可整理排期，但 AI **无权直接修改数据库**；所有增删改一律先生成待审 Diff 卡片，必须经你手动点击「确认落库」才写入 |
| **全时段受控只读查询** | 内置 7 类白名单只读工具，支持查询溯源胶囊与「严格读审批」开关 |
| **备忘录管道** | 自适应多行快记与 `- [ ]` 清单勾选、标签分组、久置/循环复查提醒、多词 AND 搜索、批量整理与一键转待办/日程/Routine/计划/倒计时 |
| **三层规划与未完成顺延** | 日/周固定节律（Routine）+ 长短期计划（Plan）+ 草案审批 + 近 7 天未完成一键顺延 |
| **双模式倒计时** | 单次倒计时（可联动日程/计划）与周期性倒计时（完成后 +N 天 / 固定周期打卡重置） |
| **精力复盘与年度热力图** | 完整自然年（`365/366` 天）流式热力图、12 月网格趋势、重叠时段 Interval Union 自动去重、分类 → 项目二级投入拆解 |
| **5 套深浅护眼主题** | 暖纸米白、雾蓝浅境、曜石青灰、森绿深林、暖炭琥珀 + 全局字号缩放（`85%–120%`），适配手机、折叠屏方屏与平板横屏 |
| **内置使用手册与测试指令** | 应用内自带 `? 使用说明` 页面，含完整功能手册与 15 条可一键复制的 AI 排程自测指令 |

---

## 界面预览（100% 脱敏演示数据）

| 桌面 / 宽屏总览（暖纸米白） | 桌面深色对照（曜石青灰） |
| :---: | :---: |
| ![Calendar Warm](./docs/images/desktop-calendar-warm.png) | ![Calendar Dark](./docs/images/desktop-calendar-dark.png) |

| **手机月历与跨夜时间轴** | **统一审核总控台** | **AI 排程与硬审批提案** | **备忘录与清单** | **年度热力图与二级占比** |
| :---: | :---: | :---: | :---: | :---: |
| ![Phone Calendar](./docs/images/phone-calendar-warm.png) | ![Phone Review](./docs/images/phone-review-warm.png) | ![Phone AI Approval](./docs/images/phone-ai-proposal-warm.png) | ![Phone Memos](./docs/images/phone-memos-warm.png) | ![Phone Analytics](./docs/images/phone-analytics-expanded.png) |

---

## 隐私、安全与极简架构

1. **极致轻量化（`269 KB`）**：零第三方臃肿广告/追踪 SDK，`ChronoCore-v2.4.0.apk` 仅 `275,139` 字节（约 `0.26 MB`），比一张普通手机照片还小。
2. **100% 本地离线优先**：无账号系统、无开发者自有业务服务器、无使用统计上报；所有业务数据存储在你本机的本地数据库中。
3. **最小权限声明**：Android 清单仅声明唯一 `android.permission.INTERNET` 权限（仅当你主动配置并调用 AI 时使用），**不申请**通讯录、定位、相机、麦克风或全盘文件读写权限；且设置 `android:allowBackup="false"` 关闭系统云端静默备份。
4. **API Key 硬件级加密**：使用 `AndroidKeyStore`（`AES-256-GCM`）独立加密存放 `llm_api_key`，绝不写入 SQLite、日志或导出备份文件。
5. **WebView 严格隔离**：锁定 `https://chrono.local` 虚拟源与严格 CSP，公网 AI 请求强制 `https://`（仅局域网本地模型放行 `http://`）。
6. **永久硬审批闸门**：AI 所有写操作均被拦截在 `ai_change_proposals` 暂存队列，未经用户 UI 确认绝不落库。

---

## 快速下载与上手

- **发行版下载**：前往 [GitHub Releases](https://github.com/ruting2819/ChronoCore/releases/latest) 获取 `ChronoCore-v2.4.0.apk`、`BUILD-MANIFEST.json` 与 `SHA256SUMS.txt`。
- **完整安装与 3 步 API 配置指南**：详见 [`docs/install-and-api-guide.md`](./docs/install-and-api-guide.md)（另附仓库根目录 [`PUBLISH-EXPLANATION.md`](./PUBLISH-EXPLANATION.md)）。
- **关于 iOS**：核心架构兼容 iOS；当前发行包仅提供 Android APK，iOS 未签名侧载包（`.ipa`）将作为独立后续版本按需提供。

### 零门槛说明：不配 AI 也能 100% 离线使用

- **纯离线模式**：首次打开时点击「暂不配置，纯离线使用」，即可完整使用全部日历、时间轴、规划、备忘、倒计时、复盘、搜索与导出功能，零联网、零费用。
- **可选 BYOK AI 模式**：内置 **DeepSeek、硅基流动 SiliconFlow、阿里云百炼（通义）、智谱清言（GLM）、月之暗面（Kimi）、火山方舟（豆包）、OpenAI / OpenRouter / 本地 Ollama** 共 7 类预设（地址和模型名已预填），填入你自己在官方平台创建的 API Key 即可直连使用。

---

## 技术栈与从源码构建

- **共享零依赖核心**：`core/`（`schema.mjs`、`planning.mjs`、`memos.mjs`、`countdowns.mjs`、`parser.mjs`、`export_tags.mjs`、`time_stats.mjs`）与 `ai/`（`proposals.mjs`、`router.mjs`、`query_tools.mjs`）保持零 `node:*` 依赖，直接被前端 `offline_engine.ts` 1:1 复用。
- **前端**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide
- **Android 壳**：零第三方依赖原生 WebView 壳（`minSdk 26` / `targetSdk 35`，兼容 Android 8–10 无 `JSON1` 机型）

```bash
# 安装前端依赖并构建（需 Node.js 22.5+）
npm --prefix web install
npm run build:web

# 构建 Android APK（需 JDK 17+（推荐 JDK 21）+ Android SDK 34/35 + 本地签名密钥）
npm run build:apk
```

---

## 数据迁移与备份

- 因默认关闭系统云端静默备份且没有自有账号，换机或卸载前请前往 **「设置 → 数据与回收站」** 手动导出全量 `.json` 备份（不含 API Key）。
- 新设备冷启动引导或设置页均支持导入 `.json` 备份包与标准 `.ics` 日历文件，并附带分类配色校准面板。

---

## 开源协议与署名

- **License**: [`Apache-2.0`](./LICENSE)（详见 [`NOTICE`](./NOTICE) 与 [`REUSE.toml`](./REUSE.toml)）
- **Package ID**: `com.ruting.chronocore`
- **Author**: Ruting <ruting2819@gmail.com>
- **Issue Feedback**: https://github.com/ruting2819/ChronoCore/issues
