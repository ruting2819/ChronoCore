import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { L } from '../lib/edition';
import { addDays, minToDisplayTime } from '../lib/date';
import { getHolidayInfo } from '../lib/holidays';
import type { Category, LifeEvent, Task } from '../lib/types';

const HOUR_PX = 30;

interface HorizontalTimelineProps {
  todayStr: string;
  selectedDate: string;
  timelineStartMin: number;
  timelineEndMin: number;
  tasks: Task[];
  events: LifeEvent[];
  showEvents: boolean;
  isDark: boolean;
  catMap: Map<string, Category>;
  fitAll: boolean;
  hideHeader?: boolean;
  onOpenTask: (t: Partial<Task>) => void;
  onToggleDone: (t: Task, done: boolean) => void;
  onConfirmDraft: (t: Task) => void;
  onDiscardDraft: (t: Task) => void;
}

interface PlacedTask {
  task: Task;
  start: number;
  end: number;
  lane: number;
  clusterLaneCount: number;
  nextStart: number | null;
}

export default function HorizontalTimeline({
  todayStr,
  selectedDate,
  timelineStartMin,
  timelineEndMin,
  tasks,
  events,
  showEvents,
  isDark,
  catMap,
  fitAll,
  hideHeader = false,
  onOpenTask,
  onToggleDone,
  onConfirmDraft,
  onDiscardDraft,
}: HorizontalTimelineProps) {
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

  const timedTasks = useMemo(
    () => tasks.filter((t) => t.start_min !== null),
    [tasks]
  );

  const { startMin, endMin, totalMin, totalHours, hours, lateCutoff, resolveVisualRange } = useMemo(() => {
    const cfgStart = Number.isFinite(timelineStartMin) ? Math.max(0, Math.min(1380, timelineStartMin)) : 420;
    const cfgEnd = Number.isFinite(timelineEndMin) ? Math.max(cfgStart + 240, Math.min(1800, timelineEndMin)) : 1620;
    const cutoff = cfgEnd > 1440 ? Math.max(180, cfgEnd - 1440) : 0;

    const resolveRange = (t: Task) => {
      const rawS = t.start_min ?? cfgStart;
      const rawE = t.end_min !== null && t.end_min > rawS
        ? t.end_min
        : rawS + (t.duration_min && t.duration_min > 0 ? t.duration_min : 30);
      // Map early-morning overnight tasks (00:00~cutoff, ending before day start) onto the overnight tail
      if (cutoff > 0 && rawS >= 0 && rawS < cutoff && rawE <= cfgStart) {
        const s = rawS + 1440;
        const e = Math.max(rawE + 1440, s + 1);
        return { start: s, end: e };
      }
      return { start: rawS, end: Math.max(rawE, rawS + 1) };
    };

    let minBound = cfgStart;
    let maxBound = cfgEnd;
    let maxTaskEnd = cfgEnd;

    for (const t of timedTasks) {
      const { start: s, end: e } = resolveRange(t);
      if (s < minBound) minBound = s;
      if (e > maxBound) maxBound = e;
      if (e > maxTaskEnd) maxTaskEnd = e;
    }

    // Never stretch past 24 hours when an early task pulls minBound below cfgStart
    if (minBound < cfgStart && maxTaskEnd <= minBound + 1440) {
      maxBound = Math.min(maxBound, minBound + 1440);
    }

    let sHour = Math.max(0, Math.floor(minBound / 60));
    let eHour = Math.min(30, Math.ceil(maxBound / 60));
    if (minBound < cfgStart && eHour - sHour > 24 && maxTaskEnd <= sHour * 60 + 1440) {
      eHour = sHour + 24;
    }
    if (eHour - sHour < 4) {
      eHour = Math.min(30, sHour + 4);
      if (eHour - sHour < 4) sHour = Math.max(0, eHour - 4);
    }

    const sMin = sHour * 60;
    const eMin = eHour * 60;
    const tMin = Math.max(240, eMin - sMin);
    const tHours = Math.max(4, Math.ceil(tMin / 60));
    return {
      startMin: sMin,
      endMin: eMin,
      totalMin: tMin,
      totalHours: tHours,
      hours: Array.from({ length: tHours }, (_, i) => sHour + i),
      lateCutoff: cutoff,
      resolveVisualRange: resolveRange,
    };
  }, [timelineStartMin, timelineEndMin, timedTasks]);

  const placed = useMemo(() => {
    const normalized = timedTasks
      .map((t) => {
        const { start, end } = resolveVisualRange(t);
        return { task: t, start, end };
      })
      .sort((a, b) => {
        const sd = a.start - b.start;
        if (sd !== 0) return sd;
        return b.end - a.end;
      });

    const clusters: { items: typeof normalized; maxEnd: number }[] = [];
    for (const item of normalized) {
      const last = clusters[clusters.length - 1];
      if (last && item.start < last.maxEnd) {
        last.items.push(item);
        if (item.end > last.maxEnd) last.maxEnd = item.end;
      } else {
        clusters.push({ items: [item], maxEnd: item.end });
      }
    }

    const base: Omit<PlacedTask, 'nextStart'>[] = [];
    for (const cluster of clusters) {
      const laneEnds: number[] = [];
      const placedInCluster: { task: Task; start: number; end: number; lane: number }[] = [];
      for (const item of cluster.items) {
        let lane = laneEnds.findIndex((endVal) => endVal <= item.start);
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(item.end);
        } else {
          laneEnds[lane] = item.end;
        }
        placedInCluster.push({ ...item, lane });
      }
      const clusterLaneCount = Math.max(1, laneEnds.length);
      for (const p of placedInCluster) {
        base.push({ ...p, clusterLaneCount });
      }
    }

    // Clamp each block against the earliest subsequent block occupying overlapping vertical band
    return base.map((p): PlacedTask => {
      const pTop = p.lane / p.clusterLaneCount;
      const pBot = (p.lane + 1) / p.clusterLaneCount;
      let nextStart: number | null = null;
      for (const o of base) {
        if (o.task.id === p.task.id || o.start < p.end) continue;
        const oTop = o.lane / o.clusterLaneCount;
        const oBot = (o.lane + 1) / o.clusterLaneCount;
        if (oTop < pBot - 1e-6 && pTop < oBot - 1e-6) {
          if (nextStart === null || o.start < nextStart) {
            nextStart = o.start;
          }
        }
      }
      return { ...p, nextStart };
    });
  }, [timedTasks, resolveVisualRange]);

  const now = new Date(nowTick);
  const nowMinRaw = now.getHours() * 60 + now.getMinutes();
  const yesterdayStr = addDays(todayStr, -1);
  let nowLineMin: number | null = null;
  if (selectedDate === todayStr && nowMinRaw >= startMin && nowMinRaw <= endMin) {
    nowLineMin = nowMinRaw;
  } else if (selectedDate === yesterdayStr && nowMinRaw < Math.max(180, lateCutoff) && nowMinRaw + 1440 >= startMin && nowMinRaw + 1440 <= endMin) {
    nowLineMin = nowMinRaw + 1440;
  }

  useEffect(() => {
    if (fitAll || !scrollRef.current) return;
    const nowDt = new Date();
    const curMin = nowDt.getHours() * 60 + nowDt.getMinutes();
    const mappedNow =
      lateCutoff > 0 && curMin < lateCutoff && curMin + 1440 <= endMin
        ? curMin + 1440
        : curMin;
    const targetNowMin = Math.max(startMin, Math.min(endMin, mappedNow));
    const currentPx = ((targetNowMin - startMin) / 60) * HOUR_PX;
    const targetLeft = Math.max(0, currentPx - (scrollRef.current.clientWidth || 0) * 0.4);
    scrollRef.current.scrollTo({ left: targetLeft, behavior: 'auto' });
  }, [fitAll, selectedDate, startMin, endMin, lateCutoff]);

  const midnightPct = startMin < 1440 && endMin > 1440 ? ((1440 - startMin) / totalMin) * 100 : null;
  const hideOddLabels = fitAll && totalHours > 22;
  const holiday = getHolidayInfo(selectedDate);

  const getHourBandClass = (h: number, forRuler = false) => {
    const isOvernight = h >= 24;
    const isOdd = h % 2 === 1;
    if (isOvernight) {
      return isOdd
        ? 'bg-[color-mix(in_oklab,var(--danger)_12%,transparent)]'
        : 'bg-[color-mix(in_oklab,var(--danger)_6%,transparent)]';
    }
    if (isOdd) {
      return forRuler
        ? 'bg-[color-mix(in_oklab,var(--fg)_7%,var(--sidebar))]'
        : 'bg-[color-mix(in_oklab,var(--fg)_5%,transparent)]';
    }
    return forRuler ? 'bg-[var(--sidebar)]/60' : 'bg-transparent';
  };

  return (
    <section
      id="horizontalTimeline"
      className={`flex flex-col flex-1 min-h-0 overflow-hidden bg-[var(--bg)] ${
        hideHeader ? '' : 'border-t-2 border-[var(--border)]'
      }`}
    >
      {/* Slim Timeline Status Bar (hidden when CalendarControlBar sits directly above) */}
      {!hideHeader && (
        <div className="py-0.5 px-2 border-b border-[var(--border-subtle)] bg-[var(--sidebar)] flex items-center justify-between gap-2 shrink-0">
          <span className="cc-t-meta font-medium tabular-nums truncate">
            {L(`${selectedDate.slice(5)} 时间轴 · ${timedTasks.length} 项`, `${selectedDate.slice(5)} Timeline · ${timedTasks.length}`)}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {holiday && (
              <span
                className={`text-[0.58rem] leading-none px-1 py-[2px] rounded font-medium ${
                  holiday.badge === '班'
                    ? 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                    : holiday.isStatutory
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'bg-[var(--card)] text-[var(--fg-muted)]'
                }`}
                title={holiday.name}
              >
                {holiday.shortName || holiday.badge}{holiday.shortName && holiday.badge ? `·${holiday.badge}` : ''}
              </span>
            )}
            <span className="cc-t-meta tabular-nums">{fitAll ? L('全图', 'Fit') : L('30px/时', '30px/h')}</span>
          </div>
        </div>
      )}

      {/* Full-Width Vertical-Pillar Timeline */}
      <div ref={scrollRef} className={`flex-1 min-w-0 min-h-0 ${!fitAll ? 'overflow-x-auto' : 'overflow-x-hidden'} overflow-y-hidden relative bg-[var(--bg)]`}>
        <div
          className="relative h-full min-h-0 flex flex-col"
          style={{
            width: '100%',
            minWidth: !fitAll ? `${totalHours * HOUR_PX}px` : '100%',
          }}
        >
          {/* Top Hour Ruler (hour-only numbers, 1:1 grid aligned with alternating bands) */}
          <div
            className="relative h-5 border-b border-[var(--border-subtle)] shrink-0 select-none overflow-hidden grid"
            style={{ gridTemplateColumns: `repeat(${totalHours}, minmax(0, 1fr))` }}
          >
            {hours.map((h, idx) => {
              const showLabel = !hideOddLabels || idx % 2 === 0;
              return (
                <div
                  key={h}
                  className={`flex items-center justify-center border-r border-[var(--border-subtle)]/80 last:border-r-0 tabular-nums text-[0.64rem] leading-none ${getHourBandClass(h, true)} ${
                    h >= 24 ? 'text-[var(--danger)] font-semibold' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {showLabel ? (h % 24) : ''}
                </div>
              );
            })}
            {midnightPct !== null && (
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-[var(--danger)]/85 z-10 pointer-events-none"
                style={{ left: `${midnightPct}%` }}
                title={L('次日 00:00 分界', 'Next day 00:00')}
              />
            )}
          </div>

          {/* Full-Height Track Body */}
          <div className="relative flex-1 min-h-0">
            {/* Clickable Background Hour Grid with Alternating Hour Tints */}
            <div
              className="absolute inset-0 grid"
              style={{ gridTemplateColumns: `repeat(${totalHours}, minmax(0, 1fr))` }}
            >
              {hours.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() =>
                    onOpenTask({
                      date: selectedDate,
                      start_min: h * 60,
                      end_min: Math.min(h * 60 + 60, Math.max(endMin, 1620)),
                      status: 'todo',
                    })
                  }
                  title={L(`点击在 ${minToDisplayTime(h * 60)} 新建日程`, `Click to add at ${minToDisplayTime(h * 60)}`)}
                  className={`h-full border-r border-[var(--border-subtle)]/80 last:border-r-0 hover:bg-[var(--primary-soft)]/45 transition-colors cursor-pointer ${getHourBandClass(h, false)}`}
                />
              ))}
            </div>

            {/* Midnight red divider for cross-day (+1) visibility */}
            {midnightPct !== null && (
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-[var(--danger)]/85 z-[15] pointer-events-none"
                style={{ left: `${midnightPct}%` }}
                title={L('次日 00:00 分界（右侧为跨夜时段 +1）', 'Next day 00:00 (overnight +1)')}
              />
            )}

            {/* Current Time Indicator */}
            {nowLineMin !== null && (
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-[var(--primary)] z-20 pointer-events-none"
                style={{ left: `${((nowLineMin - startMin) / totalMin) * 100}%` }}
              >
                <span className="absolute -left-[3px] -top-1 w-2 h-2 rounded-full bg-[var(--primary)]" />
              </div>
            )}

            {/* Empty Hint */}
            {timedTasks.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-4 text-center">
                <span className="text-[0.72rem] text-[var(--fg-muted)]">
                  {L('当日暂无定时日程 · 点击时段格新建（00:00~03:00 自动记为跨夜 +1）', 'No timed events · Click any slot to add (00:00–03:00 maps to +1d)')}
                </span>
              </div>
            )}

            {/* Full-Height Vertical Pillar Task Blocks */}
            {placed.map(({ task: t, start, end, lane, clusterLaneCount, nextStart }) => {
              const cat = t.category_code ? catMap.get(t.category_code) : undefined;
              const isDraft = t.confirm_state === 'draft';
              const leftPct = Math.max(0, ((start - startMin) / totalMin) * 100);
              const rawWidthPct = ((end - start) / totalMin) * 100;
              const rightBoundMin = nextStart !== null ? Math.min(endMin, nextStart) : endMin;
              const availablePct = Math.max(0.25, ((rightBoundMin - start) / totalMin) * 100);
              const widthPct = Math.min(availablePct, Math.max(rawWidthPct, !fitAll ? 0.85 : 0.75));
              const approxWidthPx = !fitAll ? (widthPct / 100) * (totalHours * HOUR_PX) : 0;
              const hideText = !fitAll ? approxWidthPx < 16 : widthPct < 2.2;
              const isUltraNarrow = !fitAll ? approxWidthPx < 36 : widthPct < 1.8;
              const useVerticalText = !fitAll
                ? (clusterLaneCount === 1 ? approxWidthPx < 60 : approxWidthPx < 30)
                : (clusterLaneCount === 1 || widthPct < 8);

              const bg = isDraft
                ? 'var(--amber-soft)'
                : cat
                  ? (isDark ? cat.color_dark : cat.color_light)
                  : 'var(--card-elev)';
              const textColor = isDraft ? 'var(--amber-fg)' : isDark ? '#f8fafc' : '#1e293b';
              const startStr = minToDisplayTime(t.start_min);
              const endStr = minToDisplayTime(t.end_min);
              const tooltip = `${startStr}-${endStr} ${t.title}${t.category_code ? ` #${t.category_code}` : ''}${t.notes ? ` · ${t.notes.split('\n')[0]}` : ''}`;

              const topStyle = clusterLaneCount === 1
                ? '4px'
                : `calc(${lane} * (100% - 8px) / ${clusterLaneCount} + 4px)`;
              const heightStyle = clusterLaneCount === 1
                ? 'calc(100% - 8px)'
                : `calc((100% - 8px) / ${clusterLaneCount} - 3px)`;

              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  title={tooltip}
                  onClick={() => onOpenTask(t)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenTask(t);
                    }
                  }}
                  style={{
                    left: `${leftPct}%`,
                    width: `calc(${widthPct}% - 1px)`,
                    top: topStyle,
                    height: heightStyle,
                    backgroundColor: bg,
                    color: textColor,
                    borderTopColor: isDraft ? 'var(--amber)' : (cat?.accent || 'var(--primary)'),
                  }}
                  className={`absolute rounded-md border-t-[3px] shadow-sm overflow-hidden cursor-pointer z-10 hover:z-30 hover:brightness-105 transition ${
                    isDraft ? 'border border-dashed border-[var(--amber)]' : 'border border-black/10'
                  } ${t.status === 'done' ? 'opacity-60' : ''} ${
                    useVerticalText || hideText
                      ? 'flex flex-col items-center justify-start gap-1 py-1 px-0.5'
                      : 'flex flex-col items-start justify-start gap-0.5 px-1.5 py-1'
                  }`}
                >
                  <div className={`shrink-0 flex items-center gap-0.5 ${isUltraNarrow ? 'flex-col' : ''}`}>
                    {!isDraft ? (
                      <input
                        type="checkbox"
                        checked={t.status === 'done'}
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={(ev) => onToggleDone(t, ev.target.checked)}
                        className={`${isUltraNarrow ? 'w-2.5 h-2.5' : 'w-3 h-3'} accent-[var(--success)] cursor-pointer shrink-0`}
                      />
                    ) : (
                      <>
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
                      </>
                    )}
                  </div>

                  {!hideText && (
                    useVerticalText ? (
                      <span
                        style={{ writingMode: 'vertical-rl' }}
                        className={`flex-1 min-h-0 overflow-hidden text-ellipsis whitespace-nowrap text-[0.74rem] font-normal leading-tight ${
                          t.status === 'done' ? 'line-through' : ''
                        }`}
                      >
                        {t.title}
                      </span>
                    ) : (
                      <span
                        className={`w-full min-w-0 text-[0.74rem] font-normal leading-snug line-clamp-2 break-words ${
                          t.status === 'done' ? 'line-through' : ''
                        }`}
                        style={{ color: textColor }}
                      >
                        {t.title}
                      </span>
                    )
                  )}
                </div>
              );
            })}

            {/* Optional Life Events Pins */}
            {showEvents && events.map((ev) => {
              if (ev.time_min === null || ev.time_min < startMin || ev.time_min > endMin) return null;
              const isInc = ev.direction === 'income' || ev.direction === 'refund';
              const leftPct = ((ev.time_min - startMin) / totalMin) * 100;
              return (
                <div
                  key={ev.id}
                  style={{ left: `${leftPct}%` }}
                  title={`${ev.time_str || '--:--'} ${ev.title} ${isInc ? '+' : '-'}¥${Math.abs(ev.amount ?? 0).toFixed(2)}`}
                  className={`absolute bottom-1 -translate-x-1/2 z-20 w-2.5 h-2.5 rounded-full border border-[var(--bg)] ${
                    isInc ? 'bg-[var(--success)]' : 'bg-[var(--amber)]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
