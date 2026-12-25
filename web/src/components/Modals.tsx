import { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, RotateCcw, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { catShortLabel, combineTimeWithNextDay, minToClockAndNextDay, minToTime, timeToMin } from '../lib/date';
import type {
  AiProvider,
  AppSettings,
  Category,
  EnergySlot,
  FreeSlot,
  Memo,
  MemoCleanupMode,
  Plan,
  PlanningSummary,
  Routine,
  Subtask,
  Task,
  TaskStatus,
} from '../lib/types';

function ModalShell({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${wide ? 'max-w-[38rem]' : 'max-w-[31rem]'} max-h-[90vh] overflow-y-auto bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-[var(--shadow)]`}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] sticky top-0 bg-[var(--card)] z-10">
          <h3 className="cc-t-h2">{title}</h3>
          <button type="button" onClick={onClose} className="text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 flex flex-col gap-3">{children}</div>
      </div>
    </div>
  );
}

function CatPicker({
  categories,
  selected,
  isDark,
  onSelect,
}: {
  categories: Category[];
  selected: string | null;
  isDark: boolean;
  onSelect: (code: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={() => onSelect(null)}
        className={`px-2 py-1 rounded-full text-[0.7rem] border cursor-pointer ${
          selected === null ? 'border-[var(--primary)] bg-[var(--primary-soft)] font-semibold' : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
        }`}
      >
        无标签
      </button>
      {categories.map((c) => {
        const active = selected === c.code;
        return (
          <button
            key={c.code}
            type="button"
            onClick={() => onSelect(c.code)}
            style={{
              backgroundColor: isDark ? c.color_dark : c.color_light,
              borderColor: c.accent,
              color: isDark ? '#f8fafc' : '#1e293b',
            }}
            title={`#${c.code} · ${c.name}`}
            className={`px-2 py-1 rounded-full text-[0.7rem] border cursor-pointer ${
              active ? 'ring-2 ring-[var(--primary)] font-bold' : 'opacity-90'
            }`}
          >
            {catShortLabel(c.code, c.name)}
          </button>
        );
      })}
    </div>
  );
}

