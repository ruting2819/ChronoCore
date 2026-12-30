# ChronoCore 安装、3 步开启 AI 与隐私避坑一页指南

[English](./install-and-api-guide.md) | **简体中文**

**适用版本**：`ChronoCore v2.4.0`（Android 8.0 及以上手机、折叠屏与平板）  
**安装包大小**：中文版 **`269 KB`（`275,139` 字节）** · 海外英文版 **`277 KB`（`283,331` 字节）**  
**费用与账号**：免费 · 无需注册账号 · 零广告 · 不配 AI 也能 100% 离线用

---

## 一、下载与安装

- **开源发行页（GitHub Releases）**：https://github.com/ruting2819/ChronoCore/releases/tag/v2.4.0
- 校验值（见同目录 `SHA256SUMS.txt`）：
  - `ChronoCore-v2.4.0.apk`（中文版，`275,139` B）：`d0d3f4d259448fb0a881a9452bdf8ba67c8370988d5165a04d83e85f7d62fbc1`
  - `ChronoCore-v2.4.0-global.apk`（英文版，`283,331` B）：`25aa66c1cfa7c3150533aa74d0557591858fda9406b618354175212a05249756`

### Android 安装步骤
1. 下载对应版本 APK 并点击打开（两版本包名不同，可同机共存）。
2. 若系统提示「允许安装来自此来源的应用 / 未知来源」，属于独立开源软件未上架商业商店的正常提醒；核对 SHA-256 后允许安装即可。
3. 首次打开自动进入 **4 步初始化引导**：选全新开始或导入 `.json` / `.ics` → 选分类模板与作息 → 可选填 API Key 或点「暂不配置，纯离线使用」→ 进入主界面。

---

## 二、零门槛离线 & 3 步开启 AI（BYOK 直连）

- **不配 AI**：全部日历、时间轴、规划、备忘、倒计时、复盘、搜索与导入导出功能 100% 离线可用。
- **配置 AI（3 步）**：选择预设平台（中文版预置 DeepSeek、硅基流动、阿里云百炼、智谱、Kimi、火山方舟、OpenAI/Ollama；海外版预置 OpenAI、OpenRouter、Gemini、Groq、DeepSeek、Ollama）→ 在官网创建 API Key → 粘贴进引导第 3 步或「设置 → AI 与审批」并保存。

---

## 三、隐私与安全边界

- 仅声明唯一权限 `android.permission.INTERNET`（不配 Key 时零联网），且关闭系统云端自动备份（`android:allowBackup="false"`）。
- API Key 通过 `AndroidKeyStore`（`AES-256-GCM`）硬件加密独立存储，绝不写入 SQLite 或导出备份。
- AI 所有写操作均被拦截在待审提案队列中，须经手动点击「确认落库」才生效。

---

## 四、备份与反馈

- 换机或卸载前请前往 **「设置 → 数据与回收站」** 手动导出 `.json` 备份（不含 API Key）。
- 问题反馈：https://github.com/ruting2819/ChronoCore/issues 或邮件 <ruting2819@gmail.com>。
