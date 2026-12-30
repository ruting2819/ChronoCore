import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { IS_GLOBAL, L } from '../lib/edition';
import { addDays } from '../lib/date';
import type { AnalyticsResponse } from '../lib/types';

interface AnalyticsViewProps {
  data: AnalyticsResponse | null;
  earliestDataDate: string | null;
  latestDataDate: string;
  todayStr: string;
  onLoad: (start: string, end: string) => void;
  onRenameCategory: (code: string, name: string) => void;
  onJumpDate: (date: string) => void;
}

interface DayDatum {
  date: string;
  task_count: number;
  done_count?: number;
  total_minutes: number;
}

interface DayCell {
  date: string;
  month: number;
  day: number;
  dow: number; // 0 = Mon .. 6 = Sun
  col: number; // week index within year
  minutes: number;
  tasks: number;
}

const WEEKDAY_LABELS = IS_GLOBAL ? ['M', '', 'W', '', 'F', '', 'S'] : ['一', '', '三', '', '五', '', '日'];

function heatFill(minutes: number): string {
  const hrs = minutes / 60;
  if (hrs >= 8) return 'var(--success)';
  if (hrs >= 5) return 'color-mix(in oklab, var(--success) 74%, var(--card))';
  if (hrs >= 2) return 'color-mix(in oklab, var(--success) 48%, var(--card))';
  if (hrs > 0) return 'color-mix(in oklab, var(--success) 24%, var(--card))';
  return 'var(--card-elev)';
}

