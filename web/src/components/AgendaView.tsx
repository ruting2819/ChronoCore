import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { L } from '../lib/edition';
import { addDays, catOptionLabel, minToDisplayTime, parseLocalDate, WEEKDAYS } from '../lib/date';
import { getHolidayInfo, getLunarInfo, isWeekendDate } from '../lib/holidays';
import type { Category, LifeEvent, Plan, Task } from '../lib/types';
import type { AgendaRange } from './CalendarToolbar';

const RANGE_PILLS: { id: AgendaRange; label: string }[] = [
  { id: 'day', label: L('当日', 'Day') },
  { id: 'week', label: L('本周', 'Week') },
  { id: 'last7', label: L('近7天', '7d') },
  { id: 'last30', label: L('近30天', '30d') },
  { id: 'custom', label: L('自定义', 'Custom') },
];

interface AgendaViewProps {
  todayStr: string;
  selectedDate: string;
  range: AgendaRange;
  startDate: string;
  endDate: string;
  timelineStartMin: number;
  timelineEndMin: number;
  tasksByDate: Record<string, Task[]>;
  eventsByDate: Record<string, LifeEvent[]>;
  activePlans: Plan[];
  showEvents: boolean;
  showLunar?: boolean;
  loading?: boolean;
  isDark: boolean;
  catMap: Map<string, Category>;
  onSelectDate: (d: string) => void;
  onChangeRange: (r: AgendaRange) => void;
  onChangeCustomRange: (start: string, end: string) => void;
  onOpenTask: (t: Partial<Task>) => void;
  onToggleDone: (t: Task, done: boolean) => void;
  onConfirmDraft: (t: Task) => void;
  onDiscardDraft: (t: Task) => void;
}

