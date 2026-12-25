import { useState } from 'react';
import { ChevronDown, ChevronRight, Flame, Pencil, Plus, Sparkles } from 'lucide-react';
import { catShortLabel, ENERGY_LABELS, formatRoutineFreq } from '../lib/date';
import type { Category, Plan, Routine } from '../lib/types';

type SectionKey = 'long' | 'short' | 'daily' | 'weekly';
const COLLAPSE_STORAGE_KEY = 'cc_planning_collapsed_v1';
const DEFAULT_COLLAPSED: Record<SectionKey, boolean> = {
  long: true,
  short: true,
  daily: false,
  weekly: false,
};

function loadCollapsedState(): Record<SectionKey, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY);
    if (!raw) return DEFAULT_COLLAPSED;
    const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
    return {
      long: typeof parsed.long === 'boolean' ? parsed.long : true,
      short: typeof parsed.short === 'boolean' ? parsed.short : true,
      daily: typeof parsed.daily === 'boolean' ? parsed.daily : false,
      weekly: typeof parsed.weekly === 'boolean' ? parsed.weekly : false,
    };
  } catch {
    return DEFAULT_COLLAPSED;
  }
}

interface PlanningViewProps {
  selectedDate: string;
  plans: Plan[];
  routines: Routine[];
  catMap: Map<string, Category>;
  isDark: boolean;
  showArchived: boolean;
  onToggleArchived: (v: boolean) => void;
  onAddPlan: (horizon: 'long' | 'short') => void;
  onEditPlan: (p: Plan) => void;
  onSchedulePlan: (p: Plan) => void;
  onAddRoutine: (kind: 'daily' | 'weekly') => void;
  onEditRoutine: (r: Routine) => void;
  onToggleRoutineActive: (r: Routine, active: boolean) => void;
  onGenDay: () => void;
}