function buildYearCells(year: number, dayMap: Map<string, DayDatum>): {
  cells: DayCell[];
  totalWeeks: number;
  activeDays: number;
  totalHours: number;
} {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const jan1Dow = (jan1.getDay() + 6) % 7; // Mon=0..Sun=6
  const cells: DayCell[] = [];
  let activeDays = 0;
  let totalMinutes = 0;
  let idx = 0;

  for (let d = new Date(jan1.getTime()); d <= dec31; d.setDate(d.getDate() + 1)) {
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const dateStr = `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dow = (d.getDay() + 6) % 7;
    const col = Math.floor((idx + jan1Dow) / 7);
    const hit = dayMap.get(dateStr);
    const minutes = hit?.total_minutes || 0;
    const tasks = hit?.task_count || 0;
    if (hit && (tasks > 0 || minutes > 0)) activeDays++;
    totalMinutes += minutes;
    cells.push({ date: dateStr, month: m, day, dow, col, minutes, tasks });
    idx++;
  }

  const totalWeeks = cells.length > 0 ? cells[cells.length - 1].col + 1 : 53;
  return { cells, totalWeeks, activeDays, totalHours: totalMinutes / 60 };
}

function YearFlowHeatmap({
  year,
  dayMap,
  onJumpDate,
}: {
  year: number;
  dayMap: Map<string, DayDatum>;
  onJumpDate: (date: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(800);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    setContainerW(el.clientWidth || 800);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) setContainerW(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { cells, totalWeeks, activeDays, totalHours } = useMemo(
    () => buildYearCells(year, dayMap),
    [year, dayMap]
  );

  // Use 1 full horizontal band whenever >= 560px; split cleanly into 2 full-width horizontal bands on narrow phones
  const bands = useMemo(() => {
    if (containerW >= 560) {
      return [{ startCol: 0, endCol: totalWeeks - 1 }];
    }
    const midCol = Math.ceil(totalWeeks / 2);
    return [
      { startCol: 0, endCol: midCol - 1 },
      { startCol: midCol, endCol: totalWeeks - 1 },
    ];
  }, [containerW, totalWeeks]);

  const cellStep = 14;
  const cellSize = 11.6;
  const pad = (cellStep - cellSize) / 2;
  const labelLeft = 18;
  const labelTop = 16;
  const padRight = 3;
  const padBottom = 3;

  return (
    <div
      ref={wrapRef}
      className="relative overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"
    >
      {/* Large subtle year watermark */}
      <span
        aria-hidden="true"
        className="absolute right-3 bottom-0.5 text-[2.8rem] font-black leading-none tracking-tight text-[var(--fg)] opacity-[0.06] pointer-events-none select-none tabular-nums"
      >
        {year}
      </span>

      <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap mb-1.5">
        <span className="text-[0.76rem] font-bold text-[var(--fg)] tabular-nums">{IS_GLOBAL ? year : `${year} 年`}</span>
        <span className="cc-t-meta tabular-nums">
          {L(`${cells.length} 天（有记录 ${activeDays} 天） · ${totalHours.toFixed(1)}h`, `${cells.length}d (${activeDays} active) · ${totalHours.toFixed(1)}h`)}
        </span>
      </div>

      <div className="relative z-10 flex flex-col gap-2">
        {bands.map((band, bIdx) => {
          const bandCols = band.endCol - band.startCol + 1;
          const vbW = labelLeft + bandCols * cellStep + padRight;
          const vbH = labelTop + 7 * cellStep + padBottom;
          const bandCells = cells.filter((c) => c.col >= band.startCol && c.col <= band.endCol);
          const posMap = new Map<string, DayCell>();
          for (const c of bandCells) {
            posMap.set(`${c.col}:${c.dow}`, c);
          }

          // Month labels: anchor at the first column where each month appears in this band (avoid overlap)
          const monthLabels: { month: number; col: number }[] = [];
          const seenMonths = new Set<number>();
          for (const c of bandCells) {
            if (!seenMonths.has(c.month)) {
              seenMonths.add(c.month);
              const last = monthLabels[monthLabels.length - 1];
              if (!last || c.col - last.col >= 2) {
                monthLabels.push({ month: c.month, col: c.col });
              }
            }
          }

          // Irregular month boundary edges
          const edges: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
          for (const c of bandCells) {
            const x0 = labelLeft + (c.col - band.startCol) * cellStep;
            const y0 = labelTop + c.dow * cellStep;
            const x1 = x0 + cellStep;
            const y1 = y0 + cellStep;

            const top = posMap.get(`${c.col}:${c.dow - 1}`);
            const bottom = posMap.get(`${c.col}:${c.dow + 1}`);
            const left = posMap.get(`${c.col - 1}:${c.dow}`);
            const right = posMap.get(`${c.col + 1}:${c.dow}`);

            if (!top || top.month !== c.month) {
              edges.push({ key: `t-${c.date}`, x1: x0, y1: y0, x2: x1, y2: y0 });
            }
            if (!bottom || bottom.month !== c.month) {
              edges.push({ key: `b-${c.date}`, x1: x0, y1: y1, x2: x1, y2: y1 });
            }
            if (!left || left.month !== c.month) {
              edges.push({ key: `l-${c.date}`, x1: x0, y1: y0, x2: x0, y2: y1 });
            }
            if (!right || right.month !== c.month) {
              edges.push({ key: `r-${c.date}`, x1: x1, y1: y0, x2: x1, y2: y1 });
            }
          }

          return (
            <svg
              key={bIdx}
              viewBox={`0 0 ${vbW} ${vbH}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={L(`${year} 年流式热力图${bands.length > 1 ? ` 第${bIdx + 1}段` : ''}`, `${year} heatmap${bands.length > 1 ? ` part ${bIdx + 1}` : ''}`)}
            >
              {/* Weekday labels */}
              {WEEKDAY_LABELS.map((lbl, row) =>
                lbl ? (
                  <text
                    key={row}
                    x={labelLeft - 4}
                    y={labelTop + row * cellStep + cellStep / 2 + 3}
                    textAnchor="end"
                    fontSize="8.5"
                    fill="var(--fg-muted)"
                  >
                    {lbl}
                  </text>
                ) : null
              )}

              {/* Month labels positioned above their starting week column */}
              {monthLabels.map((ml) => (
                <text
                  key={ml.month}
                  x={labelLeft + (ml.col - band.startCol) * cellStep + 1}
                  y={10.5}
                  fontSize="9"
                  fontWeight={600}
                  fill="var(--fg-muted)"
                >
                  {IS_GLOBAL ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][ml.month - 1] : `${ml.month}月`}
                </text>
              ))}

              {/* Continuous Mon–Sun flow cells */}
              {bandCells.map((c) => {
                const hrs = c.minutes / 60;
                const x = labelLeft + (c.col - band.startCol) * cellStep + pad;
                const y = labelTop + c.dow * cellStep + pad;
                return (
                  <rect
                    key={c.date}
                    x={x}
                    y={y}
                    width={cellSize}
                    height={cellSize}
                    rx={2.2}
                    ry={2.2}
                    fill={heatFill(c.minutes)}
                    stroke="var(--border-subtle)"
                    strokeWidth={0.5}
                    className="cursor-pointer hover:opacity-80 transition-opacity"
                    onClick={() => onJumpDate(c.date)}
                  >
                    <title>
                      {c.date} · {c.tasks > 0 || hrs > 0 ? L(`${hrs.toFixed(1)}h (${c.tasks}项)`, `${hrs.toFixed(1)}h (${c.tasks})`) : L('无记录', 'No entries')}
                    </title>
                  </rect>
                );
              })}

              {/* Irregular stepped month outline boundaries */}
              <g pointerEvents="none" stroke="var(--fg-muted)" strokeOpacity={0.58} strokeWidth={1.15} strokeLinecap="square">
                {edges.map((e) => (
                  <line key={e.key} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />
                ))}
              </g>
            </svg>
          );
        })}
      </div>
    </div>
  );
}

