import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, diffDays, fmtLocalDate, getOrderedWeekdayShorts, getWeekStart, type WeekStart } from '../lib/date';
import { IS_GLOBAL, L } from '../lib/edition';
import { getHolidayInfo, getLunarInfo } from '../lib/holidays';
import type { Category, Plan, Task } from '../lib/types';

interface MonthBoardProps {
  todayStr: string;
  selectedDate: string;
  calYear: number;
  calMonth: number;
  monthTasksByDate: Record<string, Task[]>;
  activePlans: Plan[];
  catMap: Map<string, Category>;
  expanded?: boolean;
  expandedMode?: 'focus' | 'all';
  showLunar?: boolean;
  weekStart?: WeekStart;
  scrollNonce?: number;
  onSelectDate: (date: string) => void;
  onOpenTask?: (t: Partial<Task>) => void;
  onOpenPlan?: (p: Plan) => void;
  onVisibleRangeChange?: (startStr: string, endStr: string) => void;
  onVisibleMonthChange?: (year: number, month: number) => void;
}

const INITIAL_WEEKS_BEFORE = 10;
const INITIAL_WEEKS_AFTER = 18;
const EXPAND_WEEKS_STEP = 10;
const MAX_WEEKS_SPAN = 160; // Guard against unbounded DOM growth
const SHORT_SPAN_MAX_DAYS = 21; // Pure-month focus mode draws bars only for short multi-day events
const FUNDAMENTAL_NOISE_CODES = new Set(['FD', 'LIFE', 'TD']); // Hidden in pure-month focus mode

