import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { L } from '../lib/edition';
import { addDays, catOptionLabel, minToDisplayTime } from '../lib/date';
import { isWeekendDate } from '../lib/holidays';
import type { Category, LifeEvent, Plan, Task } from '../lib/types';

const HOUR_PX = 56;
const HALF_HOUR_PX = HOUR_PX / 2;

interface DayTimelineProps {
  todayStr: string;
  selectedDate: string;
  timelineStartMin: number;
  timelineEndMin: number;
  tasks: Task[];
  events: LifeEvent[];
  activePlans: Plan[];
  showEvents: boolean;
  showLunar?: boolean;
  isDark: boolean;
  catMap: Map<string, Category>;
  onOpenTask: (t: Partial<Task>) => void;
  onToggleDone: (t: Task, done: boolean) => void;
  onConfirmDraft: (t: Task) => void;
  onDiscardDraft: (t: Task) => void;
}

interface PlacedBlock {
  task: Task;
  start: number;
  end: number;
  lane: number;
  laneCount: number;
}

export default function DayTimeline({
  todayStr,
  selectedDate,
  timelineStartMin,
  timelineEndMin,
  tasks,
  events,
  activePlans,
  showEvents,
  isDark,
  catMap,
  onOpenTask,
  onToggleDone,
  onConfirmDraft,
  onDiscardDraft,
}: DayTimelineProps) {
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

  const dayPlans = useMemo(
    () => activePlans.filter((p) => p.target_date === selectedDate),
    [activePlans, selectedDate]
  );

  const timedTasks = useMemo(
    () => tasks.filter((t) => t.start_min !== null),
    [tasks]
  );
  const unscheduledTasks = useMemo(
    () => tasks.filter((t) => t.start_min === null),
    [tasks]
  );
  const evs = useMemo(
    () => (showEvents ? events.filter((e) => e.time_min !== null) : []),
    [events, showEvents]
  );

  const { startHour, endHour, startMin, endMin, hours, lateCutoff, resolveRange } = useMemo(() => {
    const cfgStart = Number.isFinite(timelineStartMin) ? Math.max(0, Math.min(1380, timelineStartMin)) : 420;
    const cfgEnd = Number.isFinite(timelineEndMin) ? Math.max(cfgStart + 240, Math.min(1800, timelineEndMin)) : 1620;
    const cutoff = cfgEnd > 1440 ? Math.max(180, cfgEnd - 1440) : 0;

    const mapRange = (t: Task) => {
      const rawS = t.start_min ?? cfgStart;
      const rawE =
        t.end_min !== null && t.end_min > rawS
          ? t.end_min
          : rawS + (t.duration_min && t.duration_min > 0 ? t.duration_min : 30);
      if (cutoff > 0 && rawS >= 0 && rawS < cutoff && rawE <= cfgStart) {
        return { start: rawS + 1440, end: Math.max(rawE + 1440, rawS + 1441) };
      }
      return { start: rawS, end: Math.max(rawE, rawS + 15) };
    };

    let minB = cfgStart;
    let maxB = cfgEnd;
    for (const t of timedTasks) {
      const r = mapRange(t);
      if (r.start < minB) minB = r.start;
      if (r.end > maxB) maxB = r.end;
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
  }, [timedTasks, timelineStartMin, timelineEndMin]);

  const placedBlocks = useMemo((): PlacedBlock[] => {
    const items = timedTasks
      .map((t) => ({ task: t, ...resolveRange(t) }))
      .sort((a, b) => a.start - b.start || b.end - a.end);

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
  }, [timedTasks, resolveRange]);

  // Auto-scroll to current time (if today), else earliest timed task - 30m, else 08:00
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nowDt = new Date();
    const nowRaw = nowDt.getHours() * 60 + nowDt.getMinutes();
    const mappedNow =
      lateCutoff > 0 && nowRaw < lateCutoff && nowRaw + 1440 <= endMin ? nowRaw + 1440 : nowRaw;
    let targetMin: number;
    if (selectedDate === todayStr && mappedNow >= startMin && mappedNow <= endMin) {
      targetMin = Math.max(startMin, mappedNow - 90);
    } else if (placedBlocks.length > 0) {
      targetMin = Math.max(startMin, placedBlocks[0].start - 30);
    } else {
      targetMin = Math.max(startMin, 8 * 60);
    }
    const y = ((targetMin - startMin) / 60) * HOUR_PX;
    el.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
  }, [selectedDate, todayStr, startMin, endMin, lateCutoff]); // eslint-disable-line react-hooks/exhaustive-deps

  const isWeekend = isWeekendDate(selectedDate);

  const now = new Date(nowTick);
  const nowMinRaw = now.getHours() * 60 + now.getMinutes();
  const yesterdayStr = addDays(todayStr, -1);
  let nowLineMin: number | null = null;
  if (selectedDate === todayStr && nowMinRaw >= startMin && nowMinRaw <= endMin) {
    nowLineMin = nowMinRaw;
  } else if (
    selectedDate === yesterdayStr &&
    nowMinRaw < Math.max(180, lateCutoff) &&
    nowMinRaw + 1440 >= startMin &&
    nowMinRaw + 1440 <= endMin
  ) {
    nowLineMin = nowMinRaw + 1440;
  }

  const midnightTop = startMin < 1440 && endMin > 1440 ? ((1440 - startMin) / 60) * HOUR_PX : null;
  const totalHeight = (endHour - startHour) * HOUR_PX;

  return (
    <section
      id="dayTimelinePane"
      className={`flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden ${
        isWeekend ? 'bg-[var(--cal-weekend-active-bg)]/45' : 'bg-[var(--bg)]'
      }`}
    >
      {/* Compact All-Day / Unscheduled Strip */}
      {(dayPlans.length > 0 || unscheduledTasks.length > 0) && (
        <div className="shrink-0 max-h-[6.8rem] overflow-y-auto px-2.5 py-1.5 border-b border-[var(--border)] bg-[var(--card)]/40 flex flex-col gap-1">
          {dayPlans.map((p) => (
            <div
              key={`p-${p.id}`}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary)]/25 text-[0.7rem] font-semibold"
            >
              <span className="shrink-0">🎯</span>
              <span className="truncate">
                {L(`计划节点：${p.title}`, `Plan: ${p.title}`)}
              </span>
            </div>
          ))}
          {unscheduledTasks.length > 0 && (
            <div className="flex flex-wrap gap-1">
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
                    className={`inline-flex items-center gap-1.5 max-w-full px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border-subtle)] border-l-[3px] text-[0.7rem] cursor-pointer hover:bg-[var(--card-elev)] transition ${
                      t.status === 'done' ? 'opacity-60' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={t.status === 'done'}
                      onClick={(ev) => ev.stopPropagation()}
                      onChange={(ev) => onToggleDone(t, ev.target.checked)}
                      className="w-3 h-3 accent-[var(--success)] cursor-pointer shrink-0"
                    />
                    <span className={`truncate max-w-[14rem] ${t.status === 'done' ? 'line-through' : ''}`}>
                      {t.title}
                    </span>
                    {catLabel && (
                      <span className="text-[0.58rem] text-[var(--fg-muted)] shrink-0">{catLabel}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Vertical Fine Timeline Canvas */}
      <div
        ref={scrollRef}
        className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden relative"
        style={{ overscrollBehaviorY: 'contain' }}
      >
        <div
          className="relative flex pt-[10px] pb-[14px]"
          style={{ minHeight: `${totalHeight + 24}px` }}
        >
          {/* Left Time Axis */}
          <div className="relative w-[3.2rem] shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)]/50 select-none">
            {hours.map((h) => {
              const isOvernight = h >= 24;
              return (
                <div
                  key={h}
                  style={{ top: `${(h - startHour) * HOUR_PX}px` }}
                  className={`absolute right-1.5 -translate-y-1/2 text-[0.6rem] tabular-nums whitespace-nowrap leading-none ${
                    isOvernight ? 'text-[var(--danger)] font-semibold' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {isOvernight
                    ? L(`次日${String(h % 24).padStart(2, '0')}`, `+1d ${String(h % 24).padStart(2, '0')}`)
                    : `${String(h).padStart(2, '0')}:00`}
                </div>
              );
            })}
            <div
              style={{ top: `${totalHeight}px` }}
              className={`absolute right-1.5 -translate-y-1/2 text-[0.6rem] tabular-nums whitespace-nowrap leading-none ${
                endHour >= 24 ? 'text-[var(--danger)] font-semibold' : 'text-[var(--fg-muted)]'
              }`}
            >
              {endHour >= 24
                ? L(`次日${String(endHour % 24).padStart(2, '0')}`, `+1d ${String(endHour % 24).padStart(2, '0')}`)
                : `${String(endHour).padStart(2, '0')}:00`}
            </div>
          </div>

          {/* Right Day Track */}
          <div className="relative flex-1 min-w-0" style={{ height: `${totalHeight}px` }}>
            {/* Hour Slots + Subtle 30m Sub-line */}
            {hours.map((h) => {
              const isOvernight = h >= 24;
              return (
                <div
                  key={h}
                  style={{ top: `${(h - startHour) * HOUR_PX}px`, height: `${HOUR_PX}px` }}
                  className={`absolute left-0 right-0 border-t border-[var(--border-subtle)] ${
                    isOvernight
                      ? 'bg-[color-mix(in_oklab,var(--danger)_5%,transparent)]'
                      : h % 2 === 1
                        ? 'bg-[color-mix(in_oklab,var(--fg)_1.8%,transparent)]'
                        : 'bg-transparent'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={L(`${selectedDate} ${minToDisplayTime(h * 60)} 新建日程`, `Add event at ${selectedDate} ${minToDisplayTime(h * 60)}`)}
                    title={L(`${selectedDate} ${minToDisplayTime(h * 60)} 点击新建`, `Click to add at ${selectedDate} ${minToDisplayTime(h * 60)}`)}
                    onClick={() =>
                      onOpenTask({
                        date: selectedDate,
                        start_min: h * 60,
                        end_min: Math.min(h * 60 + 60, Math.max(endMin, 1620)),
                        status: 'todo',
                      })
                    }
                    style={{ height: `${HALF_HOUR_PX}px` }}
                    className="block w-full cursor-pointer hover:bg-[var(--primary-soft)]/35 transition-colors bg-transparent border-0 p-0"
                  />
                  <button
                    type="button"
                    aria-label={L(`${selectedDate} ${minToDisplayTime(h * 60 + 30)} 新建日程`, `Add event at ${selectedDate} ${minToDisplayTime(h * 60 + 30)}`)}
                    title={L(`${selectedDate} ${minToDisplayTime(h * 60 + 30)} 点击新建`, `Click to add at ${selectedDate} ${minToDisplayTime(h * 60 + 30)}`)}
                    onClick={() =>
                      onOpenTask({
                        date: selectedDate,
                        start_min: h * 60 + 30,
                        end_min: Math.min(h * 60 + 90, Math.max(endMin, 1620)),
                        status: 'todo',
                      })
                    }
                    style={{ height: `${HALF_HOUR_PX}px` }}
                    className="block w-full border-t border-dashed border-[var(--border-subtle)]/70 cursor-pointer hover:bg-[var(--primary-soft)]/35 transition-colors bg-transparent border-x-0 border-b-0 p-0"
                  />
                </div>
              );
            })}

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
              >
                <span className="absolute right-2 -top-2 px-1 rounded bg-[var(--danger-soft)] text-[var(--danger)] text-[0.54rem] font-semibold leading-tight">
                  {L('次日 00:00', '+1d 00:00')}
                </span>
              </div>
            )}

            {/* Current Time Line */}
            {nowLineMin !== null && (
              <div
                style={{ top: `${((nowLineMin - startMin) / 60) * HOUR_PX}px` }}
                className="absolute left-0 right-0 h-[2px] bg-[var(--danger)] z-20 pointer-events-none"
              >
                <span className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full bg-[var(--danger)]" />
              </div>
            )}

            {/* Task Blocks (Clustered Multi-Column Lane Layout) */}
            {placedBlocks.map(({ task: t, start, end, lane, laneCount }) => {
              const cat = t.category_code ? catMap.get(t.category_code) : undefined;
              const isDraft = t.confirm_state === 'draft';
              const clampedS = Math.max(startMin, start);
              const clampedE = Math.min(endMin, Math.max(end, clampedS + 15));
              const top = ((clampedS - startMin) / 60) * HOUR_PX;
              const height = Math.max(((clampedE - clampedS) / 60) * HOUR_PX - 2, 26);

              const bg = isDraft
                ? 'var(--amber-soft)'
                : cat
                  ? isDark
                    ? cat.color_dark
                    : cat.color_light
                  : 'var(--card-elev)';
              const textColor = isDraft ? 'var(--amber-fg)' : isDark ? '#f8fafc' : '#1e293b';
              const catLabel = t.category_code ? catOptionLabel(t.category_code, cat?.name || '') : '';
              const startStr = minToDisplayTime(t.start_min);
              const endStr = minToDisplayTime(t.end_min);

              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  title={`${startStr}–${endStr} ${t.title}${cat?.name ? ` · ${cat.name}` : ''}`}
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
                    left: `calc(${(lane / laneCount) * 100}% + 3px)`,
                    width: `calc(${(1 / laneCount) * 100}% - 6px)`,
                    backgroundColor: bg,
                    color: textColor,
                    borderLeftColor: isDraft ? 'var(--amber)' : cat?.accent || 'var(--primary)',
                  }}
                  className={`absolute rounded-md px-2 py-1 cursor-pointer overflow-hidden z-[5] hover:z-20 border-l-[3px] shadow-xs transition ${
                    isDraft ? 'border border-dashed border-[var(--amber)]' : ''
                  } ${t.status === 'done' ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start gap-1.5 min-w-0">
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
                      <div className="flex items-center gap-1 text-[0.62rem] opacity-90 flex-wrap leading-tight">
                        <span className="tabular-nums font-semibold whitespace-nowrap">
                          {startStr}–{endStr}
                        </span>
                        {catLabel && (
                          <span
                            className={`px-1 rounded font-semibold text-[0.58rem] shrink-0 ${
                              isDark ? 'bg-black/25' : 'bg-black/10'
                            }`}
                          >
                            {catLabel}
                          </span>
                        )}
                        {isDraft && (
                          <span className="px-1 rounded border border-[var(--amber)]/50 bg-[var(--amber-soft)] text-[var(--amber-fg)] text-[0.56rem] font-bold shrink-0">
                            {L('草案', 'Draft')}
                          </span>
                        )}
                        {isDraft && (
                          <span className="ml-auto flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title={L('确认排期', 'Confirm draft')}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                onConfirmDraft(t);
                              }}
                              className="p-0.5 rounded border border-[var(--success)] bg-[var(--card)] text-[var(--success)] cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              title={L('跳过草案', 'Skip draft')}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                onDiscardDraft(t);
                              }}
                              className="p-0.5 rounded border border-[var(--danger)] bg-[var(--card)] text-[var(--danger)] cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[0.76rem] font-semibold leading-snug break-words truncate ${
                          height >= 56 ? 'whitespace-normal line-clamp-2' : ''
                        } ${t.status === 'done' ? 'line-through' : ''}`}
                      >
                        {t.title}
                      </div>
                      {height >= 46 && (t.sub_category || t.notes) && (
                        <div className="text-[0.62rem] opacity-75 truncate mt-0.5">
                          {[t.sub_category || '', t.notes ? t.notes.split('\n')[0] : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Optional Life Event Pins */}
            {evs.map((ev) => {
              const tMin = ev.time_min ?? 0;
              const mapped = lateCutoff > 0 && tMin < lateCutoff && tMin + 1440 <= endMin ? tMin + 1440 : tMin;
              if (mapped < startMin || mapped > endMin) return null;
              const isInc = ev.direction === 'income' || ev.direction === 'refund';
              return (
                <div
                  key={ev.id}
                  style={{ top: `${((mapped - startMin) / 60) * HOUR_PX}px` }}
                  className={`absolute right-1.5 z-10 text-[0.6rem] px-1.5 py-0.5 rounded-full border truncate max-w-[55%] pointer-events-none ${
                    isInc
                      ? 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)]'
                      : 'bg-[var(--amber-soft)] border-[var(--amber)] text-[var(--amber-fg)]'
                  }`}
                >
                  {ev.time_str || '--:--'} {isInc ? '+' : '-'}¥{Math.abs(ev.amount ?? 0).toFixed(1)} {ev.title}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