/* ================= TASK MODAL ================= */
export function TaskModal({
  task,
  defaultDate,
  categories,
  ewSubcategories,
  plans = [],
  isDark,
  onClose,
  onSaved,
  onDeleted,
  onConfirmed,
}: {
  task: Partial<Task>;
  defaultDate: string;
  categories: Category[];
  ewSubcategories: string[];
  plans?: Plan[];
  isDark: boolean;
  onClose: () => void;
  onSaved: (msg: string, conflicts: { title: string; range: string }[]) => void;
  onDeleted: (id: number) => void;
  onConfirmed: () => void;
}) {
  const isNew = !task.id;
  const isDraft = task.confirm_state === 'draft';
  const [scheduleMode, setScheduleMode] = useState<'timed' | 'todo'>(task.start_min != null ? 'timed' : 'todo');
  const initS = minToClockAndNextDay(task.start_min);
  const initE = minToClockAndNextDay(task.end_min);
  const [title, setTitle] = useState(task.title || '');
  const [date, setDate] = useState(task.date || defaultDate);
  const [start, setStart] = useState(initS.time);
  const [startNextDay, setStartNextDay] = useState(initS.nextDay);
  const [end, setEnd] = useState(initE.time);
  const [endNextDay, setEndNextDay] = useState(initE.nextDay);
  const [cat, setCat] = useState<string | null>(task.category_code || null);
  const [ewSub, setEwSub] = useState<string | null>(task.sub_category || null);
  const [planId, setPlanId] = useState<string>(task.plan_id ? String(task.plan_id) : '');
  const [status, setStatus] = useState<TaskStatus>(task.status || 'todo');
  const [notes, setNotes] = useState(task.notes || '');
  const [subtasks, setSubtasks] = useState<Subtask[]>(task.subtasks || []);
  const [newSub, setNewSub] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);

  const switchScheduleMode = (next: 'timed' | 'todo') => {
    setScheduleMode(next);
    if (next === 'todo') {
      setStart('');
      setEnd('');
      setStartNextDay(false);
      setEndNextDay(false);
    } else if (!start && !end) {
      setStart('09:00');
      setEnd('10:00');
      setStartNextDay(false);
      setEndNextDay(false);
    }
  };

  const shiftTime = (delta: number) => {
    const s = combineTimeWithNextDay(start, startNextDay);
    const e = combineTimeWithNextDay(end, endNextDay);
    if (s === null) return;
    const dur = e !== null && e > s ? e - s : 60;
    const nextS = Math.max(0, Math.min(1740, s + delta));
    const nextE = Math.min(1800, nextS + dur);
    const ns = minToClockAndNextDay(nextS);
    const ne = minToClockAndNextDay(nextE);
    setStart(ns.time);
    setStartNextDay(ns.nextDay);
    setEnd(ne.time);
    setEndNextDay(ne.nextDay);
  };

  const applyDur = (dur: number) => {
    const s = combineTimeWithNextDay(start, startNextDay) ?? 9 * 60;
    const ns = minToClockAndNextDay(s);
    const ne = minToClockAndNextDay(Math.min(1800, s + dur));
    setStart(ns.time);
    setStartNextDay(ns.nextDay);
    setEnd(ne.time);
    setEndNextDay(ne.nextDay);
  };

  const handleAutoSchedule = async () => {
    if (!task.id || autoBusy) return;
    setAutoBusy(true);
    try {
      const res = await apiFetch<{ task: Task; conflicts?: { title: string; range: string }[] }>(
        `/api/tasks/${task.id}/auto-schedule`,
        { method: 'POST', body: JSON.stringify({ date }) }
      );
      onSaved(`已自动排入 ${res.task.start_time}-${res.task.end_time}`, res.conflicts || []);
    } finally {
      setAutoBusy(false);
    }
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const sm = scheduleMode === 'todo' ? null : combineTimeWithNextDay(start, startNextDay);
    let em = scheduleMode === 'todo' ? null : combineTimeWithNextDay(end, endNextDay);
    if (sm !== null && em !== null && em < sm && em < 720 && sm >= 1080) em += 1440;
    const payload = {
      title: title.trim(),
      date,
      start_min: sm,
      end_min: em,
      category_code: cat,
      sub_category: cat === 'EW' ? ewSub : null,
      plan_id: planId ? Number(planId) : null,
      status,
      notes,
      subtasks,
      confirm_state: isDraft ? 'draft' : 'confirmed',
    };
    const res = task.id
      ? await apiFetch<{ conflicts: { title: string; range: string }[] }>(`/api/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
      : await apiFetch<{ conflicts: { title: string; range: string }[] }>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
    onSaved(task.id ? '已保存修改' : (scheduleMode === 'todo' ? '已记入今日待办' : '已创建日程'), res.conflicts || []);
  };

  const handleConfirm = async () => {
    if (!task.id) return;
    const sm = scheduleMode === 'todo' ? null : combineTimeWithNextDay(start, startNextDay);
    let em = scheduleMode === 'todo' ? null : combineTimeWithNextDay(end, endNextDay);
    if (sm !== null && em !== null && em < sm && em < 720 && sm >= 1080) em += 1440;
    await apiFetch('/api/planning/confirm', {
      method: 'POST',
      body: JSON.stringify({
        updates: [{
          id: task.id,
          date,
          title: title.trim(),
          start_min: sm,
          end_min: em,
          category_code: cat,
          sub_category: cat === 'EW' ? ewSub : null,
          plan_id: planId ? Number(planId) : null,
          notes,
          subtasks,
        }],
      }),
    });
    onConfirmed();
  };

  const handleDelete = async () => {
    if (!task.id) return;
    await apiFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
    onDeleted(task.id);
  };

  const modalTitle = isNew
    ? (scheduleMode === 'todo' ? '新建今日待办' : '新建日程')
    : isDraft
      ? '编辑草案（待确认）'
      : (scheduleMode === 'todo' ? '编辑今日待办' : '编辑日程');

  return (
    <ModalShell title={modalTitle} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg)] p-1 rounded-lg border border-[var(--border)]">
          <button
            type="button"
            onClick={() => switchScheduleMode('timed')}
            className={`py-1.5 px-2 rounded-md text-[0.76rem] font-medium cursor-pointer transition ${
              scheduleMode === 'timed'
                ? 'bg-[var(--card)] border border-[var(--primary)] text-[var(--fg)] font-semibold'
                : 'text-[var(--fg-muted)] border border-transparent'
            }`}
          >
            ⏰ 定时日程
          </button>
          <button
            type="button"
            onClick={() => switchScheduleMode('todo')}
            className={`py-1.5 px-2 rounded-md text-[0.76rem] font-medium cursor-pointer transition ${
              scheduleMode === 'todo'
                ? 'bg-[var(--card)] border border-[var(--primary)] text-[var(--fg)] font-semibold'
                : 'text-[var(--fg-muted)] border border-transparent'
            }`}
          >
            📝 今日待办（未定时）
          </button>
        </div>

        <label className="flex flex-col gap-1">
          <span className="cc-t-ui text-[var(--fg-muted)]">任务标题</span>
          <input className="cc-input" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </label>

        {scheduleMode === 'todo' ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-end gap-2">
              <label className="flex flex-col gap-1 flex-1">
                <span className="cc-t-ui text-[var(--fg-muted)]">日期</span>
                <input type="date" className="cc-input" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              {!isNew && task.id && (
                <button
                  type="button"
                  disabled={autoBusy}
                  onClick={handleAutoSchedule}
                  className="cc-btn cc-btn-primary shrink-0"
                >
                  {autoBusy ? '排程中…' : '✨ 自动排入空档'}
                </button>
              )}
            </div>
            <div className="cc-t-meta bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5">
              暂不占时间轴，显示在右侧「待办」Tab，可随时勾选完成或一键自动排入空档。
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[0.72rem] text-[var(--fg-muted)]">日期</span>
                <input type="date" className="cc-input" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.72rem] text-[var(--fg-muted)] flex items-center justify-between gap-1">
                  <span>开始时间</span>
                  <button
                    type="button"
                    onClick={() => setStartNextDay((v) => !v)}
                    className={`px-1 rounded border text-[0.6rem] cursor-pointer ${
                      startNextDay ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-bold' : 'border-[var(--border)] text-[var(--fg-muted)]'
                    }`}
                  >
                    {startNextDay ? '次日+1' : '+1'}
                  </button>
                </span>
                <input type="time" className="cc-input" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.72rem] text-[var(--fg-muted)] flex items-center justify-between gap-1">
                  <span>结束时间</span>
                  <button
                    type="button"
                    onClick={() => setEndNextDay((v) => !v)}
                    className={`px-1 rounded border text-[0.6rem] cursor-pointer ${
                      endNextDay ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-bold' : 'border-[var(--border)] text-[var(--fg-muted)]'
                    }`}
                  >
                    {endNextDay ? '次日+1' : '+1'}
                  </button>
                </span>
                <input type="time" className="cc-input" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>

            <div className="flex items-center flex-wrap gap-1">
              <span className="text-[0.68rem] text-[var(--fg-muted)]">平移:</span>
              {[-30, -15, 15, 30].map((d) => (
                <button key={d} type="button" onClick={() => shiftTime(d)} className="cc-btn !px-2 !py-0.5 !text-[0.68rem]">
                  {d > 0 ? `+${d}m` : `${d}m`}
                </button>
              ))}
              <span className="text-[0.68rem] text-[var(--fg-muted)] ml-1">时长:</span>
              {[30, 60, 90, 120].map((d) => (
                <button key={d} type="button" onClick={() => applyDur(d)} className="cc-btn !px-2 !py-0.5 !text-[0.68rem]">
                  {d >= 60 ? `${d / 60}h` : `${d}m`}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="flex flex-col gap-1">
          <span className="text-[0.72rem] text-[var(--fg-muted)]">精力分类</span>
          <CatPicker
            categories={categories}
            selected={cat}
            isDark={isDark}
            onSelect={(code) => { setCat(code); if (code !== 'EW') setEwSub(null); }}
          />
        </div>

        {cat === 'EW' && (
          <div className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">EW 二级子分类</span>
            <div className="flex flex-wrap gap-1.5">
              {[null, ...ewSubcategories].map((sub) => (
                <button
                  key={sub || 'auto'}
                  type="button"
                  onClick={() => setEwSub(sub)}
                  className={`px-2 py-0.5 rounded-full text-[0.68rem] border cursor-pointer ${
                    ewSub === sub ? 'border-[var(--primary)] bg-[var(--primary-soft)] font-semibold' : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  {sub ? `#${sub}` : '自动推断'}
                </button>
              ))}
            </div>
          </div>
        )}

        {plans.length > 0 && (() => {
          const selectablePlans = plans
            .filter((p) => p.status === 'active' || p.status === 'paused' || String(p.id) === planId)
            .sort((a, b) => {
              const aMatch = cat && a.category_code === cat ? 0 : 1;
              const bMatch = cat && b.category_code === cat ? 0 : 1;
              if (aMatch !== bMatch) return aMatch - bMatch;
              return (a.priority ?? 2) - (b.priority ?? 2);
            });
          if (selectablePlans.length === 0) return null;
          return (
            <label className="flex flex-col gap-1">
              <span className="text-[0.72rem] text-[var(--fg-muted)]">关联事件 / 项目（可选，用于复盘二级统计）</span>
              <select
                className="cc-input"
                value={planId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPlanId(nextId);
                  if (nextId && !cat) {
                    const hit = selectablePlans.find((p) => String(p.id) === nextId);
                    if (hit?.category_code) setCat(hit.category_code);
                  }
                }}
              >
                <option value="">（不关联）</option>
                {selectablePlans.map((p) => {
                  const spanLabel = p.start_date && p.target_date && p.start_date < p.target_date
                    ? ` (${p.start_date.slice(5)}~${p.target_date.slice(5)})`
                    : '';
                  return (
                    <option key={p.id} value={String(p.id)}>
                      {p.title}{spanLabel}{p.category_code ? ` · #${p.category_code}` : ''}
                    </option>
                  );
                })}
              </select>
            </label>
          );
        })()}

        <div className="flex items-center gap-4 text-[0.78rem]">
          {(['todo', 'done', 'cancelled'] as const).map((s) => (
            <label key={s} className="inline-flex items-center gap-1 cursor-pointer">
              <input type="radio" checked={status === s} onChange={() => setStatus(s)} />
              {s === 'todo' ? '待完成' : s === 'done' ? '已完成' : '已取消'}
            </label>
          ))}
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[0.72rem] text-[var(--fg-muted)]">备注</span>
          <textarea rows={2} className="cc-input resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-[0.72rem] text-[var(--fg-muted)]">子任务</span>
          {subtasks.map((st, idx) => (
            <div key={idx} className="flex items-center gap-2 bg-[var(--bg)] rounded px-2 py-1 text-[0.76rem]">
              <input
                type="checkbox"
                checked={st.done}
                onChange={(e) => setSubtasks((arr) => arr.map((x, i) => (i === idx ? { ...x, done: e.target.checked } : x)))}
              />
              <span className="flex-1">{st.text}</span>
              <button type="button" onClick={() => setSubtasks((arr) => arr.filter((_, i) => i !== idx))} className="text-[var(--fg-muted)] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="flex gap-1.5">
            <input className="cc-input flex-1" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="输入子任务..." />
            <button
              type="button"
              onClick={() => {
                if (!newSub.trim()) return;
                setSubtasks((arr) => [...arr, { text: newSub.trim(), done: false }]);
                setNewSub('');
              }}
              className="cc-btn"
            >
              添加
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
          {!isNew && (
            <button type="button" onClick={handleDelete} className="cc-btn cc-btn-danger">
              <Trash2 className="w-3.5 h-3.5" /> 删除
            </button>
          )}
          {!isNew && isDraft && (
            <button type="button" onClick={handleConfirm} className="cc-btn cc-btn-success">
              <Check className="w-3.5 h-3.5" /> 确认排期
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">取消</button>
          <button type="submit" className="cc-btn cc-btn-primary">保存</button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ================= DRAFT CONFIRM MODAL ================= */
export function DraftConfirmModal({
  date,
  onClose,
  onChanged,
  onToast,
}: {
  date: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [summary, setSummary] = useState<PlanningSummary | null>(null);
  const [rows, setRows] = useState<{ id: number; checked: boolean; title: string; start: string; end: string; kind: string; conflictTxt: string }[]>([]);

  const reload = async () => {
    const res = await apiFetch<PlanningSummary>(`/api/planning/summary?date=${date}`);
    setSummary(res);
    setRows(
      res.drafts.map((d) => ({
        id: d.id,
        checked: true,
        title: d.title,
        start: d.start_min !== null ? minToTime(d.start_min) : '',
        end: d.end_min !== null ? minToTime(d.end_min) : '',
        kind: d.routine_id ? 'Routine' : d.plan_id ? '计划' : 'AI草案',
        conflictTxt: d.conflicts?.length ? `⚠ 与 ${d.conflicts.map((c) => `${c.title}(${c.range})`).join('、')} 重叠` : '',
      }))
    );
  };

  useEffect(() => { reload(); }, [date]);

  const confirmRows = async (onlyChecked: boolean) => {
    const target = rows.filter((r) => !onlyChecked || r.checked);
    if (!target.length) return onToast('请先勾选要确认的草案');
    const res = await apiFetch<{ confirmed_count: number }>('/api/planning/confirm', {
      method: 'POST',
      body: JSON.stringify({
        updates: target.map((r) => ({ id: r.id, title: r.title.trim(), start_min: timeToMin(r.start), end_min: timeToMin(r.end) })),
      }),
    });
    onToast(`已确认 ${res.confirmed_count} 条日程`);
    await onChanged();
    onClose();
  };

  const regenerate = async () => {
    await apiFetch('/api/planning/generate-draft', { method: 'POST', body: JSON.stringify({ date }) });
    await reload();
    await onChanged();
  };

  const clearAll = async () => {
    if (!confirm(`确定清空 ${date} 的全部草案？`)) return;
    await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ date }) });
    onToast('已清空草案');
    await onChanged();
    onClose();
  };

  return (
    <ModalShell title={`🗓️ 时间确认 · ${date}`} wide onClose={onClose}>
      <div className="flex flex-wrap gap-1.5 items-center">
        {summary?.free_slots.length ? (
          <>
            <span className="text-[0.72rem] text-[var(--fg-muted)]">空闲（{summary.free_hours}h）：</span>
            {summary.free_slots.map((s, i) => (
              <span key={i} className="text-[0.68rem] px-2 py-0.5 rounded-full bg-[var(--success-soft)] border border-[var(--success)]/45 text-[var(--success)] tabular-nums">
                {s.start_time}-{s.end_time}
              </span>
            ))}
          </>
        ) : (
          <span className="text-[0.72rem] text-[var(--fg-muted)]">当天已基本排满</span>
        )}
      </div>

      <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
        {rows.length === 0 ? (
          <div className="text-center text-[var(--fg-muted)] py-6 text-[0.76rem]">暂无待确认草案，点「✨ 补充推荐」生成。</div>
        ) : (
          rows.map((r) => (
            <div key={r.id} className={`rounded-lg border p-2.5 flex flex-col gap-1.5 ${r.conflictTxt ? 'border-[var(--danger)] bg-[var(--danger-soft)]' : 'border-[var(--border)] bg-[var(--bg)]'}`}>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={r.checked}
                  onChange={(e) => setRows((arr) => arr.map((x) => (x.id === r.id ? { ...x, checked: e.target.checked } : x)))}
                />
                <input
                  className="cc-input flex-1 !py-1"
                  value={r.title}
                  onChange={(e) => setRows((arr) => arr.map((x) => (x.id === r.id ? { ...x, title: e.target.value } : x)))}
                />
                <span className="text-[0.66rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)]">{r.kind}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ ids: [r.id] }) });
                    await reload();
                    await onChanged();
                  }}
                  className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.68rem]"
                >
                  跳过
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">时间：</span>
                <input
                  type="time"
                  className="cc-input !py-0.5 !px-1.5 !text-[0.72rem]"
                  value={r.start}
                  onChange={(e) => setRows((arr) => arr.map((x) => (x.id === r.id ? { ...x, start: e.target.value } : x)))}
                />
                <span className="text-[var(--fg-muted)]">—</span>
                <input
                  type="time"
                  className="cc-input !py-0.5 !px-1.5 !text-[0.72rem]"
                  value={r.end}
                  onChange={(e) => setRows((arr) => arr.map((x) => (x.id === r.id ? { ...x, end: e.target.value } : x)))}
                />
              </div>
              {r.conflictTxt && <div className="text-[0.68rem] text-[var(--danger)]">{r.conflictTxt}</div>}
            </div>
          ))
        )}
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)] flex-wrap">
        <button type="button" onClick={clearAll} className="cc-btn cc-btn-danger">清空全部</button>
        <div className="flex-1" />
        <button type="button" onClick={regenerate} className="cc-btn cc-btn-ghost">✨ 补充推荐</button>
        <button type="button" onClick={() => confirmRows(true)} className="cc-btn cc-btn-primary">确认选中</button>
        <button type="button" onClick={() => confirmRows(false)} className="cc-btn cc-btn-success">全部确认</button>
      </div>
    </ModalShell>
  );
}

