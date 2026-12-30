import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Database, Download, Pencil, Plus, RotateCcw, ShieldCheck, Sliders, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, triggerChronoExport } from '../lib/api';
import { minToDisplayTime, parsePresetTags, readWeekStartPreference, writeWeekStartPreference, type WeekStart } from '../lib/date';
import { APP_PACKAGE_ID, IS_GLOBAL, L } from '../lib/edition';
import { readShowLunarPreference, writeShowLunarPreference } from '../lib/holidays';
import {
  applyCategoryCalibrationToBundle,
  extractImportCategories,
  parseLocalImportText,
  type CalibratedCategoryRow,
  type ParsedImportBundle,
} from '../lib/import_bundle';
import { ALPHA_THEMES, applyAlphaTheme, useAlphaTheme } from '../lib/theme';
import CategoryColorCalibrator from './CategoryColorCalibrator';
import type {
  AppSettings,
  Category,
  CategoryPresetSummary,
  CliStatus,
  EnergySlot,
  HttpProviderPreset,
  Memo,
  Plan,
  Routine,
  Task,
} from '../lib/types';

type SettingsTab = 'display' | 'planning' | 'memo_cd' | 'ai' | 'data' | 'about';

interface SettingsViewProps {
  selectedDate: string;
  categories: Category[];
  onSavedSettings: (settings: AppSettings) => Promise<void>;
  onCategoriesChanged: () => Promise<void>;
  onRestoredAny: () => Promise<void>;
  onToast: (msg: string) => void;
  onOpenOnboarding?: () => void;
}