export default function MonthBoard({
  todayStr,
  selectedDate,
  calYear,
  calMonth,
  monthTasksByDate,
  activePlans,
  catMap,
  expanded = false,
  expandedMode = 'focus',
  showLunar = true,
  weekStart = IS_GLOBAL ? 'sunday' : 'monday',
  scrollNonce = 0,
  onSelectDate,
  onOpenTask,
  onOpenPlan,
  onVisibleRangeChange,
  onVisibleMonthChange,
}: MonthBoardProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const scrollAdjustRef = useRef<{ prevScrollHeight: number; prevScrollTop: number } | null>(null);
  const scrollThrottleRef = useRef<number | null>(null);
  const lastReportedMonthRef = useRef<string>(`${calYear}-${calMonth}`);
  const lastReportedRangeRef = useRef<string>('');
  const selfMonthUpdateRef = useRef<string | null>(null);
  const lastScrollNonceRef = useRef<number>(scrollNonce);
  const programmaticScrollUntilRef = useRef<number>(0);
  const hasInitialScrolledRef = useRef<boolean>(false);

  const initialAnchorMonday = useMemo(() => {
    const firstOfMonth = fmtLocalDate(new Date(calYear, calMonth, 1));
    return getWeekStart(firstOfMonth, weekStart);
    // Intentionally initialize once on mount; external jumps update via effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [rangeState, setRangeState] = useState<{ anchorMon: string; startWeek: number; endWeek: number }>({
    anchorMon: initialAnchorMonday,
    startWeek: -INITIAL_WEEKS_BEFORE,
    endWeek: INITIAL_WEEKS_AFTER,
  });

  const weeks = useMemo(() => {
    const count = rangeState.endWeek - rangeState.startWeek + 1;
    return Array.from({ length: count }, (_, wi) => {
      const weekOffset = rangeState.startWeek + wi;
      const monStr = addDays(rangeState.anchorMon, weekOffset * 7);
      const days = Array.from({ length: 7 }, (_, di) => {
        const dStr = addDays(monStr, di);
        const [y, m, d] = dStr.split('-').map(Number);
        return { dStr, year: y, month: m - 1, day: d, colIdx: di };
      });
      // Determine dominant month of the week (Thursday rule / first day with majority)
      const monthCounts = new Map<string, { year: number; month: number; count: number }>();
      for (const dy of days) {
        const k = `${dy.year}-${dy.month}`;
        const cur = monthCounts.get(k);
        if (cur) cur.count += 1;
        else monthCounts.set(k, { year: dy.year, month: dy.month, count: 1 });
      }
      let dominant = { year: days[3].year, month: days[3].month };
      let best = -1;
      for (const v of monthCounts.values()) {
        if (v.count > best) {
          best = v.count;
          dominant = { year: v.year, month: v.month };
        }
      }
      return { monStr, weekOffset, days, dominant };
    });
  }, [rangeState]);

  const { barSpanPlans, plansByDate } = useMemo(() => {
    const barSpans: Plan[] = [];
    const singleMap = new Map<string, { plan: Plan; kind: 'start' | 'target' }[]>();
    const pushMilestone = (dateStr: string, plan: Plan, kind: 'start' | 'target') => {
      const arr = singleMap.get(dateStr) || [];
      arr.push({ plan, kind });
      singleMap.set(dateStr, arr);
    };

    for (const p of activePlans) {
      if (p.start_date && p.target_date && p.start_date < p.target_date) {
        const spanDays = diffDays(p.start_date, p.target_date) + 1;
        if (expanded) {
          if (expandedMode === 'all' || spanDays <= SHORT_SPAN_MAX_DAYS) {
            barSpans.push(p);
          } else {
            // Long-term plan in pure-month focus mode: start/end milestone only (no multi-week banners)
            pushMilestone(p.start_date, p, 'start');
            pushMilestone(p.target_date, p, 'target');
          }
        }
      } else if (p.target_date) {
        pushMilestone(p.target_date, p, 'target');
      }
    }

    const sortSpans = (list: Plan[]) =>
      list.sort((a, b) => {
        if (a.start_date !== b.start_date) return a.start_date!.localeCompare(b.start_date!);
        const aDur = diffDays(a.start_date!, a.target_date!);
        const bDur = diffDays(b.start_date!, b.target_date!);
        if (aDur !== bDur) return bDur - aDur;
        return (a.priority ?? 2) - (b.priority ?? 2);
      });

    return {
      barSpanPlans: sortSpans(barSpans),
      plansByDate: singleMap,
    };
  }, [activePlans, expanded, expandedMode]);

  // Notify parent of visible date range so /api/days loads incrementally
  useEffect(() => {
    if (!weeks.length || !onVisibleRangeChange) return;
    const startStr = weeks[0].days[0].dStr;
    const endStr = weeks[weeks.length - 1].days[6].dStr;
    const key = `${startStr}:${endStr}`;
    if (lastReportedRangeRef.current === key) return;
    lastReportedRangeRef.current = key;
    onVisibleRangeChange(startStr, endStr);
  }, [weeks, onVisibleRangeChange]);

  const scrollToMonthAndDate = useCallback(
    (year: number, month: number, targetDate?: string, behavior: ScrollBehavior = 'auto') => {
      const container = scrollRef.current;
      if (!container) return false;
      const firstStr = fmtLocalDate(new Date(year, month, 1));
      const targetMon = getWeekStart(firstStr, weekStart);
      const monthFirstRow = weekRefs.current.get(targetMon);
      if (!monthFirstRow) return false;

      // Always align flush to a complete week row's top edge (zero half-cut ghost rows)
      let top = Math.max(0, monthFirstRow.offsetTop);
      if (targetDate) {
        const [ty, tm] = targetDate.split('-').map(Number);
        if (ty === year && tm - 1 === month) {
          const selectedRow = weekRefs.current.get(getWeekStart(targetDate, weekStart));
          if (selectedRow) {
            const viewBottom = top + container.clientHeight;
            const rowBottom = selectedRow.offsetTop + selectedRow.offsetHeight;
            if (rowBottom > viewBottom) {
              const minTop = rowBottom - container.clientHeight;
              let snappedTop = selectedRow.offsetTop;
              for (const w of weeks) {
                const el = weekRefs.current.get(w.monStr);
                if (!el) continue;
                if (el.offsetTop >= minTop && el.offsetTop <= selectedRow.offsetTop) {
                  snappedTop = el.offsetTop;
                  break;
                }
              }
              top = Math.max(0, snappedTop);
            }
          }
        }
      }

      programmaticScrollUntilRef.current = Date.now() + (behavior === 'smooth' ? 550 : 120);
      container.scrollTo({ top, behavior });
      return true;
    },
    [weeks]
  );

  // Initial scroll to active month (and ensure selected date is visible) on mount
  useLayoutEffect(() => {
    if (hasInitialScrolledRef.current) return;
    if (scrollToMonthAndDate(calYear, calMonth, selectedDate, 'auto')) {
      hasInitialScrolledRef.current = true;
    }
  }, [calYear, calMonth, selectedDate, scrollToMonthAndDate, weeks]);

  // Preserve visual scroll position when prepending older weeks above viewport
  useLayoutEffect(() => {
    const adj = scrollAdjustRef.current;
    const container = scrollRef.current;
    if (!adj || !container) return;
    const delta = container.scrollHeight - adj.prevScrollHeight;
    if (delta !== 0) {
      container.scrollTop = adj.prevScrollTop + delta;
    }
    scrollAdjustRef.current = null;
  }, [rangeState.startWeek, rangeState.anchorMon]);

  // When user jumps externally (e.g. Today / Prev Month / Next Month), scroll to target month & date
  useEffect(() => {
    const monthKey = `${calYear}-${calMonth}`;
    const nonceChanged = scrollNonce !== lastScrollNonceRef.current;
    lastScrollNonceRef.current = scrollNonce;

    if (!nonceChanged && selfMonthUpdateRef.current === monthKey) {
      selfMonthUpdateRef.current = null;
      lastReportedMonthRef.current = monthKey;
      return;
    }
    selfMonthUpdateRef.current = null;
    lastReportedMonthRef.current = monthKey;
    if (!hasInitialScrolledRef.current) return;

    const firstStr = fmtLocalDate(new Date(calYear, calMonth, 1));
    const targetMon = getWeekStart(firstStr, weekStart);
    if (weekRefs.current.has(targetMon)) {
      scrollToMonthAndDate(calYear, calMonth, selectedDate, 'smooth');
    } else {
      // Re-center range on target month if far outside current window
      hasInitialScrolledRef.current = false;
      setRangeState({
        anchorMon: targetMon,
        startWeek: -INITIAL_WEEKS_BEFORE,
        endWeek: INITIAL_WEEKS_AFTER,
      });
    }
  }, [calYear, calMonth, scrollNonce, selectedDate, scrollToMonthAndDate]);

  const handleScroll = useCallback(() => {
    if (scrollThrottleRef.current !== null) return;
    scrollThrottleRef.current = window.requestAnimationFrame(() => {
      scrollThrottleRef.current = null;
      const container = scrollRef.current;
      if (!container) return;

      const { scrollTop, scrollHeight, clientHeight } = container;
      const totalWeeks = rangeState.endWeek - rangeState.startWeek + 1;

      // Lazy prepend older weeks when scrolling near top
      if (scrollTop < 220 && !scrollAdjustRef.current && totalWeeks < MAX_WEEKS_SPAN) {
        scrollAdjustRef.current = { prevScrollHeight: scrollHeight, prevScrollTop: scrollTop };
        setRangeState((prev) => ({ ...prev, startWeek: prev.startWeek - EXPAND_WEEKS_STEP }));
      } else if (
        scrollHeight - scrollTop - clientHeight < 260 &&
        totalWeeks < MAX_WEEKS_SPAN
      ) {
        setRangeState((prev) => ({ ...prev, endWeek: prev.endWeek + EXPAND_WEEKS_STEP }));
      }

      // Update header visible month based on row near upper third of viewport
      if (onVisibleMonthChange && weeks.length > 0 && Date.now() >= programmaticScrollUntilRef.current) {
        const probeY = scrollTop + Math.min(120, clientHeight * 0.28);
        let chosen = weeks[0];
        for (const w of weeks) {
          const el = weekRefs.current.get(w.monStr);
          if (!el) continue;
          if (el.offsetTop <= probeY) {
            chosen = w;
          } else {
            break;
          }
        }
        const nextKey = `${chosen.dominant.year}-${chosen.dominant.month}`;
        if (nextKey !== lastReportedMonthRef.current) {
          lastReportedMonthRef.current = nextKey;
          selfMonthUpdateRef.current = nextKey;
          onVisibleMonthChange(chosen.dominant.year, chosen.dominant.month);
        }
      }
    });
  }, [onVisibleMonthChange, rangeState.endWeek, rangeState.startWeek, weeks]);

  useEffect(() => {
    return () => {
      if (scrollThrottleRef.current !== null) {
        window.cancelAnimationFrame(scrollThrottleRef.current);
      }
    };
  }, []);

  const maxExpandedPills = 4;
  const rowMinH = expanded ? 'minmax(5rem, 1fr)' : 'minmax(3.7rem, 1fr)';

  return (
    <section id="calendarMainPane" className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden bg-[var(--bg)]">
      {/* Weekdays Header with Weekend Tint */}
      <div className="grid grid-cols-7 text-center cc-t-ui bg-[var(--sidebar)] border-b border-[var(--border)] shrink-0 z-10">
        {getOrderedWeekdayShorts(weekStart).map((w, idx) => {
          const isWeekend = weekStart === 'sunday' ? idx === 0 || idx === 6 : idx >= 5;
          return (
            <span
              key={w}
              className={`py-1 ${
                isWeekend
                  ? 'bg-[var(--cal-weekend-header-bg)] text-[var(--cal-weekend-fg)] font-bold'
                  : 'bg-[var(--sidebar)] text-[var(--fg-muted)] font-medium'
              }`}
            >
              {w}
            </span>
          );
        })}
      </div>

      {/* Continuous Vertical Multi-Month Week Stream */}
      <div
        id="monthBoardGrid"
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[var(--border-subtle)]"
        style={{ overscrollBehaviorY: 'contain' }}
      >
        <div className="flex flex-col gap-px">
          {weeks.map((week) => {
            const weekStart = week.days[0].dStr;
            const weekEnd = week.days[6].dStr;
            const laneEndCols: number[] = [];
            const spanSegments: {
              plan: Plan;
              segStartCol: number;
              segEndCol: number;
              continuesLeft: boolean;
              continuesRight: boolean;
              lane: number;
              totalDays: number;
            }[] = [];

            for (const p of barSpanPlans) {
              if (!p.start_date || !p.target_date) continue;
              if (p.start_date > weekEnd || p.target_date < weekStart) continue;
              const continuesLeft = p.start_date < weekStart;
              const continuesRight = p.target_date > weekEnd;
              const segStartCol = continuesLeft ? 0 : Math.max(0, Math.min(6, diffDays(weekStart, p.start_date)));
              const segEndCol = continuesRight ? 6 : Math.max(segStartCol, Math.min(6, diffDays(weekStart, p.target_date)));
              let lane = laneEndCols.findIndex((endCol) => endCol < segStartCol);
              if (lane === -1) {
                lane = laneEndCols.length;
                laneEndCols.push(segEndCol);
              } else {
                laneEndCols[lane] = segEndCol;
              }
              spanSegments.push({
                plan: p,
                segStartCol,
                segEndCol,
                continuesLeft,
                continuesRight,
                lane,
                totalDays: diffDays(p.start_date, p.target_date) + 1,
              });
            }

            const maxVisibleLanes = expandedMode === 'all' ? 3 : 2;
            const visibleSegments = spanSegments.filter((s) => s.lane < maxVisibleLanes);
            const visibleLaneCount = visibleSegments.length > 0 ? Math.max(...visibleSegments.map((s) => s.lane)) + 1 : 0;
            const hiddenSpanCount = spanSegments.length - visibleSegments.length;

            return (
            <div
              key={week.monStr}
              ref={(el) => {
                if (el) weekRefs.current.set(week.monStr, el);
                else weekRefs.current.delete(week.monStr);
              }}
              className="relative grid grid-cols-7 gap-px bg-[var(--border-subtle)]"
              style={{ minHeight: expanded ? '5.2rem' : '3.9rem' }}
            >
              {visibleSegments.length > 0 && (
                <div
                  className="absolute left-0 right-0 top-[1.52rem] z-[4] pointer-events-none grid grid-cols-7 gap-x-px gap-y-[2px] px-[2px]"
                  style={{ gridAutoRows: '16px' }}
                >
                  {visibleSegments.map((seg) => {
                    const cat = seg.plan.category_code ? catMap.get(seg.plan.category_code) : undefined;
                    const accent = cat?.accent || 'var(--primary)';
                    const spanCols = seg.segEndCol - seg.segStartCol + 1;
                    return (
                      <button
                        key={`${week.monStr}-plan-${seg.plan.id}`}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenPlan?.(seg.plan);
                        }}
                        title={L(
                          `跨日事件/项目：${seg.plan.title}（${seg.plan.start_date} ~ ${seg.plan.target_date} · 共 ${seg.totalDays} 天${cat ? ` · ${cat.name}` : ''}）`,
                          `Multi-day plan: ${seg.plan.title} (${seg.plan.start_date} ~ ${seg.plan.target_date} · ${seg.totalDays}d${cat ? ` · ${cat.name}` : ''})`
                        )}
                        style={{
                          gridColumn: `${seg.segStartCol + 1} / ${seg.segEndCol + 2}`,
                          gridRow: seg.lane + 1,
                          backgroundColor: `color-mix(in oklab, ${accent} 24%, var(--card))`,
                          borderColor: `color-mix(in oklab, ${accent} 58%, transparent)`,
                          borderLeftColor: !seg.continuesLeft ? accent : undefined,
                          color: 'var(--fg)',
                        }}
                        className={`pointer-events-auto h-[16px] flex items-center gap-1 px-1.5 text-[0.58rem] font-semibold leading-none truncate border cursor-pointer hover:brightness-110 transition text-left ${
                          !seg.continuesLeft ? 'rounded-l-[4px] border-l-[3px]' : 'border-l-0'
                        } ${!seg.continuesRight ? 'rounded-r-[4px]' : 'border-r-0'}`}
                      >
                        <span className="truncate">
                          {seg.continuesLeft ? `▸ ${seg.plan.title}` : seg.plan.title}
                        </span>
                        {!seg.continuesLeft && spanCols >= 2 && (
                          <span className="shrink-0 opacity-75 tabular-nums text-[0.52rem]">
                            {L(`${seg.totalDays}天`, `${seg.totalDays}d`)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {hiddenSpanCount > 0 && (
                    <span className="absolute right-0.5 top-full mt-[1px] text-[0.48rem] leading-none px-1 py-[1px] rounded bg-[var(--card)]/95 border border-[var(--border)] text-[var(--fg-muted)] tabular-nums">
                      +{hiddenSpanCount}
                    </span>
                  )}
                </div>
              )}
              {week.days.map(({ dStr, year, month, day, colIdx }) => {
                const isToday = dStr === todayStr;
                const isSelected = dStr === selectedDate;
                const isActiveMonth = year === calYear && month === calMonth;
                const isFirstOfMonth = day === 1;
                const isFirstWeekOfMonth = day <= 7;
                const isWeekend = colIdx >= 5;
                const holiday = getHolidayInfo(dStr);
                const lunar = showLunar ? getLunarInfo(dStr) : null;
                const dayPlans = plansByDate.get(dStr) || [];
                const dayTasks = monthTasksByDate[dStr] || [];
                const confirmedMin = dayTasks
                  .filter((t) => t.confirm_state !== 'draft' && (t.duration_min || 0) > 0)
                  .reduce((acc, t) => acc + (t.duration_min || 0), 0);

                const sortedTasks = [...dayTasks].sort((a, b) => {
                  const aDdl = a.category_code === 'DDL' ? 0 : 1;
                  const bDdl = b.category_code === 'DDL' ? 0 : 1;
                  if (aDdl !== bDdl) return aDdl - bDdl;
                  const aDraft = a.confirm_state === 'draft' ? 1 : 0;
                  const bDraft = b.confirm_state === 'draft' ? 1 : 0;
                  if (aDraft !== bDraft) return aDraft - bDraft;
                  return (a.start_min ?? 9999) - (b.start_min ?? 9999);
                });

                const coreTasks = expanded && expandedMode === 'focus'
                  ? sortedTasks.filter((t) => !FUNDAMENTAL_NOISE_CODES.has((t.category_code || '').toUpperCase()))
                  : sortedTasks;

                const pills: {
                  key: string;
                  text: string;
                  tooltip: string;
                  type: 'plan' | 'ddl' | 'draft' | 'task';
                  done?: boolean;
                  accent?: string;
                  task?: Task;
                  plan?: Plan;
                }[] = [];
                for (const mp of dayPlans) {
                  const isStart = mp.kind === 'start';
                  pills.push({
                    key: `p-${mp.plan.id}-${mp.kind}`,
                    text: `${isStart ? '▶' : '🎯'} ${mp.plan.title}`,
                    tooltip: L(`${isStart ? '▶ 长期开始' : '🎯 计划截止'}：${mp.plan.title}`, `${isStart ? '▶ Goal start' : '🎯 Due'}: ${mp.plan.title}`),
                    type: 'plan',
                    plan: mp.plan,
                  });
                }
                for (const t of coreTasks) {
                  const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                  const timePrefix = t.start_time && t.start_min !== null
                    ? `${t.start_time.slice(0, 5)}${t.end_time ? `-${t.end_time.slice(0, 5)}` : ''} `
                    : '';
                  pills.push({
                    key: `t-${t.id}`,
                    text: t.title,
                    tooltip: `${timePrefix}${t.title}${cat?.name ? ` · ${cat.name}` : ''}`,
                    type: t.category_code === 'DDL' ? 'ddl' : t.confirm_state === 'draft' ? 'draft' : 'task',
                    done: t.status === 'done',
                    accent: cat?.accent,
                    task: t,
                  });
                }

                const focusVisiblePills = expanded && expandedMode === 'focus'
                  ? pills.slice(0, pills.length <= 3 ? 3 : 2)
                  : [];
                const focusOverflowKeys = new Set(focusVisiblePills.map((p) => p.key));
                const showGroupedDots = !expanded || (expandedMode === 'focus' && pills.length > focusVisiblePills.length);

                const groupedDots = (() => {
                  if (!showGroupedDots) return [];
                  const map = new Map<string, {
                    key: string;
                    label: string;
                    type: 'plan' | 'ddl' | 'draft' | 'task';
                    accent?: string;
                    sortOrder: number;
                    count: number;
                    doneCount: number;
                    tooltips: string[];
                  }>();
                  const pushGroup = (
                    key: string,
                    label: string,
                    type: 'plan' | 'ddl' | 'draft' | 'task',
                    sortOrder: number,
                    tooltip: string,
                    done: boolean,
                    accent?: string
                  ) => {
                    const curGrp = map.get(key);
                    if (curGrp) {
                      curGrp.count += 1;
                      if (done) curGrp.doneCount += 1;
                      curGrp.tooltips.push(tooltip);
                    } else {
                      map.set(key, {
                        key,
                        label,
                        type,
                        accent,
                        sortOrder,
                        count: 1,
                        doneCount: done ? 1 : 0,
                        tooltips: [tooltip],
                      });
                    }
                  };
                  if (!expanded) {
                    for (const mp of dayPlans) {
                      pushGroup('PLAN', L('计划节点', 'Plans'), 'plan', -3, L(`🎯 计划截止：${mp.plan.title}`, `🎯 Due: ${mp.plan.title}`), false);
                    }
                  }
                  for (const t of coreTasks) {
                    if (expanded && focusOverflowKeys.has(`t-${t.id}`)) continue;
                    const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                    const timePrefix = t.start_time && t.start_min !== null
                      ? `${t.start_time.slice(0, 5)}${t.end_time ? `-${t.end_time.slice(0, 5)}` : ''} `
                      : '';
                    const tip = `${timePrefix}${t.title}${cat?.name ? ` · ${cat.name}` : ''}`;
                    const done = t.status === 'done';
                    if (t.category_code === 'DDL') {
                      pushGroup('DDL', 'DDL', 'ddl', -2, tip, done, cat?.accent);
                    } else if (t.confirm_state === 'draft') {
                      pushGroup('DRAFT', L('草案', 'Draft'), 'draft', -1, tip, done);
                    } else {
                      const code = t.category_code || 'OTHER';
                      pushGroup(`CAT:${code}`, cat?.name || L('未分类', 'Uncategorized'), 'task', cat?.sort_order ?? 99, tip, done, cat?.accent);
                    }
                  }
                  return [...map.values()].sort((a, b) => a.sortOrder - b.sortOrder);
                })();

                const tooltipParts = [dStr];
                if (lunar) tooltipParts.push(lunar.fullLabel);
                if (holiday) tooltipParts.push(holiday.name);
                if (confirmedMin > 0) tooltipParts.push(L(`已确认 ${(confirmedMin / 60).toFixed(1)}h`, `Confirmed ${(confirmedMin / 60).toFixed(1)}h`));
                if (dayTasks.length > 0) tooltipParts.push(L(`${dayTasks.length} 项`, `${dayTasks.length} items`));
                const cellTooltip = tooltipParts.join(' · ');

                const cellBg = isSelected
                  ? 'bg-[var(--cal-selected-bg)]'
                  : isToday
                    ? 'bg-[var(--cal-today-bg)]'
                    : isWeekend
                      ? isActiveMonth
                        ? 'bg-[var(--cal-weekend-active-bg)] hover:brightness-105'
                        : 'bg-[var(--cal-weekend-other-bg)] hover:brightness-105'
                      : isActiveMonth
                        ? 'bg-[var(--cal-active-bg)] hover:bg-[var(--card-elev)]'
                        : 'bg-[var(--cal-other-bg)] hover:bg-[var(--card)]';

                const insetShadows: string[] = [];
                if (isFirstWeekOfMonth) {
                  insetShadows.push('inset 0 2px 0 0 var(--cal-month-divider)');
                }
                if (isFirstOfMonth && colIdx > 0) {
                  insetShadows.push('inset 2px 0 0 0 var(--cal-month-divider)');
                }
                const cellBoxShadow = insetShadows.length > 0 ? insetShadows.join(', ') : undefined;

                const renderPill = (p: (typeof pills)[number]) => {
                  const baseCls =
                    p.type === 'plan'
                      ? 'bg-[var(--primary-soft)] text-[var(--primary)] border-l-[2.5px] border-l-[var(--primary)] font-semibold'
                      : p.type === 'ddl'
                        ? 'bg-[var(--danger-soft)] text-[var(--danger)] border-l-[2.5px] border-l-[var(--danger)] font-semibold'
                        : p.type === 'draft'
                          ? 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border border-dashed border-[var(--amber)]'
                          : 'bg-[var(--card-elev)] text-[var(--fg)] border-l-[2.5px]';
                  return (
                    <div
                      key={p.key}
                      title={p.tooltip}
                      onClick={(ev) => {
                        if (expanded && p.plan && onOpenPlan) {
                          ev.stopPropagation();
                          onOpenPlan(p.plan);
                        } else if (expanded && p.task && onOpenTask) {
                          ev.stopPropagation();
                          onOpenTask(p.task);
                        }
                      }}
                      style={p.type === 'task' && p.accent ? { borderLeftColor: p.accent } : undefined}
                      className={`text-[0.62rem] leading-[1.3] px-1 py-[0.08rem] rounded-[4px] truncate ${baseCls} ${
                        p.done ? 'opacity-60 line-through' : ''
                      } ${expanded && (p.task || p.plan) ? 'hover:brightness-105' : ''}`}
                    >
                      {p.text}
                    </div>
                  );
                };

                return (
                  <div
                    key={dStr}
                    role="button"
                    tabIndex={0}
                    title={cellTooltip}
                    onClick={() => onSelectDate(dStr)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectDate(dStr);
                      }
                    }}
                    style={{ minHeight: rowMinH, boxShadow: cellBoxShadow }}
                    className={`relative flex flex-col gap-[0.14rem] p-[0.22rem] text-left min-w-0 overflow-hidden border-0 cursor-pointer transition ${cellBg}`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-[6]"
                        style={{ boxShadow: 'inset 0 0 0 2px var(--primary)' }}
                      />
                    )}
                    {/* Day number + Month tag on 1st + Holiday micro-label */}
                    <div className="flex items-center justify-between gap-0.5 w-full min-w-0 h-[1.25rem] shrink-0">
                      <span
                        className={`cc-t-ui font-semibold tabular-nums leading-[1.3] px-1 rounded-full shrink-0 whitespace-nowrap ${
                          isToday
                            ? 'bg-[var(--primary)] text-[var(--primary-fg)] font-bold'
                            : isFirstOfMonth
                              ? isActiveMonth
                                ? 'bg-[var(--primary-soft)] text-[var(--primary)] ring-1 ring-[var(--primary)]/40 font-bold'
                                : 'bg-[var(--card-elev)] text-[var(--cal-other-fg)] font-bold'
                              : !isActiveMonth
                                ? 'text-[var(--cal-other-fg)]'
                                : isWeekend
                                  ? 'text-[var(--cal-weekend-fg)] font-semibold'
                                  : 'text-[var(--fg)]'
                        }`}
                      >
                        {isFirstOfMonth ? (
                          <>
                            {IS_GLOBAL ? `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][month]} ` : `${month + 1}月`}<span className="hidden @[420px]:inline">{day}</span>
                          </>
                        ) : day}
                      </span>
                      {(holiday || lunar) && (
                        <div className="flex items-center gap-[2px] min-w-0 overflow-hidden">
                          {holiday?.shortName ? (
                            <span
                              className={`text-[0.52rem] leading-none font-medium truncate px-1 py-[1px] rounded-[3px] ${
                                isFirstOfMonth && holiday?.badge ? 'hidden @[420px]:inline' : ''
                              } ${
                                holiday.isStatutory
                                  ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                                  : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                              }`}
                            >
                              {holiday.shortName}
                            </span>
                          ) : lunar ? (
                            <span
                              className={`text-[0.52rem] leading-none truncate ${
                                lunar.day === 1
                                  ? 'text-[var(--primary)]/85 font-medium'
                                  : 'text-[var(--fg-muted)]/85'
                              } ${holiday?.badge ? 'hidden @[380px]:inline' : ''}`}
                            >
                              {lunar.shortLabel}
                            </span>
                          ) : null}
                          {holiday?.badge && (
                            <span
                              className={`text-[0.5rem] leading-none px-[2.5px] py-[1px] rounded font-bold shrink-0 ${
                                holiday.shortName && !isFirstOfMonth ? 'hidden @[420px]:inline-flex' : 'inline-flex'
                              } ${
                                holiday.badge === '休'
                                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                  : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
                              }`}
                            >
                              {holiday.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {visibleLaneCount > 0 && (
                      <div aria-hidden="true" className="shrink-0" style={{ height: `${visibleLaneCount * 18 + 2}px` }} />
                    )}

                    {/* Body: Pure-month all / Pure-month core / Basic uniform dots */}
                    {expanded && expandedMode === 'all' ? (
                      pills.length > 0 ? (
                        <div className={`flex flex-col gap-[2px] min-w-0 w-full flex-1 pt-0.5 overflow-hidden ${!isActiveMonth && !isSelected ? 'opacity-55' : ''}`}>
                          {pills.slice(0, maxExpandedPills).map(renderPill)}
                          {pills.length > maxExpandedPills && (
                            <span className="text-[0.56rem] leading-none text-[var(--fg-muted)] px-1 pt-0.5 tabular-nums">
                              +{pills.length - maxExpandedPills} {L('项', 'more')}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1" />
                      )
                    ) : expanded && expandedMode === 'focus' ? (
                      focusVisiblePills.length > 0 || groupedDots.length > 0 ? (
                        <div className={`flex flex-col gap-[3px] min-w-0 w-full flex-1 pt-0.5 overflow-hidden ${!isActiveMonth && !isSelected ? 'opacity-55' : ''}`}>
                          {focusVisiblePills.map(renderPill)}
                          {groupedDots.length > 0 && (
                            <div className="flex flex-wrap content-start items-center gap-x-[0.38rem] gap-y-[0.22rem] pt-0.5 px-0.5 min-w-0 w-full">
                              {groupedDots.map((g) => {
                                const dotCls =
                                  g.type === 'plan'
                                    ? 'bg-[var(--primary)] ring-1 ring-[var(--primary)]/50'
                                    : g.type === 'ddl'
                                      ? 'bg-[var(--danger)] ring-1 ring-[var(--danger)]/60'
                                      : g.type === 'draft'
                                        ? 'bg-[var(--amber)] ring-1 ring-[var(--amber-fg)]/70'
                                        : '';
                                const allDone = g.type === 'task' && g.doneCount === g.count;
                                return (
                                  <span
                                    key={g.key}
                                    title={`${g.label} (${g.count})\n${g.tooltips.join('\n')}`}
                                    className={`inline-flex items-center gap-[0.14rem] shrink-0 ${allDone ? 'opacity-50' : ''}`}
                                  >
                                    <span
                                      style={g.type === 'task' ? { backgroundColor: g.accent || 'var(--fg-muted)' } : undefined}
                                      className={`inline-block w-[0.44rem] h-[0.44rem] rounded-full shrink-0 ${dotCls}`}
                                    />
                                    {g.count > 1 && (
                                      <span className="text-[0.58rem] leading-none text-[var(--fg-muted)] font-medium tabular-nums">
                                        {g.count}
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1" />
                      )
                    ) : groupedDots.length > 0 ? (
                          <div className={`flex flex-wrap content-start items-center gap-x-[0.38rem] gap-y-[0.22rem] pt-1 px-0.5 min-w-0 w-full flex-1 ${!isActiveMonth && !isSelected ? 'opacity-55' : ''}`}>
                            {groupedDots.map((g) => {
                              const dotCls =
                                g.type === 'plan'
                                  ? 'bg-[var(--primary)] ring-1 ring-[var(--primary)]/50'
                                  : g.type === 'ddl'
                                    ? 'bg-[var(--danger)] ring-1 ring-[var(--danger)]/60'
                                    : g.type === 'draft'
                                      ? 'bg-[var(--amber)] ring-1 ring-[var(--amber-fg)]/70'
                                      : '';
                              const allDone = g.type === 'task' && g.doneCount === g.count;
                              return (
                                <span
                                  key={g.key}
                                  title={`${g.label} (${g.count})\n${g.tooltips.join('\n')}`}
                                  className={`inline-flex items-center gap-[0.14rem] shrink-0 ${allDone ? 'opacity-50' : ''}`}
                                >
                                  <span
                                    style={g.type === 'task' ? { backgroundColor: g.accent || 'var(--fg-muted)' } : undefined}
                                    className={`inline-block w-[0.42rem] h-[0.42rem] rounded-full shrink-0 ${dotCls}`}
                                  />
                                  {g.count > 1 && (
                                    <span className="text-[0.58rem] leading-none text-[var(--fg-muted)] font-medium tabular-nums">
                                      {g.count}
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                    ) : (
                          <div className="flex-1" />
                    )}
                  </div>
                );
              })}
            </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