/* ================= ROLLOVER MODAL ================= */
export function RolloverModal({
  targetDate,
  tasks,
  catMap,
  onClose,
  onChanged,
  onToast,
}: {
  targetDate: string;
  tasks: Task[];
  catMap?: Map<string, Category>;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onToast: (msg: string, actionLabel?: string, onAction?: () => Promise<void>) => void;
}) {
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set(tasks.map((t) => t.id)));
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    setCheckedIds((prev) => {
      const valid = new Set(tasks.map((t) => t.id));
      const next = new Set<number>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
      }
      return next;
    });
  }, [tasks]);

  const handleRowAction = async (task: Task, action: 'move' | 'cancel' | 'delete') => {
    if (busyKey) return;
    setBusyKey(`${task.id}-${action}`);
    try {
      if (action === 'delete') {
        await apiFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
        onToast(`已删除：${task.title}`, '撤销', async () => {
          await apiFetch(`/api/tasks/${task.id}/restore`, { method: 'POST' });
          onToast('已恢复任务');
          await onChanged();
        });
      } else {
        await apiFetch<{ count: number }>('/api/planning/rollover', {
          method: 'POST',
          body: JSON.stringify({ ids: [task.id], targetDate, action }),
        });
        onToast(action === 'move' ? `已顺延到 ${targetDate.slice(5)}：${task.title}` : `已标为不做：${task.title}`);
      }
      await onChanged();
    } finally {
      setBusyKey(null);
    }
  };

  const execBulk = async (action: 'move' | 'cancel' | 'delete') => {
    const ids = [...checkedIds];
    if (!ids.length || busyKey) return;
    setBusyKey(`bulk-${action}`);
    try {
      if (action === 'delete') {
        await Promise.all(ids.map((id) => apiFetch(`/api/tasks/${id}`, { method: 'DELETE' })));
        onToast(`已删除 ${ids.length} 项任务`);
      } else {
        const res = await apiFetch<{ count: number }>('/api/planning/rollover', {
          method: 'POST',
          body: JSON.stringify({ ids, targetDate, action }),
        });
        onToast(action === 'move' ? `已顺延 ${res.count} 项到 ${targetDate.slice(5)}` : `已标为不做 ${res.count} 项`);
      }
      await onChanged();
      if (ids.length >= tasks.length) onClose();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <ModalShell title="↪ 未完成任务顺延（近 7 天）" wide onClose={onClose}>
      <p className="text-[0.74rem] text-[var(--fg-muted)]">
        可直接对单行点击「做 / 不做 / 删除」，或勾选后批量处理（目标日期：<strong className="text-[var(--fg)]">{targetDate}</strong>）：
      </p>
      <div className="flex flex-col gap-1.5 max-h-[50vh] overflow-y-auto">
        {tasks.length === 0 ? (
          <div className="text-center text-[var(--fg-muted)] py-8 text-[0.76rem]">近 7 天暂无待顺延的未完成任务</div>
        ) : (
          tasks.map((t) => {
            const isRowBusy = busyKey !== null;
            return (
              <div key={t.id} className="flex items-center gap-2 p-2 rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                <input
                  type="checkbox"
                  checked={checkedIds.has(t.id)}
                  onChange={(e) => {
                    setCheckedIds((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(t.id);
                      else next.delete(t.id);
                      return next;
                    });
                  }}
                  className="cursor-pointer shrink-0"
                />
                <span className="text-[0.68rem] px-1.5 py-0.5 rounded bg-[var(--card)] text-[var(--fg-muted)] tabular-nums shrink-0">{t.date.slice(5)}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[0.78rem] font-medium truncate" title={t.title}>{t.title}</div>
                  {t.category_code && (
                    <span className="text-[0.64rem] text-[var(--fg-muted)]" title={`#${t.category_code}`}>
                      {catMap?.get(t.category_code) ? catShortLabel(t.category_code, catMap.get(t.category_code)!.name) : t.category_code}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isRowBusy}
                    onClick={() => handleRowAction(t, 'move')}
                    title={`顺延到 ${targetDate.slice(5)} 做`}
                    className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem] disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" /> 做
                  </button>
                  <button
                    type="button"
                    disabled={isRowBusy}
                    onClick={() => handleRowAction(t, 'cancel')}
                    title="标记为不做（已取消，保留历史记录）"
                    className="cc-btn !py-0.5 !px-2 !text-[0.68rem] disabled:opacity-50"
                  >
                    <X className="w-3 h-3" /> 不做
                  </button>
                  <button
                    type="button"
                    disabled={isRowBusy}
                    onClick={() => handleRowAction(t, 'delete')}
                    title="删除任务（移入回收站，可撤销）"
                    aria-label="删除任务"
                    className="cc-btn cc-btn-danger !py-0.5 !px-1.5 !text-[0.68rem] disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {tasks.length > 0 && (
        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)] flex-wrap">
          <button type="button" disabled={busyKey !== null || checkedIds.size === 0} onClick={() => execBulk('delete')} className="cc-btn cc-btn-danger disabled:opacity-50">
            <Trash2 className="w-3.5 h-3.5" /> 批量删除
          </button>
          <button type="button" disabled={busyKey !== null || checkedIds.size === 0} onClick={() => execBulk('cancel')} className="cc-btn disabled:opacity-50">
            批量不做
          </button>
          <div className="flex-1" />
          <button type="button" disabled={busyKey !== null || checkedIds.size === 0} onClick={() => execBulk('move')} className="cc-btn cc-btn-primary disabled:opacity-50">
            ↪ 批量顺延到当天
          </button>
        </div>
      )}
    </ModalShell>
  );
}

/* ================= ROUTINE MODAL ================= */
export function RoutineModal({
  routine,
  categories,
  isDark,
  onClose,
  onSaved,
}: {
  routine: Partial<Routine>;
  categories: Category[];
  isDark: boolean;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
}) {
  const isNew = !routine.id;
  const [title, setTitle] = useState(routine.title || '');
  const [freq, setFreq] = useState<Routine['freq_type']>(routine.freq_type || 'daily');
  const [days, setDays] = useState<number[]>(routine.days_of_week || []);
  const [start, setStart] = useState(routine.preferred_start_min != null ? minToTime(routine.preferred_start_min) : '');
  const [dur, setDur] = useState(routine.duration_min || 60);
  const [priority, setPriority] = useState(routine.priority || 2);
  const [energy, setEnergy] = useState<EnergySlot>(routine.energy_slot || 'any');
  const [active, setActive] = useState(routine.active !== undefined ? routine.active : true);
  const [cat, setCat] = useState<string | null>(routine.category_code || null);
  const [notes, setNotes] = useState(routine.notes || '');
  const [daysErr, setDaysErr] = useState('');

  const isWeekly = freq !== 'daily';

  const switchKind = (kind: 'daily' | 'weekly') => {
    setDaysErr('');
    if (kind === 'daily') {
      setFreq('daily');
    } else if (freq === 'daily') {
      setFreq('weekly');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (freq === 'weekly' && days.length === 0) {
      setDaysErr('请至少选择 1 个星期');
      return;
    }
    setDaysErr('');
    const payload = {
      title: title.trim(),
      freq_type: freq,
      days_of_week: freq === 'weekly' ? days : [],
      preferred_start_min: timeToMin(start),
      duration_min: Number(dur) || 60,
      priority: Number(priority) || 2,
      energy_slot: energy,
      active,
      category_code: cat,
      notes,
    };
    if (routine.id) await apiFetch(`/api/routines/${routine.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    else await apiFetch('/api/routines', { method: 'POST', body: JSON.stringify(payload) });
    await onSaved(routine.id ? `已更新${isWeekly ? '周' : '日'} Routine` : `已创建${isWeekly ? '周' : '日'} Routine`);
    onClose();
  };

  return (
    <ModalShell title={`${isNew ? '新建' : '编辑'}${isWeekly ? '周 Routine' : '日 Routine'}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg)] p-1 rounded-lg border border-[var(--border)]">
          <button
            type="button"
            onClick={() => switchKind('daily')}
            className={`py-1.5 px-2 rounded-md text-[0.76rem] font-medium cursor-pointer transition ${
              !isWeekly ? 'bg-[var(--card)] border border-[var(--primary)] text-[var(--fg)] font-semibold' : 'text-[var(--fg-muted)] border border-transparent'
            }`}
          >
            ☀️ 日 Routine（每天）
          </button>
          <button
            type="button"
            onClick={() => switchKind('weekly')}
            className={`py-1.5 px-2 rounded-md text-[0.76rem] font-medium cursor-pointer transition ${
              isWeekly ? 'bg-[var(--card)] border border-[var(--primary)] text-[var(--fg)] font-semibold' : 'text-[var(--fg-muted)] border border-transparent'
            }`}
          >
            📅 周 Routine（按周循环）
          </button>
        </div>
        <label className="flex flex-col gap-1">
          <span className="cc-t-ui text-[var(--fg-muted)]">节律名称</span>
          <input className="cc-input" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </label>
        <div className={`grid gap-2 ${isWeekly ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {isWeekly && (
            <label className="flex flex-col gap-1">
              <span className="cc-t-ui text-[var(--fg-muted)]">周周期</span>
              <select
                className="cc-input"
                value={freq}
                onChange={(e) => {
                  setDaysErr('');
                  setFreq(e.target.value as Routine['freq_type']);
                }}
              >
                <option value="weekly">自定义星期</option>
                <option value="weekdays">工作日（周一~五）</option>
                <option value="weekends">周末（周六日）</option>
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="cc-t-ui text-[var(--fg-muted)]">偏好开始</span>
            <input type="time" className="cc-input" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="cc-t-ui text-[var(--fg-muted)]">时长(分)</span>
            <input type="number" min={10} max={480} step={5} className="cc-input" value={dur} onChange={(e) => setDur(Number(e.target.value))} />
          </label>
        </div>
        {freq === 'weekly' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-1.5">
              {[[1, '周一'], [2, '周二'], [3, '周三'], [4, '周四'], [5, '周五'], [6, '周六'], [0, '周日']].map(([num, lbl]) => {
                const n = Number(num);
                const selected = days.includes(n);
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setDaysErr('');
                      setDays((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));
                    }}
                    className={`px-2.5 py-1 rounded-md border text-[0.74rem] cursor-pointer transition ${
                      selected
                        ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--primary-fg)] font-semibold'
                        : 'bg-[var(--bg)] border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            {daysErr && <span className="text-[0.7rem] text-[var(--danger)]">{daysErr}</span>}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">优先级</span>
            <select className="cc-input" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
              <option value={1}>P1 · 高</option>
              <option value={2}>P2 · 中</option>
              <option value={3}>P3 · 低</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">精力时段</span>
            <select className="cc-input" value={energy} onChange={(e) => setEnergy(e.target.value as EnergySlot)}>
              <option value="any">跟随分类/弹性</option>
              <option value="morning">上午 (08-12)</option>
              <option value="afternoon">下午 (13-18)</option>
              <option value="evening">晚间 (18-23)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">状态</span>
            <label className="cc-input flex items-center gap-1.5 cursor-pointer text-[0.74rem]">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              推荐草案
            </label>
          </label>
        </div>
        <CatPicker categories={categories} selected={cat} isDark={isDark} onSelect={setCat} />
        <textarea rows={2} className="cc-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="备注..." />
        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
          {!isNew && (
            <button
              type="button"
              onClick={async () => {
                if (!confirm('确认删除此 Routine？')) return;
                await apiFetch(`/api/routines/${routine.id}`, { method: 'DELETE' });
                await onSaved('已删除 Routine');
                onClose();
              }}
              className="cc-btn cc-btn-danger"
            >
              删除
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">取消</button>
          <button type="submit" className="cc-btn cc-btn-primary">保存</button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ================= PLAN MODAL ================= */
export function PlanModal({
  plan,
  defaultHorizon,
  allPlans,
  categories,
  isDark,
  onClose,
  onSaved,
}: {
  plan: Partial<Plan>;
  defaultHorizon: 'long' | 'short';
  allPlans: Plan[];
  categories: Category[];
  isDark: boolean;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
}) {
  const isNew = !plan.id;
  const [title, setTitle] = useState(plan.title || '');
  const [horizon, setHorizon] = useState<'long' | 'short'>(plan.horizon || defaultHorizon);
  const [parentId, setParentId] = useState(plan.parent_id ? String(plan.parent_id) : '');
  const [priority, setPriority] = useState(plan.priority || 2);
  const [energy, setEnergy] = useState<EnergySlot>(plan.energy_slot || 'any');
  const [status, setStatus] = useState<Plan['status']>(plan.status || 'active');
  const [startDate, setStartDate] = useState(plan.start_date || '');
  const [targetDate, setTargetDate] = useState(plan.target_date || '');
  const [chunkMin, setChunkMin] = useState(plan.chunk_min || 60);
  const [estHours, setEstHours] = useState(plan.est_hours != null ? String(plan.est_hours) : '');
  const [progress, setProgress] = useState(plan.progress || 0);
  const [autoProg, setAutoProg] = useState((plan.progress_mode || (horizon === 'long' ? 'auto' : 'manual')) === 'auto');
  const [cat, setCat] = useState<string | null>(plan.category_code || null);
  const [notes, setNotes] = useState(plan.notes || '');

  const longOptions = allPlans.filter((x) => x.horizon === 'long' && x.id !== plan.id);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: title.trim(),
      horizon,
      parent_id: horizon === 'short' ? (parentId ? Number(parentId) : null) : null,
      priority: Number(priority) || 2,
      energy_slot: energy,
      status,
      start_date: startDate || null,
      target_date: targetDate || null,
      chunk_min: Number(chunkMin) || 60,
      est_hours: estHours === '' ? null : Number(estHours),
      progress: Number(progress) || 0,
      progress_mode: horizon === 'long' && autoProg ? 'auto' : 'manual',
      category_code: cat,
      notes,
    };
    if (plan.id) await apiFetch(`/api/plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    else await apiFetch('/api/plans', { method: 'POST', body: JSON.stringify(payload) });
    await onSaved(plan.id ? '已更新计划' : '已创建计划');
    onClose();
  };

  return (
    <ModalShell title={isNew ? (horizon === 'long' ? '新建长期目标' : '新建短期计划') : '编辑计划'} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[0.72rem] text-[var(--fg-muted)]">计划标题</span>
          <input className="cc-input" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">层级</span>
            <select className="cc-input" value={horizon} onChange={(e) => setHorizon(e.target.value as 'long' | 'short')}>
              <option value="short">短期计划</option>
              <option value="long">长期目标</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">优先级</span>
            <select className="cc-input" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
              <option value={1}>P1 · 高</option>
              <option value={2}>P2 · 中</option>
              <option value={3}>P3 · 低</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">精力时段</span>
            <select className="cc-input" value={energy} onChange={(e) => setEnergy(e.target.value as EnergySlot)}>
              <option value="any">跟随分类/弹性</option>
              <option value="morning">上午 (08-12)</option>
              <option value="afternoon">下午 (13-18)</option>
              <option value="evening">晚间 (18-23)</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {horizon === 'short' && (
            <label className="flex flex-col gap-1">
              <span className="text-[0.72rem] text-[var(--fg-muted)]">挂载长期目标</span>
              <select className="cc-input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">（不挂载）</option>
                {longOptions.map((o) => <option key={o.id} value={o.id}>🎯 {o.title}</option>)}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">状态</span>
            <select className="cc-input" value={status} onChange={(e) => setStatus(e.target.value as Plan['status'])}>
              <option value="active">进行中</option>
              <option value="paused">已暂停</option>
              <option value="done">已完成</option>
              <option value="archived">已归档</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">开始日期</span>
            <input type="date" className="cc-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">目标截止</span>
            <input type="date" className="cc-input" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">单次排期(分)</span>
            <input type="number" min={15} max={480} step={15} className="cc-input" value={chunkMin} onChange={(e) => setChunkMin(Number(e.target.value))} />
          </label>
        </div>
        <div className="cc-t-meta -mt-1">
          填写跨多天的开始与截止日期后，将在月视图自动显示跨日长条；日程可关联至此项目并在精力复盘按二级展开。
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[0.72rem] text-[var(--fg-muted)]">预估总工时(h)</span>
            <input type="number" min={0} step={0.5} className="cc-input" value={estHours} onChange={(e) => setEstHours(e.target.value)} />
          </label>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[0.72rem] text-[var(--fg-muted)]">
              <span>进度：<strong>{progress}%</strong></span>
              {horizon === 'long' && (
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={autoProg} onChange={(e) => setAutoProg(e.target.checked)} />
                  自动汇总
                </label>
              )}
            </div>
            <input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
          </div>
        </div>
        <CatPicker categories={categories} selected={cat} isDark={isDark} onSelect={setCat} />
        <textarea rows={2} className="cc-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="备注..." />
        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
          {!isNew && (
            <button
              type="button"
              onClick={async () => {
                if (!confirm('确认删除此计划？')) return;
                await apiFetch(`/api/plans/${plan.id}`, { method: 'DELETE' });
                await onSaved('已删除计划');
                onClose();
              }}
              className="cc-btn cc-btn-danger"
            >
              删除
            </button>
          )}
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">取消</button>
          <button type="submit" className="cc-btn cc-btn-primary">保存</button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ================= SETTINGS MODAL (WITH AI DUAL-CHANNEL CONFIG) ================= */
export function SettingsModal({
  selectedDate,
  showEvents,
  onToggleEvents,
  onClose,
  onSavedSettings,
  onRestoredTask,
  onGoView,
  onToast,
}: {
  selectedDate: string;
  showEvents: boolean;
  onToggleEvents: (v: boolean) => void;
  onClose: () => void;
  onSavedSettings: () => Promise<void>;
  onRestoredTask: () => Promise<void>;
  onGoView: (v: 'analytics' | 'search') => void;
  onToast: (msg: string) => void;
}) {
  const [s, setS] = useState<AppSettings | null>(null);
  const [newApiKey, setNewApiKey] = useState('');
  const [trash, setTrash] = useState<Task[]>([]);
  const [bkText, setBkText] = useState('');
  const [promptMsg, setPromptMsg] = useState('');

  const load = async () => {
    const [setRes, trashRes, bkRes] = await Promise.all([
      apiFetch<{ settings: AppSettings }>('/api/settings'),
      apiFetch<{ tasks: Task[] }>('/api/tasks/trash'),
      apiFetch<{ backups: { file: string; size_kb: number }[] }>('/api/backups').catch(() => ({ backups: [] })),
    ]);
    setS(setRes.settings);
    setTrash(trashRes.tasks);
    setBkText(bkRes.backups.length ? `已有 ${bkRes.backups.length} 份快照，最新：${bkRes.backups[0].file} (${bkRes.backups[0].size_kb} KB)` : '暂无快照备份');
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!s) return;
    const patch: Record<string, unknown> = {
      default_wake_time: s.default_wake_time,
      default_sleep_time: s.default_sleep_time,
      daily_max_minutes: s.daily_max_minutes,
      task_buffer_min: s.task_buffer_min,
      max_plans_per_day: s.max_plans_per_day,
      ai_provider: s.ai_provider,
      default_agy_model: s.default_agy_model,
      llm_base_url: s.llm_base_url,
      llm_model: s.llm_model,
    };
    if (newApiKey.trim()) patch.llm_api_key = newApiKey.trim();
    await apiFetch('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) });
    setNewApiKey('');
    onToast('设置已保存');
    await load();
    await onSavedSettings();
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
      `你是我的 ChronoCore 时间规划助手。请基于以下上下文先和我确认 ${ctx.date} 及未来两天安排，再调用 POST /api/ai/dispatch。`,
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

  return (
    <ModalShell title="⚙ 设置与工具箱" wide onClose={onClose}>
      <div className="sm:hidden bg-[var(--bg)] border border-[var(--border)] rounded-lg p-2.5">
        <div className="text-[0.76rem] font-semibold mb-1.5">页面跳转</div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { onGoView('analytics'); onClose(); }} className="cc-btn flex-1">📊 精力复盘</button>
          <button type="button" onClick={() => { onGoView('search'); onClose(); }} className="cc-btn flex-1">🔍 历史记忆</button>
        </div>
      </div>

      {s && (
        <>
          {/* AI Dual-Channel Config */}
          <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2">
            <div className="font-semibold text-[0.78rem]">AI 对话双通道配置</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">默认通道</span>
                <select
                  className="cc-input"
                  value={s.ai_provider}
                  onChange={(e) => setS({ ...s, ai_provider: e.target.value as AiProvider })}
                >
                  <option value="http">轻量 HTTP API（DeepSeek / OpenAI 兼容 · 推荐）</option>
                  <option value="agy">本机 CLI 通道</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">默认 CLI 模型</span>
                <input
                  list="cliModelPresets"
                  className="cc-input"
                  placeholder="留空跟随 CLI 默认"
                  value={s.default_agy_model ?? ''}
                  onChange={(e) => setS({ ...s, default_agy_model: e.target.value })}
                />
                <datalist id="cliModelPresets">
                  <option value="gemini-4-hydrogen-medium">Gemini 4 Hydrogen (Medium · 默认)</option>
                  <option value="gemini-4-hydrogen-low">Gemini 4 Hydrogen (Low · 极速)</option>
                  <option value="gemini-4-hydrogen-high">Gemini 4 Hydrogen (High)</option>
                  <option value="gemini-4-carbon-medium">Gemini 4 Carbon (Medium)</option>
                  <option value="gemini-4-neon-low">Gemini 4 Neon (Low)</option>
                  <option value="gemini-4-neon-medium">Gemini 4 Neon (Medium)</option>
                </datalist>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[0.68rem] text-[var(--fg-muted)]">快捷预设：</span>
              <button
                type="button"
                onClick={() => setS({ ...s, ai_provider: 'http', llm_base_url: 'https://api.deepseek.com/v1', llm_model: 'deepseek-chat' })}
                className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${s.llm_model === 'deepseek-chat' && s.llm_base_url.includes('deepseek') ? 'cc-btn-primary' : ''}`}
              >
                DeepSeek 极速 (deepseek-chat)
              </button>
              <button
                type="button"
                onClick={() => setS({ ...s, ai_provider: 'http', llm_base_url: 'https://api.deepseek.com/v1', llm_model: 'deepseek-reasoner' })}
                className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${s.llm_model === 'deepseek-reasoner' && s.llm_base_url.includes('deepseek') ? 'cc-btn-primary' : ''}`}
              >
                DeepSeek 思考 (deepseek-reasoner)
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">HTTP 模型名</span>
                <input
                  list="httpModelPresets"
                  className="cc-input"
                  placeholder="deepseek-chat"
                  value={s.llm_model}
                  onChange={(e) => setS({ ...s, llm_model: e.target.value })}
                />
                <datalist id="httpModelPresets">
                  <option value="deepseek-chat">DeepSeek Chat (V3 · 极速/默认)</option>
                  <option value="deepseek-reasoner">DeepSeek Reasoner (R1 · 深度思考)</option>
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">HTTP Base URL</span>
                <input
                  className="cc-input"
                  placeholder="https://api.deepseek.com/v1"
                  value={s.llm_base_url}
                  onChange={(e) => setS({ ...s, llm_base_url: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className={`text-[0.7rem] ${s.llm_api_key_set ? 'text-[var(--fg-muted)]' : 'text-[var(--amber)] font-semibold'}`}>
                  API Key（{s.llm_api_key_set ? '已保存，留空不覆盖' : '未填写 · 请粘贴 DeepSeek Key'}）
                </span>
                <input
                  type="password"
                  className={`cc-input ${s.llm_api_key_set ? '' : '!border-[var(--amber)]'}`}
                  placeholder="sk-..."
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Default Planning Parameters */}
          <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2">
            <div className="font-semibold text-[0.78rem]">默认规划参数</div>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">默认起床</span>
                <input type="time" className="cc-input" value={s.default_wake_time} onChange={(e) => setS({ ...s, default_wake_time: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">默认睡觉</span>
                <input type="time" className="cc-input" value={s.default_sleep_time} onChange={(e) => setS({ ...s, default_sleep_time: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">每日上限(分)</span>
                <input type="number" className="cc-input" value={s.daily_max_minutes} onChange={(e) => setS({ ...s, daily_max_minutes: e.target.value })} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">任务缓冲(分)</span>
                <input type="number" className="cc-input" value={s.task_buffer_min} onChange={(e) => setS({ ...s, task_buffer_min: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">日最大计划数</span>
                <input type="number" className="cc-input" value={s.max_plans_per_day} onChange={(e) => setS({ ...s, max_plans_per_day: e.target.value })} />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-[0.7rem] text-[var(--fg-muted)]">显示项</span>
                <label className="cc-input flex items-center gap-1.5 cursor-pointer text-[0.72rem]">
                  <input type="checkbox" checked={showEvents} onChange={(e) => onToggleEvents(e.target.checked)} />
                  消费足迹轨
                </label>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={save} className="cc-btn cc-btn-primary">保存全部设置</button>
            </div>
          </div>
        </>
      )}

      {/* Backup & Export */}
      <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2">
        <div className="font-semibold text-[0.78rem]">数据备份与导出</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={backupNow} className="cc-btn"><Database className="w-3.5 h-3.5" /> 立即快照备份</button>
          <button type="button" onClick={() => window.open('/api/export?format=md', '_blank')} className="cc-btn"><Download className="w-3.5 h-3.5" /> Markdown</button>
          <button type="button" onClick={() => window.open('/api/export?format=json&full=1', '_blank')} className="cc-btn"><Download className="w-3.5 h-3.5" /> 全量 JSON</button>
        </div>
        <div className="text-[0.7rem] text-[var(--fg-muted)]">{bkText}</div>
      </div>

      {/* Trash */}
      <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2">
        <div className="font-semibold text-[0.78rem]">回收站（{trash.length}）</div>
        {trash.length === 0 ? (
          <div className="text-[0.72rem] text-[var(--fg-muted)]">回收站为空</div>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
            {trash.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-[0.74rem] bg-[var(--card)] px-2 py-1 rounded">
                <span className="truncate"><span className="text-[var(--fg-muted)] mr-1">{t.date.slice(5)}</span>{t.title}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/tasks/${t.id}/restore`, { method: 'POST' });
                    onToast('已恢复任务');
                    await load();
                    await onRestoredTask();
                  }}
                  className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem]"
                >
                  <RotateCcw className="w-3 h-3" /> 恢复
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Developer API Info */}
      <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-1.5">
        <div className="font-semibold text-[0.78rem]">外部 AI 协作接口</div>
        <div className="text-[0.68rem] bg-[var(--code-bg)] p-2 rounded border border-[var(--border)] font-mono break-all text-[var(--primary)]">
          GET /api/ai/context?date=YYYY-MM-DD&amp;days=3<br />
          POST /api/ai/chat/stream · POST /api/ai/dispatch · POST /api/planning/confirm
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={copyPrompt} className="cc-btn"><Copy className="w-3.5 h-3.5" /> 复制 AI 排程上下文</button>
          <span className="text-[0.7rem] text-[var(--fg-muted)]">{promptMsg}</span>
        </div>
      </div>
    </ModalShell>
  );
}