export default function AgendaView({
  todayStr,
  selectedDate,
  range,
  startDate,
  endDate,
  timelineStartMin,
  timelineEndMin,
  tasksByDate,
  eventsByDate,
  activePlans,
  showEvents,
  showLunar = true,
  loading = false,
  isDark,
  catMap,
  onSelectDate,
  onChangeRange,
  onChangeCustomRange,
  onOpenTask,
  onToggleDone,
  onConfirmDraft,
  onDiscardDraft,
}: AgendaViewProps) {
  const [hideEmptyDays, setHideEmptyDays] = useState(false);
  const manualHideRef = useRef<boolean>(false);
  const lastRangeRef = useRef<AgendaRange>(range);

  // Reset manual override when range mode switches
  useEffect(() => {
    if (lastRangeRef.current !== range) {
      lastRangeRef.current = range;
      manualHideRef.current = false;
      if (range === 'day' || range === 'week' || range === 'last7') {
        setHideEmptyDays(false);
      } else {
        setHideEmptyDays(true);
      }
    }
  }, [range]);

  const dates = useMemo(() => {
    if (range === 'day') return [selectedDate];
    const s = startDate <= endDate ? startDate : endDate;
    const e = startDate <= endDate ? endDate : startDate;
    const out: string[] = [];
    let cur = s;
    for (let guard = 0; guard < 366 && cur <= e; guard++) {
      out.push(cur);
      cur = addDays(cur, 1);
    }
    return out;
  }, [range, selectedDate, startDate, endDate]);

  const lateCutoff = useMemo(() => {
    const cfgEnd = Number.isFinite(timelineEndMin) ? timelineEndMin : 1620;
    return cfgEnd > 1440 ? Math.max(180, cfgEnd - 1440) : 0;
  }, [timelineEndMin]);

  const plansByDate = useMemo(() => {
    const map = new Map<string, Plan[]>();
    for (const p of activePlans) {
      if (!p.target_date) continue;
      const arr = map.get(p.target_date) || [];
      arr.push(p);
      map.set(p.target_date, arr);
    }
    return map;
  }, [activePlans]);

  const visualSortStart = (t: Task) => {
    const rawS = t.start_min ?? 0;
    const rawE = t.end_min ?? rawS + 30;
    if (lateCutoff > 0 && rawS >= 0 && rawS < lateCutoff && rawE <= timelineStartMin) {
      return rawS + 1440;
    }
    return rawS;
  };

  const dayEntries = useMemo(() => {
    return dates.map((d) => {
      const dayTasks = tasksByDate[d] || [];
      const dayPlans = plansByDate.get(d) || [];
      const dayEvents = showEvents ? eventsByDate[d] || [] : [];
      const timedTasks = dayTasks
        .filter((t) => t.start_min !== null)
        .sort((a, b) => visualSortStart(a) - visualSortStart(b));
      const unscheduledTasks = dayTasks.filter((t) => t.start_min === null);
      const timedDraftCount = timedTasks.filter((t) => t.confirm_state === 'draft').length;
      const timedConfirmedMin = timedTasks
        .filter((t) => t.confirm_state !== 'draft' && (t.duration_min || 0) > 0)
        .reduce((acc, t) => acc + (t.duration_min || 0), 0);
      const isEmpty =
        timedTasks.length === 0 &&
        unscheduledTasks.length === 0 &&
        dayPlans.length === 0 &&
        dayEvents.length === 0;
      return {
        d,
        dayPlans,
        dayEvents,
        timedTasks,
        unscheduledTasks,
        timedDraftCount,
        timedConfirmedMin,
        isEmpty,
      };
    });
  }, [dates, tasksByDate, eventsByDate, plansByDate, showEvents, lateCutoff, timelineStartMin]); // eslint-disable-line react-hooks/exhaustive-deps

  const { activeDayCount, totalTimed, totalConfirmedMin } = useMemo(() => {
    let active = 0;
    let timed = 0;
    let mins = 0;
    for (const item of dayEntries) {
      if (!item.isEmpty) active += 1;
      timed += item.timedTasks.length;
      mins += item.timedConfirmedMin;
    }
    return { activeDayCount: active, totalTimed: timed, totalConfirmedMin: mins };
  }, [dayEntries]);

  const isMultiDay = dates.length > 1;
  const effectiveHideEmpty = isMultiDay && hideEmptyDays && activeDayCount > 0;
  const visibleEntries = effectiveHideEmpty ? dayEntries.filter((e) => !e.isEmpty) : dayEntries;

  return (
    <section
      id="agendaViewPane"
      className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--bg)]"
    >
      {/* Scrollable Agenda List */}
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden p-2.5 flex flex-col gap-3">
        {isMultiDay && activeDayCount === 0 && !loading ? (
          <div className="py-10 px-4 rounded-xl border border-[var(--border)] bg-[var(--card)]/40 flex flex-col items-center justify-center gap-2 text-center">
            <span className="text-[0.8rem] text-[var(--fg-muted)] tabular-nums">
              {L(`${startDate} ~ ${endDate}（共 ${dates.length} 天）暂无日程或待办`, `No events or to-dos for ${startDate} – ${endDate} (${dates.length} days)`)}
            </span>
            <button
              type="button"
              onClick={() => onOpenTask({ date: selectedDate, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' })}
              className="cc-btn cc-btn-primary !py-1 !px-3"
            >
              <Plus className="w-3.5 h-3.5" /> {L('新建日程', 'New Event')}
            </button>
          </div>
        ) : (
          visibleEntries.map(
            ({
              d,
              dayPlans,
              dayEvents,
              timedTasks,
              unscheduledTasks,
              timedDraftCount,
              timedConfirmedMin,
              isEmpty,
            }) => {
              const dt = parseLocalDate(d);
              const wd = WEEKDAYS[dt.getDay()];
              const isToday = d === todayStr;
              const isSelected = d === selectedDate;
              const isWeekend = isWeekendDate(d);
              const holiday = getHolidayInfo(d);
              const lunar = showLunar ? getLunarInfo(d) : null;

              return (
                <div
                  key={d}
                  className={`rounded-xl border transition overflow-hidden shrink-0 ${
                    isSelected && isMultiDay
                      ? 'border-[var(--primary)]/55 bg-[var(--card)]/35'
                      : isWeekend
                        ? 'border-[var(--cal-weekend-divider)]/60 bg-[var(--cal-weekend-active-bg)]'
                        : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  {/* Day Header */}
                  <div
                    onClick={() => isMultiDay && onSelectDate(d)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] ${
                      isMultiDay ? 'cursor-pointer hover:bg-[var(--card)]' : ''
                    } ${
                      isWeekend
                        ? 'bg-[var(--cal-weekend-header-bg)]'
                        : 'bg-[var(--sidebar)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[0.82rem] font-bold tabular-nums whitespace-nowrap">
                        {d} {wd}
                      </span>
                      {lunar && (
                        <span
                          title={lunar.fullLabel}
                          className={`text-[0.64rem] whitespace-nowrap ${
                            lunar.day === 1 ? 'text-[var(--primary)] font-medium' : 'text-[var(--fg-muted)]'
                          }`}
                        >
                          {lunar.monthLabel}{lunar.dayLabel}
                        </span>
                      )}
                      {isToday && (
                        <span className="px-1.5 py-0.5 rounded-full text-[0.58rem] font-bold bg-[var(--primary)] text-[var(--primary-fg)] leading-none">
                          {L('今天', 'Today')}
                        </span>
                      )}
                      {isWeekend && (
                        <span className="px-1.5 py-0.5 rounded text-[0.58rem] font-semibold bg-[var(--cal-weekend-active-bg)] text-[var(--cal-weekend-fg)] border border-[var(--cal-weekend-divider)]/50 leading-none">
                          {L('周末', 'Wknd')}
                        </span>
                      )}
                      {holiday?.shortName && (
                        <span
                          title={holiday.name}
                          className={`px-1.5 py-0.5 rounded text-[0.58rem] font-medium leading-none ${
                            holiday.isStatutory
                              ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                              : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                          }`}
                        >
                          {holiday.shortName}
                        </span>
                      )}
                      {holiday?.badge && (
                        <span
                          className={`px-1 py-0.5 rounded text-[0.58rem] font-bold leading-none ${
                            holiday.badge === '休'
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                          }`}
                        >
                          {holiday.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className="cc-t-meta tabular-nums"
                        title={
                          L(`定时日程 ${timedTasks.length} 项`, `${timedTasks.length} timed`) +
                          (timedDraftCount > 0 ? L(`（含 ${timedDraftCount} 项草案）`, ` (${timedDraftCount} drafts)`) : '') +
                          (timedConfirmedMin > 0 ? L(` · 已确认 ${(timedConfirmedMin / 60).toFixed(1)}h`, ` · ${(timedConfirmedMin / 60).toFixed(1)}h confirmed`) : '') +
                          L(` · 未定时待办 ${unscheduledTasks.length} 项`, ` · ${unscheduledTasks.length} to-dos`)
                        }
                      >
                        {L('日程', 'Timed')} {timedTasks.length}
                        {timedConfirmedMin > 0 ? ` · ${(timedConfirmedMin / 60).toFixed(1)}h` : ''}
                        {unscheduledTasks.length > 0 ? L(` · 待办 ${unscheduledTasks.length}`, ` · To-Do ${unscheduledTasks.length}`) : ''}
                      </span>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenTask({ date: d, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' });
                        }}
                        className="cc-btn !py-0.5 !px-1.5 !text-[0.64rem] gap-0.5"
                      >
                        <Plus className="w-3 h-3" /> {L('新建', 'Add')}
                      </button>
                    </div>
                  </div>

                  {/* Day Content */}
                  <div className="p-2.5 flex flex-col gap-2">
                    {isEmpty ? (
                      range === 'day' ? (
                        <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                          <span className="text-[0.78rem] text-[var(--fg-muted)]">{L('这一天还没有安排日程或待办', 'Nothing scheduled for this day')}</span>
                          <button
                            type="button"
                            onClick={() => onOpenTask({ date: d, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' })}
                            className="cc-btn cc-btn-primary !py-1 !px-3"
                          >
                            <Plus className="w-3.5 h-3.5" /> {L('新建今日日程', 'Add Event')}
                          </button>
                        </div>
                      ) : (
                        <div className="text-[0.7rem] text-[var(--fg-muted)] py-0.5 px-1">{L('无日程', 'Free')}</div>
                      )
                    ) : (
                      <>
                        {/* Plan Milestones */}
                        {dayPlans.length > 0 && (
                          <div className="flex flex-col gap-1">
                            {dayPlans.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary)]/25 text-[0.74rem] font-semibold"
                              >
                                <span>🎯</span>
                                <span className="truncate">{L(`计划节点：${p.title}`, `Plan: ${p.title}`)}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Timed Tasks */}
                        {timedTasks.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <span className="text-[0.64rem] font-semibold text-[var(--fg-muted)] px-0.5 tabular-nums">
                              {L(`定时日程（${timedTasks.length}${timedDraftCount > 0 ? `，含 ${timedDraftCount} 草案` : ''}）`, `Timed (${timedTasks.length}${timedDraftCount > 0 ? `, ${timedDraftCount} draft` : ''})`)}
                            </span>
                            {timedTasks.map((t) => {
                              const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                              const isDraft = t.confirm_state === 'draft';
                              const startStr = minToDisplayTime(t.start_min);
                              const endStr = minToDisplayTime(t.end_min);
                              const catLabel = t.category_code ? catOptionLabel(t.category_code, cat?.name || '') : '';
                              const bg = isDraft ? 'var(--amber-soft)' : 'var(--card)';

                              return (
                                <div
                                  key={t.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => onOpenTask(t)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      onOpenTask(t);
                                    }
                                  }}
                                  style={{
                                    backgroundColor: bg,
                                    borderLeftColor: isDraft ? 'var(--amber)' : cat?.accent || 'var(--primary)',
                                  }}
                                  className={`flex items-start gap-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] border-l-[3px] cursor-pointer hover:bg-[var(--card-elev)] transition ${
                                    isDraft ? 'border-dashed border-[var(--amber)]' : ''
                                  } ${t.status === 'done' ? 'opacity-65' : ''}`}
                                >
                                  {!isDraft && (
                                    <input
                                      type="checkbox"
                                      checked={t.status === 'done'}
                                      onClick={(ev) => ev.stopPropagation()}
                                      onChange={(ev) => onToggleDone(t, ev.target.checked)}
                                      className="mt-0.5 w-3.5 h-3.5 accent-[var(--success)] cursor-pointer shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className={`text-[0.72rem] font-semibold tabular-nums ${
                                          isDraft ? 'text-[var(--amber-fg)]' : 'text-[var(--fg-muted)]'
                                        }`}
                                      >
                                        {startStr}–{endStr}
                                      </span>
                                      {catLabel && (
                                        <span
                                          style={
                                            !isDraft && cat
                                              ? {
                                                  backgroundColor: isDark ? cat.color_dark : cat.color_light,
                                                  color: isDark ? '#f8fafc' : '#1e293b',
                                                }
                                              : undefined
                                          }
                                          className="px-1.5 py-[1px] rounded text-[0.6rem] font-semibold leading-tight"
                                        >
                                          {catLabel}
                                        </span>
                                      )}
                                      {isDraft && (
                                        <span className="px-1.5 py-[1px] rounded border border-[var(--amber)]/50 text-[var(--amber-fg)] text-[0.58rem] font-bold">
                                          {L('草案', 'Draft')}
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className={`text-[0.8rem] font-semibold leading-snug mt-0.5 break-words ${
                                        t.status === 'done' ? 'line-through' : ''
                                      }`}
                                    >
                                      {t.title}
                                    </div>
                                    {(t.sub_category || t.notes) && (
                                      <div className="text-[0.68rem] text-[var(--fg-muted)] truncate mt-0.5">
                                        {[t.sub_category, t.notes ? t.notes.split('\n')[0] : '']
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </div>
                                    )}
                                  </div>

                                  {isDraft && (
                                    <div className="flex items-center gap-1 shrink-0 mt-0.5">
                                      <button
                                        type="button"
                                        title={L('确认排期', 'Confirm draft')}
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          onConfirmDraft(t);
                                        }}
                                        className="p-1 rounded border border-[var(--success)] bg-[var(--card)] text-[var(--success)] cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title={L('跳过草案', 'Skip draft')}
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          onDiscardDraft(t);
                                        }}
                                        className="p-1 rounded border border-[var(--danger)] bg-[var(--card)] text-[var(--danger)] cursor-pointer"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Unscheduled Todos */}
                        {unscheduledTasks.length > 0 && (
                          <div className="flex flex-col gap-1 pt-1 border-t border-[var(--border-subtle)]">
                            <span className="text-[0.64rem] font-semibold text-[var(--fg-muted)] px-0.5">
                              {L(`未定时待办（${unscheduledTasks.length}）`, `Unscheduled To-Dos (${unscheduledTasks.length})`)}
                            </span>
                            {unscheduledTasks.map((t) => {
                              const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                              const catLabel = t.category_code ? catOptionLabel(t.category_code, cat?.name || '') : '';
                              return (
                                <div
                                  key={t.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => onOpenTask(t)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      onOpenTask(t);
                                    }
                                  }}
                                  style={{ borderLeftColor: cat?.accent || 'var(--border)' }}
                                  className={`flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[var(--card)]/70 border border-[var(--border-subtle)] border-l-[3px] cursor-pointer hover:bg-[var(--card-elev)] transition ${
                                    t.status === 'done' ? 'opacity-60' : ''
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={t.status === 'done'}
                                    onClick={(ev) => ev.stopPropagation()}
                                    onChange={(ev) => onToggleDone(t, ev.target.checked)}
                                    className="w-3.5 h-3.5 accent-[var(--success)] cursor-pointer shrink-0"
                                  />
                                  <span
                                    className={`text-[0.76rem] flex-1 min-w-0 truncate ${
                                      t.status === 'done' ? 'line-through' : ''
                                    }`}
                                  >
                                    {t.title}
                                  </span>
                                  {catLabel && (
                                    <span className="text-[0.6rem] text-[var(--fg-muted)] shrink-0">{catLabel}</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Life Events */}
                        {dayEvents.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1 border-t border-[var(--border-subtle)]">
                            {dayEvents.map((ev) => {
                              const isInc = ev.direction === 'income' || ev.direction === 'refund';
                              return (
                                <span
                                  key={ev.id}
                                  className={`text-[0.62rem] px-1.5 py-0.5 rounded-full border ${
                                    isInc
                                      ? 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)]'
                                      : 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--amber-fg)]'
                                  }`}
                                >
                                  {ev.time_str || '--:--'} {isInc ? '+' : '-'}¥{Math.abs(ev.amount ?? 0).toFixed(1)} {ev.title}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            }
          )
        )}
      </div>

      {/* Bottom Wrapping Range Control Strip (above CalendarControlBar, zero horizontal overflow) */}
      <div className="shrink-0 px-2.5 py-1.5 border-t border-[var(--border)] bg-[var(--sidebar)] flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {RANGE_PILLS.map((pill) => {
            const active = range === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => onChangeRange(pill.id)}
                className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] shrink-0 ${
                  active
                    ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                    : ''
                }`}
              >
                {pill.label}
              </button>
            );
          })}
          {loading && (
            <span className="cc-t-meta text-[var(--primary)] ml-auto whitespace-nowrap">{L('加载中…', 'Loading...')}</span>
          )}
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem]">
            <label className="inline-flex items-center gap-1 min-w-0">
              <span className="text-[var(--fg-muted)] shrink-0">{L('起', 'From')}</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  if (!nextStart) return;
                  const nextEnd = nextStart > endDate ? nextStart : endDate;
                  onChangeCustomRange(nextStart, nextEnd);
                }}
                className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] tabular-nums"
              />
            </label>
            <span className="text-[var(--fg-muted)]">~</span>
            <label className="inline-flex items-center gap-1 min-w-0">
              <span className="text-[var(--fg-muted)] shrink-0">{L('止', 'To')}</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  if (!nextEnd) return;
                  const nextStart = nextEnd < startDate ? nextEnd : startDate;
                  onChangeCustomRange(nextStart, nextEnd);
                }}
                className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] tabular-nums"
              />
            </label>
          </div>
        )}

        {isMultiDay && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[0.66rem] text-[var(--fg-muted)]">
            <span className="tabular-nums">
              {L(`共 ${dates.length} 天 · 有安排 ${activeDayCount} 天 · 日程 ${totalTimed} 项 (${(totalConfirmedMin / 60).toFixed(1)}h)`, `${dates.length}d · ${activeDayCount} active · ${totalTimed} timed (${(totalConfirmedMin / 60).toFixed(1)}h)`)}
            </span>
            {activeDayCount > 0 && activeDayCount < dates.length && (
              <button
                type="button"
                onClick={() => {
                  manualHideRef.current = true;
                  setHideEmptyDays((v) => !v);
                }}
                className="cc-btn cc-btn-ghost !py-0.5 !px-1.5 !text-[0.64rem] shrink-0"
              >
                {hideEmptyDays ? L('显示全部天', 'Show all') : L('仅看有日程', 'Active only')}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