export default function SettingsView({
  selectedDate,
  categories,
  onSavedSettings,
  onCategoriesChanged,
  onRestoredAny,
  onToast,
  onOpenOnboarding,
}: SettingsViewProps) {
  const theme = useAlphaTheme();
  const [tab, setTab] = useState<SettingsTab>('display');
  const [s, setS] = useState<AppSettings | null>(null);
  const [newApiKey, setNewApiKey] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [trashTab, setTrashTab] = useState<'tasks' | 'memos'>('tasks');
  const [trashTasks, setTrashTasks] = useState<Task[]>([]);
  const [trashMemos, setTrashMemos] = useState<Memo[]>([]);
  const [bkText, setBkText] = useState('');
  const [promptMsg, setPromptMsg] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importBundle, setImportBundle] = useState<ParsedImportBundle | null>(null);
  const [importCatRows, setImportCatRows] = useState<CalibratedCategoryRow[]>([]);
  const [importError, setImportError] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const [catRows, setCatRows] = useState<Category[]>(categories);
  const [catPresets, setCatPresets] = useState<CategoryPresetSummary[]>([]);
  const [httpPresets, setHttpPresets] = useState<HttpProviderPreset[]>([]);
  const [presetMode, setPresetMode] = useState<'merge' | 'replace_unused'>('merge');
  const [showPresets, setShowPresets] = useState(false);
  const [catBusy, setCatBusy] = useState(false);
  const [editingCatCode, setEditingCatCode] = useState<string | null>(null);
  const [editCatDraft, setEditCatDraft] = useState<{ name: string; description: string; accent: string; energy_slot: EnergySlot }>({
    name: '',
    description: '',
    accent: '#3b82f6',
    energy_slot: 'any',
  });
  const [newCat, setNewCat] = useState<{ code: string; name: string; description: string; accent: string; energy_slot: EnergySlot }>({
    code: '',
    name: '',
    description: '',
    accent: '#3b82f6',
    energy_slot: 'any',
  });

  const loadCategoriesMeta = async () => {
    const res = await apiFetch<{ categories: Category[]; presets?: CategoryPresetSummary[] }>('/api/categories');
    setCatRows(res.categories || []);
    setCatPresets(res.presets || []);
  };

  const loadAll = async () => {
    const [setRes, catRes, cliRes, tTrash, mTrash, bkRes] = await Promise.all([
      apiFetch<{ settings: AppSettings }>('/api/settings'),
      apiFetch<{ categories: Category[]; presets?: CategoryPresetSummary[] }>('/api/categories'),
      apiFetch<CliStatus>('/api/ai/cli/status').catch(() => null),
      apiFetch<{ tasks: Task[] }>('/api/tasks/trash'),
      apiFetch<{ memos: Memo[] }>('/api/memos/trash').catch(() => ({ memos: [] })),
      apiFetch<{ backups: { file: string; size_kb: number }[] }>('/api/backups').catch(() => ({ backups: [] })),
    ]);
    setS({
      ...setRes.settings,
      calendar_show_lunar: IS_GLOBAL ? '0' : (setRes.settings.calendar_show_lunar ?? (readShowLunarPreference() ? '1' : '0')),
      calendar_week_start: readWeekStartPreference(setRes.settings.calendar_week_start),
    });
    setCatRows(catRes.categories || []);
    setCatPresets(catRes.presets || []);
    setHttpPresets(cliRes?.http?.presets || []);
    setTrashTasks(tTrash.tasks || []);
    setTrashMemos(mTrash.memos || []);
    setBkText(
      bkRes.backups.length
        ? L(`已有 ${bkRes.backups.length} 份快照，最新：${bkRes.backups[0].file} (${bkRes.backups[0].size_kb} KB)`, `${bkRes.backups.length} snapshots · latest: ${bkRes.backups[0].file} (${bkRes.backups[0].size_kb} KB)`)
        : L('暂无快照备份', 'No snapshots yet')
    );
  };

  const handleApplyPreset = async (preset: CategoryPresetSummary) => {
    const modeLabel = presetMode === 'replace_unused' ? L('替换未使用分类（保留已关联历史数据的旧分类）', 'Replace unused (keep categories with records)') : L('安全合并（保留现有自定义分类）', 'Safe merge (keep custom categories)');
    if (!window.confirm(L(`确认应用分类预设「${preset.name}」？\n模式：${modeLabel}`, `Apply preset "${preset.name}"?\nMode: ${modeLabel}`))) return;
    setCatBusy(true);
    try {
      const res = await apiFetch<{ categories: Category[]; preserved_used_codes?: string[] }>('/api/categories/apply-preset', {
        method: 'POST',
        body: JSON.stringify({ preset_id: preset.id, mode: presetMode }),
      });
      setCatRows(res.categories || []);
      await onCategoriesChanged();
      const preserved = res.preserved_used_codes || [];
      onToast(
        preserved.length
          ? L(`已应用「${preset.name}」，保留已使用旧分类：${preserved.map((c) => `#${c}`).join('、')}`, `Applied "${preset.name}". Preserved: ${preserved.map((c) => `#${c}`).join(', ')}`)
          : L(`已应用预设「${preset.name}」`, `Applied preset "${preset.name}"`)
      );
    } catch (err) {
      onToast(`${L('应用预设失败：', 'Failed to apply preset: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  const handleCreateCategory = async () => {
    const code = newCat.code.replace(/^#+/, '').trim().toUpperCase();
    const name = newCat.name.trim();
    if (!/^[A-Z0-9_]{1,12}$/.test(code)) {
      onToast(L('分类代码须为 1~12 位大写字母、数字或下划线', 'Code must be 1–12 uppercase letters, digits, or underscores'));
      return;
    }
    if (!name) {
      onToast(L('请输入分类名称', 'Please enter a category name'));
      return;
    }
    setCatBusy(true);
    try {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ ...newCat, code, name, description: newCat.description.trim() }),
      });
      setNewCat({ code: '', name: '', description: '', accent: '#3b82f6', energy_slot: 'any' });
      await Promise.all([loadCategoriesMeta(), onCategoriesChanged()]);
      onToast(L(`已新增分类 #${code}`, `Added category #${code}`));
    } catch (err) {
      onToast(`${L('新增失败：', 'Add failed: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  const startEditCategory = (c: Category) => {
    setEditingCatCode(c.code);
    setEditCatDraft({
      name: c.name,
      description: c.description || '',
      accent: c.accent || '#3b82f6',
      energy_slot: c.energy_slot || 'any',
    });
  };

  const saveEditCategory = async (code: string) => {
    if (!editCatDraft.name.trim()) {
      onToast(L('分类名称不能为空', 'Category name cannot be empty'));
      return;
    }
    setCatBusy(true);
    try {
      await apiFetch(`/api/categories/${code}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editCatDraft.name.trim(),
          description: editCatDraft.description.trim(),
          accent: editCatDraft.accent,
          energy_slot: editCatDraft.energy_slot,
        }),
      });
      setEditingCatCode(null);
      await Promise.all([loadCategoriesMeta(), onCategoriesChanged()]);
      onToast(L(`已保存分类 #${code}`, `Saved category #${code}`));
    } catch (err) {
      onToast(`${L('保存失败：', 'Save failed: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  const handleDeleteCategory = async (c: Category) => {
    const usage = c.usage || 0;
    const promptText = usage > 0
      ? L(`分类 #${c.code}（${c.name}）下有关联记录 ${usage} 条。\n删除后这些记录将变为「未分类」，确认继续？`, `Category #${c.code} (${c.name}) has ${usage} linked items.\nDeleting will mark them uncategorized. Continue?`)
      : L(`确认删除分类 #${c.code}（${c.name}）？`, `Delete category #${c.code} (${c.name})?`);
    if (!window.confirm(promptText)) return;
    setCatBusy(true);
    try {
      const qs = usage > 0 ? '?force=1' : '';
      await apiFetch(`/api/categories/${c.code}${qs}`, { method: 'DELETE' });
      if (editingCatCode === c.code) setEditingCatCode(null);
      await Promise.all([loadCategoriesMeta(), onCategoriesChanged()]);
      onToast(usage > 0 ? L(`已删除 #${c.code}（已解绑 ${usage} 条记录）`, `Deleted #${c.code} (${usage} items unbound)`) : L(`已删除 #${c.code}`, `Deleted #${c.code}`));
    } catch (err) {
      onToast(`${L('删除失败：', 'Delete failed: ')}${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const saveSettings = async () => {
    if (!s || saving) return;
    setSaving(true);
    try {
      const showLunarVal = s.calendar_show_lunar ?? '1';
      writeShowLunarPreference(showLunarVal !== '0');
      const patch: Record<string, unknown> = {
        default_wake_time: s.default_wake_time,
        default_sleep_time: s.default_sleep_time,
        daily_max_minutes: s.daily_max_minutes,
        task_buffer_min: s.task_buffer_min,
        max_plans_per_day: s.max_plans_per_day,
        ai_provider: 'http',
        llm_base_url: s.llm_base_url,
        llm_model: s.llm_model,
        timeline_start_min: s.timeline_start_min,
        timeline_end_min: s.timeline_end_min,
        timeline_default_zoomed: s.timeline_default_zoomed,
        timeline_default_collapsed: s.timeline_default_collapsed,
        timeline_show_events: s.timeline_show_events,
        calendar_show_lunar: showLunarVal,
        memo_preset_tags: s.memo_preset_tags,
        memo_stale_days: s.memo_stale_days,
        countdown_remind_before_days: s.countdown_remind_before_days,
        notifications_enabled: s.notifications_enabled,
      };
      if (newApiKey.trim()) patch.llm_api_key = newApiKey.trim();
      const res = await apiFetch<{ settings: AppSettings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNewApiKey('');
      const mergedSettings: AppSettings = {
        ...res.settings,
        calendar_show_lunar: res.settings.calendar_show_lunar ?? showLunarVal,
      };
      setS(mergedSettings);
      if (s.calendar_week_start === 'sunday' || s.calendar_week_start === 'monday') {
        writeWeekStartPreference(s.calendar_week_start);
      }
      onToast(L('全局设置已保存', 'Settings saved'));
      await onSavedSettings(mergedSettings);
    } finally {
      setSaving(false);
    }
  };

  const presetTags = parsePresetTags(s?.memo_preset_tags);
  const addPresetTag = () => {
    const clean = newTagInput.replace(/^#+/, '').trim();
    if (!clean || !s) return;
    if (!presetTags.includes(clean)) {
      setS({ ...s, memo_preset_tags: JSON.stringify([...presetTags, clean]) });
    }
    setNewTagInput('');
  };
  const removePresetTag = (tg: string) => {
    if (!s) return;
    setS({ ...s, memo_preset_tags: JSON.stringify(presetTags.filter((x) => x !== tg)) });
  };

  const backupNow = async () => {
    const res = await apiFetch<{ file: string; size_kb: number; total_backups: number }>('/api/backup', { method: 'POST' });
    setBkText(L(`✓ 已创建快照：${res.file} (${res.size_kb} KB，共 ${res.total_backups} 份)`, `✓ Snapshot saved: ${res.file} (${res.size_kb} KB, ${res.total_backups} total)`));
    onToast(L(`快照已保存 (${res.size_kb} KB)`, `Snapshot saved (${res.size_kb} KB)`));
  };

  const copyPrompt = async () => {
    const ctx = await apiFetch<{
      date: string;
      free_slots_by_date: Record<string, { start_time: string; end_time: string }[]>;
      tasks: Task[];
      routines: (Routine & { matches_today?: boolean })[];
      plans: { short: Plan[] };
    }>(`/api/ai/context?date=${selectedDate}&days=3`);
    const lines = [
      L(`你是我的 ChronoCore 时间规划助手。请基于以下上下文先提出变更提案（后端已开启硬审批闸门，需我确认后落库）。`, `You are my ChronoCore schedule assistant. Propose changes as diff previews (approval gate is enabled).`),
      L(`【空闲】${Object.entries(ctx.free_slots_by_date || {}).map(([d, sl]) => `${d}: ${sl.map((x) => `${x.start_time}-${x.end_time}`).join(',') || '满'}`).join(' | ')}`, `[Free] ${Object.entries(ctx.free_slots_by_date || {}).map(([d, sl]) => `${d}: ${sl.map((x) => `${x.start_time}-${x.end_time}`).join(',') || 'full'}`).join(' | ')}`),
      L(`【日程】${ctx.tasks.map((t) => `${t.date} ${t.start_time || '未定时'}-${t.end_time || ''} ${t.title}`).join('；') || '无'}`, `[Tasks] ${ctx.tasks.map((t) => `${t.date} ${t.start_time || 'unscheduled'}-${t.end_time || ''} ${t.title}`).join('; ') || 'none'}`),
      L(`【Routine】${ctx.routines.filter((r) => r.matches_today).map((r) => `${r.title}(${r.duration_min}m)`).join('、') || '无'}`, `[Routines] ${ctx.routines.filter((r) => r.matches_today).map((r) => `${r.title}(${r.duration_min}m)`).join(', ') || 'none'}`),
      L(`【短期计划】${ctx.plans.short.map((p) => `[P${p.priority}] ${p.title}(${p.chunk_min}m)`).join('、') || '无'}`, `[Plans] ${ctx.plans.short.map((p) => `[P${p.priority}] ${p.title}(${p.chunk_min}m)`).join(', ') || 'none'}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setPromptMsg(L('✓ 已复制', '✓ Copied'));
    } catch {
      setPromptMsg(L('剪贴板受限', 'Clipboard blocked'));
    }
  };

  const tlStart = Number(s?.timeline_start_min ?? 420);
  const tlEnd = Number(s?.timeline_end_min ?? 1620);

  return (
    <div id="view-settings" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Header + 5 Group Tabs */}
      <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-[var(--border)] bg-[var(--sidebar)] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--primary)]" />
            <strong className="cc-t-h1">{L('全局设置', 'Settings')}</strong>
          </div>
          {s && tab !== 'data' && tab !== 'about' && (
            <button type="button" disabled={saving} onClick={() => void saveSettings()} className="cc-btn cc-btn-primary">
              {saving ? L('保存中…', 'Saving...') : L('保存全部设置', 'Save All Settings')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {([
            { id: 'display', label: L('显示与时间轴', 'Display & Timeline') },
            { id: 'planning', label: L('规划与作息', 'Planning & Hours') },
            { id: 'memo_cd', label: L('备忘与倒计时', 'Memos & Countdowns') },
            { id: 'ai', label: L('AI 与审批', 'AI & Approval') },
            { id: 'data', label: L('数据与回收站', 'Data & Trash') },
            { id: 'about', label: L('关于', 'About') },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`cc-btn !py-1 !px-2 !text-[0.7rem] shrink-0 ${
                tab === t.id ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3 max-w-[48rem] [container-type:inline-size]">
        {!s ? (
          <div className="cc-card p-6 text-center cc-t-meta">{L('正在加载设置…', 'Loading settings...')}</div>
        ) : tab === 'display' ? (
          <>
            {/* [Release专属 · release] {L('外观主题与字号缩放', 'Appearance & Scale')}样式库面板（独立安装包保留；R2 反补自用分支时剥离此卡片） */}
            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="cc-t-h2">{L('外观主题与字号缩放', 'Appearance & Scale')}</div>
                <div className="flex items-center gap-2">
                  {onOpenOnboarding && (
                    <button
                      type="button"
                      onClick={onOpenOnboarding}
                      className="cc-btn !py-0.5 !px-2 !text-[0.64rem]"
                    >
                      {L('重新体验初始化引导', 'Replay Onboarding')}
                    </button>
                  )}
                  <span className="cc-t-meta">{L('即时生效并保存在本机', 'Saved locally & applied immediately')}</span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="cc-t-ui text-[var(--fg-muted)]">{L('配色主题（5 套）', 'Color Theme (5)')}</span>
                <div className="grid grid-cols-2 @[460px]:grid-cols-3 gap-1.5">
                  {ALPHA_THEMES.map((t) => {
                    const active = theme.themeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => applyAlphaTheme(t.id)}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left cursor-pointer transition ${
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] font-semibold'
                            : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--primary)]/50'
                        }`}
                      >
                        <span className="inline-flex items-center shrink-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/25"
                            style={{ backgroundColor: t.bg }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/25 -ml-1.5"
                            style={{ backgroundColor: t.primary }}
                          />
                        </span>
                        <span className="min-w-0 flex-1 truncate cc-t-ui">{t.name}</span>
                        <span className="cc-t-meta shrink-0">{t.mode === 'dark' ? L('深', 'Dark') : L('浅', 'Light')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="cc-t-ui text-[var(--fg-muted)]">
                    {L('全局字号缩放：', 'Font Scale: ')}<strong className="text-[var(--fg)] tabular-nums">{Math.round(theme.scale * 100)}%</strong>
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    {[0.85, 0.95, 1.0, 1.1, 1.2].map((val) => {
                      const active = Math.abs(theme.scale - val) < 0.01;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => applyAlphaTheme(theme.themeId, val)}
                          className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] tabular-nums ${
                            active ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''
                          }`}
                        >
                          {Math.round(val * 100)}%
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => applyAlphaTheme(theme.themeId, 1.0, 7)}
                      className="cc-btn cc-btn-ghost !py-0.5 !px-1.5 !text-[0.64rem]"
                    >
                      {L('恢复默认', 'Reset')}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={Math.min(1.3, Math.max(0.8, theme.scale))}
                  onChange={(e) => applyAlphaTheme(theme.themeId, Number(e.target.value))}
                  className="w-full accent-[var(--primary)] cursor-pointer"
                />
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="cc-t-ui text-[var(--fg-muted)]">
                    {L('边框对比度：', 'Border Contrast: ')}<strong className="text-[var(--fg)] tabular-nums">{theme.borderPct}%</strong>
                  </span>
                  <span className="cc-t-meta">{L('默认 7%', 'Default 7%')}</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={12}
                  step={1}
                  value={Math.min(12, Math.max(4, theme.borderPct))}
                  onChange={(e) => applyAlphaTheme(theme.themeId, undefined, Number(e.target.value))}
                  className="w-full accent-[var(--primary)] cursor-pointer"
                />
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">{L('时间轴显示范围（与作息窗口解耦）', 'Timeline Display Range')}</div>
              <p className="cc-t-meta">
                {L(`默认显示 ${minToDisplayTime(tlStart)} ~ ${minToDisplayTime(tlEnd)}，支持延展至次日凌晨 03:00（1620 分钟），不会强迫 AI 将自动排程排入凌晨。`, `Displays ${minToDisplayTime(tlStart)} – ${minToDisplayTime(tlEnd)} (supports overnight up to +1d 03:00 without forcing AI to schedule late at night).`)}
              </p>
              <div className="grid grid-cols-1 @[460px]:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-ui text-[var(--fg-muted)]">{L('时间轴起始：', 'Start: ')}{minToDisplayTime(tlStart)}</span>
                  <select
                    className="cc-input"
                    value={s.timeline_start_min}
                    onChange={(e) => setS({ ...s, timeline_start_min: e.target.value })}
                  >
                    {[0, 300, 360, 420, 480, 540, 600].map((m) => (
                      <option key={m} value={String(m)}>{minToDisplayTime(m)}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-ui text-[var(--fg-muted)]">{L('时间轴结束：', 'End: ')}{minToDisplayTime(tlEnd)}</span>
                  <select
                    className="cc-input"
                    value={s.timeline_end_min}
                    onChange={(e) => setS({ ...s, timeline_end_min: e.target.value })}
                  >
                    {[1200, 1320, 1380, 1440, 1500, 1560, 1620, 1680, 1740].map((m) => (
                      <option key={m} value={String(m)}>{minToDisplayTime(m)}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <label className="flex items-center gap-2 cc-t-ui cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.timeline_default_zoomed === '1'}
                    onChange={(e) => setS({ ...s, timeline_default_zoomed: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)]"
                  />
                  <span>{L('默认以「缩小到全图」模式打开时间轴（未勾选则默认每小时固定 30px）', 'Fit horizontal timeline to screen by default (unchecked: 30px/h)')}</span>
                </label>
                <label className="flex items-center gap-2 cc-t-ui cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.timeline_default_collapsed === '1'}
                    onChange={(e) => setS({ ...s, timeline_default_collapsed: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)]"
                  />
                  <span>{L('基础视图默认收起底部时间轴（让出全部高度给月历）', 'Collapse bottom timeline by default in Split view')}</span>
                </label>
                {!IS_GLOBAL && (
                  <label className="flex items-center gap-2 cc-t-ui cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.calendar_show_lunar !== '0'}
                      onChange={(e) => setS({ ...s, calendar_show_lunar: e.target.checked ? '1' : '0' })}
                      className="accent-[var(--primary)]"
                    />
                    <span>在日历视图显示农历（纯离线计算，含中西方常见节日）</span>
                  </label>
                )}
                <div className="flex items-center justify-between gap-2 cc-t-ui pt-1">
                  <span>{L('每周起始日', 'Week starts on')}</span>
                  <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden">
                    {(['sunday', 'monday'] as WeekStart[]).map((ws) => {
                      const active = readWeekStartPreference(s.calendar_week_start) === ws;
                      return (
                        <button
                          key={ws}
                          type="button"
                          onClick={() => {
                            writeWeekStartPreference(ws);
                            setS({ ...s, calendar_week_start: ws });
                          }}
                          className={`px-2.5 py-1 text-[0.72rem] cursor-pointer ${
                            active
                              ? 'bg-[var(--primary)] text-white font-semibold'
                              : 'bg-[var(--card)] text-[var(--fg-muted)] hover:bg-[var(--card-elev)]'
                          }`}
                        >
                          {ws === 'sunday' ? L('周日', 'Sunday') : L('周一', 'Monday')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : tab === 'planning' ? (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">{L('默认作息与排程参数（供空闲计算与 AI 排程参考）', 'Default Hours & Scheduling')}</div>
              <div className="grid grid-cols-2 @[580px]:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('默认起床', 'Wake time')}</span>
                  <input type="time" className="cc-input" value={s.default_wake_time} onChange={(e) => setS({ ...s, default_wake_time: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('默认睡觉', 'Sleep time')}</span>
                  <input type="time" className="cc-input" value={s.default_sleep_time} onChange={(e) => setS({ ...s, default_sleep_time: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('每日上限(分)', 'Daily cap (m)')}</span>
                  <input type="number" className="cc-input" value={s.daily_max_minutes} onChange={(e) => setS({ ...s, daily_max_minutes: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('任务缓冲(分)', 'Buffer (m)')}</span>
                  <input type="number" className="cc-input" value={s.task_buffer_min} onChange={(e) => setS({ ...s, task_buffer_min: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('日最大计划数', 'Max plans/day')}</span>
                  <input type="number" className="cc-input" value={s.max_plans_per_day} onChange={(e) => setS({ ...s, max_plans_per_day: e.target.value })} />
                </label>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="cc-t-h2">{L('分类代码索引管理（自动注入 AI 提示词）', 'Categories (auto-injected into AI prompt)')}</div>
                <p className="cc-t-meta">
                  {L('分类表是 AI 提示词的唯一索引源（', 'Categories are injected directly into the AI prompt via ')}<code>{'{{CATEGORIES}}'}</code>{L(' 动态注入）。修改、增删或切换预设后，下一轮对话立即生效。', '. Changes apply on the next AI turn.')}
                </p>
              </div>

              {/* Preset Templates Bar (Release edition: collapsed by default; strip on R2 cherry-pick to personal master) */}
              {catPresets.length > 0 && (
                <div className="rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowPresets((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--card)]/60 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 cc-t-ui font-medium min-w-0 truncate">
                      {showPresets ? <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />}
                      <span className="truncate">{L(`一键预设模板（${catPresets.length} 套）`, `Presets (${catPresets.length})`)}</span>
                    </span>
                    <span className="cc-t-meta text-[var(--primary)] shrink-0">{showPresets ? L('收起', 'Hide') : L('展开切换', 'Browse')}</span>
                  </button>
                  {showPresets && (
                    <div className="flex flex-col gap-2 px-2.5 pb-2.5 pt-1.5 border-t border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="cc-t-meta">{L('切换模式', 'Mode')}</span>
                        <select
                          className="cc-input !py-0.5 !px-1.5 !text-[0.68rem]"
                          value={presetMode}
                          onChange={(e) => setPresetMode(e.target.value as 'merge' | 'replace_unused')}
                        >
                          <option value="merge">{L('安全合并（保留现有自定义）', 'Safe merge (keep custom)')}</option>
                          <option value="replace_unused">{L('替换未使用分类（保留有数据旧项）', 'Replace unused (keep used)')}</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-1 @[580px]:grid-cols-3 gap-2">
                        {catPresets.map((p) => (
                          <div key={p.id} className="flex flex-col gap-1.5 p-2.5 rounded border border-[var(--border)] bg-[var(--card)]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="cc-t-ui font-semibold">{p.name}</span>
                              <button
                                type="button"
                                disabled={catBusy}
                                onClick={() => void handleApplyPreset(p)}
                                className="cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0"
                              >
                                {L('应用', 'Apply')}
                              </button>
                            </div>
                            <span className="text-[0.66rem] text-[var(--fg-muted)] leading-snug">{p.description}</span>
                            <span className="text-[0.62rem] font-mono text-[var(--fg-muted)]">{p.codes.join(' · ')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Category List */}
              <div className="flex flex-col gap-1.5">
                {catRows.map((c) => {
                  const isEditing = editingCatCode === c.code;
                  const usage = c.usage || 0;
                  return (
                    <div key={c.code} className="flex flex-col gap-1.5 px-2 py-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">
                      {isEditing ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <input
                              type="color"
                              value={editCatDraft.accent}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, accent: e.target.value })}
                              className="w-6 h-6 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0"
                              title={L('主题色（保存时自动推导深浅底色）', 'Accent color')}
                            />
                            <span className="font-mono text-[0.72rem] font-bold w-14 shrink-0">#{c.code}</span>
                            <input
                              type="text"
                              className="cc-input !py-0.5 !px-1.5 !text-[0.72rem] flex-1 min-w-[8rem]"
                              value={editCatDraft.name}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, name: e.target.value })}
                              placeholder={L('分类名称', 'Category name')}
                            />
                            <select
                              className="cc-input !py-0.5 !px-1.5 !text-[0.68rem]"
                              value={editCatDraft.energy_slot}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, energy_slot: e.target.value as EnergySlot })}
                            >
                              <option value="any">{L('弹性', 'Flexible')}</option>
                              <option value="morning">{L('上午', 'Morning')}</option>
                              <option value="afternoon">{L('下午', 'Afternoon')}</option>
                              <option value="evening">{L('晚间', 'Evening')}</option>
                            </select>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] flex-1 min-w-0"
                              value={editCatDraft.description}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, description: e.target.value })}
                              placeholder={L('分类说明（会注入 AI 提示词帮助准确归类）', 'Description (helps AI categorize)')}
                            />
                            <button
                              type="button"
                              disabled={catBusy}
                              onClick={() => void saveEditCategory(c.code)}
                              className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                            >
                              <Check className="w-3 h-3" /> {L('保存', 'Save')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatCode(null)}
                              className="cc-btn cc-btn-ghost !p-1"
                              title={L('取消', 'Cancel')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap @[520px]:flex-nowrap">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.accent }} />
                            <span className="font-mono text-[0.72rem] font-bold shrink-0">#{c.code}</span>
                            <div className="flex-1 min-w-0 flex flex-col">
                              <span className="cc-t-ui truncate">{c.name}</span>
                              {c.description && <span className="text-[0.64rem] text-[var(--fg-muted)] truncate">{c.description}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border-subtle)] text-[var(--fg-muted)] shrink-0 tabular-nums">
                              {usage > 0 ? L(`${usage}条`, `${usage}`) : L('未用', '0')}
                            </span>
                            <select
                              className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0"
                              value={c.energy_slot}
                              disabled={catBusy}
                              onChange={async (e) => {
                                await apiFetch(`/api/categories/${c.code}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ energy_slot: e.target.value }),
                                });
                                await Promise.all([loadCategoriesMeta(), onCategoriesChanged()]);
                                onToast(L(`已更新 #${c.code} 精力时段`, `Updated #${c.code} slot`));
                              }}
                            >
                              <option value="any">{L('弹性', 'Flexible')}</option>
                              <option value="morning">{L('上午', 'Morning')}</option>
                              <option value="afternoon">{L('下午', 'Afternoon')}</option>
                              <option value="evening">{L('晚间', 'Evening')}</option>
                            </select>
                            <button type="button" onClick={() => startEditCategory(c)} className="cc-btn cc-btn-ghost !p-1 shrink-0" title={L('编辑名称/说明/颜色', 'Edit category')}>
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={catBusy}
                              onClick={() => void handleDeleteCategory(c)}
                              className="cc-btn cc-btn-ghost !p-1 shrink-0 text-[var(--danger)]"
                              title={L('删除分类', 'Delete category')}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add Custom Category Form */}
              <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                <div className="cc-t-meta font-medium">{L('新增自定义分类', 'Add Custom Category')}</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="color"
                    value={newCat.accent}
                    onChange={(e) => setNewCat({ ...newCat, accent: e.target.value })}
                    className="w-7 h-7 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0"
                    title={L('主题色', 'Accent color')}
                  />
                  <input
                    type="text"
                    maxLength={12}
                    className="cc-input !py-1 !px-1.5 !text-[0.72rem] w-24 font-mono uppercase"
                    placeholder={L('代码如 READ', 'Code e.g. READ')}
                    value={newCat.code}
                    onChange={(e) => setNewCat({ ...newCat, code: e.target.value.toUpperCase() })}
                  />
                  <input
                    type="text"
                    className="cc-input !py-1 !px-1.5 !text-[0.72rem] flex-1 min-w-[7rem]"
                    placeholder={L('名称（如 深度阅读）', 'Name (e.g. Reading)')}
                    value={newCat.name}
                    onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                  />
                  <select
                    className="cc-input !py-1 !px-1.5 !text-[0.7rem]"
                    value={newCat.energy_slot}
                    onChange={(e) => setNewCat({ ...newCat, energy_slot: e.target.value as EnergySlot })}
                  >
                    <option value="any">{L('弹性', 'Flexible')}</option>
                    <option value="morning">{L('上午', 'Morning')}</option>
                    <option value="afternoon">{L('下午', 'Afternoon')}</option>
                    <option value="evening">{L('晚间', 'Evening')}</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    className="cc-input !py-1 !px-1.5 !text-[0.7rem] flex-1 min-w-0"
                    placeholder={L('可选说明（帮助 AI 准确归类）', 'Optional description')}
                    value={newCat.description}
                    onChange={(e) => setNewCat({ ...newCat, description: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateCategory(); } }}
                  />
                  <button
                    type="button"
                    disabled={catBusy}
                    onClick={() => void handleCreateCategory()}
                    className="cc-btn cc-btn-primary !py-1 !px-2.5 !text-[0.7rem] shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> {L('添加', 'Add')}
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : tab === 'memo_cd' ? (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="cc-t-h2">{L('备忘录预设常用标签', 'Default Memo Tags')}</div>
              <div className="flex flex-wrap gap-1.5">
                {presetTags.map((tg) => (
                  <span key={tg} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary-soft)] border border-[var(--primary)]/40 text-[var(--primary)] text-[0.72rem] font-medium">
                    #{tg}
                    <button type="button" onClick={() => removePresetTag(tg)} className="cursor-pointer bg-transparent border-0 p-0 text-[var(--primary)]">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  className="cc-input flex-1"
                  placeholder={L('新增预设标签（如：项目细节）', 'Add tag (e.g. Ideas)')}
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPresetTag(); } }}
                />
                <button type="button" onClick={addPresetTag} className="cc-btn">
                  <Plus className="w-3.5 h-3.5" /> {L('添加', 'Add')}
                </button>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">{L('再推送与倒计时预警阈值', 'Reminders & Thresholds')}</div>
              <div className="grid grid-cols-1 @[460px]:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('备忘录默认久置再推送天数（超期未处理自动浮出审核页）', 'Stale memo review interval (days)')}</span>
                  <input type="number" min={1} max={365} className="cc-input" value={s.memo_stale_days} onChange={(e) => setS({ ...s, memo_stale_days: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">{L('倒计时默认临期预警天数', 'Countdown warning lead time (days)')}</span>
                  <input type="number" min={0} max={365} className="cc-input" value={s.countdown_remind_before_days} onChange={(e) => setS({ ...s, countdown_remind_before_days: e.target.value })} />
                </label>
              </div>
            </div>
          </>
        ) : tab === 'ai' ? (
          <>
            <div className="cc-card p-3.5 border-[var(--success)]/45 bg-[var(--success-soft)]/35 flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[var(--success)] shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <div className="cc-t-h2 text-[var(--success)]">{L('后端硬审批闸门已永久开启', 'Approval Gate Always On')}</div>
                <p className="cc-t-ui text-[var(--fg)]">
                  {L('无论内部 AI 对话还是外部 ', 'No AI chat or external API call can modify your data directly. Every change enters ')}<code>ai_change_proposals</code>{L(' 预览队列，经你在卡片上手动点击「确认落库」才会生效。', ' as a preview card and requires your manual approval.')}
                </p>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="cc-t-h2">{L('历史数据只读查询与严格读审批', 'Read-Only History Queries')}</div>
                  <p className="cc-t-meta leading-relaxed">
                    {L('AI 现可通过 7 类受控只读工具检索任意历史/远期时段（日程、精力统计、备忘、计划与 Routine、倒计时及打卡、作息记录、生活事件），代码层永久隔离 API Key 与系统配置表。', 'AI can query history across 7 read-only tools (tasks, stats, memos, plans/routines, countdowns, day records, life events). API keys and system tables are permanently isolated.')}
                  </p>
                </div>
                <label className="flex items-center gap-2 shrink-0 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={s.ai_strict_read_approval === '1'}
                    onChange={(e) => setS({ ...s, ai_strict_read_approval: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)] w-4 h-4 cursor-pointer"
                  />
                  <span className="cc-t-ui font-medium whitespace-nowrap">{L('严格读审批', 'Strict read approval')}</span>
                </label>
              </div>
              <div className="text-[0.68rem] text-[var(--fg-muted)] bg-[var(--bg)] border border-[var(--border-subtle)] rounded px-2.5 py-1.5">
                {s.ai_strict_read_approval === '1'
                  ? L('已开启严格读审批：每当 AI 需要跨时段查询历史数据时，会先弹出「数据读取确认卡」，由你点击「允许读取并继续」后才执行查询并回答。', 'Strict read approval ON: AI asks for your confirmation before executing any read-only history query.')
                  : L('当前为默认自动只读模式：AI 可在单轮对话内最多自动执行 3 轮受控只读查询，并在回复底部附带可折叠的「查询溯源」胶囊。保存设置后立即生效。', 'Auto read-only ON: AI can run up to 3 read-only queries per turn with collapsible query trace badges.')}
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="cc-t-h2">{L('AI 接口配置（OpenAI 兼容 · BYOK 直连）', 'AI Provider (OpenAI-Compatible BYOK)')}</div>
              {(() => {
                const normUrl = (s.llm_base_url || '').trim().replace(/\/+$/, '');
                const activePreset = httpPresets.find((p) => p.base_url.replace(/\/+$/, '') === normUrl);
                const isOfficial = Boolean(activePreset?.official);
                return (
                  <>
                    {httpPresets.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="cc-t-meta">{L('7 大主流平台一键预设（OpenAI 兼容 · 自填 Key）', 'Provider presets (bring your own API key)')}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {httpPresets.map((p) => {
                            const selected = activePreset?.id === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                title={p.note}
                                onClick={() => setS({ ...s, ai_provider: 'http', llm_base_url: p.base_url, llm_model: p.models[0]?.id || s.llm_model })}
                                className={`cc-btn !py-1 !px-2 !text-[0.68rem] ${selected ? 'cc-btn-primary' : ''}`}
                              >
                                <span>{p.name}</span>
                                {p.official && (
                                  <span className={`text-[0.58rem] px-1 rounded ${selected ? 'bg-white/20' : 'bg-[var(--success-soft)] text-[var(--success)]'}`}>
                                    {L('官方直连', 'Official')}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {activePreset?.note && (
                          <div className="text-[0.66rem] text-[var(--fg-muted)]">{activePreset.note}</div>
                        )}
                        {activePreset && activePreset.models.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[0.64rem] text-[var(--fg-muted)] mr-0.5">{L('推荐模型：', 'Models: ')}</span>
                            {activePreset.models.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setS({ ...s, ai_provider: 'http', llm_model: m.id })}
                                className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] font-mono ${s.llm_model === m.id ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''}`}
                              >
                                {m.id}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-1 @[580px]:grid-cols-3 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="cc-t-meta">{L('HTTP 模型名', 'Model ID')}</span>
                        <input
                          list="httpModelListS"
                          className="cc-input"
                          value={s.llm_model}
                          onChange={(e) => setS({ ...s, llm_model: e.target.value })}
                        />
                        <datalist id="httpModelListS">
                          {(activePreset?.models || []).map((m) => (
                            <option key={m.id} value={m.id}>{m.label}</option>
                          ))}
                        </datalist>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="cc-t-meta">HTTP Base URL</span>
                        <input className="cc-input" value={s.llm_base_url} onChange={(e) => setS({ ...s, llm_base_url: e.target.value })} />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className={`cc-t-meta ${s.llm_api_key_set ? '' : '!text-[var(--amber)] font-semibold'}`}>
                          {L(`API Key（${s.llm_api_key_set ? '已保存，留空不覆盖' : '未填写'}）`, `API Key (${s.llm_api_key_set ? 'saved; leave blank to keep' : 'not set'})`)}
                        </span>
                        <input type="password" className="cc-input" placeholder="sk-..." value={newApiKey} onChange={(e) => setNewApiKey(e.target.value)} />
                      </label>
                    </div>
                    {!isOfficial && (
                      <div className="text-[0.66rem] text-[var(--amber)] bg-[var(--amber-soft)]/40 border border-[var(--amber)]/40 rounded px-2 py-1">
                        {L('当前为自定义/第三方接口地址，请确认服务商隐私政策，勿发送密码或证件号。', 'Custom endpoint: check the provider privacy policy and never send secrets.')}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </>
        ) : tab === 'data' ? (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="cc-t-h2">{L('数据备份、导出与导入', 'Backup, Export & Import')}</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void backupNow()} className="cc-btn"><Database className="w-3.5 h-3.5" /> {L('立即快照备份', 'Create Snapshot')}</button>
                <button type="button" onClick={() => void triggerChronoExport('md').catch((e: Error) => onToast(e.message))} className="cc-btn"><Download className="w-3.5 h-3.5" /> Markdown</button>
                <button type="button" onClick={() => void triggerChronoExport('json').catch((e: Error) => onToast(e.message))} className="cc-btn"><Download className="w-3.5 h-3.5" /> {L('全量 JSON', 'Export JSON')}</button>
                <label className="cc-btn cc-btn-primary cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {L('导入 JSON / ICS', 'Import JSON / ICS')}
                  <input
                    type="file"
                    accept=".json,.ics,application/json,text/calendar,text/plain"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const ext = f.name.split('.').pop()?.toLowerCase() || '';
                      setImportFileName(f.name);
                      setImportError('');
                      try {
                        const txt = await f.text();
                        const bundle = parseLocalImportText(ext, txt);
                        setImportBundle(bundle);
                        setImportCatRows(extractImportCategories(bundle, catRows));
                      } catch (err) {
                        setImportBundle(null);
                        setImportCatRows([]);
                        setImportError(err instanceof Error ? err.message : L('文件解析失败，请检查 JSON / ICS 格式', 'Failed to parse file. Check JSON / ICS format.'));
                      }
                    }}
                  />
                </label>
                <button type="button" onClick={() => void copyPrompt()} className="cc-btn"><Copy className="w-3.5 h-3.5" /> {L('复制 AI 排程上下文', 'Copy AI Context')}</button>
              </div>
              <div className="cc-t-meta">{[bkText, promptMsg].filter(Boolean).join(' · ')}</div>

              {importError && (
                <div className="rounded-lg bg-[var(--danger-soft)]/50 border border-[var(--danger)]/45 p-2.5 cc-t-meta text-[var(--danger)]">
                  {L('解析', 'Failed to parse')} <strong className="font-mono">{importFileName}</strong>{L(' 失败：', ': ')}{importError}
                </div>
              )}

              {importBundle && (
                <div className="rounded-lg border border-[var(--primary)]/45 bg-[var(--primary-soft)]/25 p-3 flex flex-col gap-2.5">
                  <div className="cc-t-meta text-[var(--fg)] leading-relaxed">
                    {L('已解析', 'Parsed')} <strong className="font-mono">{importFileName}</strong>:
                    <strong> {importBundle.counts.tasks}</strong> {L('条日程/待办', 'tasks')},
                    <strong> {importBundle.counts.memos}</strong> {L('条备忘录', 'memos')}
                    {importBundle.counts.plans > 0 ? L(`、${importBundle.counts.plans} 项规划`, `, ${importBundle.counts.plans} plans`) : ''}
                    {importBundle.counts.routines > 0 ? L(`、${importBundle.counts.routines} 条习惯`, `, ${importBundle.counts.routines} routines`) : ''}
                    {importBundle.counts.countdowns > 0 ? L(`、${importBundle.counts.countdowns} 项倒计时`, `, ${importBundle.counts.countdowns} countdowns`) : ''}
                    {importCatRows.length > 0 ? L(`、${importCatRows.length} 个分类`, `, ${importCatRows.length} categories`) : ''}
                  </div>

                  {importCatRows.length > 0 && (
                    <CategoryColorCalibrator
                      rows={importCatRows}
                      existingCategories={catRows}
                      onChange={setImportCatRows}
                    />
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={() => {
                        setImportBundle(null);
                        setImportCatRows([]);
                        setImportFileName('');
                        setImportError('');
                      }}
                      className="cc-btn cc-btn-ghost"
                    >
                      {L('取消', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={async () => {
                        setImportBusy(true);
                        try {
                          const payload = applyCategoryCalibrationToBundle(importBundle, importCatRows);
                          const res = await apiFetch<{
                            ok: boolean;
                            imported?: Record<string, number>;
                            updated?: Record<string, number>;
                          }>('/api/import', {
                            method: 'POST',
                            body: JSON.stringify(payload),
                          });
                          const imp = res.imported || {};
                          const upd = res.updated || {};
                          const parts: string[] = [];
                          if (imp.tasks) parts.push(L(`新增 ${imp.tasks} 条日程`, `${imp.tasks} tasks`));
                          if (imp.memos) parts.push(L(`新增 ${imp.memos} 条备忘`, `${imp.memos} memos`));
                          if (imp.plans) parts.push(L(`新增 ${imp.plans} 项规划`, `${imp.plans} plans`));
                          if (imp.routines) parts.push(L(`新增 ${imp.routines} 条习惯`, `${imp.routines} routines`));
                          if (imp.countdowns) parts.push(L(`新增 ${imp.countdowns} 项倒计时`, `${imp.countdowns} countdowns`));
                          if (imp.categories || upd.categories) parts.push(L(`同步 ${(imp.categories || 0) + (upd.categories || 0)} 个分类`, `${(imp.categories || 0) + (upd.categories || 0)} categories`));
                          setImportBundle(null);
                          setImportCatRows([]);
                          setImportFileName('');
                          await loadAll();
                          await onCategoriesChanged();
                          await onRestoredAny();
                          onToast(parts.length ? L(`导入完成：${parts.join('、')}`, `Imported: ${parts.join(', ')}`) : L('导入完成（数据已去重同步）', 'Import complete (no new items)'));
                        } catch (err) {
                          onToast(`${L('导入失败：', 'Import failed: ')}${err instanceof Error ? err.message : String(err)}`);
                        } finally {
                          setImportBusy(false);
                        }
                      }}
                      className="cc-btn cc-btn-primary"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {importBusy ? L('正在导入…', 'Importing...') : L('确认导入并应用配色', 'Import & Apply Colors')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="cc-t-h2">{L('回收站', 'Trash')}</div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTrashTab('tasks')}
                    className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${trashTab === 'tasks' ? 'cc-btn-primary' : ''}`}
                  >
                    {L(`日程/待办 (${trashTasks.length})`, `Tasks (${trashTasks.length})`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrashTab('memos')}
                    className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${trashTab === 'memos' ? 'cc-btn-primary' : ''}`}
                  >
                    {L(`备忘录 (${trashMemos.length})`, `Memos (${trashMemos.length})`)}
                  </button>
                </div>
              </div>
              {trashTab === 'tasks' ? (
                trashTasks.length === 0 ? (
                  <div className="cc-t-meta py-2">{L('日程回收站为空', 'Task trash is empty')}</div>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
                    {trashTasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-[0.74rem] bg-[var(--bg)] px-2.5 py-1.5 rounded border border-[var(--border-subtle)]">
                        <span className="truncate"><span className="text-[var(--fg-muted)] mr-1.5 tabular-nums">{t.date.slice(5)}</span>{t.title}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/tasks/${t.id}/restore`, { method: 'POST' });
                            onToast(L('已恢复日程/待办', 'Task restored'));
                            await loadAll();
                            await onRestoredAny();
                          }}
                          className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                        >
                          <RotateCcw className="w-3 h-3" /> {L('恢复', 'Restore')}
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : trashMemos.length === 0 ? (
                <div className="cc-t-meta py-2">{L('备忘录回收站为空', 'Memo trash is empty')}</div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(L(`确定彻底清空备忘录回收站（共 ${trashMemos.length} 条）？此操作不可撤销。`, `Permanently empty memo trash (${trashMemos.length} items)? This cannot be undone.`))) return;
                        await apiFetch('/api/memos/trash', { method: 'DELETE' });
                        onToast(L('已清空备忘录回收站', 'Memo trash emptied'));
                        await loadAll();
                        await onRestoredAny();
                      }}
                      className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.64rem]"
                    >
                      <Trash2 className="w-3 h-3" /> {L('清空回收站', 'Empty Trash')}
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
                    {trashMemos.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 text-[0.74rem] bg-[var(--bg)] px-2.5 py-1.5 rounded border border-[var(--border-subtle)]">
                        <span className="truncate min-w-0 flex-1">{m.title || m.content.slice(0, 40)}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/memos/${m.id}/restore`, { method: 'POST' });
                              onToast(L('已恢复备忘录', 'Memo restored'));
                              await loadAll();
                              await onRestoredAny();
                            }}
                            className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                          >
                            <RotateCcw className="w-3 h-3" /> {L('恢复', 'Restore')}
                          </button>
                          <button
                            type="button"
                            title={L('彻底删除', 'Delete permanently')}
                            onClick={async () => {
                              if (!window.confirm(L(`确定彻底删除备忘「${m.title || m.content.slice(0, 20)}」？不可撤销。`, `Permanently delete "${m.title || m.content.slice(0, 20)}"? This cannot be undone.`))) return;
                              await apiFetch(`/api/memos/${m.id}?hard=1`, { method: 'DELETE' });
                              onToast(L('已彻底删除备忘', 'Memo deleted permanently'));
                              await loadAll();
                              await onRestoredAny();
                            }}
                            className="cc-btn cc-btn-danger !py-0.5 !px-1.5 !text-[0.66rem]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">{L('应用与开发者信息', 'App & Developer Info')}</div>
              <div className="grid grid-cols-1 gap-2 cc-t-ui">
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('应用名称', 'App Name')}</span>
                  <strong className="text-[var(--fg)] text-right">
                    {IS_GLOBAL ? 'ChronoCore Global Edition' : 'ChronoCore · Release Edition'}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('应用包名', 'Package ID')}</span>
                  <span className="font-mono text-[var(--fg)] text-[0.74rem]">{APP_PACKAGE_ID}</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('当前版本', 'Version')}</span>
                  <span className="font-mono text-[var(--fg)] tabular-nums">v2.4.0</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('开发者', 'Developer')}</span>
                  <strong className="text-[var(--fg)]">Ruting</strong>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)] flex-wrap">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('联系邮箱', 'Contact')}</span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href="mailto:ruting2819@gmail.com"
                      className="font-mono text-[var(--primary)] hover:underline"
                    >
                      ruting2819@gmail.com
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText('ruting2819@gmail.com');
                          onToast(L('已复制联系邮箱', 'Email copied'));
                        } catch {
                          onToast(L('剪贴板受限，请手动复制', 'Clipboard blocked'));
                        }
                      }}
                      className="cc-btn cc-btn-ghost !p-1"
                      title={L('复制邮箱', 'Copy email')}
                      aria-label={L('复制邮箱', 'Copy email')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 flex-wrap">
                  <span className="text-[var(--fg-muted)] shrink-0">{L('开源协议', 'License')}</span>
                  <span className="font-mono text-[var(--fg)] text-right">
                    Apache-2.0（Copyright © 2026 Ruting）
                  </span>
                </div>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2">
              <div className="cc-t-h2 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[var(--success)]" /> {L('架构与隐私承诺', 'Architecture & Privacy')}
              </div>
              <ul className="flex flex-col gap-1.5 cc-t-meta leading-relaxed text-[var(--fg)] list-disc pl-4">
                <li><strong>{L('纯本地离线优先', '100% Local-First Offline')}</strong>: {L('日程、备忘、规划与倒计时全部存储在本机，无需账号登录，核心功能零配置可用。', 'All data stays on your device in local SQLite. No account or cloud server needed.')}</li>
                <li><strong>{L('无中转服务器 · BYOK 直连', 'BYOK Direct Connection')}</strong>: {L('AI 请求从客户端直接发送至你所选并自填 API Key 的服务商，软件作者不经手、不留存任何对话与日程数据。', 'Requests go straight to your chosen AI provider with your own API key (hardware-encrypted on Android).')}</li>
                <li><strong>{L('后端硬审批闸门', 'Hard Approval Gate')}</strong>: {L('AI 无权直接篡改数据库，所有增删改均以提案 Diff 卡片预览，经你手动点击「确认落库」才会生效。', 'AI never edits data directly. Every change requires your manual approval via diff preview cards.')}</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