/* ==================== MEMO MODAL ==================== */
interface MemoModalProps {
  memo: Partial<Memo>;
  defaultDate: string;
  categories: Category[];
  presetTags?: string[];
  isDark: boolean;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  onDeleted: (id: number) => Promise<void>;
  onConvertToTask: (memo: Memo) => Promise<void>;
  onConvertToSchedule?: (memo: Memo) => void;
  onConvertToRoutine?: (memo: Memo) => void;
  onConvertToPlan?: (memo: Memo) => void;
  onConvertToCountdown?: (memo: Memo) => void;
}

export function MemoModal({
  memo,
  defaultDate,
  categories,
  presetTags = ['想买', '要做的事', '任务细节', '灵感'],
  isDark,
  onClose,
  onSaved,
  onDeleted,
  onConvertToTask,
  onConvertToSchedule,
  onConvertToRoutine,
  onConvertToPlan,
  onConvertToCountdown,
}: MemoModalProps) {
  const isEdit = Boolean(memo.id);
  const [title, setTitle] = useState(memo.title || '');
  const [content, setContent] = useState(memo.content || '');
  const [categoryCode, setCategoryCode] = useState<string | null>(memo.category_code || null);
  const [date, setDate] = useState(memo.date || '');
  const [nextRemindAt, setNextRemindAt] = useState(memo.next_remind_at || '');
  const [remindIntervalDays, setRemindIntervalDays] = useState(
    memo.remind_interval_days != null && memo.remind_interval_days > 0 ? String(memo.remind_interval_days) : ''
  );
  const [tagsText, setTagsText] = useState((memo.tags || []).join(' '));
  const [pinned, setPinned] = useState(Boolean(memo.pinned));
  const [archived, setArchived] = useState(Boolean(memo.archived));
  const [saving, setSaving] = useState(false);
  const [showMoreConvert, setShowMoreConvert] = useState(false);
  const [err, setErr] = useState('');

  const parsedCurrentTags = tagsText.split(/[\s,，、;；]+/).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean);
  const toggleTagChip = (tg: string) => {
    const next = parsedCurrentTags.includes(tg)
      ? parsedCurrentTags.filter((x) => x !== tg)
      : [...parsedCurrentTags, tg];
    setTagsText(next.join(' '));
  };

  const buildPayload = () => ({
    title: title.trim(),
    content: content.trim() || title.trim(),
    category_code: categoryCode,
    date: date.trim() || null,
    next_remind_at: nextRemindAt.trim() || null,
    remind_interval_days: remindIntervalDays.trim() !== '' && Number(remindIntervalDays) > 0
      ? Math.max(1, Math.min(365, Math.round(Number(remindIntervalDays))))
      : null,
    tags: parsedCurrentTags,
    pinned,
    archived,
  });

  const isDirty = isEdit && (
    title.trim() !== (memo.title || '').trim() ||
    content.trim() !== (memo.content || '').trim() ||
    (categoryCode || null) !== (memo.category_code || null) ||
    (date.trim() || null) !== (memo.date || null) ||
    (nextRemindAt.trim() || null) !== (memo.next_remind_at || null) ||
    (remindIntervalDays.trim() || '') !== (memo.remind_interval_days != null && memo.remind_interval_days > 0 ? String(memo.remind_interval_days) : '') ||
    JSON.stringify(parsedCurrentTags) !== JSON.stringify(memo.tags || []) ||
    pinned !== Boolean(memo.pinned) ||
    archived !== Boolean(memo.archived)
  );

  const ensureLatestSavedMemo = async (): Promise<Memo | null> => {
    if (!memo.id) return null;
    if (!isDirty) return memo as Memo;
    const payload = buildPayload();
    if (!payload.content) {
      setErr('请填写备忘内容或标题');
      return null;
    }
    const res = await apiFetch<{ memo: Memo }>(`/api/memos/${memo.id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.memo;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildPayload();
    if (!payload.content) {
      setErr('请填写备忘内容或标题');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      if (isEdit && memo.id) {
        await apiFetch(`/api/memos/${memo.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await onSaved('已更新备忘');
      } else {
        await apiFetch('/api/memos', { method: 'POST', body: JSON.stringify(payload) });
        await onSaved('已新增备忘');
      }
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!memo.id) return;
    await apiFetch(`/api/memos/${memo.id}`, { method: 'DELETE' });
    await onDeleted(memo.id);
    onClose();
  };

  const handleConvertAction = async (fn: (latest: Memo) => void | Promise<void>) => {
    if (!memo.id || saving) return;
    setSaving(true);
    setErr('');
    try {
      const latest = await ensureLatestSavedMemo();
      if (!latest) return;
      onClose();
      await fn(latest);
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={isEdit ? '编辑备忘' : '新建备忘'} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="cc-t-meta">标题（可选）</span>
          <input
            type="text"
            className="cc-input"
            placeholder="简短标题，可留空"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="cc-t-meta">正文（支持 `- [ ] ` 勾选清单）</span>
            <button
              type="button"
              onClick={() => setContent((prev) => (prev ? `${prev}\n- [ ] ` : '- [ ] '))}
              className="cc-btn !py-0.5 !px-1.5 !text-[0.62rem]"
            >
              + 清单项
            </button>
          </div>
          <textarea
            rows={5}
            className="cc-input resize-y"
            placeholder="记录碎片信息、灵感或 `- [ ] ` 清单项…"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required={!title.trim()}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="flex flex-col gap-1">
            <span className="cc-t-meta">关联日期</span>
            <div className="flex items-center gap-1">
              <input type="date" className="cc-input flex-1 min-w-0" value={date} onChange={(e) => setDate(e.target.value)} />
              <button type="button" onClick={() => setDate(defaultDate)} className="cc-btn !px-1.5 !text-[0.62rem]">今</button>
              {date && <button type="button" onClick={() => setDate('')} className="cc-btn !px-1 !text-[0.62rem]">清</button>}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="cc-t-meta">复查再推送日期</span>
            <div className="flex items-center gap-1">
              <input type="date" className="cc-input flex-1 min-w-0" value={nextRemindAt} onChange={(e) => setNextRemindAt(e.target.value)} />
              {nextRemindAt && <button type="button" onClick={() => setNextRemindAt('')} className="cc-btn !px-1 !text-[0.62rem]">清</button>}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="cc-t-meta">循环复查间隔(天)</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={365}
                className="cc-input flex-1 min-w-0"
                placeholder="如 7（选填）"
                value={remindIntervalDays}
                onChange={(e) => setRemindIntervalDays(e.target.value)}
              />
              {remindIntervalDays && <button type="button" onClick={() => setRemindIntervalDays('')} className="cc-btn !px-1 !text-[0.62rem]">清</button>}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="cc-t-meta">分类</span>
          <CatPicker categories={categories} selected={categoryCode} isDark={isDark} onSelect={setCategoryCode} />
        </div>

        <label className="flex flex-col gap-1">
          <span className="cc-t-meta">标签（点选预设或自由输入，空格/逗号分隔；删除后不会从正文复活）</span>
          <div className="flex flex-wrap gap-1 mb-0.5">
            {presetTags.map((tg) => {
              const active = parsedCurrentTags.includes(tg);
              return (
                <button
                  key={tg}
                  type="button"
                  onClick={() => toggleTagChip(tg)}
                  className={`px-2 py-0.5 rounded-full text-[0.68rem] border cursor-pointer ${
                    active ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-semibold' : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
                  }`}
                >
                  #{tg}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            className="cc-input"
            placeholder="如：想买 要做的事 任务细节"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
        </label>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 cc-t-ui cursor-pointer">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="accent-[var(--primary)]" />
            置顶显示
          </label>
          <label className="flex items-center gap-1.5 cc-t-ui cursor-pointer">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="accent-[var(--primary)]" />
            已归档
          </label>
          {isDirty && (
            <span className="cc-t-meta text-[var(--amber-fg)] ml-auto">有未保存改动（点转换将先自动保存）</span>
          )}
        </div>

        {err && <div className="text-[0.72rem] text-[var(--danger)]">{err}</div>}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap relative">
            {isEdit && (
              <>
                <button type="button" onClick={() => void handleDelete()} className="cc-btn cc-btn-danger">
                  <Trash2 className="w-3.5 h-3.5" /> 删除
                </button>
                {!memo.archived && (
                  <>
                    <button type="button" disabled={saving} onClick={() => void handleConvertAction(onConvertToTask)} className="cc-btn">
                      转待办
                    </button>
                    {onConvertToSchedule && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleConvertAction(onConvertToSchedule)}
                        className="cc-btn"
                      >
                        转日程
                      </button>
                    )}
                    {(onConvertToRoutine || onConvertToPlan || onConvertToCountdown) && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowMoreConvert((v) => !v)}
                          className="cc-btn"
                        >
                          更多转化 ▾
                        </button>
                        {showMoreConvert && (
                          <div className="absolute left-0 bottom-full mb-1 z-20 min-w-[7.5rem] bg-[var(--card)] border border-[var(--border)] rounded-lg shadow-[var(--shadow)] p-1 flex flex-col gap-0.5">
                            {onConvertToRoutine && (
                              <button
                                type="button"
                                onClick={() => { setShowMoreConvert(false); void handleConvertAction(onConvertToRoutine); }}
                                className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.7rem]"
                              >
                                转 Routine
                              </button>
                            )}
                            {onConvertToPlan && (
                              <button
                                type="button"
                                onClick={() => { setShowMoreConvert(false); void handleConvertAction(onConvertToPlan); }}
                                className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.7rem]"
                              >
                                转短期计划
                              </button>
                            )}
                            {onConvertToCountdown && (
                              <button
                                type="button"
                                onClick={() => { setShowMoreConvert(false); void handleConvertAction(onConvertToCountdown); }}
                                className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.7rem]"
                              >
                                转倒计时
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onClose} className="cc-btn">取消</button>
            <button type="submit" disabled={saving} className="cc-btn cc-btn-primary">
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

/* ==================== MEMO CONVERT MODAL ==================== */
export function MemoConvertModal({
  memo,
  defaultDate,
  categories = [],
  isDark = false,
  freeSlotsByDate = {},
  onClose,
  onConverted,
}: {
  memo: Memo;
  defaultDate: string;
  categories?: Category[];
  isDark?: boolean;
  freeSlotsByDate?: Record<string, FreeSlot[]>;
  onClose: () => void;
  onConverted: (mode: 'timed' | 'todo', cleanupMode: MemoCleanupMode, targetDate: string, conflicts?: { title: string; range: string }[], task?: Task) => Promise<void>;
}) {
  const firstLine = (String(memo.content || '').split(/\r?\n/).find((l) => l.trim()) || memo.content || '').trim();
  const [title, setTitle] = useState(memo.title || firstLine.slice(0, 80));
  const [categoryCode, setCategoryCode] = useState<string | null>(memo.category_code || null);
  const [mode, setMode] = useState<'timed' | 'todo'>('timed');
  const [date, setDate] = useState(memo.date || defaultDate);
  const [start, setStart] = useState('14:00');
  const [startNext, setStartNext] = useState(false);
  const [end, setEnd] = useState('15:00');
  const [endNext, setEndNext] = useState(false);
  const [durationMin, setDurationMin] = useState(60);
  const [cleanupMode, setCleanupMode] = useState<MemoCleanupMode>('soft_delete');
  const [dayFreeSlots, setDayFreeSlots] = useState<FreeSlot[]>(freeSlotsByDate[memo.date || defaultDate] || []);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [pickedInitialSlot, setPickedInitialSlot] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const cached = freeSlotsByDate[date];
    if (cached) {
      setDayFreeSlots(cached);
      return;
    }
    let alive = true;
    setLoadingSlots(true);
    apiFetch<{ freeSlotsByDate?: Record<string, FreeSlot[]> }>(`/api/days?start=${date}&end=${date}`)
      .then((res) => {
        if (!alive) return;
        setDayFreeSlots(res.freeSlotsByDate?.[date] || []);
      })
      .catch(() => {
        if (alive) setDayFreeSlots([]);
      })
      .finally(() => {
        if (alive) setLoadingSlots(false);
      });
    return () => { alive = false; };
  }, [date, freeSlotsByDate]);

  useEffect(() => {
    if (pickedInitialSlot || dayFreeSlots.length === 0) return;
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const isToday = date === defaultDate;
    const suitable =
      dayFreeSlots.find((s) => s.duration_min >= 30 && (!isToday || s.end_min > nowMin + 15)) ||
      dayFreeSlots.find((s) => s.duration_min >= 30) ||
      dayFreeSlots[0];
    if (suitable) {
      const startM = isToday && suitable.start_min < nowMin ? Math.ceil(nowMin / 15) * 15 : suitable.start_min;
      const clampedStart = Math.min(startM, Math.max(suitable.start_min, suitable.end_min - 30));
      const endM = Math.min(suitable.end_min, clampedStart + 60);
      const ns = minToClockAndNextDay(clampedStart);
      const ne = minToClockAndNextDay(endM);
      setStart(ns.time);
      setStartNext(ns.nextDay);
      setEnd(ne.time);
      setEndNext(ne.nextDay);
      setDurationMin(Math.max(15, endM - clampedStart));
      setPickedInitialSlot(true);
    }
  }, [dayFreeSlots, date, defaultDate, pickedInitialSlot]);

  const applyFreeSlot = (slot: FreeSlot) => {
    const dur = Math.min(slot.duration_min, 60);
    const ns = minToClockAndNextDay(slot.start_min);
    const ne = minToClockAndNextDay(slot.start_min + dur);
    setMode('timed');
    setStart(ns.time);
    setStartNext(ns.nextDay);
    setEnd(ne.time);
    setEndNext(ne.nextDay);
    setDurationMin(dur);
    setPickedInitialSlot(true);
  };

  const doConvert = async (autoSchedule: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim() || memo.title || firstLine.slice(0, 80),
        category_code: categoryCode,
        date,
        cleanup_mode: cleanupMode,
        duration_min: durationMin,
        auto_schedule: autoSchedule,
        start_min: !autoSchedule && mode === 'timed' ? combineTimeWithNextDay(start, startNext) : null,
        end_min: !autoSchedule && mode === 'timed' ? combineTimeWithNextDay(end, endNext) : null,
      };
      const res = await apiFetch<{ task?: Task; conflicts?: { title: string; range: string }[] }>(`/api/memos/${memo.id}/to-task`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await onConverted(autoSchedule ? 'timed' : mode, cleanupMode, date, res.conflicts || [], res.task);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await doConvert(false);
  };

  return (
    <ModalShell title="备忘转为日程 / 待办" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="cc-t-meta">任务标题（可微调）</span>
          <input
            type="text"
            className="cc-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </label>

        {categories.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="cc-t-meta">精力分类</span>
            <CatPicker categories={categories} selected={categoryCode} isDark={isDark} onSelect={setCategoryCode} />
          </div>
        )}

        {memo.tags.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap cc-t-meta">
            <span>将继承标签：</span>
            {memo.tags.map((tg) => (
              <span key={tg} className="px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] text-[var(--fg-muted)]">
                #{tg}
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg)] p-1 rounded-lg border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setMode('timed')}
            className={`py-1.5 rounded-md text-[0.76rem] cursor-pointer ${
              mode === 'timed' ? 'bg-[var(--card)] border border-[var(--primary)] font-semibold' : 'text-[var(--fg-muted)]'
            }`}
          >
            定时日程
          </button>
          <button
            type="button"
            onClick={() => setMode('todo')}
            className={`py-1.5 rounded-md text-[0.76rem] cursor-pointer ${
              mode === 'todo' ? 'bg-[var(--card)] border border-[var(--primary)] font-semibold' : 'text-[var(--fg-muted)]'
            }`}
          >
            未定时待办
          </button>
        </div>

        <div className={`grid gap-2 ${mode === 'timed' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1'}`}>
          <label className="flex flex-col gap-1">
            <span className="cc-t-meta">日期</span>
            <input
              type="date"
              className="cc-input"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPickedInitialSlot(false);
              }}
              required
            />
          </label>
          {mode === 'timed' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="cc-t-meta flex items-center justify-between">
                  开始
                  <button
                    type="button"
                    onClick={() => setStartNext((v) => !v)}
                    className={`px-1 rounded border text-[0.58rem] cursor-pointer ${startNext ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'}`}
                  >
                    +1
                  </button>
                </span>
                <input type="time" className="cc-input" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="cc-t-meta flex items-center justify-between">
                  结束
                  <button
                    type="button"
                    onClick={() => setEndNext((v) => !v)}
                    className={`px-1 rounded border text-[0.58rem] cursor-pointer ${endNext ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'}`}
                  >
                    +1
                  </button>
                </span>
                <input type="time" className="cc-input" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </>
          )}
        </div>

        {mode === 'timed' && (
          <div className="flex flex-col gap-1.5 bg-[var(--bg)] border border-[var(--border-subtle)] rounded-lg p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="cc-t-meta">
                {date.slice(5)} 空闲时段（点击回填）{loadingSlots ? ' · 加载中…' : ''}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void doConvert(true)}
                className="cc-btn !py-0.5 !px-2 !text-[0.64rem] text-[var(--primary)] border-[var(--primary)]/50"
              >
                ✨ 自动排入空档
              </button>
            </div>
            {dayFreeSlots.length === 0 ? (
              <div className="cc-t-meta">当天暂无明显空闲时段，可手动指定或切至未定时待办。</div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {dayFreeSlots.slice(0, 8).map((sl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => applyFreeSlot(sl)}
                    className="px-2 py-0.5 rounded-full text-[0.64rem] bg-[var(--success-soft)] border border-[var(--success)]/45 text-[var(--success)] tabular-nums cursor-pointer hover:brightness-110"
                  >
                    {sl.start_time}-{sl.end_time} ({sl.duration_min}m)
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="cc-t-meta">转换后原备忘处理（默认软删除消除，可撤销/回收站恢复）</span>
          <select className="cc-input" value={cleanupMode} onChange={(e) => setCleanupMode(e.target.value as MemoCleanupMode)}>
            <option value="soft_delete">消除原备忘（移入回收站，5秒可撤销）</option>
            <option value="archive">归档原备忘（移至「归档」标签）</option>
            <option value="keep">保留原备忘（仍在活跃列表）</option>
          </select>
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">取消</button>
          <button type="submit" disabled={busy} className="cc-btn cc-btn-primary">
            {busy ? '转换中…' : (mode === 'timed' ? '确认转日程' : '确认转待办')}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ==================== TIMELINE PANEL MODAL ==================== */
export function TimelinePanelModal({
  dayWindow,
  collapsed,
  zoomed,
  showEvents,
  onToggleCollapse,
  onToggleZoom,
  onToggleEvents,
  onSavedWindow,
  onClose,
  onToast,
}: {
  dayWindow: { wake_time: string; sleep_time: string };
  collapsed: boolean;
  zoomed: boolean;
  showEvents: boolean;
  onToggleCollapse: () => void;
  onToggleZoom: () => void;
  onToggleEvents: (v: boolean) => void;
  onSavedWindow: () => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [wakeTime, setWakeTime] = useState(dayWindow.wake_time || '08:00');
  const [sleepTime, setSleepTime] = useState(dayWindow.sleep_time || '23:00');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ settings: AppSettings }>('/api/settings')
      .then((res) => {
        if (res.settings?.default_wake_time) setWakeTime(res.settings.default_wake_time);
        if (res.settings?.default_sleep_time) setSleepTime(res.settings.default_sleep_time);
      })
      .catch(() => {});
  }, []);

  const saveWindow = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          default_wake_time: wakeTime,
          default_sleep_time: sleepTime,
        }),
      });
      onToast(`时间轴时段已更新：${wakeTime} - ${sleepTime}`);
      await onSavedWindow();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="修改时间轴面板" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2.5">
          <div className="font-semibold text-[0.78rem]">面板显示与缩放</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`cc-btn justify-center py-2 ${!collapsed ? 'cc-btn-primary' : ''}`}
            >
              {collapsed ? '时间轴已隐藏 · 点击展开' : '时间轴已显示 · 点击隐藏'}
            </button>
            <button
              type="button"
              onClick={onToggleZoom}
              className={`cc-btn justify-center py-2 ${zoomed ? 'cc-btn-primary' : ''}`}
            >
              {zoomed ? '当前：放大横滑' : '当前：一屏全览'}
            </button>
          </div>
          <label className="flex items-center gap-2 text-[0.76rem] cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={showEvents}
              onChange={(e) => onToggleEvents(e.target.checked)}
              className="accent-[var(--primary)]"
            />
            <span>在时间轴底部显示消费足迹轨</span>
          </label>
        </div>

        <div className="bg-[var(--bg)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2.5">
          <div className="font-semibold text-[0.78rem]">时间轴起止时段（作息窗口）</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[0.7rem] text-[var(--fg-muted)]">起始（起床）</span>
              <input
                type="time"
                className="cc-input"
                value={wakeTime}
                onChange={(e) => setWakeTime(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[0.7rem] text-[var(--fg-muted)]">结束（睡觉）</span>
              <input
                type="time"
                className="cc-input"
                value={sleepTime}
                onChange={(e) => setSleepTime(e.target.value)}
              />
            </label>
          </div>
          <div className="flex justify-end gap-1.5 pt-1">
            <button type="button" onClick={onClose} className="cc-btn cc-btn-ghost">关闭</button>
            <button type="button" disabled={saving} onClick={() => void saveWindow()} className="cc-btn cc-btn-primary">
              {saving ? '保存中…' : '保存时段'}
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