export default function AnalyticsView({
  data,
  earliestDataDate,
  latestDataDate,
  todayStr,
  onLoad,
  onRenameCategory,
  onJumpDate,
}: AnalyticsViewProps) {
  const defaultRange = useMemo(() => {
    const endYear = Math.max(
      Number((latestDataDate || todayStr).slice(0, 4)) || new Date().getFullYear(),
      Number(todayStr.slice(0, 4)) || new Date().getFullYear()
    );
    const startYear = earliestDataDate
      ? (Number(earliestDataDate.slice(0, 4)) || endYear)
      : endYear;
    return {
      start: `${Math.min(startYear, endYear)}-01-01`,
      end: `${endYear}-12-31`,
      startYear: Math.min(startYear, endYear),
      endYear,
      hasData: Boolean(earliestDataDate),
    };
  }, [earliestDataDate, latestDataDate, todayStr]);

  const [preset, setPreset] = useState('all');
  const [start, setStart] = useState(defaultRange.start);
  const [end, setEnd] = useState(defaultRange.end);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!data) return;
    setStart(data.start);
    setEnd(data.end);
    const withProj = data.byCategory.filter((c) => c.projects && c.projects.length > 0).map((c) => c.code);
    if (withProj.length > 0 && withProj.length <= 3) {
      setExpandedCats(new Set(withProj));
    }
  }, [data?.start, data?.end, data?.byCategory.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCatExpand = (code: string) => {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const availableYears = useMemo(() => {
    if (!defaultRange.hasData) return [];
    const arr: number[] = [];
    for (let y = defaultRange.endYear; y >= defaultRange.startYear; y--) {
      arr.push(y);
    }
    return arr;
  }, [defaultRange]);

  const applyPreset = (p: string) => {
    setPreset(p);
    let s = defaultRange.start;
    let e = defaultRange.end;
    if (/^\d{4}$/.test(p)) {
      s = `${p}-01-01`;
      e = `${p}-12-31`;
    } else if (p === '30d') {
      const ref = latestDataDate || todayStr;
      s = addDays(ref, -29);
      e = ref;
    } else if (p === '7d') {
      const ref = latestDataDate || todayStr;
      s = addDays(ref, -6);
      e = ref;
    }
    setStart(s);
    setEnd(e);
    onLoad(s, e);
  };

  const maxCat = Math.max(...(data?.byCategory.map((c) => c.minutes) || [1]), 1);
  const maxEw = Math.max(...(data?.ewSubcategories.map((c) => c.minutes) || [1]), 1);
  const ewPalette = ['#a855f7', '#818cf8', '#60a5fa', '#38bdf8', '#c084fc', '#94a3b8'];

  const { dayMap, yearsToShow, monthMap, maxM } = useMemo(() => {
    const dMap = new Map<string, DayDatum>();
    const mMap = new Map<string, { month: string; total_minutes: number; task_count: number; active_days: number }>();
    const yearSet = new Set<number>();

    if (data) {
      for (const d of data.dailyHeatmap) {
        dMap.set(d.date, d);
        if ((d.task_count || 0) > 0 || (d.total_minutes || 0) > 0) {
          yearSet.add(Number(d.date.slice(0, 4)));
        }
      }
      for (const m of data.monthlyTrend) {
        mMap.set(m.month, m);
        if ((m.task_count || 0) > 0 || (m.total_minutes || 0) > 0) {
          yearSet.add(Number(m.month.slice(0, 4)));
        }
      }
    }

    const years = [...yearSet].filter((y) => Number.isFinite(y) && y >= 2000).sort((a, b) => b - a);
    const maxMin = Math.max(...(data?.monthlyTrend.map((m) => m.total_minutes) || [1]), 1);
    return { dayMap: dMap, yearsToShow: years, monthMap: mMap, maxM: maxMin };
  }, [data]);

  return (
    <div id="view-analytics" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Scrollable Analytics Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 pb-5">
        {!data ? (
          <div className="text-center text-[var(--fg-muted)] py-12">{L('加载精力统计中…', 'Loading analytics...')}</div>
        ) : data.summary.total_tasks === 0 && yearsToShow.length === 0 ? (
          <div className="cc-card p-8 text-center flex flex-col items-center gap-1.5 cc-t-ui text-[var(--fg-muted)]">
            <div>{L('当前时间区间暂无日程记录', 'No records in this date range')}</div>
            <div className="cc-t-meta">{L('添加日程后，系统将自动从首条记录所在年份起生成月度趋势与流式热力图。', 'Add events to automatically generate monthly trends and yearly heatmaps.')}</div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-3.5">
              <div className="cc-card p-3">
                <div className="cc-t-ui text-[var(--fg-muted)]">{L('有记录天数', 'Active Days')}</div>
                <div className="cc-t-kpi mt-0.5">{data.summary.active_days}</div>
                <div className="cc-t-meta mt-0.5">{data.start} ~ {data.end}</div>
              </div>
              <div className="cc-card p-3">
                <div className="cc-t-ui text-[var(--fg-muted)]">{L('总排程时长', 'Total Hours')}</div>
                <div className="cc-t-kpi mt-0.5">{data.summary.total_hours}h</div>
                <div
                  className="cc-t-meta mt-0.5"
                  title={(data.summary.overlap_minutes || 0) > 0 ? L(`已按实际墙钟合并重叠时段，去重 ${data.summary.overlap_minutes} 分钟（不重复累加）`, `Overlaps merged (deduplicated ${data.summary.overlap_minutes}m)`) : undefined}
                >
                  {L('日均', 'Avg')} {data.summary.avg_daily_hours}h
                  {(data.summary.overlap_minutes || 0) > 0 ? L(` · 去重 ${data.summary.overlap_minutes}m`, ` · -${data.summary.overlap_minutes}m`) : ''}
                </div>
              </div>
              <div className="cc-card p-3">
                <div className="cc-t-ui text-[var(--fg-muted)]">{L('任务总数 / 完成率', 'Tasks / Done %')}</div>
                <div className="cc-t-kpi mt-0.5">{data.summary.total_tasks}</div>
                <div className="cc-t-meta mt-0.5">{L('完成', 'Done')} {data.summary.done_tasks} ({data.summary.completion_rate}%)</div>
              </div>
              <div className="cc-card p-3">
                <div className="cc-t-ui text-[var(--fg-muted)]">{L('带时间段任务', 'Timed Tasks')}</div>
                <div className="cc-t-kpi mt-0.5">{data.summary.timed_tasks}</div>
                <div className="cc-t-meta mt-0.5">{L('未排期', 'Unscheduled')} {data.summary.total_tasks - data.summary.timed_tasks}{L(' 项', '')}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <section className={`cc-card p-3 ${data.ewSubcategories.length === 0 ? 'md:col-span-2' : ''}`}>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="cc-t-h2">{L('精力分类耗时分布', 'Time by Category')}</span>
                  <span className="cc-t-meta">{L('点击名称可修改', 'Click name to rename')}</span>
                </div>
                {(data.summary.cross_category_overlap_minutes || 0) > 0 && (
                  <div className="mb-2.5 rounded-md border border-[var(--amber)]/40 bg-[var(--amber-soft)]/35 px-2.5 py-1.5 text-[0.68rem] leading-snug text-[var(--amber)]">
                    {L('各分类各自内部去重；因跨分类并发，分类之和超出总实际占用，含并发重叠 ', 'Categories are deduplicated individually; cross-category overlap adds ')}
                    <strong className="tabular-nums">{data.summary.cross_category_overlap_minutes}</strong>{L(' 分钟（不强行切分归属）。', ' min beyond total wall-clock time.')}
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  {data.byCategory.map((c) => {
                    const hasProjects = Boolean(c.projects && c.projects.length > 0);
                    const linkedCount = (c.projects || []).filter((p) => p.plan_id !== null).length;
                    const isExpanded = expandedCats.has(c.code);
                    const maxProj = hasProjects ? Math.max(...c.projects!.map((p) => p.minutes), 1) : 1;

                    return (
                      <div key={c.code} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[0.74rem] gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <button
                              type="button"
                              title={c.code === 'UNCATEGORIZED' ? L('未分类', 'Uncategorized') : `#${c.code}`}
                              onClick={() => {
                                if (c.code === 'UNCATEGORIZED') return;
                                const next = prompt(L(`自定义「${c.name}」(#${c.code}) 的显示名称：`, `Rename "${c.name}" (#${c.code}):`), c.name);
                                if (next && next.trim()) onRenameCategory(c.code, next.trim());
                              }}
                              className="inline-flex items-center gap-1.5 cc-t-item text-left cursor-pointer hover:underline"
                            >
                              <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: c.accent }} />
                              <span>{c.code === 'UNCATEGORIZED' ? L('未分类', 'Uncategorized') : c.name}</span>
                            </button>
                            {hasProjects && (
                              <button
                                type="button"
                                onClick={() => toggleCatExpand(c.code)}
                                className="inline-flex items-center gap-0.5 text-[0.62rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--primary)] hover:border-[var(--primary)]/50 cursor-pointer shrink-0 tabular-nums"
                                title={isExpanded ? L('收起项目/事件二级明细', 'Collapse plan breakdown') : L('展开项目/事件二级明细', 'Expand plan breakdown')}
                              >
                                {isExpanded ? <ChevronDown className="w-2.5 h-2.5" /> : <ChevronRight className="w-2.5 h-2.5" />}
                                {linkedCount} {L('项目', 'plans')}
                              </button>
                            )}
                          </div>
                          <span className="cc-t-meta whitespace-nowrap">
                            <strong className="text-[var(--fg)]">{c.hours}h</strong> ({c.pct}%) · {L(`${c.count}项`, `${c.count}`)}
                          </span>
                        </div>
                        <div className="h-[7px] rounded-full bg-[var(--bg)] overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${(c.minutes / maxCat) * 100}%`, backgroundColor: c.accent }} />
                        </div>

                        {hasProjects && isExpanded && (
                          <div
                            style={{ borderLeftColor: c.accent }}
                            className="ml-2 pl-2.5 border-l-2 flex flex-col gap-1.5 mt-1 py-0.5"
                          >
                            {c.projects!.map((p) => {
                              const isUnlinked = p.plan_id === null;
                              const spanText = p.start_date && p.target_date && p.start_date < p.target_date
                                ? `${p.start_date.slice(5)}~${p.target_date.slice(5)}`
                                : '';
                              return (
                                <div key={p.plan_id ?? 'unlinked'} className="flex flex-col gap-0.5">
                                  <div className="flex items-center justify-between gap-2 text-[0.68rem]">
                                    <span className={`truncate ${isUnlinked ? 'text-[var(--fg-muted)]' : 'text-[var(--fg)] font-medium'}`}>
                                      {p.title}
                                      {spanText && (
                                        <span className="ml-1.5 text-[0.6rem] text-[var(--fg-muted)] font-normal tabular-nums">
                                          {spanText}
                                        </span>
                                      )}
                                    </span>
                                    <span className="cc-t-meta whitespace-nowrap shrink-0 tabular-nums">
                                      <strong className={isUnlinked ? 'text-[var(--fg-muted)]' : 'text-[var(--fg)]'}>{p.hours}h</strong> ({p.pct}%) · {L(`${p.count}项`, `${p.count}`)}
                                    </span>
                                  </div>
                                  <div className="h-[5px] rounded-full bg-[var(--bg)] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${(p.minutes / maxProj) * 100}%`,
                                        backgroundColor: isUnlinked ? 'var(--fg-muted)' : c.accent,
                                        opacity: isUnlinked ? 0.42 : 0.8,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {data.ewSubcategories.length > 0 && (
                <section id="ewSubBreakdown" className="cc-card p-3">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="cc-t-h2">{L('学业/科研二级拆分', 'Study Breakdown')}</span>
                    <span className="cc-t-meta">{L('自动 + 手动子标签', 'Auto + manual sub-tags')}</span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {data.ewSubcategories.map((x, idx) => (
                      <div key={x.sub_category} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[0.74rem] gap-2">
                          <span className="inline-flex items-center gap-1.5 cc-t-item">
                            <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: ewPalette[idx % ewPalette.length] }} />
                            {x.sub_category}
                          </span>
                          <span className="cc-t-meta">
                            <strong className="text-[var(--fg)]">{x.hours}h</strong> ({x.pct}%) · {L(`${x.count}项`, `${x.count}`)}
                          </span>
                        </div>
                        <div className="h-[7px] rounded-full bg-[var(--bg)] overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${(x.minutes / maxEw) * 100}%`, backgroundColor: ewPalette[idx % ewPalette.length] }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Complete 12-month trend per year (zero horizontal scroll, justified multi-row) */}
            <section className="cc-card p-3 mt-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
                <span className="font-semibold text-[0.82rem]">{L('月度排程投入趋势（小时）', 'Monthly Trend (hours)')}</span>
                <span className="cc-t-meta">{L('缺失月份按 0h 保留 · 无横滑换行对齐', 'Missing months shown as 0h')}</span>
              </div>
              <div className="flex flex-col gap-3">
                {yearsToShow.map((year) => {
                  const months = Array.from({ length: 12 }, (_, i) => {
                    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
                    const hit = monthMap.get(key);
                    return {
                      month: key,
                      label: IS_GLOBAL ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i] : `${i + 1}月`,
                      total_minutes: hit?.total_minutes || 0,
                      task_count: hit?.task_count || 0,
                    };
                  });
                  const yearSumH = months.reduce((acc, m) => acc + m.total_minutes / 60, 0);
                  return (
                    <div key={year} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg)] p-2.5">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[0.72rem] font-bold text-[var(--fg)] tabular-nums">{IS_GLOBAL ? year : `${year} 年`}</span>
                        <span className="cc-t-meta tabular-nums">{yearSumH.toFixed(1)}h</span>
                      </div>
                      <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 items-end">
                        {months.map((m) => {
                          const hrs = m.total_minutes / 60;
                          const pct = hrs > 0 ? Math.max((m.total_minutes / maxM) * 100, 6) : 0;
                          return (
                            <div
                              key={m.month}
                              title={L(`${m.month}: ${hrs.toFixed(1)}h · ${m.task_count} 项`, `${m.month}: ${hrs.toFixed(1)}h · ${m.task_count} items`)}
                              className="flex flex-col items-center gap-0.5 min-w-0"
                            >
                              <span className="text-[0.58rem] text-[var(--fg-muted)] tabular-nums leading-none">
                                {hrs > 0 ? hrs.toFixed(0) : '0'}
                              </span>
                              <div className="w-full h-20 flex items-end justify-center">
                                <div
                                  className={`w-full max-w-[1.5rem] rounded-t transition-all ${
                                    hrs > 0 ? 'bg-[var(--primary)]' : 'bg-[var(--border-subtle)]'
                                  }`}
                                  style={{ height: hrs > 0 ? `${pct}%` : '2px' }}
                                />
                              </div>
                              <span className="text-[0.58rem] text-[var(--fg-muted)] whitespace-nowrap tabular-nums leading-none">
                                {m.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Full-Year Continuous Mon–Sun Flow Heatmap with Irregular Month Outlines */}
            <section className="cc-card p-3 mt-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[0.82rem]">{L('历史记录流式热力图', 'Yearly Activity Heatmap')}</span>
                  <span className="text-[0.68rem] text-[var(--fg-muted)]">{L('完整自然年（周一→周日连续排布 · 不规则月份框 · 点击直达）', 'Full calendar year · click any day to jump')}</span>
                </div>
                <div className="flex items-center gap-1 text-[0.64rem] text-[var(--fg-muted)]">
                  <span>{L('少', 'Less')}</span>
                  {[
                    'var(--card-elev)',
                    'color-mix(in oklab, var(--success) 24%, var(--card))',
                    'color-mix(in oklab, var(--success) 48%, var(--card))',
                    'color-mix(in oklab, var(--success) 74%, var(--card))',
                    'var(--success)',
                  ].map((c, idx) => (
                    <span
                      key={idx}
                      style={{ backgroundColor: c }}
                      className="w-3 h-3 rounded-[2px] border border-[var(--border-subtle)]"
                    />
                  ))}
                  <span>{L('多', 'More')}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                {yearsToShow.map((year) => (
                  <YearFlowHeatmap key={year} year={year} dayMap={dayMap} onJumpDate={onJumpDate} />
                ))}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Bottom Docked Time Filter Toolbar (zero horizontal scroll, justified multi-row) */}
      <div className="shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: L('全部', 'All') },
            ...availableYears.map((y) => ({ id: String(y), label: String(y) })),
            { id: '30d', label: L('近30天', '30d') },
            { id: '7d', label: L('近7天', '7d') },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => applyPreset(b.id)}
              className={`cc-btn !py-1 !px-2.5 !text-[0.7rem] ${preset === b.id ? 'cc-btn-primary' : ''}`}
            >
              {b.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="cc-input !py-1 !px-2 !text-[0.72rem]" />
          <span className="text-[0.7rem] text-[var(--fg-muted)]">{L('至', 'to')}</span>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="cc-input !py-1 !px-2 !text-[0.72rem]" />
          <button type="button" onClick={() => onLoad(start, end)} className="cc-btn cc-btn-primary !py-1 !px-2.5 !text-[0.72rem]">{L('刷新', 'Refresh')}</button>
        </div>
      </div>
    </div>
  );
}
