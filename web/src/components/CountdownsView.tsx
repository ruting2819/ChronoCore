import { useMemo, useState } from 'react';
import { CalendarPlus, Check, Clock, Link2, Pencil, Plus, Repeat, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { catOptionLabel, catShortLabel } from '../lib/date';
import type { Category, Countdown, Plan, Task } from '../lib/types';

interface CountdownsViewProps {
  todayStr: string;
  countdowns: Countdown[];
  categories: Category[];
  catMap: Map<string, Category>;
  plans: Plan[];
  futureTasks: Task[];
  isDark: boolean;
  onChanged: () => Promise<void>;
  onJumpDate: (date: string) => void;
  onToast: (msg: string) => void;
}

function formatDaysBadge(c: Countdown) {
  if (c.status === 'done') return { text: '已完成', cls: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/45' };
  if (c.status === 'paused') return { text: '已暂停', cls: 'bg-[var(--card-elev)] text-[var(--fg-muted)] border-[var(--border)]' };
  if (c.days_remaining === null) return { text: '未定日', cls: 'bg-[var(--card)] text-[var(--fg-muted)] border-[var(--border)]' };
  if (c.days_remaining < 0) return { text: `超期 ${Math.abs(c.days_remaining)} 天`, cls: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/55' };
  if (c.days_remaining === 0) return { text: '今天到期', cls: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/55' };
  if (c.urgency === 'soon') return { text: `剩 ${c.days_remaining} 天`, cls: 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border-[var(--amber)]/55' };
  return { text: `剩 ${c.days_remaining} 天`, cls: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' };
}

export default function CountdownsView({
  todayStr,
  countdowns,
  categories,
  catMap,
  plans,
  futureTasks,
  isDark,
  onChanged,
  onJumpDate,
  onToast,
}: CountdownsViewProps) {
  const [groupFilter, setGroupFilter] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [modalData, setModalData] = useState<Partial<Countdown> | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const onceList = useMemo(
    () =>
      countdowns.filter(
        (c) => c.kind === 'once' && (showDone || c.status === 'active' || c.status === 'paused')
      ),
    [countdowns, showDone]
  );

  const periodicAll = useMemo(() => countdowns.filter((c) => c.kind === 'periodic'), [countdowns]);
  const periodicGroups = useMemo(() => {
    const base = ['生活', '工作'];
    const extras = [...new Set(periodicAll.map((c) => c.group_tag).filter(Boolean))];
    return [...new Set([...base, ...extras])];
  }, [periodicAll]);

  const periodicList = useMemo(
    () =>
      periodicAll.filter(
        (c) =>
          (!groupFilter || c.group_tag === groupFilter) &&
          (showDone || c.status !== 'done')
      ),
    [periodicAll, groupFilter, showDone]
  );

  const handleCheckin = async (c: Countdown) => {
    if (busyId !== null) return;
    setBusyId(c.id);
    try {
      const res = await apiFetch<{ countdown: Countdown }>(`/api/countdowns/${c.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ done_date: todayStr }),
      });
      onToast(
        c.kind === 'periodic'
          ? `已打卡重置：${c.title} · 下次 ${res.countdown.next_due_date}`
          : `已完成倒计时：${c.title}`
      );
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleToTask = async (c: Countdown) => {
    if (busyId !== null) return;
    setBusyId(c.id);
    try {
      const res = await apiFetch<{ task: Task }>(`/api/countdowns/${c.id}/to-task`, {
        method: 'POST',
        body: JSON.stringify({
          date: c.kind === 'once' ? (c.target_date || todayStr) : todayStr,
          category_code: c.category_code || (c.kind === 'once' ? 'DDL' : 'PA'),
        }),
      });
      onToast(`已写入 ${res.task.date.slice(5)} ${c.kind === 'once' ? '日程/DDL' : '今日待办'}`);
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c: Countdown) => {
    await apiFetch(`/api/countdowns/${c.id}`, { method: 'DELETE' });
    onToast(`已删除倒计时：${c.title}`);
    await onChanged();
  };

  const renderCard = (c: Countdown) => {
    const badge = formatDaysBadge(c);
    const cat = c.category_code ? catMap.get(c.category_code) : undefined;
    const cycleDesc =
      c.kind === 'periodic'
        ? c.cycle_mode === 'fixed_schedule'
          ? c.monthly_day
            ? `固定 · 每月 ${c.monthly_day} 日`
            : `固定 · 每 ${c.interval_days || 7} 天`
          : `完成后 +${c.interval_days || 7} 天`
        : null;

    return (
      <article
        key={c.id}
        style={{ borderLeftColor: cat?.accent || (c.urgency === 'overdue' || c.urgency === 'due_today' ? 'var(--danger)' : c.urgency === 'soon' ? 'var(--amber)' : 'var(--primary)') }}
        className={`cc-card border-l-[3px] p-2.5 flex flex-col gap-1.5 ${c.status === 'done' ? 'opacity-65' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="cc-t-item break-words">{c.title}</div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5 cc-t-meta">
              <span className="px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)]">
                {c.group_tag}
              </span>
              {cat && (
                <span
                  title={`#${cat.code} · ${cat.name}`}
                  style={{
                    backgroundColor: isDark ? cat.color_dark : cat.color_light,
                    borderColor: cat.accent,
                    color: isDark ? '#f8fafc' : '#1e293b',
                  }}
                  className="px-1.5 py-0.5 rounded border font-semibold text-[0.6rem]"
                >
                  {catShortLabel(cat.code, cat.name)}
                </span>
              )}
              {cycleDesc && <span>{cycleDesc}</span>}
              {c.due_date && (
                <button
                  type="button"
                  onClick={() => onJumpDate(c.due_date!)}
                  className="text-[var(--primary)] hover:underline cursor-pointer bg-transparent border-0 p-0 tabular-nums"
                >
                  目标 {c.due_date}
                </button>
              )}
            </div>
          </div>
          <span className={`px-2 py-1 rounded-lg border text-[0.72rem] font-bold tabular-nums shrink-0 ${badge.cls}`}>
            {badge.text}
          </span>
        </div>

        {(c.linked_task || c.linked_plan || c.last_done_at || c.notes) && (
          <div className="flex items-center gap-2 flex-wrap cc-t-meta">
            {c.linked_task && (
              <button
                type="button"
                onClick={() => onJumpDate(c.linked_task!.date)}
                className="inline-flex items-center gap-0.5 text-[var(--primary)] hover:underline cursor-pointer bg-transparent border-0 p-0"
              >
                <Link2 className="w-3 h-3" /> 关联日程 {c.linked_task.date.slice(5)}
              </button>
            )}
            {c.linked_plan && (
              <span className="inline-flex items-center gap-0.5 text-[var(--primary)]">
                <Link2 className="w-3 h-3" /> 关联计划：{c.linked_plan.title}
              </span>
            )}
            {c.last_done_at && <span>上次完成 {c.last_done_at}</span>}
            {c.notes && <span className="truncate max-w-[16rem]">{c.notes}</span>}
          </div>
        )}

        <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--border-subtle)] flex-wrap">
          {c.kind === 'periodic' ? (
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => void handleCheckin(c)}
              className="cc-btn cc-btn-success !py-0.5 !px-2 !text-[0.66rem]"
            >
              <Check className="w-3 h-3" /> 打卡重置
            </button>
          ) : (
            c.status === 'active' && (
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => void handleCheckin(c)}
                className="cc-btn cc-btn-success !py-0.5 !px-2 !text-[0.66rem]"
              >
                <Check className="w-3 h-3" /> 完成
              </button>
            )
          )}
          {(!c.linked_task_id || c.kind === 'periodic') && (
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => void handleToTask(c)}
              className="cc-btn !py-0.5 !px-2 !text-[0.66rem]"
              title={c.kind === 'once' ? '生成日程/DDL 并双向绑定' : '推送一条未定时待办到今天'}
            >
              <CalendarPlus className="w-3 h-3" /> {c.kind === 'once' ? '转日程/DDL' : '转今日待办'}
            </button>
          )}
          <button type="button" onClick={() => setModalData(c)} className="cc-btn cc-btn-ghost !p-1" title="编辑">
            <Pencil className="w-3 h-3" />
          </button>
          <button type="button" onClick={() => void handleDelete(c)} className="cc-btn cc-btn-ghost !p-1 text-[var(--danger)]" title="删除">
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div id="view-countdowns" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--sidebar)] flex-wrap">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--primary)]" />
          <strong className="cc-t-h2">倒计时面板</strong>
          <label className="inline-flex items-center gap-1 cc-t-meta cursor-pointer ml-2">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-[var(--primary)]" />
            显示已完成
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setModalData({ kind: 'once', target_date: todayStr, group_tag: '重要事件' })} className="cc-btn cc-btn-primary !py-1 !px-2.5 !text-[0.72rem]">
            <Plus className="w-3.5 h-3.5" /> 单次倒计时
          </button>
          <button type="button" onClick={() => setModalData({ kind: 'periodic', cycle_mode: 'from_completion', interval_days: 14, group_tag: '生活' })} className="cc-btn !py-1 !px-2.5 !text-[0.72rem]">
            <Repeat className="w-3.5 h-3.5" /> 周期倒计时
          </button>
        </div>
      </div>

      {/* Dual-Column Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-1 lg:grid-cols-2 gap-3 content-start">
        {/* Left: Once Countdowns */}
        <section className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center justify-between px-1">
            <h3 className="cc-t-h2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--primary)]" />
              单次倒计时（未发生事件）
            </h3>
            <span className="cc-t-meta">{onceList.length} 项</span>
          </div>
          {onceList.length === 0 ? (
            <div className="cc-card p-6 text-center cc-t-meta">
              暂无单次倒计时。可独立新建，或直接关联未来日程 / 计划做双向联动。
            </div>
          ) : (
            onceList.map(renderCard)
          )}
        </section>

        {/* Right: Periodic Countdowns */}
        <section className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
            <h3 className="cc-t-h2 flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 text-[var(--success)]" />
              周期性倒计时（生活 / 工作）
            </h3>
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setGroupFilter('')}
                className={`cc-btn !py-0.5 !px-1.5 !text-[0.62rem] ${groupFilter === '' ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''}`}
              >
                全部
              </button>
              {periodicGroups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupFilter(groupFilter === g ? '' : g)}
                  className={`cc-btn !py-0.5 !px-1.5 !text-[0.62rem] ${groupFilter === g ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''}`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
          {periodicList.length === 0 ? (
            <div className="cc-card p-6 text-center cc-t-meta">
              暂无周期性倒计时。如「换床单（完成后+14天）」「设备保养 / 月度对账（固定每7天/每月1日）」。
            </div>
          ) : (
            periodicList.map(renderCard)
          )}
        </section>
      </div>

      {modalData && (
        <CountdownModal
          initial={modalData}
          todayStr={todayStr}
          categories={categories}
          plans={plans}
          futureTasks={futureTasks}
          onClose={() => setModalData(null)}
          onSaved={async (msg) => {
            setModalData(null);
            onToast(msg);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

export function CountdownModal({
  initial,
  todayStr,
  categories,
  plans,
  futureTasks,
  onClose,
  onSaved,
}: {
  initial: Partial<Countdown>;
  todayStr: string;
  categories: Category[];
  plans: Plan[];
  futureTasks: Task[];
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
}) {
  const isEdit = Boolean(initial.id);
  const [kind, setKind] = useState<'once' | 'periodic'>(initial.kind || 'once');
  const [title, setTitle] = useState(initial.title || '');
  const [groupTag, setGroupTag] = useState(initial.group_tag || (initial.kind === 'periodic' ? '生活' : '重要事件'));
  const [categoryCode, setCategoryCode] = useState(initial.category_code || '');
  const [targetDate, setTargetDate] = useState(initial.target_date || todayStr);
  const [linkedTaskId, setLinkedTaskId] = useState(initial.linked_task_id ? String(initial.linked_task_id) : '');
  const [linkedPlanId, setLinkedPlanId] = useState(initial.linked_plan_id ? String(initial.linked_plan_id) : '');
  const [cycleMode, setCycleMode] = useState<'from_completion' | 'fixed_schedule'>(initial.cycle_mode || 'from_completion');
  const [fixedUnit, setFixedUnit] = useState<'interval' | 'monthly'>(initial.monthly_day ? 'monthly' : 'interval');
  const [intervalDays, setIntervalDays] = useState(String(initial.interval_days || 14));
  const [monthlyDay, setMonthlyDay] = useState(String(initial.monthly_day || 1));
  const [anchorDate, setAnchorDate] = useState(initial.anchor_date || todayStr);
  const [remindDays, setRemindDays] = useState(initial.remind_before_days != null ? String(initial.remind_before_days) : '');
  const [notes, setNotes] = useState(initial.notes || '');
  const [saving, setSaving] = useState(false);

  const handleLinkTask = (val: string) => {
    setLinkedTaskId(val);
    if (val) {
      setLinkedPlanId('');
      const found = futureTasks.find((t) => String(t.id) === val);
      if (found) {
        if (!title.trim()) setTitle(found.title);
        setTargetDate(found.date);
        if (found.category_code) setCategoryCode(found.category_code);
      }
    }
  };

  const handleLinkPlan = (val: string) => {
    setLinkedPlanId(val);
    if (val) {
      setLinkedTaskId('');
      const found = plans.find((p) => String(p.id) === val);
      if (found) {
        if (!title.trim()) setTitle(found.title);
        if (found.target_date) setTargetDate(found.target_date);
        if (found.category_code) setCategoryCode(found.category_code);
      }
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        kind,
        title: title.trim(),
        group_tag: groupTag.trim() || (kind === 'periodic' ? '生活' : '重要事件'),
        category_code: categoryCode || null,
        remind_before_days: remindDays === '' ? null : Number(remindDays),
        notes,
      };
      if (kind === 'once') {
        payload.target_date = targetDate;
        payload.linked_task_id = linkedTaskId ? Number(linkedTaskId) : null;
        payload.linked_plan_id = linkedPlanId ? Number(linkedPlanId) : null;
      } else {
        payload.cycle_mode = cycleMode;
        payload.anchor_date = anchorDate || todayStr;
        if (cycleMode === 'fixed_schedule' && fixedUnit === 'monthly') {
          payload.monthly_day = Number(monthlyDay) || 1;
          payload.interval_days = null;
        } else {
          payload.interval_days = Number(intervalDays) || 14;
          payload.monthly_day = null;
        }
      }
      if (isEdit && initial.id) {
        await apiFetch(`/api/countdowns/${initial.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await onSaved('已更新倒计时');
      } else {
        await apiFetch('/api/countdowns', { method: 'POST', body: JSON.stringify(payload) });
        await onSaved('已创建倒计时');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[32rem] max-h-[90vh] overflow-y-auto bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-[var(--shadow)]">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)]">
          <h3 className="cc-t-h2">{isEdit ? '编辑倒计时' : '新建倒计时'}</h3>
          <button type="button" onClick={onClose} className="text-[var(--fg-muted)] cursor-pointer p-1"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={submit} className="p-4 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg)] p-1 rounded-lg border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setKind('once')}
              className={`py-1.5 rounded-md text-[0.74rem] cursor-pointer ${kind === 'once' ? 'bg-[var(--card)] border border-[var(--primary)] font-semibold' : 'text-[var(--fg-muted)]'}`}
            >
              单次倒计时
            </button>
            <button
              type="button"
              onClick={() => setKind('periodic')}
              className={`py-1.5 rounded-md text-[0.74rem] cursor-pointer ${kind === 'periodic' ? 'bg-[var(--card)] border border-[var(--primary)] font-semibold' : 'text-[var(--fg-muted)]'}`}
            >
              周期性倒计时
            </button>
          </div>

          <label className="flex flex-col gap-1">
            <span className="cc-t-meta">标题</span>
            <input className="cc-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'periodic' ? '如：更换床单被套 / 定期复盘' : '如：项目上线截止'} required autoFocus />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="cc-t-meta">分组标签</span>
              <input list="cdGroupList" className="cc-input" value={groupTag} onChange={(e) => setGroupTag(e.target.value)} />
              <datalist id="cdGroupList">
                <option value="生活" />
                <option value="工作" />
                <option value="重要事件" />
                <option value="健康" />
              </datalist>
            </label>
            <label className="flex flex-col gap-1">
              <span className="cc-t-meta">分类</span>
              <select className="cc-input" value={categoryCode} onChange={(e) => setCategoryCode(e.target.value)}>
                <option value="">默认</option>
                {categories.map((c) => <option key={c.code} value={c.code}>{catOptionLabel(c.code, c.name)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="cc-t-meta">提前预警(天)</span>
              <input type="number" min={0} max={365} className="cc-input" placeholder="跟随全局" value={remindDays} onChange={(e) => setRemindDays(e.target.value)} />
            </label>
          </div>

          {kind === 'once' ? (
            <>
              <label className="flex flex-col gap-1">
                <span className="cc-t-meta">目标日期</span>
                <input type="date" className="cc-input" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} required />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">联动未发生日程（可选）</span>
                  <select className="cc-input" value={linkedTaskId} onChange={(e) => handleLinkTask(e.target.value)}>
                    <option value="">（不联动）</option>
                    {futureTasks.slice(0, 40).map((t) => (
                      <option key={t.id} value={t.id}>{t.date.slice(5)} {t.title}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">联动活跃计划（可选）</span>
                  <select className="cc-input" value={linkedPlanId} onChange={(e) => handleLinkPlan(e.target.value)}>
                    <option value="">（不联动）</option>
                    {plans.filter((p) => p.status === 'active').map((p) => (
                      <option key={p.id} value={p.id}>{p.target_date ? `${p.target_date.slice(5)} ` : ''}{p.title}</option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg p-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setCycleMode('from_completion')}
                  className={`cc-btn !py-1 ${cycleMode === 'from_completion' ? 'cc-btn-primary' : ''}`}
                >
                  完成日起 +N 天
                </button>
                <button
                  type="button"
                  onClick={() => setCycleMode('fixed_schedule')}
                  className={`cc-btn !py-1 ${cycleMode === 'fixed_schedule' ? 'cc-btn-primary' : ''}`}
                >
                  固定周期锚点
                </button>
              </div>
              {cycleMode === 'fixed_schedule' && (
                <div className="flex items-center gap-3 cc-t-meta">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="radio" checked={fixedUnit === 'interval'} onChange={() => setFixedUnit('interval')} /> 每 N 天
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input type="radio" checked={fixedUnit === 'monthly'} onChange={() => setFixedUnit('monthly')} /> 每月 X 日
                  </label>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {cycleMode === 'fixed_schedule' && fixedUnit === 'monthly' ? (
                  <label className="flex flex-col gap-1">
                    <span className="cc-t-meta">每月几号</span>
                    <input type="number" min={1} max={31} className="cc-input" value={monthlyDay} onChange={(e) => setMonthlyDay(e.target.value)} />
                  </label>
                ) : (
                  <label className="flex flex-col gap-1">
                    <span className="cc-t-meta">周期天数</span>
                    <input type="number" min={1} max={3650} className="cc-input" value={intervalDays} onChange={(e) => setIntervalDays(e.target.value)} />
                  </label>
                )}
                <label className="flex flex-col gap-1">
                  <span className="cc-t-meta">起始锚点日期</span>
                  <input type="date" className="cc-input" value={anchorDate} onChange={(e) => setAnchorDate(e.target.value)} />
                </label>
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="cc-t-meta">备注</span>
            <textarea rows={2} className="cc-input resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="更换标准 / 注意事项…" />
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">取消</button>
            <button type="submit" disabled={saving} className="cc-btn cc-btn-primary">{saving ? '保存中…' : '保存'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
