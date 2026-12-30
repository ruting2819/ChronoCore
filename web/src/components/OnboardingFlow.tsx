import { useEffect, useState } from 'react';
import { IS_GLOBAL, L } from '../lib/edition';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileUp,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  applyCategoryCalibrationToBundle,
  extractImportCategories,
  parseLocalImportText,
  type CalibratedCategoryRow,
  type ParsedImportBundle,
} from '../lib/import_bundle';
import { ALPHA_THEMES, applyAlphaTheme, useAlphaTheme } from '../lib/theme';
import type { AppSettings, Category, CategoryPresetSummary, CliStatus, EnergySlot, HttpProviderPreset } from '../lib/types';
import CategoryColorCalibrator from './CategoryColorCalibrator';

type OnboardingStep = 'choice' | 'import' | 'setup' | 'ai' | 'guide';

interface DraftCategory {
  code: string;
  name: string;
  accent: string;
  energy_slot: EnergySlot;
  description: string;
  isNew?: boolean;
}

const PRESET_DEFINITIONS: Record<string, DraftCategory[]> = IS_GLOBAL
  ? {
      workplace: [
        { code: 'WORK', name: 'Deep Work', accent: '#3b82f6', energy_slot: 'morning', description: 'Core projects, writing, coding, and focused output' },
        { code: 'MEET', name: 'Meetings', accent: '#8b5cf6', energy_slot: 'afternoon', description: 'Standups, reviews, calls, and collaboration' },
        { code: 'STUDY', name: 'Learning', accent: '#22c55e', energy_slot: 'any', description: 'Reading, courses, research, and skill practice' },
        { code: 'HEALTH', name: 'Health & Fitness', accent: '#14b8a6', energy_slot: 'evening', description: 'Workouts, running, medical visits, and recovery' },
        { code: 'LIFE', name: 'Life & Routines', accent: '#f59e0b', energy_slot: 'any', description: 'Meals, commuting, errands, and household chores' },
        { code: 'FUN', name: 'Leisure & Social', accent: '#ec4899', energy_slot: 'evening', description: 'Hobbies, entertainment, friends, and rest' },
        { code: 'DDL', name: 'Deadline', accent: '#ef4444', energy_slot: 'morning', description: 'Urgent due dates and milestone reminders' },
      ],
      student: [
        { code: 'STUDY', name: 'Study & Classes', accent: '#a855f7', energy_slot: 'morning', description: 'Lectures, papers, labs, and coursework' },
        { code: 'PROJ', name: 'Personal Projects', accent: '#3b82f6', energy_slot: 'any', description: 'Side projects, tools, writing, and reviews' },
        { code: 'WORK', name: 'Work & TA', accent: '#f87171', energy_slot: 'evening', description: 'Part-time work, tutoring, or assistantship' },
        { code: 'HEALTH', name: 'Health & Fitness', accent: '#14b8a6', energy_slot: 'evening', description: 'Gym, swimming, yoga, and outdoor runs' },
        { code: 'FUN', name: 'Leisure & Social', accent: '#84cc16', energy_slot: 'evening', description: 'Games, shows, hangouts, and hobbies' },
        { code: 'LIFE', name: 'Daily Routines', accent: '#94a3b8', energy_slot: 'any', description: 'Meals, sleep, hygiene, and commute' },
        { code: 'ADMIN', name: 'Errands & Admin', accent: '#f59e0b', energy_slot: 'afternoon', description: 'Paperwork, groceries, appointments' },
        { code: 'DDL', name: 'Deadline', accent: '#ef4444', energy_slot: 'morning', description: 'Urgent due dates and exam reminders' },
      ],
      minimal: [
        { code: 'FOCUS', name: 'Deep Focus', accent: '#3b82f6', energy_slot: 'morning', description: 'Core work, study, and creative output' },
        { code: 'LIFE', name: 'Life & Admin', accent: '#94a3b8', energy_slot: 'any', description: 'Meals, commute, rest, and errands' },
        { code: 'HEALTH', name: 'Health & Fitness', accent: '#10b981', energy_slot: 'evening', description: 'Exercise, sports, and wellness' },
        { code: 'DDL', name: 'Deadline', accent: '#ef4444', energy_slot: 'morning', description: 'Important due dates and reminders' },
      ],
    }
  : {
      workplace: [
        { code: 'WORK', name: '深度工作', accent: '#3b82f6', energy_slot: 'morning', description: '核心业务、方案文档、编程产出' },
        { code: 'MEET', name: '会议协作', accent: '#8b5cf6', energy_slot: 'afternoon', description: '站会、评审、沟通对齐' },
        { code: 'GROW', name: '学习成长', accent: '#22c55e', energy_slot: 'any', description: '阅读、课程、技能复盘' },
        { code: 'HEALTH', name: '运动健康', accent: '#14b8a6', energy_slot: 'evening', description: '健身、跑步、就医体检' },
        { code: 'LIFE', name: '生活作息', accent: '#f59e0b', energy_slot: 'any', description: '用餐、通勤、采买家务' },
        { code: 'FUN', name: '娱乐社交', accent: '#ec4899', energy_slot: 'evening', description: '放松休闲、聚会娱乐' },
        { code: 'DDL', name: '截止提醒', accent: '#ef4444', energy_slot: 'morning', description: '重要截止节点提醒' },
      ],
      minimal: [
        { code: 'FOCUS', name: '专注产出', accent: '#3b82f6', energy_slot: 'morning', description: '核心学习、工作与创作' },
        { code: 'LIFE', name: '生活事务', accent: '#94a3b8', energy_slot: 'any', description: '吃饭、休息、出行与琐事' },
        { code: 'HEALTH', name: '运动健康', accent: '#10b981', energy_slot: 'evening', description: '运动锻炼、健康管理' },
        { code: 'DDL', name: '截止提醒', accent: '#ef4444', energy_slot: 'morning', description: '重要截止节点提醒' },
      ],
      academic: [
        { code: 'EW', name: '学业/科研', accent: '#a855f7', energy_slot: 'morning', description: '论文、实验、课程作业' },
        { code: 'PW', name: '个人建设', accent: '#3b82f6', energy_slot: 'any', description: '个人项目、工具维护、复盘' },
        { code: 'JP', name: '兼职/项目', accent: '#f87171', energy_slot: 'evening', description: '兼职、外包、有计划的工作' },
        { code: 'PE', name: '运动健身', accent: '#10b981', energy_slot: 'evening', description: '游泳、瑜伽、跑步等体育活动' },
        { code: 'EA', name: '娱乐休闲', accent: '#84cc16', energy_slot: 'evening', description: '游戏、视频、休闲社交' },
        { code: 'FD', name: '基础作息', accent: '#94a3b8', energy_slot: 'any', description: '洗漱、饮食、休息等基础需求' },
        { code: 'PA', name: '生活事务', accent: '#f59e0b', energy_slot: 'afternoon', description: '就医、报销、日常手续' },
        { code: 'TD', name: '出行/交通', accent: '#eab308', energy_slot: 'any', description: '通勤、地铁、外出移动' },
        { code: 'DDL', name: '截止提醒', accent: '#ef4444', energy_slot: 'morning', description: '重要截止节点提醒' },
      ],
    };