export default function PlanningView({
  selectedDate,
  plans,
  routines,
  catMap,
  isDark,
  showArchived,
  onToggleArchived,
  onAddPlan,
  onEditPlan,
  onSchedulePlan,
  onAddRoutine,
  onEditRoutine,
  onToggleRoutineActive,
  onGenDay,
}: PlanningViewProps) {
  const [collapsed, setCollapsed] = useState<Record<SectionKey, boolean>>(loadCollapsedState);
  const toggleSection = (key: SectionKey) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const visible = (p: Plan) => showArchived || p.status === 'active' || p.status === 'paused';
  const longPlans = plans.filter((p) => p.horizon === 'long' && visible(p));
  const shortPlans = plans.filter((p) => p.horizon === 'short' && visible(p));
  const dailyRoutines = routines.filter((r) => r.freq_type === 'daily');
  const weeklyRoutines = routines.filter((r) => r.freq_type !== 'daily');

  const renderRoutineCard = (r: Routine) => {
    const cat = r.category_code ? catMap.get(r.category_code) : undefined;
    const st = r.stats_30d || { rate_pct: 0, streak_days: 0, done_days: 0, expected_days: 0 };
    const isWeekly = r.freq_type !== 'daily';
    return (
      <div
        key={r.id}
        style={{ borderLeftColor: cat?.accent || (isWeekly ? 'var(--primary)' : 'var(--success)') }}
        className={`bg-[var(--bg)] border border-[var(--border)] border-l-[3px] rounded-lg px-2 py-1.5 flex items-center gap-1.5 min-w-0 ${r.active ? '' : 'opacity-55'}`}
      >
        <input
          type="checkbox"
          checked={r.active}
          onChange={(e) => onToggleRoutineActive(r, e.target.checked)}
          title={r.active ? '启用中，点击停用' : '已停用，点击启用'}
          className="w-3.5 h-3.5 accent-[var(--primary)] cursor-pointer shrink-0"
        />
        <span
          onClick={() => onEditRoutine(r)}
          title={r.title}
          className="cc-t-item truncate flex-1 min-w-0 cursor-pointer"
        >
          {r.title}
        </span>
        <div className="shrink-0 flex items-center gap-1 whitespace-nowrap">
          {cat && (
            <span
              title={`#${cat.code} · ${cat.name}`}
              style={{
                backgroundColor: isDark ? cat.color_dark : cat.color_light,
                borderColor: cat.accent,
                color: isDark ? '#f8fafc' : '#1e293b',
              }}
              className="text-[0.58rem] px-1 py-0.5 rounded border font-semibold leading-none"
            >
              {catShortLabel(cat.code, cat.name)}
            </span>
          )}
          {isWeekly && (
            <span className="text-[0.58rem] px-1 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)] leading-none">
              {formatRoutineFreq(r.freq_type, r.days_of_week)}
            </span>
          )}
          <span className="text-[0.6rem] text-[var(--fg-muted)] tabular-nums">
            {r.preferred_start_time || ENERGY_LABELS[r.energy_slot] || '弹性'}·{r.duration_min}m
          </span>
          <span
            title={`近30天完成 ${st.done_days}/${st.expected_days} 天`}
            className="inline-flex items-center gap-0.5 text-[0.58rem] px-1 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-fg)] font-semibold leading-none tabular-nums"
          >
            <Flame className="w-2.5 h-2.5" />
            {st.streak_days}天·{st.rate_pct}%
          </span>
          <button
            type="button"
            onClick={() => onEditRoutine(r)}
            title="编辑 Routine"
            aria-label="编辑 Routine"
            className="cc-btn cc-btn-ghost !p-0.5 shrink-0"
          >
            <Pencil className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  const renderPlanCard = (p: Plan) => {
    const cat = p.category_code ? catMap.get(p.category_code) : undefined;
    const accent = cat?.accent || 'var(--primary)';
    return (
      <div
        key={p.id}
        style={{ borderLeftColor: accent }}
        className={`bg-[var(--bg)] border border-[var(--border)] border-l-[3px] rounded-lg p-2.5 flex flex-col gap-1.5 ${
          p.status !== 'active' ? 'opacity-55' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="cc-t-item break-words">{p.title}</div>
          <span
            className={`text-[0.62rem] font-bold px-1.5 py-0.5 rounded shrink-0 ${
              p.priority === 1
                ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                : p.priority === 2
                  ? 'bg-[var(--primary-soft)] text-[var(--primary)]'
                  : 'bg-[var(--card-elev)] text-[var(--fg-muted)]'
            }`}
          >
            P{p.priority}
          </span>
        </div>
        <div className="flex flex-wrap gap-1 items-center">
          {cat && (
            <span
              title={`#${cat.code} · ${cat.name}`}
              style={{
                backgroundColor: isDark ? cat.color_dark : cat.color_light,
                borderColor: cat.accent,
                color: isDark ? '#f8fafc' : '#1e293b',
              }}
              className="text-[0.62rem] px-1.5 py-0.5 rounded border font-semibold"
            >
              {catShortLabel(cat.code, cat.name)}
            </span>
          )}
          {p.parent_title && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              🎯 {p.parent_title}
            </span>
          )}
          {p.target_date && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              截止 {p.target_date}
            </span>
          )}
          {p.energy_slot !== 'any' && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              {ENERGY_LABELS[p.energy_slot]}
            </span>
          )}
          {p.horizon === 'long' && p.children_count > 0 && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              子计划 {p.children_count}{p.progress_mode === 'auto' ? '·自动' : ''}
            </span>
          )}
          {(p.logged_hours > 0 || p.est_hours) && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              {p.logged_hours}h{p.est_hours ? `/${p.est_hours}h` : ''}
            </span>
          )}
          {p.horizon === 'short' && (
            <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">
              每次 {p.chunk_min}m
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 cc-t-meta">
          <div className="flex-1 h-1.5 bg-[var(--card)] rounded-full overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${p.progress}%`, backgroundColor: accent }} />
          </div>
          <span className="tabular-nums">{p.progress}%</span>
        </div>
        {p.notes && <div className="cc-t-ui text-[var(--fg-muted)]">{p.notes}</div>}
        <div className="flex justify-end gap-1.5 pt-0.5">
          {p.horizon === 'short' && p.status === 'active' && (
            <button type="button" onClick={() => onSchedulePlan(p)} className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem]">
              排到 {selectedDate.slice(5)}
            </button>
          )}
          <button type="button" onClick={() => onEditPlan(p)} className="cc-btn !py-0.5 !px-2 !text-[0.68rem]">编辑</button>
        </div>
      </div>
    );
  };

  return (
    <div id="view-planning" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 [container-type:inline-size]">
        <div className="grid grid-cols-1 @[560px]:grid-cols-2 gap-3.5 items-start">
        <section className="cc-card p-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => toggleSection('long')}
            className="flex items-center justify-between gap-2 w-full text-left bg-transparent border-0 p-0 cursor-pointer"
          >
            <span className="cc-t-h2 inline-flex items-center gap-1 min-w-0">
              {collapsed.long ? <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />}
              <span>🎯 长期目标</span>
              <span className="cc-t-meta px-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">{longPlans.length}</span>
            </span>
            <span className="cc-t-meta shrink-0">{collapsed.long ? '点击展开' : '季度 / 年度主线'}</span>
          </button>
          {collapsed.long ? (
            longPlans.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {longPlans.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleSection('long')}
                    className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] text-[var(--fg-muted)] truncate max-w-full cursor-pointer hover:border-[var(--primary)]/50"
                  >
                    {p.title}
                  </button>
                ))}
                {longPlans.length > 3 && <span className="cc-t-meta self-center">+{longPlans.length - 3}</span>}
              </div>
            )
          ) : (
            longPlans.length ? longPlans.map(renderPlanCard) : <div className="text-[0.74rem] text-[var(--fg-muted)] py-4 text-center">暂无长期目标</div>
          )}
        </section>

        <section className="cc-card p-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => toggleSection('short')}
            className="flex items-center justify-between gap-2 w-full text-left bg-transparent border-0 p-0 cursor-pointer"
          >
            <span className="cc-t-h2 inline-flex items-center gap-1 min-w-0">
              {collapsed.short ? <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />}
              <span>🚀 短期计划</span>
              <span className="cc-t-meta px-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">{shortPlans.length}</span>
            </span>
            <span className="cc-t-meta shrink-0">{collapsed.short ? '点击展开' : '本周 / 本月推进项'}</span>
          </button>
          {collapsed.short ? (
            shortPlans.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {shortPlans.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleSection('short')}
                    className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] text-[var(--fg-muted)] truncate max-w-full cursor-pointer hover:border-[var(--primary)]/50"
                  >
                    {p.title}
                  </button>
                ))}
                {shortPlans.length > 3 && <span className="cc-t-meta self-center">+{shortPlans.length - 3}</span>}
              </div>
            )
          ) : (
            shortPlans.length ? shortPlans.map(renderPlanCard) : <div className="text-[0.74rem] text-[var(--fg-muted)] py-4 text-center">暂无短期计划</div>
          )}
        </section>

        <section className="cc-card p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => toggleSection('daily')}
              className="cc-t-h2 inline-flex items-center gap-1 min-w-0 bg-transparent border-0 p-0 cursor-pointer"
            >
              {collapsed.daily ? <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />}
              <span>☀️ 日 Routine</span>
              <span className="cc-t-meta px-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">{dailyRoutines.length}</span>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="cc-t-meta">每日固定节律</span>
              <button type="button" onClick={() => onAddRoutine('daily')} className="cc-btn !p-1" title="新建日 Routine">
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
          {!collapsed.daily && (
            dailyRoutines.length ? dailyRoutines.map(renderRoutineCard) : <div className="text-[0.74rem] text-[var(--fg-muted)] py-4 text-center">暂无日 Routine</div>
          )}
        </section>

        <section className="cc-card p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => toggleSection('weekly')}
              className="cc-t-h2 inline-flex items-center gap-1 min-w-0 bg-transparent border-0 p-0 cursor-pointer"
            >
              {collapsed.weekly ? <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />}
              <span>📅 周 Routine</span>
              <span className="cc-t-meta px-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">{weeklyRoutines.length}</span>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="cc-t-meta">按周循环节律</span>
              <button type="button" onClick={() => onAddRoutine('weekly')} className="cc-btn !p-1" title="新建周 Routine">
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>
          {!collapsed.weekly && (
            weeklyRoutines.length ? weeklyRoutines.map(renderRoutineCard) : <div className="text-[0.74rem] text-[var(--fg-muted)] py-4 text-center">暂无周 Routine</div>
          )}
        </section>
        </div>
      </div>

      {/* Compact Bottom Docked Toolbar (2 rows, justified multi-row) */}
      <div className="shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-1.5 flex flex-col gap-1.5">
        {/* Row 1: Create Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          <button type="button" onClick={() => onAddPlan('long')} className="cc-btn !py-1 !px-2 !text-[0.7rem] truncate"><Plus className="w-3 h-3 shrink-0" /> 长期目标</button>
          <button type="button" onClick={() => onAddPlan('short')} className="cc-btn !py-1 !px-2 !text-[0.7rem] truncate"><Plus className="w-3 h-3 shrink-0" /> 短期计划</button>
          <button type="button" onClick={() => onAddRoutine('daily')} className="cc-btn !py-1 !px-2 !text-[0.7rem] truncate"><Plus className="w-3 h-3 shrink-0" /> 日Routine</button>
          <button type="button" onClick={() => onAddRoutine('weekly')} className="cc-btn !py-1 !px-2 !text-[0.7rem] truncate"><Plus className="w-3 h-3 shrink-0" /> 周Routine</button>
        </div>
        {/* Row 2: Target Date, Archived Toggle & Daily Draft Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="cc-t-meta truncate">目标日 <strong className="text-[var(--fg)]">{selectedDate}</strong></span>
            <label className="inline-flex items-center gap-1 text-[0.68rem] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] cursor-pointer shrink-0">
              <input type="checkbox" checked={showArchived} onChange={(e) => onToggleArchived(e.target.checked)} />
              含归档
            </label>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={onGenDay} className="cc-btn cc-btn-primary !py-0.5 !px-2.5 !text-[0.7rem]"><Sparkles className="w-3 h-3" /> 排当天</button>
          </div>
        </div>
      </div>
    </div>
  );
}
