import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Database, Download, Pencil, Plus, RotateCcw, ShieldCheck, Sliders, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, triggerChronoExport } from '../lib/api';
import { minToDisplayTime, parsePresetTags } from '../lib/date';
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
      calendar_show_lunar: setRes.settings.calendar_show_lunar ?? (readShowLunarPreference() ? '1' : '0'),
    });
    setCatRows(catRes.categories || []);
    setCatPresets(catRes.presets || []);
    setHttpPresets(cliRes?.http?.presets || []);
    setTrashTasks(tTrash.tasks || []);
    setTrashMemos(mTrash.memos || []);
    setBkText(
      bkRes.backups.length
        ? `已有 ${bkRes.backups.length} 份快照，最新：${bkRes.backups[0].file} (${bkRes.backups[0].size_kb} KB)`
        : '暂无快照备份'
    );
  };

  const handleApplyPreset = async (preset: CategoryPresetSummary) => {
    const modeLabel = presetMode === 'replace_unused' ? '替换未使用分类（保留已关联历史数据的旧分类）' : '安全合并（保留现有自定义分类）';
    if (!window.confirm(`确认应用分类预设「${preset.name}」？\n模式：${modeLabel}`)) return;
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
          ? `已应用「${preset.name}」，保留已使用旧分类：${preserved.map((c) => `#${c}`).join('、')}`
          : `已应用预设「${preset.name}」`
      );
    } catch (err) {
      onToast(`应用预设失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  const handleCreateCategory = async () => {
    const code = newCat.code.replace(/^#+/, '').trim().toUpperCase();
    const name = newCat.name.trim();
    if (!/^[A-Z0-9_]{1,12}$/.test(code)) {
      onToast('分类代码须为 1~12 位大写字母、数字或下划线');
      return;
    }
    if (!name) {
      onToast('请输入分类名称');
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
      onToast(`已新增分类 #${code}`);
    } catch (err) {
      onToast(`新增失败：${err instanceof Error ? err.message : String(err)}`);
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
      onToast('分类名称不能为空');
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
      onToast(`已保存分类 #${code}`);
    } catch (err) {
      onToast(`保存失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCatBusy(false);
    }
  };

  const handleDeleteCategory = async (c: Category) => {
    const usage = c.usage || 0;
    const promptText = usage > 0
      ? `分类 #${c.code}（${c.name}）下有关联记录 ${usage} 条。\n删除后这些记录将变为「未分类」，确认继续？`
      : `确认删除分类 #${c.code}（${c.name}）？`;
    if (!window.confirm(promptText)) return;
    setCatBusy(true);
    try {
      const qs = usage > 0 ? '?force=1' : '';
      await apiFetch(`/api/categories/${c.code}${qs}`, { method: 'DELETE' });
      if (editingCatCode === c.code) setEditingCatCode(null);
      await Promise.all([loadCategoriesMeta(), onCategoriesChanged()]);
      onToast(usage > 0 ? `已删除 #${c.code}（已解绑 ${usage} 条记录）` : `已删除 #${c.code}`);
    } catch (err) {
      onToast(`删除失败：${err instanceof Error ? err.message : String(err)}`);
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
      onToast('全局设置已保存');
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
    setBkText(`✓ 已创建快照：${res.file} (${res.size_kb} KB，共 ${res.total_backups} 份)`);
    onToast(`快照已保存 (${res.size_kb} KB)`);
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
      `你是我的 ChronoCore 时间规划助手。请基于以下上下文先提出变更提案（后端已开启硬审批闸门，需我确认后落库）。`,
      `【空闲】${Object.entries(ctx.free_slots_by_date || {}).map(([d, sl]) => `${d}: ${sl.map((x) => `${x.start_time}-${x.end_time}`).join(',') || '满'}`).join(' | ')}`,
      `【日程】${ctx.tasks.map((t) => `${t.date} ${t.start_time || '未定时'}-${t.end_time || ''} ${t.title}`).join('；') || '无'}`,
      `【Routine】${ctx.routines.filter((r) => r.matches_today).map((r) => `${r.title}(${r.duration_min}m)`).join('、') || '无'}`,
      `【短期计划】${ctx.plans.short.map((p) => `[P${p.priority}] ${p.title}(${p.chunk_min}m)`).join('、') || '无'}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setPromptMsg('✓ 已复制');
    } catch {
      setPromptMsg('剪贴板受限');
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
            <strong className="cc-t-h1">全局设置</strong>
          </div>
          {s && tab !== 'data' && tab !== 'about' && (
            <button type="button" disabled={saving} onClick={() => void saveSettings()} className="cc-btn cc-btn-primary">
              {saving ? '保存中…' : '保存全部设置'}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {([
            { id: 'display', label: '显示与时间轴' },
            { id: 'planning', label: '规划与作息' },
            { id: 'memo_cd', label: '备忘与倒计时' },
            { id: 'ai', label: 'AI 与审批' },
            { id: 'data', label: '数据与回收站' },
            { id: 'about', label: '关于' },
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
          <div className="cc-card p-6 text-center cc-t-meta">正在加载设置…</div>
        ) : tab === 'display' ? (
          <>
            {/* [Release专属 · release] 外观主题与字号缩放样式库面板（独立安装包保留；R2 反补自用分支时剥离此卡片） */}
            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="cc-t-h2">外观主题与字号缩放</div>
                <div className="flex items-center gap-2">
                  {onOpenOnboarding && (
                    <button
                      type="button"
                      onClick={onOpenOnboarding}
                      className="cc-btn !py-0.5 !px-2 !text-[0.64rem]"
                    >
                      重新体验初始化引导
                    </button>
                  )}
                  <span className="cc-t-meta">即时生效并保存在本机</span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="cc-t-ui text-[var(--fg-muted)]">配色主题（5 套）</span>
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
                        <span className="cc-t-meta shrink-0">{t.mode === 'dark' ? '深' : '浅'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="cc-t-ui text-[var(--fg-muted)]">
                    全局字号缩放：<strong className="text-[var(--fg)] tabular-nums">{Math.round(theme.scale * 100)}%</strong>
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
                      恢复默认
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
                    边框对比度：<strong className="text-[var(--fg)] tabular-nums">{theme.borderPct}%</strong>
                  </span>
                  <span className="cc-t-meta">默认 7%</span>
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
              <div className="cc-t-h2">时间轴显示范围（与作息窗口解耦）</div>
              <p className="cc-t-meta">
                默认显示 {minToDisplayTime(tlStart)} ~ {minToDisplayTime(tlEnd)}，支持延展至次日凌晨 03:00（1620 分钟），不会强迫 AI 将自动排程排入凌晨。
              </p>
              <div className="grid grid-cols-1 @[460px]:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-ui text-[var(--fg-muted)]">时间轴起始：{minToDisplayTime(tlStart)}</span>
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
                  <span className="cc-t-ui text-[var(--fg-muted)]">时间轴结束：{minToDisplayTime(tlEnd)}</span>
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
                  <span>默认以「缩小到全图」模式打开时间轴（未勾选则默认每小时固定 30px）</span>
                </label>
                <label className="flex items-center gap-2 cc-t-ui cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.timeline_default_collapsed === '1'}
                    onChange={(e) => setS({ ...s, timeline_default_collapsed: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)]"
                  />
                  <span>基础视图默认收起底部时间轴（让出全部高度给月历）</span>
                </label>
                <label className="flex items-center gap-2 cc-t-ui cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.calendar_show_lunar !== '0'}
                    onChange={(e) => setS({ ...s, calendar_show_lunar: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)]"
                  />
                  <span>在日历视图显示农历（纯离线计算，含中西方常见节日）</span>
                </label>
              </div>
            </div>
          </>
        ) : tab === 'planning' ? (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">默认作息与排程参数（供空闲计算与 AI 排程参考）</div>
              <div className="grid grid-cols-2 @[580px]:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">默认起床</span>
                  <input type="time" className="cc-input" value={s.default_wake_time} onChange={(e) => setS({ ...s, default_wake_time: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">默认睡觉</span>
                  <input type="time" className="cc-input" value={s.default_sleep_time} onChange={(e) => setS({ ...s, default_sleep_time: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">每日上限(分)</span>
                  <input type="number" className="cc-input" value={s.daily_max_minutes} onChange={(e) => setS({ ...s, daily_max_minutes: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">任务缓冲(分)</span>
                  <input type="number" className="cc-input" value={s.task_buffer_min} onChange={(e) => setS({ ...s, task_buffer_min: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">日最大计划数</span>
                  <input type="number" className="cc-input" value={s.max_plans_per_day} onChange={(e) => setS({ ...s, max_plans_per_day: e.target.value })} />
                </label>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="cc-t-h2">分类代码索引管理（自动注入 AI 提示词）</div>
                <p className="cc-t-meta">
                  分类表是 AI 提示词的唯一索引源（<code>{'{{CATEGORIES}}'}</code> 动态注入）。修改、增删或切换预设后，下一轮对话立即生效。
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
                      <span className="truncate">一键预设模板（{catPresets.length} 套）</span>
                    </span>
                    <span className="cc-t-meta text-[var(--primary)] shrink-0">{showPresets ? '收起' : '展开切换'}</span>
                  </button>
                  {showPresets && (
                    <div className="flex flex-col gap-2 px-2.5 pb-2.5 pt-1.5 border-t border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="cc-t-meta">切换模式</span>
                        <select
                          className="cc-input !py-0.5 !px-1.5 !text-[0.68rem]"
                          value={presetMode}
                          onChange={(e) => setPresetMode(e.target.value as 'merge' | 'replace_unused')}
                        >
                          <option value="merge">安全合并（保留现有自定义）</option>
                          <option value="replace_unused">替换未使用分类（保留有数据旧项）</option>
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
                                应用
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
                              title="主题色（保存时自动推导深浅底色）"
                            />
                            <span className="font-mono text-[0.72rem] font-bold w-14 shrink-0">#{c.code}</span>
                            <input
                              type="text"
                              className="cc-input !py-0.5 !px-1.5 !text-[0.72rem] flex-1 min-w-[8rem]"
                              value={editCatDraft.name}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, name: e.target.value })}
                              placeholder="分类名称"
                            />
                            <select
                              className="cc-input !py-0.5 !px-1.5 !text-[0.68rem]"
                              value={editCatDraft.energy_slot}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, energy_slot: e.target.value as EnergySlot })}
                            >
                              <option value="any">弹性</option>
                              <option value="morning">上午</option>
                              <option value="afternoon">下午</option>
                              <option value="evening">晚间</option>
                            </select>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] flex-1 min-w-0"
                              value={editCatDraft.description}
                              onChange={(e) => setEditCatDraft({ ...editCatDraft, description: e.target.value })}
                              placeholder="分类说明（会注入 AI 提示词帮助准确归类）"
                            />
                            <button
                              type="button"
                              disabled={catBusy}
                              onClick={() => void saveEditCategory(c.code)}
                              className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                            >
                              <Check className="w-3 h-3" /> 保存
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatCode(null)}
                              className="cc-btn cc-btn-ghost !p-1"
                              title="取消"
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
                              {usage > 0 ? `${usage}条` : '未用'}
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
                                onToast(`已更新 #${c.code} 精力时段`);
                              }}
                            >
                              <option value="any">弹性</option>
                              <option value="morning">上午</option>
                              <option value="afternoon">下午</option>
                              <option value="evening">晚间</option>
                            </select>
                            <button type="button" onClick={() => startEditCategory(c)} className="cc-btn cc-btn-ghost !p-1 shrink-0" title="编辑名称/说明/颜色">
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={catBusy}
                              onClick={() => void handleDeleteCategory(c)}
                              className="cc-btn cc-btn-ghost !p-1 shrink-0 text-[var(--danger)]"
                              title="删除分类"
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
                <div className="cc-t-meta font-medium">新增自定义分类</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="color"
                    value={newCat.accent}
                    onChange={(e) => setNewCat({ ...newCat, accent: e.target.value })}
                    className="w-7 h-7 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0 p-0"
                    title="主题色"
                  />
                  <input
                    type="text"
                    maxLength={12}
                    className="cc-input !py-1 !px-1.5 !text-[0.72rem] w-24 font-mono uppercase"
                    placeholder="代码如 READ"
                    value={newCat.code}
                    onChange={(e) => setNewCat({ ...newCat, code: e.target.value.toUpperCase() })}
                  />
                  <input
                    type="text"
                    className="cc-input !py-1 !px-1.5 !text-[0.72rem] flex-1 min-w-[7rem]"
                    placeholder="名称（如 深度阅读）"
                    value={newCat.name}
                    onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                  />
                  <select
                    className="cc-input !py-1 !px-1.5 !text-[0.7rem]"
                    value={newCat.energy_slot}
                    onChange={(e) => setNewCat({ ...newCat, energy_slot: e.target.value as EnergySlot })}
                  >
                    <option value="any">弹性</option>
                    <option value="morning">上午</option>
                    <option value="afternoon">下午</option>
                    <option value="evening">晚间</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    className="cc-input !py-1 !px-1.5 !text-[0.7rem] flex-1 min-w-0"
                    placeholder="可选说明（帮助 AI 准确归类）"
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
                    <Plus className="w-3.5 h-3.5" /> 添加
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : tab === 'memo_cd' ? (
          <>
            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="cc-t-h2">备忘录预设常用标签</div>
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
                  placeholder="新增预设标签（如：项目细节）"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPresetTag(); } }}
                />
                <button type="button" onClick={addPresetTag} className="cc-btn">
                  <Plus className="w-3.5 h-3.5" /> 添加
                </button>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-3">
              <div className="cc-t-h2">再推送与倒计时预警阈值</div>
              <div className="grid grid-cols-1 @[460px]:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">备忘录默认久置再推送天数（超期未处理自动浮出审核页）</span>
                  <input type="number" min={1} max={365} className="cc-input" value={s.memo_stale_days} onChange={(e) => setS({ ...s, memo_stale_days: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">倒计时默认临期预警天数</span>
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
                <div className="cc-t-h2 text-[var(--success)]">后端硬审批闸门已永久开启</div>
                <p className="cc-t-ui text-[var(--fg)]">
                  无论内部 AI 对话还是外部 <code>/api/ai/dispatch</code>、<code>/api/ai/ingest</code> 调用，均无权直接修改任何日程、备忘、计划或倒计时。所有改动必须先进入 <code>ai_change_proposals</code> 预览队列，经你在卡片上手动点击「确认落库」才会生效。
                </p>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="cc-t-h2">历史数据只读查询与严格读审批</div>
                  <p className="cc-t-meta leading-relaxed">
                    AI 现可通过 7 类受控只读工具检索任意历史/远期时段（日程、精力统计、备忘、计划与 Routine、倒计时及打卡、作息记录、生活事件），代码层永久隔离 API Key 与系统配置表。
                  </p>
                </div>
                <label className="flex items-center gap-2 shrink-0 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={s.ai_strict_read_approval === '1'}
                    onChange={(e) => setS({ ...s, ai_strict_read_approval: e.target.checked ? '1' : '0' })}
                    className="accent-[var(--primary)] w-4 h-4 cursor-pointer"
                  />
                  <span className="cc-t-ui font-medium whitespace-nowrap">严格读审批</span>
                </label>
              </div>
              <div className="text-[0.68rem] text-[var(--fg-muted)] bg-[var(--bg)] border border-[var(--border-subtle)] rounded px-2.5 py-1.5">
                {s.ai_strict_read_approval === '1'
                  ? '已开启严格读审批：每当 AI 需要跨时段查询历史数据时，会先弹出「数据读取确认卡」，由你点击「允许读取并继续」后才执行查询并回答。'
                  : '当前为默认自动只读模式：AI 可在单轮对话内最多自动执行 3 轮受控只读查询，并在回复底部附带可折叠的「查询溯源」胶囊。保存设置后立即生效。'}
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2.5">
              <div className="cc-t-h2">AI 接口配置（OpenAI 兼容 · BYOK 直连）</div>
              {(() => {
                const normUrl = (s.llm_base_url || '').trim().replace(/\/+$/, '');
                const activePreset = httpPresets.find((p) => p.base_url.replace(/\/+$/, '') === normUrl);
                const isOfficial = Boolean(activePreset?.official);
                return (
                  <>
                    {httpPresets.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="cc-t-meta">7 大主流平台一键预设（OpenAI 兼容 · 自填 Key）</span>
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
                                    官方直连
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
                            <span className="text-[0.64rem] text-[var(--fg-muted)] mr-0.5">推荐模型：</span>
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
                        <span className="cc-t-meta">HTTP 模型名</span>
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
                          API Key（{s.llm_api_key_set ? '已保存，留空不覆盖' : '未填写'}）
                        </span>
                        <input type="password" className="cc-input" placeholder="sk-..." value={newApiKey} onChange={(e) => setNewApiKey(e.target.value)} />
                      </label>
                    </div>
                    {!isOfficial && (
                      <div className="text-[0.66rem] text-[var(--amber)] bg-[var(--amber-soft)]/40 border border-[var(--amber)]/40 rounded px-2 py-1">
                        当前为自定义/第三方接口地址，请确认服务商隐私政策，勿发送密码或证件号。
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
              <div className="cc-t-h2">数据备份、导出与导入</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void backupNow()} className="cc-btn"><Database className="w-3.5 h-3.5" /> 立即快照备份</button>
                <button type="button" onClick={() => void triggerChronoExport('md').catch((e: Error) => onToast(e.message))} className="cc-btn"><Download className="w-3.5 h-3.5" /> Markdown</button>
                <button type="button" onClick={() => void triggerChronoExport('json').catch((e: Error) => onToast(e.message))} className="cc-btn"><Download className="w-3.5 h-3.5" /> 全量 JSON</button>
                <label className="cc-btn cc-btn-primary cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> 导入 JSON / ICS
                  <input
                    type="file"
                    accept=".json,.ics"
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
                        setImportError(err instanceof Error ? err.message : '文件解析失败，请检查 JSON / ICS 格式');
                      }
                    }}
                  />
                </label>
                <button type="button" onClick={() => void copyPrompt()} className="cc-btn"><Copy className="w-3.5 h-3.5" /> 复制 AI 排程上下文</button>
              </div>
              <div className="cc-t-meta">{[bkText, promptMsg].filter(Boolean).join(' · ')}</div>

              {importError && (
                <div className="rounded-lg bg-[var(--danger-soft)]/50 border border-[var(--danger)]/45 p-2.5 cc-t-meta text-[var(--danger)]">
                  解析 <strong className="font-mono">{importFileName}</strong> 失败：{importError}
                </div>
              )}

              {importBundle && (
                <div className="rounded-lg border border-[var(--primary)]/45 bg-[var(--primary-soft)]/25 p-3 flex flex-col gap-2.5">
                  <div className="cc-t-meta text-[var(--fg)] leading-relaxed">
                    已解析 <strong className="font-mono">{importFileName}</strong>：
                    共识别 <strong>{importBundle.counts.tasks}</strong> 条日程/待办、
                    <strong>{importBundle.counts.memos}</strong> 条备忘录
                    {importBundle.counts.plans > 0 ? `、${importBundle.counts.plans} 项规划` : ''}
                    {importBundle.counts.routines > 0 ? `、${importBundle.counts.routines} 条习惯` : ''}
                    {importBundle.counts.countdowns > 0 ? `、${importBundle.counts.countdowns} 项倒计时` : ''}
                    {importCatRows.length > 0 ? `、${importCatRows.length} 个分类` : ''}。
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
                      取消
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
                          if (imp.tasks) parts.push(`新增 ${imp.tasks} 条日程`);
                          if (imp.memos) parts.push(`新增 ${imp.memos} 条备忘`);
                          if (imp.plans) parts.push(`新增 ${imp.plans} 项规划`);
                          if (imp.routines) parts.push(`新增 ${imp.routines} 条习惯`);
                          if (imp.countdowns) parts.push(`新增 ${imp.countdowns} 项倒计时`);
                          if (imp.categories || upd.categories) parts.push(`同步 ${(imp.categories || 0) + (upd.categories || 0)} 个分类`);
                          setImportBundle(null);
                          setImportCatRows([]);
                          setImportFileName('');
                          await loadAll();
                          await onCategoriesChanged();
                          await onRestoredAny();
                          onToast(parts.length ? `导入完成：${parts.join('、')}` : '导入完成（数据已去重同步）');
                        } catch (err) {
                          onToast(`导入失败：${err instanceof Error ? err.message : String(err)}`);
                        } finally {
                          setImportBusy(false);
                        }
                      }}
                      className="cc-btn cc-btn-primary"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {importBusy ? '正在导入…' : '确认导入并应用配色'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="cc-t-h2">回收站</div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTrashTab('tasks')}
                    className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${trashTab === 'tasks' ? 'cc-btn-primary' : ''}`}
                  >
                    日程/待办 ({trashTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrashTab('memos')}
                    className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${trashTab === 'memos' ? 'cc-btn-primary' : ''}`}
                  >
                    备忘录 ({trashMemos.length})
                  </button>
                </div>
              </div>
              {trashTab === 'tasks' ? (
                trashTasks.length === 0 ? (
                  <div className="cc-t-meta py-2">日程回收站为空</div>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
                    {trashTasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-[0.74rem] bg-[var(--bg)] px-2.5 py-1.5 rounded border border-[var(--border-subtle)]">
                        <span className="truncate"><span className="text-[var(--fg-muted)] mr-1.5 tabular-nums">{t.date.slice(5)}</span>{t.title}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/tasks/${t.id}/restore`, { method: 'POST' });
                            onToast('已恢复日程/待办');
                            await loadAll();
                            await onRestoredAny();
                          }}
                          className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                        >
                          <RotateCcw className="w-3 h-3" /> 恢复
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : trashMemos.length === 0 ? (
                <div className="cc-t-meta py-2">备忘录回收站为空</div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`确定彻底清空备忘录回收站（共 ${trashMemos.length} 条）？此操作不可撤销。`)) return;
                        await apiFetch('/api/memos/trash', { method: 'DELETE' });
                        onToast('已清空备忘录回收站');
                        await loadAll();
                        await onRestoredAny();
                      }}
                      className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.64rem]"
                    >
                      <Trash2 className="w-3 h-3" /> 清空回收站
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
                              onToast('已恢复备忘录');
                              await loadAll();
                              await onRestoredAny();
                            }}
                            className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                          >
                            <RotateCcw className="w-3 h-3" /> 恢复
                          </button>
                          <button
                            type="button"
                            title="彻底删除"
                            onClick={async () => {
                              if (!window.confirm(`确定彻底删除备忘「${m.title || m.content.slice(0, 20)}」？不可撤销。`)) return;
                              await apiFetch(`/api/memos/${m.id}?hard=1`, { method: 'DELETE' });
                              onToast('已彻底删除备忘');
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
              <div className="cc-t-h2">应用与开发者信息</div>
              <div className="grid grid-cols-1 gap-2 cc-t-ui">
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">应用名称</span>
                  <strong className="text-[var(--fg)] text-right">ChronoCore · Release Edition</strong>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">当前版本</span>
                  <span className="font-mono text-[var(--fg)] tabular-nums">v2.4.0</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)]">
                  <span className="text-[var(--fg-muted)] shrink-0">开发者</span>
                  <strong className="text-[var(--fg)]">Ruting</strong>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--border-subtle)] flex-wrap">
                  <span className="text-[var(--fg-muted)] shrink-0">联系邮箱</span>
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
                          onToast('已复制联系邮箱');
                        } catch {
                          onToast('剪贴板受限，请手动复制');
                        }
                      }}
                      className="cc-btn cc-btn-ghost !p-1"
                      title="复制邮箱"
                      aria-label="复制邮箱"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 py-1.5 flex-wrap">
                  <span className="text-[var(--fg-muted)] shrink-0">开源协议</span>
                  <span className="font-mono text-[var(--fg)] text-right">
                    Apache-2.0（Copyright © 2026 Ruting）
                  </span>
                </div>
              </div>
            </div>

            <div className="cc-card p-3.5 flex flex-col gap-2">
              <div className="cc-t-h2 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[var(--success)]" /> 架构与隐私承诺
              </div>
              <ul className="flex flex-col gap-1.5 cc-t-meta leading-relaxed text-[var(--fg)] list-disc pl-4">
                <li><strong>纯本地离线优先</strong>：日程、备忘、规划与倒计时全部存储在本机，无需账号登录，核心功能零配置可用。</li>
                <li><strong>无中转服务器 · BYOK 直连</strong>：AI 请求从客户端直接发送至你所选并自填 API Key 的服务商，软件作者不经手、不留存任何对话与日程数据。</li>
                <li><strong>后端硬审批闸门</strong>：AI 无权直接篡改数据库，所有增删改均以提案 Diff 卡片预览，经你手动点击「确认落库」才会生效。</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