function clonePresetCats(id: string): DraftCategory[] {
  const list = PRESET_DEFINITIONS[id] || PRESET_DEFINITIONS.workplace;
  return list.map((c) => ({ ...c, isNew: false }));
}

const MIGRATE_SKILL_PROMPT = IS_GLOBAL
  ? `Convert my schedules/notes into a ChronoCore import bundle chronocore-bundle-v1.json (schema_version: 1).
Schema:
{
  "schema_version": 1,
  "meta": { "source": "ai-migration", "default_wake_time": "08:00", "default_sleep_time": "23:00" },
  "categories": [{ "code": "WORK", "name": "Deep Work", "accent": "#3b82f6", "energy_slot": "morning", "description": "" }],
  "tasks": [{ "external_id": "unique-key", "date": "YYYY-MM-DD", "title": "Title", "start_min": 540, "end_min": 600, "status": "todo", "category_code": "WORK", "notes": "" }],
  "routines": [],
  "plans": [],
  "memos": []
}
Rules:
1. Output valid JSON only. Never include API keys or passwords.
2. Overnight slots (00:00-03:00 next day) use 1440-1620.
3. Give each task a stable unique external_id for idempotent import.`
  : `请把我提供的历史日程/笔记文件整理为 ChronoCore 三合一标准导入包 chronocore-bundle-v1.json（schema_version: 1）。
字段结构：
{
  "schema_version": 1,
  "meta": { "source": "ai-migration", "default_wake_time": "08:00", "default_sleep_time": "23:00" },
  "categories": [{ "code": "WORK", "name": "深度工作", "accent": "#3b82f6", "energy_slot": "morning", "description": "" }],
  "tasks": [{ "external_id": "unique-key", "date": "YYYY-MM-DD", "title": "标题", "start_min": 540, "end_min": 600, "status": "todo", "category_code": "WORK", "notes": "" }],
  "routines": [],
  "plans": [],
  "memos": []
}
要求：
1. 仅输出合法 JSON，绝不包含任何 API Key 或密码字段；
2. 跨夜时段（次日 00:00~03:00）用 1440~1620 表示；
3. 为每条任务生成稳定唯一的 external_id，便于后续增量合并去重。`;

const STEP_INDEX: Record<OnboardingStep, number> = {
  choice: 1,
  import: 2,
  setup: 2,
  ai: 3,
  guide: 4,
};

interface OnboardingFlowProps {
  onFinished: (opts?: { skipped?: boolean }) => Promise<void>;
  onToast: (msg: string) => void;
}

