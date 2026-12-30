import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, getWeekStart, minToDisplayTime, parseLocalDate, WEEKDAYS_SHORT, type WeekStart } from '../lib/date';
import { IS_GLOBAL, L } from '../lib/edition';
import { getHolidayInfo, getLunarInfo } from '../lib/holidays';
import type { Category, LifeEvent, Plan, Task } from '../lib/types';

const HOUR_PX = 48;

interface WeekBoardProps {
  todayStr: string;
  selectedDate: string;
  timelineStartMin: number;
  timelineEndMin: number;
  tasksByDate: Record<string, Task[]>;
  eventsByDate: Record<string, LifeEvent[]>;
  activePlans: Plan[];
  showEvents: boolean;
  showLunar?: boolean;
  weekStart?: WeekStart;
  isDark: boolean;
  catMap: Map<string, Category>;
  onSelectDate: (d: string) => void;
  onOpenTask: (t: Partial<Task>) => void;
  onToggleDone: (t: Task, done: boolean) => void;
}

interface PlacedBlock {
  task: Task;
  start: number;
  end: number;
  lane: number;
  laneCount: number;
}

export default function WeekBoard({
  todayStr,
  selectedDate,
  timelineStartMin,
  timelineEndMin,
  tasksByDate,
  eventsByDate,
  activePlans,
  showEvents,
  showLunar = true,
  weekStart = IS_GLOBAL ? 'sunday' : 'monday',
  isDark,
  catMap,
  onSelectDate,
  onOpenTask,
}: WeekBoardProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const refreshNow = () => setNowTick(Date.now());
    const timer = window.setInterval(refreshNow, 5 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const dates = useMemo(() => {
    const mon = getWeekStart(selectedDate, weekStart);
    return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  }, [selectedDate]);

  const { startHour, endHour, startMin, endMin, hours, lateCutoff, resolveRange } = useMemo(() => {
    const cfgStart = Number.isFinite(timelineStartMin) ? Math.max(0, Math.min(1380, timelineStartMin)) : 420;
    const cfgEnd = Number.isFinite(timelineEndMin) ? Math.max(cfgStart + 240, Math.min(1800, timelineEndMin)) : 1620;
    const cutoff = cfgEnd > 1440 ? Math.max(180, cfgEnd - 1440) : 0;

    const mapRange = (t: Task) => {
      const rawS = t.start_min ?? cfgStart;
      const rawE = t.end_min !== null && t.end_min > rawS
        ? t.end_min
        : rawS + (t.duration_min && t.duration_min > 0 ? t.duration_min : 30);
      if (cutoff > 0 && rawS >= 0 && rawS < cutoff && rawE <= cfgStart) {
        return { start: rawS + 1440, end: Math.max(rawE + 1440, rawS + 1441) };
      }
      return { start: rawS, end: Math.max(rawE, rawS + 15) };
    };

    let minB = cfgStart;
    let maxB = cfgEnd;
    for (const d of dates) {
      for (const t of tasksByDate[d] || []) {
        if (t.start_min === null) continue;
        const r = mapRange(t);
        if (r.start < minB) minB = r.start;
        if (r.end > maxB) maxB = r.end;
      }
    }

    const sH = Math.max(0, Math.floor(minB / 60));
    const eH = Math.min(30, Math.max(sH + 4, Math.ceil(maxB / 60)));
    return {
      startHour: sH,
      endHour: eH,
      startMin: sH * 60,
      endMin: eH * 60,
      hours: Array.from({ length: eH - sH }, (_, i) => sH + i),
      lateCutoff: cutoff,
      resolveRange: mapRange,
    };
  }, [dates, tasksByDate, timelineStartMin, timelineEndMin]);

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

  const unscheduledByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const d of dates) {
      const list = (tasksByDate[d] || []).filter((t) => t.start_min === null);
      if (list.length > 0) map.set(d, list);
    }
    return map;
  }, [dates, tasksByDate]);

  const hasAllDayStrip = useMemo(
    () => dates.some((d) => (plansByDate.get(d)?.length || 0) > 0 || (unscheduledByDate.get(d)?.length || 0) > 0),
    [dates, plansByDate, unscheduledByDate]
  );

  // Auto-scroll vertically to current time (if today in week) or 08:00
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nowDt = new Date();
    const nowRaw = nowDt.getHours() * 60 + nowDt.getMinutes();
    const mappedNow = lateCutoff > 0 && nowRaw < lateCutoff && nowRaw + 1440 <= endMin ? nowRaw + 1440 : nowRaw;
    const targetMin = dates.includes(todayStr) && mappedNow >= startMin && mappedNow <= endMin
      ? Math.max(startMin, mappedNow - 90)
      : Math.max(startMin, 8 * 60);
    const y = ((targetMin - startMin) / 60) * HOUR_PX;
    el.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
  }, [dates[0], startMin, endMin, lateCutoff, todayStr]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = new Date(nowTick);
  const nowMinRaw = now.getHours() * 60 + now.getMinutes();
  const midnightTop = startMin < 1440 && endMin > 1440 ? ((1440 - startMin) / 60) * HOUR_PX : null;
  const totalHeight = (endHour - startHour) * HOUR_PX;
  const dominantMonth = parseLocalDate(dates[3]).getMonth() + 1;

  const placeDayTasks = (list: Task[]): PlacedBlock[] => {
    const items = list
      .filter((t) => t.start_min !== null)
      .map((t) => ({ task: t, ...resolveRange(t) }))
      .sort((a, b) => (a.start - b.start) || (b.end - a.end));

    const clusters: { items: typeof items; maxEnd: number }[] = [];
    for (const it of items) {
      const last = clusters[clusters.length - 1];
      if (last && it.start < last.maxEnd) {
        last.items.push(it);
        if (it.end > last.maxEnd) last.maxEnd = it.end;
      } else {
        clusters.push({ items: [it], maxEnd: it.end });
      }
    }

    const out: PlacedBlock[] = [];
    for (const cl of clusters) {
      const laneEnds: number[] = [];
      const placed: { task: Task; start: number; end: number; lane: number }[] = [];
      for (const it of cl.items) {
        let lane = laneEnds.findIndex((endVal) => endVal <= it.start);
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(it.end);
        } else {
          laneEnds[lane] = it.end;
        }
        placed.push({ ...it, lane });
      }
      const laneCount = Math.max(1, laneEnds.length);
      for (const p of placed) {
        out.push({ ...p, laneCount });
      }
    }
    return out;
  };

  return (
    <section id="weekBoardPane" className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--bg)]">
      {/* Top Sticky 7-Day Column Header */}
      <div className="flex border-b border-[var(--border)] bg-[var(--sidebar)] shrink-0">
        <div className="w-[2.5rem] @[500px]:w-[3.2rem] shrink-0 border-r border-[var(--border)] flex items-center justify-center text-[0.58rem] font-semibold text-[var(--fg-muted)] tabular-nums">
          {IS_GLOBAL ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dominantMonth - 1] : `${dominantMonth}月`}
        </div>
        <div className="grid grid-cols-7 flex-1 min-w-0">
          {dates.map((d, idx) => {
            const dt = parseLocalDate(d);
            const wdShort = WEEKDAYS_SHORT[dt.getDay()];
            const isToday = d === todayStr;
            const isSelected = d === selectedDate;
            const isWeekend = idx >= 5;
            const holiday = getHolidayInfo(d);
            const lunar = showLunar ? getLunarInfo(d) : null;
            const dayLabel = dt.getDate() === 1 ? `${dt.getMonth() + 1}/${dt.getDate()}` : String(dt.getDate());

            const headerBg = isSelected
              ? 'bg-[var(--cal-selected-bg)] shadow-[inset_0_-2px_0_var(--primary)]'
              : isWeekend
                ? 'bg-[var(--cal-weekend-header-bg)]'
                : 'bg-[var(--sidebar)]';

            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDate(d)}
                title={`${d} ${IS_GLOBAL ? wdShort : `周${wdShort}`}${lunar ? ` · ${lunar.fullLabel}` : ''}${holiday ? ` · ${holiday.name}` : ''}`}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 px-0.5 min-w-0 cursor-pointer border-r border-[var(--border-subtle)] last:border-r-0 transition hover:brightness-105 ${headerBg}`}
              >
                <div className="flex items-center justify-center gap-0.5 max-w-full">
                  <span
                    className={`text-[0.6rem] @[500px]:text-[0.66rem] leading-none ${
                      isWeekend ? 'text-[var(--cal-weekend-fg)] font-bold' : 'text-[var(--fg-muted)] font-medium'
                    }`}
                  >
                    {!IS_GLOBAL && <span className="hidden @[440px]:inline">周</span>}
                    {wdShort}
                  </span>
                  {holiday?.badge && (
                    <span
                      className={`text-[0.46rem] leading-none px-[2px] py-[1px] rounded font-bold shrink-0 ${
                        holiday.badge === '休'
                          ? 'bg-[var(--success-soft)] text-[var(--success)]'
                          : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                      }`}
                    >
                      {holiday.badge}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[0.72rem] @[500px]:text-[0.78rem] font-bold leading-none tabular-nums px-1 py-[2px] rounded-full ${
                    isToday
                      ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                      : isWeekend
                        ? 'text-[var(--cal-weekend-fg)]'
                        : 'text-[var(--fg)]'
                  }`}
                >
                  <span className="hidden @[480px]:inline">{dt.getMonth() + 1}/{dt.getDate()}</span>
                  <span className="@[480px]:hidden inline">{dayLabel}</span>
                </span>
                {(holiday?.shortName || lunar) && (
                  <span
                    className={`hidden @[360px]:block max-w-full truncate text-[0.5rem] leading-none ${
                      holiday?.shortName
                        ? holiday.isStatutory
                          ? 'bg-[var(--danger-soft)] text-[var(--danger)] font-medium px-1 py-[1px] rounded-[3px]'
                          : 'bg-[var(--amber-soft)] text-[var(--amber-fg)] font-medium px-1 py-[1px] rounded-[3px]'
                        : lunar?.day === 1
                          ? 'text-[var(--primary)] font-medium'
                          : 'text-[var(--fg-muted)]/85'
                    }`}
                  >
                    {holiday?.shortName || lunar?.shortLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact All-Day / Plans / Unscheduled Row */}
      {hasAllDayStrip && (
        <div className="flex border-b border-[var(--border)] bg-[var(--card)]/50 shrink-0">
          <div className="w-[2.5rem] @[500px]:w-[3.2rem] shrink-0 border-r border-[var(--border)] flex items-center justify-center text-[0.54rem] text-[var(--fg-muted)]">
            {L('待办', 'To-Do')}
          </div>
          <div className="grid grid-cols-7 flex-1 min-w-0">
            {dates.map((d, idx) => {
              const isWeekend = idx >= 5;
              const dayPlans = plansByDate.get(d) || [];
              const unsched = unscheduledByDate.get(d) || [];
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className={`flex flex-wrap items-center justify-center gap-0.5 px-0.5 py-1 min-w-0 min-h-[1.45rem] border-r border-[var(--border-subtle)] last:border-r-0 cursor-pointer ${isWeekend ? 'bg-[var(--cal-weekend-active-bg)]/70' : ''}`}
                >
                  {dayPlans.length > 0 && (
                    <span
                      title={dayPlans.map((p) => `🎯 ${p.title}`).join('\n')}
                      className="text-[0.5rem] leading-none px-1 py-[2px] rounded bg-[var(--primary-soft)] text-[var(--primary)] font-semibold tabular-nums"
                    >
                      🎯{dayPlans.length}
                    </span>
                  )}
                  {unsched.length > 0 && (
                    <span
                      title={`${L('未定时待办', 'Unscheduled to-dos')}:\n${unsched.map((t) => `· ${t.title}`).join('\n')}`}
                      className="text-[0.5rem] leading-none px-1 py-[2px] rounded bg-[var(--card-elev)] border border-[var(--border)] text-[var(--fg-muted)] tabular-nums"
                    >
                      {L(`待${unsched.length}`, `${unsched.length} todo`)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Scrollable Vertical Time Grid (7 Horizontal Day Columns) */}
      <div
        ref={scrollRef}
        className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden relative"
        style={{ overscrollBehaviorY: 'contain' }}
      >
        <div className="relative flex pt-[8px] pb-[14px]" style={{ minHeight: `${totalHeight + 22}px` }}>
          {/* Left Time Axis */}
          <div className="relative w-[2.5rem] @[500px]:w-[3.2rem] shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)]/60 select-none">
            {hours.map((h) => {
              const isOvernight = h >= 24;
              return (
                <div
                  key={h}
                  style={{ top: `${(h - startHour) * HOUR_PX}px` }}
                  className={`absolute right-1 -translate-y-1/2 text-[0.56rem] @[500px]:text-[0.6rem] tabular-nums whitespace-nowrap leading-none ${
                    isOvernight ? 'text-[var(--danger)] font-semibold' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  <span className="hidden @[500px]:inline">
                    {isOvernight ? L(`次日${String(h % 24).padStart(2, '0')}`, `+1d ${String(h % 24).padStart(2, '0')}`) : `${String(h).padStart(2, '0')}:00`}
                  </span>
                  <span className="@[500px]:hidden inline">
                    {isOvernight ? `+${h % 24}` : String(h).padStart(2, '0')}
                  </span>
                </div>
              );
            })}
            <div
              style={{ top: `${totalHeight}px` }}
              className={`absolute right-1 -translate-y-1/2 text-[0.56rem] @[500px]:text-[0.6rem] tabular-nums whitespace-nowrap leading-none ${
                endHour >= 24 ? 'text-[var(--danger)] font-semibold' : 'text-[var(--fg-muted)]'
              }`}
            >
              <span className="hidden @[500px]:inline">
                {endHour >= 24 ? L(`次日${String(endHour % 24).padStart(2, '0')}`, `+1d ${String(endHour % 24).padStart(2, '0')}`) : `${String(endHour).padStart(2, '0')}:00`}
              </span>
              <span className="@[500px]:hidden inline">
                {endHour >= 24 ? `+${endHour % 24}` : String(endHour).padStart(2, '0')}
              </span>
            </div>
          </div>

          {/* Right 7 Day Columns */}
          <div className="grid grid-cols-7 flex-1 min-w-0 relative" style={{ height: `${totalHeight}px` }}>
            {dates.map((d, idx) => {
              const isToday = d === todayStr;
              const isSelected = d === selectedDate;
              const isWeekend = idx >= 5;
              const blocks = placeDayTasks(tasksByDate[d] || []);
              const evs = showEvents ? (eventsByDate[d] || []).filter((e) => e.time_min !== null) : [];
              const mappedNow =
                lateCutoff > 0 && nowMinRaw < lateCutoff && nowMinRaw + 1440 <= endMin
                  ? nowMinRaw + 1440
                  : nowMinRaw;
              const showNow = isToday && mappedNow >= startMin && mappedNow <= endMin;

              const colBg = isSelected
                ? 'bg-[var(--cal-selected-bg)]/55'
                : isWeekend
                  ? 'bg-[var(--cal-weekend-active-bg)]'
                  : 'bg-[var(--cal-active-bg)]';

              return (
                <div
                  key={d}
                  className={`relative h-full border-r border-[var(--border-subtle)] last:border-r-0 ${colBg}`}
                >
                  {/* Clickable Hourly Slots */}
                  {hours.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() =>
                        onOpenTask({
                          date: d,
                          start_min: h * 60,
                          end_min: Math.min(h * 60 + 60, Math.max(endMin, 1620)),
                          status: 'todo',
                        })
                      }
                      title={L(`${d} ${minToDisplayTime(h * 60)} 点击新建`, `Click to add at ${d} ${minToDisplayTime(h * 60)}`)}
                      style={{ top: `${(h - startHour) * HOUR_PX}px`, height: `${HOUR_PX}px` }}
                      className={`absolute left-0 right-0 border-t border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--primary-soft)]/35 transition-colors border-x-0 border-b-0 p-0 ${
                        h >= 24
                          ? 'bg-[color-mix(in_oklab,var(--danger)_6%,transparent)]'
                          : h % 2 === 1
                            ? 'bg-[color-mix(in_oklab,var(--fg)_2%,transparent)]'
                            : 'bg-transparent'
                      }`}
                    />
                  ))}

                  {/* Bottom Closing Border */}
                  <div
                    style={{ top: `${totalHeight}px` }}
                    className="absolute left-0 right-0 border-t border-[var(--border-subtle)] pointer-events-none"
                  />

                  {/* Midnight Divider */}
                  {midnightTop !== null && (
                    <div
                      style={{ top: `${midnightTop}px` }}
                      className="absolute left-0 right-0 h-[1.5px] bg-[var(--danger)]/80 z-10 pointer-events-none"
                    />
                  )}

                  {/* Current Time Line (Today only) */}
                  {showNow && (
                    <div
                      style={{ top: `${((mappedNow - startMin) / 60) * HOUR_PX}px` }}
                      className="absolute left-0 right-0 h-[2px] bg-[var(--danger)] z-20 pointer-events-none"
                    >
                      <span className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full bg-[var(--danger)]" />
                    </div>
                  )}

                  {/* Vertical Task Blocks */}
                  {blocks.map(({ task: t, start, end, lane, laneCount }) => {
                    const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                    const isDraft = t.confirm_state === 'draft';
                    const clampedS = Math.max(startMin, start);
                    const clampedE = Math.min(endMin, Math.max(end, clampedS + 15));
                    const top = ((clampedS - startMin) / 60) * HOUR_PX;
                    const height = Math.max(((clampedE - clampedS) / 60) * HOUR_PX - 2, 18);

                    const bg = isDraft
                      ? 'var(--amber-soft)'
                      : cat
                        ? isDark
                          ? cat.color_dark
                          : cat.color_light
                        : 'var(--card-elev)';
                    const textColor = isDraft ? 'var(--amber-fg)' : isDark ? '#f8fafc' : '#1e293b';
                    const startStr = minToDisplayTime(t.start_min);
                    const endStr = minToDisplayTime(t.end_min);

                    return (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        title={`${startStr}-${endStr} ${t.title}${cat?.name ? ` · ${cat.name}` : ''}`}
                        onClick={() => onOpenTask(t)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenTask(t);
                          }
                        }}
                        style={{
                          top: `${top + 1}px`,
                          height: `${height}px`,
                          left: `calc(${(lane / laneCount) * 100}% + 1px)`,
                          width: `calc(${(1 / laneCount) * 100}% - 2px)`,
                          backgroundColor: bg,
                          color: textColor,
                          borderLeftColor: isDraft ? 'var(--amber)' : cat?.accent || 'var(--primary)',
                        }}
                        className={`absolute rounded-[4px] px-1 py-0.5 overflow-hidden z-[5] hover:z-30 cursor-pointer border-l-[2.5px] shadow-xs transition ${
                          isDraft ? 'border border-dashed border-[var(--amber)]' : ''
                        } ${t.status === 'done' ? 'opacity-60' : ''}`}
                      >
                        {height >= 34 && (
                          <div className="hidden @[540px]:block text-[0.52rem] leading-none opacity-80 tabular-nums truncate mb-0.5">
                            {startStr}
                          </div>
                        )}
                        <div
                          className={`text-[0.6rem] @[500px]:text-[0.64rem] font-medium leading-tight break-words ${
                            height >= 44 ? 'line-clamp-2' : 'truncate'
                          } ${t.status === 'done' ? 'line-through' : ''}`}
                        >
                          {t.title}
                        </div>
                      </div>
                    );
                  })}

                  {/* Life Event Dots */}
                  {evs.map((ev) => {
                    const tMin = ev.time_min ?? 0;
                    const mapped = lateCutoff > 0 && tMin < lateCutoff && tMin + 1440 <= endMin ? tMin + 1440 : tMin;
                    if (mapped < startMin || mapped > endMin) return null;
                    const isInc = ev.direction === 'income' || ev.direction === 'refund';
                    return (
                      <div
                        key={ev.id}
                        style={{ top: `${((mapped - startMin) / 60) * HOUR_PX}px` }}
                        title={`${ev.time_str || '--:--'} ${ev.title} ${isInc ? '+' : '-'}¥${Math.abs(ev.amount ?? 0).toFixed(2)}`}
                        className={`absolute right-0.5 -translate-y-1/2 z-20 w-2 h-2 rounded-full border border-[var(--bg)] pointer-events-none ${
                          isInc ? 'bg-[var(--success)]' : 'bg-[var(--amber)]'
                        }`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