export default function OnboardingFlow({ onFinished, onToast }: OnboardingFlowProps) {
  const theme = useAlphaTheme();
  const [step, setStep] = useState<OnboardingStep>('choice');
  const [busy, setBusy] = useState(false);

  // Step 2A: Import preview state
  const [selectedFile, setSelectedFile] = useState<{ name: string; sizeKb: number; ext: string } | null>(null);
  const [parsedBundle, setParsedBundle] = useState<ParsedImportBundle | null>(null);
  const [importCatRows, setImportCatRows] = useState<CalibratedCategoryRow[]>([]);
  const [parseError, setParseError] = useState('');
  const [importedDone, setImportedDone] = useState(false);
  const [copiedSkill, setCopiedSkill] = useState(false);

  // Step 2C: Presets, inline category customization & schedule defaults
  const [existingCats, setExistingCats] = useState<Category[]>([]);
  const [presets, setPresets] = useState<CategoryPresetSummary[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('workplace');
  const [showCatEditor, setShowCatEditor] = useState(true);
  const [draftCats, setDraftCats] = useState<DraftCategory[]>(() => clonePresetCats('workplace'));
  const [newCatName, setNewCatName] = useState('');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatAccent, setNewCatAccent] = useState('#3b82f6');
  const [wakeTime, setWakeTime] = useState('08:00');
  const [sleepTime, setSleepTime] = useState('23:00');

  // Step 3: AI config (optional BYOK)
  const [httpPresets, setHttpPresets] = useState<HttpProviderPreset[]>([]);
  const [llmBaseUrl, setLlmBaseUrl] = useState('https://api.deepseek.com/v1');
  const [llmModel, setLlmModel] = useState('deepseek-chat');
  const [apiKey, setApiKey] = useState('');
  const [riskConfirmed, setRiskConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [catRes, setRes, cliRes] = await Promise.all([
        apiFetch<{ categories?: Category[]; presets?: CategoryPresetSummary[] }>('/api/categories').catch(() => ({ categories: [], presets: [] })),
        apiFetch<{ settings: AppSettings }>('/api/settings').catch(() => ({ settings: null })),
        apiFetch<CliStatus>('/api/ai/cli/status').catch(() => null),
      ]);
      if (!active) return;
      if (catRes.categories?.length) {
        setExistingCats(catRes.categories);
      }
      if (catRes.presets?.length) {
        setPresets(catRes.presets);
        const initId = catRes.presets.some((p) => p.id === 'workplace') ? 'workplace' : catRes.presets[0].id;
        setSelectedPresetId(initId);
        setDraftCats(clonePresetCats(initId));
      }
      if (setRes.settings) {
        if (setRes.settings.default_wake_time) setWakeTime(setRes.settings.default_wake_time);
        if (setRes.settings.default_sleep_time) setSleepTime(setRes.settings.default_sleep_time);
        if (setRes.settings.llm_base_url) setLlmBaseUrl(setRes.settings.llm_base_url);
        if (setRes.settings.llm_model) setLlmModel(setRes.settings.llm_model);
      }
      if (cliRes?.http?.presets?.length) {
        setHttpPresets(cliRes.http.presets);
      }
    })();
    return () => { active = false; };
  }, []);

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    setDraftCats(clonePresetCats(id));
  };

  const handleAddDraftCat = () => {
    const name = newCatName.trim();
    if (!name) {
      onToast(L('请输入分类中文名称', 'Please enter a category name'));
      return;
    }
    const rawCode = newCatCode.replace(/^#+/, '').trim().toUpperCase();
    const fallbackCode = `CAT${draftCats.length + 1}`;
    const code = rawCode && /^[A-Z0-9_]{1,12}$/.test(rawCode) ? rawCode : fallbackCode;
    if (draftCats.some((c) => c.code === code)) {
      onToast(L(`代码 #${code} 已存在，请换一个`, `Code #${code} already exists`));
      return;
    }
    setDraftCats((prev) => [
      ...prev,
      { code, name, accent: newCatAccent, energy_slot: 'any', description: '', isNew: true },
    ]);
    setNewCatName('');
    setNewCatCode('');
  };

  const normUrl = llmBaseUrl.trim().replace(/\/+$/, '');
  const activeHttpPreset = httpPresets.find((p) => p.base_url.replace(/\/+$/, '') === normUrl);
  const isOfficial = Boolean(activeHttpPreset?.official);

  const handleCopySkill = async () => {
    try {
      await navigator.clipboard.writeText(MIGRATE_SKILL_PROMPT);
      setCopiedSkill(true);
      onToast(L('已复制迁移 Skill 提示词模板', 'Migration prompt copied'));
      setTimeout(() => setCopiedSkill(false), 2400);
    } catch {
      onToast(L('剪贴板受限，请手动复制', 'Clipboard blocked'));
    }
  };

  const handleSaveBaseSetup = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 1. Apply chosen preset base
      if (presets.length > 0) {
        await apiFetch('/api/categories/apply-preset', {
          method: 'POST',
          body: JSON.stringify({ preset_id: selectedPresetId, mode: 'replace_unused' }),
        });
      }

      // 2. Persist user inline edits / deletions / additions against base preset
      const baseCats = PRESET_DEFINITIONS[selectedPresetId] || PRESET_DEFINITIONS.workplace;
      const baseMap = new Map(baseCats.map((c) => [c.code, c]));
      const draftMap = new Map(draftCats.map((c) => [c.code, c]));

      const ops: Promise<unknown>[] = [
        apiFetch('/api/settings', {
          method: 'PATCH',
          body: JSON.stringify({
            default_wake_time: wakeTime || '08:00',
            default_sleep_time: sleepTime || '23:00',
          }),
        }),
      ];

      for (const b of baseCats) {
        if (!draftMap.has(b.code)) {
          ops.push(apiFetch(`/api/categories/${b.code}`, { method: 'DELETE' }).catch(() => null));
        }
      }

      for (const d of draftCats) {
        const cleanName = d.name.trim() || d.code;
        const base = baseMap.get(d.code);
        if (!base) {
          ops.push(
            apiFetch('/api/categories', {
              method: 'POST',
              body: JSON.stringify({
                code: d.code,
                name: cleanName,
                accent: d.accent,
                energy_slot: d.energy_slot,
                description: d.description,
              }),
            }).catch(() => null)
          );
        } else if (base.name !== cleanName || base.accent.toLowerCase() !== d.accent.toLowerCase()) {
          ops.push(
            apiFetch(`/api/categories/${d.code}`, {
              method: 'PATCH',
              body: JSON.stringify({
                name: cleanName,
                accent: d.accent,
              }),
            }).catch(() => null)
          );
        }
      }

      await Promise.all(ops);
      onToast(L('基础分类与作息已保存', 'Categories & hours saved'));
      setStep('ai');
    } catch (err) {
      onToast(`${L('保存失败：', 'Save failed: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAiConfig = async () => {
    const trimmedKey = apiKey.trim();
    if (trimmedKey && !riskConfirmed) {
      onToast(L('请先勾选 3 条白话知情确认后再保存 Key', 'Please check all 3 consent boxes before saving your API key'));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const patch: Record<string, unknown> = {
        ai_provider: 'http',
        llm_base_url: llmBaseUrl.trim() || 'https://api.deepseek.com/v1',
        llm_model: llmModel.trim() || 'deepseek-chat',
      };
      if (trimmedKey) patch.llm_api_key = trimmedKey;
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onToast(trimmedKey ? L('AI 接口配置已保存', 'AI config saved') : L('已保存默认平台端点（可随时补充 Key）', 'Endpoint saved (add API key anytime)'));
      setStep('guide');
    } catch (err) {
      onToast(`${L('保存 AI 配置失败：', 'Failed to save AI config: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const stepNum = STEP_INDEX[step];

  return (
    <div className="cc-safe-shell fixed inset-0 z-[70] bg-[var(--bg)] text-[var(--fg)] flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 px-3 sm:px-5 py-2.5 border-b border-[var(--border)] bg-[var(--sidebar)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)] shrink-0" />
          <strong className="cc-t-h2 truncate">{L('ChronoCore 初始化', 'ChronoCore Setup')}</strong>
          <span className="cc-t-meta px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] tabular-nums shrink-0">
            {stepNum}/4
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1" title={L('快捷切换主题', 'Switch theme')}>
            {ALPHA_THEMES.map((t) => {
              const active = theme.themeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyAlphaTheme(t.id)}
                  title={t.name}
                  aria-label={L(`切换到 ${t.name}`, `Switch to ${t.name}`)}
                  className={`w-4 h-4 rounded-full border cursor-pointer transition ${
                    active ? 'ring-2 ring-[var(--primary)] ring-offset-1 ring-offset-[var(--sidebar)]' : 'border-white/25 opacity-75 hover:opacity-100'
                  }`}
                  style={{ background: `linear-gradient(135deg, ${t.bg} 45%, ${t.primary} 55%)` }}
                />
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onFinished({ skipped: true })}
            className="cc-btn cc-btn-ghost !py-1 !px-2 !text-[0.7rem]"
          >
            {L('跳过', 'Skip')}
          </button>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="h-[3px] bg-[var(--border-subtle)] shrink-0">
        <div
          className="h-full bg-[var(--primary)] transition-all duration-200"
          style={{ width: `${(stepNum / 4) * 100}%` }}
        />
      </div>

      {/* Scrollable Body */}
      <main className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 flex justify-center">
        <div className="w-full max-w-[34rem] flex flex-col gap-3.5 pb-4">
          {step === 'choice' && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="cc-t-h1 text-[1.2rem]">{L('欢迎使用 ChronoCore', 'Welcome to ChronoCore')}</h1>
                <p className="cc-t-body text-[var(--fg-muted)]">
                  {L('纯本地离线优先的时间管理与 AI 排程副驾。先选一个起步方式：', 'Offline-first personal planner & BYOK AI schedule assistant. Choose how to start:')}
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('setup')}
                  className="cc-card p-4 text-left flex items-start gap-3 hover:border-[var(--primary)] transition cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-lg bg-[var(--primary-soft)] text-[var(--primary)] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="cc-t-h2">{L('全新开始（推荐 · 3 秒选基础配置）', 'Fresh Start (Recommended)')}</div>
                    <div className="cc-t-meta leading-snug">
                      {L('选一套通用分类模板（职场 / 极简 / 科研学生）和默认作息，也可直接微调分类名称与配色。', 'Pick a category preset (Productivity / Academic / Minimal) and default hours.')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setStep('import')}
                  className="cc-card p-4 text-left flex items-start gap-3 hover:border-[var(--primary)] transition cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-lg bg-[var(--card-elev)] text-[var(--fg)] border border-[var(--border)] flex items-center justify-center shrink-0">
                    <FileUp className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="cc-t-h2">{L('有历史数据要导入', 'Import Existing Data')}</div>
                    <div className="cc-t-meta leading-snug">
                      {L('支持准备 JSON / .ics 日程，或一键复制「迁移 Skill 提示词」交给任意大模型把旧笔记洗成标准导入包。', 'Import a local .json / .ics file, or copy a migration prompt for any AI.')}
                    </div>
                  </div>
                </button>
              </div>

              <div className="cc-card p-3 bg-[var(--sidebar)]/70 flex items-start gap-2 cc-t-meta leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
                <span>{L('不配置 AI API Key 也可 100% 离线完整使用日历、待办、备忘录、三层规划与倒计时。', 'Calendar, to-dos, memos, planning, and countdowns work 100% offline without an API key.')}</span>
              </div>
            </>
          )}

          {step === 'import' && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="cc-t-h1">{L('准备历史数据导入', 'Import Your Data')}</h1>
                <p className="cc-t-meta leading-relaxed">
                  {L('可先选取本地 `.json` / `.ics` 预览，或复制迁移 Skill 提示词稍后补导。', 'Pick a local .json / .ics file to preview, or copy the migration prompt.')}
                </p>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-2.5">
                <div className="cc-t-h2">{L('1. 选择本地文件（本机解析与导入）', '1. Choose a Local File')}</div>
                <label className="border border-dashed border-[var(--border)] rounded-lg p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--primary)] transition bg-[var(--bg)]">
                  <Upload className="w-5 h-5 text-[var(--primary)]" />
                  <span className="cc-t-ui">{L('点击选择 `.json` 或 `.ics` 文件', 'Choose a .json or .ics file')}</span>
                  <span className="cc-t-meta">{L('纯端侧本地读取解析，不会上传任何服务器', 'Parsed locally on your device. Never uploaded.')}</span>
                  <input
                    type="file"
                    accept=".json,.ics,application/json,text/calendar,text/plain"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const ext = f.name.split('.').pop()?.toLowerCase() || '';
                      setSelectedFile({
                        name: f.name,
                        sizeKb: Math.max(1, Math.round(f.size / 1024)),
                        ext,
                      });
                      setImportedDone(false);
                      setParseError('');
                      try {
                        const txt = await f.text();
                        const bundle = parseLocalImportText(ext, txt);
                        setParsedBundle(bundle);
                        setImportCatRows(extractImportCategories(bundle, existingCats));
                      } catch (err) {
                        setParsedBundle(null);
                        setImportCatRows([]);
                        setParseError((err as Error).message || L('文件解析失败，请检查 JSON / ICS 格式', 'Failed to parse file. Check JSON / ICS format.'));
                      }
                    }}
                  />
                </label>
                {selectedFile && parseError && (
                  <div className="rounded-lg bg-[var(--danger-soft)]/50 border border-[var(--danger)]/45 p-2.5 cc-t-meta text-[var(--danger)] leading-relaxed">
                    {L('解析', 'Failed to parse')} <strong className="font-mono">{selectedFile.name}</strong>{L(' 失败：', ': ')}{parseError}
                  </div>
                )}
                {selectedFile && parsedBundle && (
                  <div className="rounded-lg bg-[var(--primary-soft)]/45 border border-[var(--primary)]/45 p-2.5 flex flex-col gap-2.5 cc-t-meta text-[var(--fg)] leading-relaxed">
                    <div>
                      {L('已解析', 'Parsed')} <strong className="font-mono">{selectedFile.name}</strong> ({selectedFile.sizeKb} KB):
                      <strong> {parsedBundle.counts.tasks}</strong> {L('条日程/待办', 'tasks')},
                      <strong> {parsedBundle.counts.memos}</strong> {L('条备忘录', 'memos')}
                      {parsedBundle.counts.plans > 0 ? L(`、${parsedBundle.counts.plans} 项规划`, `, ${parsedBundle.counts.plans} plans`) : ''}
                      {parsedBundle.counts.routines > 0 ? L(`、${parsedBundle.counts.routines} 条 Routine`, `, ${parsedBundle.counts.routines} routines`) : ''}
                      {parsedBundle.counts.countdowns > 0 ? L(`、${parsedBundle.counts.countdowns} 项倒计时`, `, ${parsedBundle.counts.countdowns} countdowns`) : ''}
                      {importCatRows.length > 0 ? L(`、${importCatRows.length} 个分类`, `, ${importCatRows.length} categories`) : ''}
                    </div>

                    {!importedDone && importCatRows.length > 0 && (
                      <CategoryColorCalibrator
                        rows={importCatRows}
                        existingCategories={existingCats}
                        onChange={setImportCatRows}
                      />
                    )}

                    {parsedBundle.counts.tasks +
                      parsedBundle.counts.memos +
                      parsedBundle.counts.plans +
                      parsedBundle.counts.routines +
                      parsedBundle.counts.countdowns +
                      importCatRows.length > 0 && !importedDone && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const payload = applyCategoryCalibrationToBundle(parsedBundle, importCatRows);
                            const res = await apiFetch<{
                              ok: boolean;
                              imported?: Record<string, number>;
                              updated?: Record<string, number>;
                            }>('/api/import', {
                              method: 'POST',
                              body: JSON.stringify(payload),
                            });
                            const imp = res.imported || {};
                            const parts: string[] = [];
                            if (imp.tasks) parts.push(L(`${imp.tasks} 条日程`, `${imp.tasks} tasks`));
                            if (imp.memos) parts.push(L(`${imp.memos} 条备忘`, `${imp.memos} memos`));
                            if (imp.plans) parts.push(L(`${imp.plans} 项规划`, `${imp.plans} plans`));
                            if (imp.routines) parts.push(L(`${imp.routines} 条习惯`, `${imp.routines} routines`));
                            if (imp.countdowns) parts.push(L(`${imp.countdowns} 项倒计时`, `${imp.countdowns} countdowns`));
                            if (imp.categories) parts.push(L(`${imp.categories} 个新分类`, `${imp.categories} categories`));
                            setImportedDone(true);
                            onToast(parts.length ? L(`已导入 ${parts.join('、')}`, `Imported ${parts.join(', ')}`) : L('已完成导入校准（无新增记录）', 'Import complete (no new items)'));
                            setStep('ai');
                          } catch (err) {
                            onToast(`${L('导入失败：', 'Import failed: ')}${err instanceof Error ? err.message : String(err)}`);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="cc-btn cc-btn-primary self-start !py-1.5 !px-3"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        {busy ? L('正在写入本地数据库…', 'Importing to local database...') : L('校准并导入到本地数据库', 'Import to Local Database')}
                      </button>
                    )}
                    {importedDone && (
                      <span className="text-[var(--success)] font-semibold">{L('✓ 已完成本地数据写入', '✓ Imported locally')}</span>
                    )}
                  </div>
                )}
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="cc-t-h2">{L('2. AI 迁移 Skill 提示词模板', '2. AI Migration Prompt')}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopySkill()}
                    className="cc-btn cc-btn-primary !py-1 !px-2.5 !text-[0.68rem]"
                  >
                    {copiedSkill ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedSkill ? L('已复制', 'Copied') : L('一键复制', 'Copy Prompt')}
                  </button>
                </div>
                <p className="cc-t-meta leading-relaxed">
                  {L('复制后连同零散 Obsidian YAML / Markdown / CSV 一起发给任意大模型，即可整理为标准导入包（绝不包含 API Key）。', 'Paste this with any Obsidian YAML / Markdown / CSV notes into an AI model to build a clean import bundle (no API keys).')}
                </p>
                <pre className="text-[0.66rem] font-mono bg-[var(--code-bg)] border border-[var(--border)] rounded-lg p-2.5 overflow-x-auto max-h-40 whitespace-pre-wrap break-words text-[var(--fg-muted)]">
                  {MIGRATE_SKILL_PROMPT}
                </pre>
              </div>
            </>
          )}

          {step === 'setup' && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="cc-t-h1">{L('3 秒选择基础配置', 'Quick Setup')}</h1>
                <p className="cc-t-meta">{L('也可先直接下一步，进入后随时在「全局设置 → 规划与作息」中修改。', 'You can change these anytime in Settings → Planning & Hours.')}</p>
              </div>

              <div className="flex flex-col gap-2">
                <span className="cc-t-ui font-semibold text-[var(--fg-muted)]">{L('选择分类预设模板', 'Category Preset')}</span>
                {presets.length === 0 ? (
                  <div className="cc-card p-4 cc-t-meta text-center">{L('正在加载分类预设…', 'Loading presets...')}</div>
                ) : (
                  presets.map((p) => {
                    const active = selectedPresetId === p.id;
                    const previewCats = PRESET_DEFINITIONS[p.id] || [];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPreset(p.id)}
                        className={`cc-card p-3 text-left flex flex-col gap-1.5 cursor-pointer transition ${
                          active ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50' : 'hover:border-[var(--primary)]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="cc-t-h2">{p.name}</span>
                          {active && (
                            <span className="inline-flex items-center gap-0.5 text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--primary)] text-[var(--primary-fg)] font-semibold">
                              <Check className="w-3 h-3" /> {L('已选', 'Selected')}
                            </span>
                          )}
                        </div>
                        <span className="cc-t-meta leading-snug">{p.description}</span>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {(previewCats.length > 0 ? previewCats : p.codes.map((c) => ({ code: c, name: c, accent: '#64748b' }))).map((c) => (
                            <span
                              key={c.code}
                              title={`#${c.code}`}
                              className="inline-flex items-center gap-1 text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] text-[var(--fg)]"
                            >
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.accent }} />
                              <span>{c.name}</span>
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Inline Category Editor */}
              <div className="cc-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowCatEditor((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--card-elev)]/60 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 cc-t-ui font-semibold">
                    {showCatEditor ? <ChevronDown className="w-4 h-4 text-[var(--fg-muted)]" /> : <ChevronRight className="w-4 h-4 text-[var(--fg-muted)]" />}
                    <span>{L(`直接微调分类（改名 / 改色 / 增删 · 当前 ${draftCats.length} 项）`, `Customize categories (${draftCats.length})`)}</span>
                  </span>
                  <span className="cc-t-meta text-[var(--primary)] shrink-0">{showCatEditor ? L('收起', 'Hide') : L('展开', 'Customize')}</span>
                </button>
                {showCatEditor && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                    <div className="flex flex-col gap-1.5">
                      {draftCats.map((c) => (
                        <div key={c.code} className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={c.accent}
                            onChange={(e) =>
                              setDraftCats((prev) =>
                                prev.map((x) => (x.code === c.code ? { ...x, accent: e.target.value } : x))
                              )
                            }
                            className="w-7 h-7 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0"
                            title={L('修改颜色', 'Change color')}
                          />
                          <input
                            type="text"
                            className="cc-input !py-1 !px-2 !text-[0.74rem] flex-1 min-w-0"
                            value={c.name}
                            onChange={(e) =>
                              setDraftCats((prev) =>
                                prev.map((x) => (x.code === c.code ? { ...x, name: e.target.value } : x))
                              )
                            }
                            placeholder={L('分类中文名称', 'Category name')}
                          />
                          <span className="cc-t-meta font-mono shrink-0 hidden sm:inline">#{c.code}</span>
                          <button
                            type="button"
                            onClick={() => setDraftCats((prev) => prev.filter((x) => x.code !== c.code))}
                            title={L('删除分类', 'Delete category')}
                            className="cc-btn cc-btn-ghost !p-1 text-[var(--danger)] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-1.5 flex-wrap">
                      <input
                        type="color"
                        value={newCatAccent}
                        onChange={(e) => setNewCatAccent(e.target.value)}
                        className="w-7 h-7 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0"
                        title={L('新分类颜色', 'New category color')}
                      />
                      <input
                        type="text"
                        className="cc-input !py-1 !px-2 !text-[0.72rem] flex-1 min-w-[7rem]"
                        placeholder={L('新增中文名称（如 深度阅读）', 'New name (e.g. Reading)')}
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDraftCat();
                          }
                        }}
                      />
                      <input
                        type="text"
                        maxLength={12}
                        className="cc-input !py-1 !px-2 !text-[0.72rem] w-20 font-mono uppercase"
                        placeholder={L('代码(选填)', 'CODE')}
                        value={newCatCode}
                        onChange={(e) => setNewCatCode(e.target.value.toUpperCase())}
                      />
                      <button type="button" onClick={handleAddDraftCat} className="cc-btn !py-1 !px-2.5 !text-[0.72rem] shrink-0">
                        <Plus className="w-3.5 h-3.5" /> {L('添加', 'Add')}
                      </button>
                    </div>
                    <div className="cc-t-meta">{L('也可先直接下一步，进入后随时在「全局设置 → 规划与作息」中修改。', 'You can change these anytime in Settings → Planning & Hours.')}</div>
                  </div>
                )}
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-2.5">
                <span className="cc-t-h2">{L('默认作息（供空闲计算与排程参考）', 'Default Hours')}</span>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="cc-t-meta">{L('默认起床时间', 'Wake time')}</span>
                    <input
                      type="time"
                      className="cc-input"
                      value={wakeTime}
                      onChange={(e) => setWakeTime(e.target.value)}
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="cc-t-meta">{L('默认睡觉时间', 'Sleep time')}</span>
                    <input
                      type="time"
                      className="cc-input"
                      value={sleepTime}
                      onChange={(e) => setSleepTime(e.target.value)}
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {step === 'ai' && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="cc-t-h1 flex items-center gap-1.5">
                  <KeyRound className="w-4.5 h-4.5 text-[var(--primary)]" /> {L('AI 接口配置（可选）', 'AI Provider (Optional)')}
                </h1>
                <p className="cc-t-meta leading-relaxed">
                  {L('采用 BYOK 直连模式（自填 API Key，无任何软件中转服务器）。也可以直接跳过，纯离线使用。', 'Bring your own API key (direct connection, zero relay servers). Skip to use 100% offline.')}
                </p>
              </div>

              {httpPresets.length > 0 && (
                <div className="cc-card p-3 flex flex-col gap-2">
                  <span className="cc-t-meta">{L('选择主流平台模板（OpenAI 兼容）', 'OpenAI-compatible presets')}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {httpPresets.map((p) => {
                      const active = activeHttpPreset?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setLlmBaseUrl(p.base_url);
                            if (p.models[0]?.id) setLlmModel(p.models[0].id);
                          }}
                          className={`cc-btn !py-1 !px-2 !text-[0.68rem] ${active ? 'cc-btn-primary' : ''}`}
                        >
                          <span>{p.name}</span>
                          {p.official && (
                            <span
                              className={`text-[0.58rem] px-1 rounded ${
                                active ? 'bg-white/20' : 'bg-[var(--success-soft)] text-[var(--success)]'
                              }`}
                            >
                              {L('官方直连', 'Official')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="cc-card p-3.5 flex flex-col gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">Base URL</span>
                  <input
                    type="text"
                    className="cc-input font-mono"
                    value={llmBaseUrl}
                    onChange={(e) => setLlmBaseUrl(e.target.value)}
                    placeholder="https://api.deepseek.com/v1"
                  />
                </label>
                {!isOfficial && (
                  <div className="text-[0.66rem] text-[var(--amber)] bg-[var(--amber-soft)]/40 border border-[var(--amber)]/40 rounded px-2 py-1">
                    {L('当前为自定义/第三方接口地址，请确认服务商隐私政策，勿发送密码或证件号。', 'Custom endpoint: check the provider privacy policy and never send passwords or secrets.')}
                  </div>
                )}
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('模型名', 'Model ID')}</span>
                  <input
                    type="text"
                    className="cc-input font-mono"
                    value={llmModel}
                    onChange={(e) => setLlmModel(e.target.value)}
                    placeholder="deepseek-chat"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('API Key（可选，留空稍后设置）', 'API Key (optional)')}</span>
                  <input
                    type="password"
                    className="cc-input"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="sk-..."
                  />
                </label>
              </div>

              <label className="cc-card p-3 flex items-start gap-2.5 cursor-pointer bg-[var(--sidebar)]/70">
                <input
                  type="checkbox"
                  checked={riskConfirmed}
                  onChange={(e) => setRiskConfirmed(e.target.checked)}
                  className="mt-1 accent-[var(--primary)] shrink-0"
                />
                <div className="cc-t-meta leading-relaxed text-[var(--fg)]">
                  <strong>{L('3 条白话知情确认', '3 Quick Privacy Notes')}</strong>{L('（填写 Key 时必勾）：', ' (required when saving a key):')}
                  <br />① <strong>{L('直连无中转', 'Direct connection')}</strong>: {L('本软件无服务器，请求直发你填的服务商；', 'No relay servers; requests go straight to your chosen provider.')}
                  <br />② <strong>{L('发送内容透明', 'Transparent context')}</strong>: {L('AI 排程会附带选中日期附近日程与空闲时段；', 'Prompts include nearby tasks and free slots for scheduling.')}
                  <br />③ <strong>{L('风险自担提醒', 'Stay safe')}</strong>: {L('优先官方正规 API，勿在备忘中发送密码或证件号。', 'Use official APIs and avoid sending sensitive secrets in memos.')}
                </div>
              </label>
            </>
          )}

          {step === 'guide' && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="cc-t-h1">{L('使用说明速览', 'Quick Overview')}</h1>
                <p className="cc-t-meta">{L('一屏扫完核心概念，日后随时可点左侧「? 使用说明」（全局设置正上方）查看完整手册。', 'Quick overview. Open User Guide anytime from the left menu.')}</p>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-1.5">
                <div className="cc-t-h2">{L('1. 核心闭环', '1. Core Loop')}</div>
                <div className="cc-t-ui text-[var(--primary)] leading-relaxed">
                  {L('备忘/未定时待办 → 自动/AI 排进空档 → 草案确认入轴 → 未完成顺延与精力复盘', 'Memos / to-dos → schedule into free slots → approve drafts → rollover & review analytics')}
                </div>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-2">
                <div className="cc-t-h2">{L('2. 四个关键概念', '2. Key Concepts')}</div>
                <ul className="flex flex-col gap-1.5 cc-t-meta text-[var(--fg)] leading-snug list-disc pl-4">
                  <li><strong>{L('草案', 'Drafts')}</strong>: {L('AI 或规划生成的待审建议，必须点「确认落库」才会写入日历。', 'Pending suggestions that only write after you tap Approve.')}</li>
                  <li><strong>{L('节律 Routine', 'Routines')}</strong>: {L('按日/周循环的固定习惯，可一键生成当日草案。', 'Recurring daily/weekly habits you can auto-draft in one tap.')}</li>
                  <li><strong>{L('计划 Plan', 'Plans')}</strong>: {L('长短期目标与推进块，拆进每日空档逐步消化。', 'Long/short goals broken into schedulable work blocks.')}</li>
                  <li><strong>{L('顺延', 'Rollover')}</strong>: {L('汇总近 7 天未完成任务，一键移至今天、标为不做或删除。', 'Review unfinished tasks from the last 7 days and move, cancel, or delete.')}</li>
                </ul>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-1.5">
                <div className="cc-t-h2">{L('3. AI 副驾常用话术', '3. Sample AI Prompts')}</div>
                <div className="grid grid-cols-1 gap-1.5 cc-t-meta text-[var(--fg)]">
                  <div className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">{L('「帮我看看今天空闲时段，草拟一份安排」', '"Check my free slots today and draft a balanced schedule."')}</div>
                  <div className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">{L('「记条备忘：周五前检查项目报销单」', '"Save a memo: submit expense receipts before Friday."')}</div>
                  <div className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">{L('「把下午 2 点的评审改到明天上午 10 点」', '"Move today’s 2pm review to tomorrow at 10am."')}</div>
                  <div className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">{L('「梳理近 7 天未完成任务，决定哪些顺延」', '"Review unfinished tasks from the last 7 days."')}</div>
                </div>
              </div>

              <div className="cc-card p-3 bg-[var(--success-soft)]/25 border-[var(--success)]/40 cc-t-meta text-[var(--fg)] flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
                <span>{L('纯本地数据存储 · 不填 API Key 完全离线可用 · 所有 AI 改动经硬审批闸门确认后才会生效。', 'Local-only storage · 100% offline without an API key · Hard approval gate on every AI edit.')}</span>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Bottom Sticky Action Footer */}
      <footer className="shrink-0 px-3 sm:px-5 py-2.5 border-t border-[var(--border)] bg-[var(--sidebar)] flex items-center justify-between gap-2">
        {step === 'choice' ? (
          <div className="cc-t-meta">{L('可随时跳过，日后在全局设置重进引导', 'Skip anytime; replay from Settings later')}</div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (step === 'import') setStep('choice');
              else if (step === 'setup') setStep('choice');
              else if (step === 'ai') setStep('setup');
              else if (step === 'guide') setStep('ai');
            }}
            className="cc-btn"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> {L('上一步', 'Back')}
          </button>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {step === 'import' && (
            <button type="button" onClick={() => setStep('setup')} className="cc-btn cc-btn-primary">
              {L('继续配置分类与作息', 'Next: Categories & Hours')} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {step === 'setup' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveBaseSetup()}
              className="cc-btn cc-btn-primary"
            >
              {busy ? L('保存中…', 'Saving...') : L('下一步', 'Next')} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {step === 'ai' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep('guide')}
                className="cc-btn"
              >
                {L('暂不配置，纯离线使用', 'Skip AI, use offline')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveAiConfig()}
                className="cc-btn cc-btn-primary"
              >
                {busy ? L('保存中…', 'Saving...') : L('保存配置并继续', 'Save & Continue')}
              </button>
            </>
          )}
          {step === 'guide' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onFinished({ skipped: false })}
              className="cc-btn cc-btn-primary !px-4"
            >
              <Check className="w-3.5 h-3.5" /> {L('开始使用 ChronoCore', 'Start Using ChronoCore')}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
