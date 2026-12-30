import { useEffect, useRef, useState } from 'react';
import { L } from '../lib/edition';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Menu,
  Plus,
} from 'lucide-react';
import { addDays, diffDays, getMonday, parseLocalDate, WEEKDAYS } from '../lib/date';
import { getHolidayInfo, getLunarInfo, isWeekendDate } from '../lib/holidays';

export type CalendarViewMode = 'basic' | 'month' | 'week' | 'day' | 'agenda';
export type AgendaRange = 'day' | 'week' | 'last7' | 'last30' | 'custom';
export type TimelineMode = '30px' | 'fit' | 'collapsed';

const VIEW_OPTIONS: { id: CalendarViewMode; shortLabel: string; label: string; title: string }[] = [
  { id: 'basic', shortLabel: L('组合', 'Split'), label: L('组合视图', 'Split View'), title: L('月历 + 底部横向时间轴', 'Month grid + bottom horizontal timeline') },
  { id: 'month', shortLabel: L('月', 'Month'), label: L('纯月视图', 'Month View'), title: L('展开全部日期高度并显示任务胶囊', 'Expanded month grid with event pills') },
  { id: 'week', shortLabel: L('周', 'Week'), label: L('周视图', 'Week View'), title: L('7 天纵向时间轴周视图', '7-day vertical timeline') },
  { id: 'day', shortLabel: L('日', 'Day'), label: L('日视图', 'Day View'), title: L('单日纵向精细时间轴', 'Single-day vertical timeline') },
  { id: 'agenda', shortLabel: L('日程', 'Agenda'), label: L('日程视图', 'Agenda View'), title: L('清单式日程与多日区间视图', 'Multi-day agenda list') },
];

const AGENDA_RANGE_OPTIONS: { id: AgendaRange; label: string }[] = [
  { id: 'day', label: L('当日', 'Day') },
  { id: 'week', label: L('本周 7 天', 'This Week') },
  { id: 'last7', label: L('近 7 天', 'Last 7d') },
  { id: 'last30', label: L('近 30 天', 'Last 30d') },
  { id: 'custom', label: L('自定义区间', 'Custom') },
];

export interface CalendarInfoBarProps {
  calendarView: CalendarViewMode;
  agendaRange: AgendaRange;
  agendaStart?: string;
  agendaEnd?: string;
  todayStr: string;
  selectedDate: string;
  calYear: number;
  calMonth: number;
  showLunar?: boolean;
  dayTimedCount: number;
  dayConfirmedMin: number;
  dayUnscheduledCount: number;
  dayDraftCount: number;
  onJumpToday: () => void;
}

export function CalendarInfoBar({
  calendarView,
  agendaRange,
  agendaStart,
  agendaEnd,
  todayStr,
  selectedDate,
  calYear,
  calMonth,
  showLunar = true,
  dayTimedCount,
  dayConfirmedMin,
  dayUnscheduledCount,
  dayDraftCount,
  onJumpToday,
}: CalendarInfoBarProps) {
  const monthLabel = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const selectedDt = parseLocalDate(selectedDate);
  const isSelectedInCurrentMonth =
    selectedDt.getFullYear() === calYear && selectedDt.getMonth() === calMonth;

  const isWeekRange = calendarView === 'week' || (calendarView === 'agenda' && agendaRange === 'week');
  const isCustomAgendaSpan =
    calendarView === 'agenda' &&
    (agendaRange === 'last7' || agendaRange === 'last30' || agendaRange === 'custom') &&
    Boolean(agendaStart && agendaEnd);
  const mon = getMonday(selectedDate);
  const sun = addDays(mon, 6);

  const dateTitle = isCustomAgendaSpan
    ? `${agendaStart!.slice(5).replace('-', '/')}–${agendaEnd!.slice(5).replace('-', '/')}`
    : isWeekRange
      ? `${mon.slice(5).replace('-', '/')}–${sun.slice(5).replace('-', '/')}`
      : isSelectedInCurrentMonth
        ? `${selectedDate} ${WEEKDAYS[selectedDt.getDay()]}`
        : `${monthLabel} · ${selectedDate.slice(5)}`;

  const selectedLunar = showLunar ? getLunarInfo(selectedDate) : null;
  const selectedHoliday = getHolidayInfo(selectedDate);
  const isWeekend = !isWeekRange && !isCustomAgendaSpan && isWeekendDate(selectedDate);
  const isToday = selectedDate === todayStr;
  const deltaFromToday = diffDays(todayStr, selectedDate);
  const shortToday = todayStr.slice(5).replace('-', '/');

  const dateTitleTooltip = [
    selectedDate,
    WEEKDAYS[selectedDt.getDay()],
    selectedLunar?.fullLabel,
    selectedHoliday?.name,
    isToday ? L('今天', 'Today') : deltaFromToday > 0 ? L(`距今 +${deltaFromToday} 天`, `In ${deltaFromToday}d`) : L(`距今 ${deltaFromToday} 天`, `${Math.abs(deltaFromToday)}d ago`),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <header
      id="calendarInfoBar"
      className="flex items-center justify-between gap-1.5 px-2 sm:px-2.5 py-1.5 border-b border-[var(--border)] bg-[var(--sidebar)] shrink-0 min-w-0"
    >
      {/* Left: Active Date / Range + Lunar + Holiday/Weekend */}
      <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
        <strong
          title={dateTitleTooltip}
          className="text-[0.76rem] sm:text-[0.84rem] font-bold leading-none tabular-nums whitespace-nowrap truncate min-w-0"
        >
          {dateTitle}
        </strong>
        {!isWeekRange && !isCustomAgendaSpan && selectedLunar && (
          <span
            title={selectedLunar.fullLabel}
            className={`hidden @[340px]:inline text-[0.64rem] leading-none whitespace-nowrap shrink-0 ${
              selectedLunar.day === 1 ? 'text-[var(--primary)] font-medium' : 'text-[var(--fg-muted)]'
            }`}
          >
            {selectedLunar.monthLabel}{selectedLunar.dayLabel}
          </span>
        )}
        {isWeekend && (
          <span className="hidden @[380px]:inline-flex px-1 py-[2px] rounded text-[0.56rem] leading-none font-semibold bg-[var(--cal-weekend-header-bg)] text-[var(--cal-weekend-fg)] shrink-0">
            {L('周末', 'Wknd')}
          </span>
        )}
        {!isWeekRange && !isCustomAgendaSpan && selectedHoliday?.shortName && (
          <span
            title={selectedHoliday.name}
            className={`hidden @[380px]:inline-flex px-1 py-[2px] rounded text-[0.56rem] leading-none font-medium shrink-0 ${
              selectedHoliday.isStatutory
                ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                : 'bg-[var(--card)] text-[var(--fg-muted)] border border-[var(--border-subtle)]'
            }`}
          >
            {selectedHoliday.shortName}
          </span>
        )}
        {!isWeekRange && !isCustomAgendaSpan && selectedHoliday?.badge && (
          <span
            className={`inline-flex px-1 py-[2px] rounded text-[0.56rem] leading-none font-bold shrink-0 ${
              selectedHoliday.badge === '休'
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'bg-[var(--amber-soft)] text-[var(--amber-fg)]'
            }`}
          >
            {selectedHoliday.badge}
          </span>
        )}
      </div>

      {/* Right: Day Summary + Today Mini Info Panel */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="hidden @[430px]:inline-flex items-center gap-1 text-[0.64rem] leading-none text-[var(--fg-muted)] tabular-nums whitespace-nowrap">
          <span>{L(`定时 ${dayTimedCount}项`, `${dayTimedCount} timed`)}</span>
          {dayConfirmedMin > 0 && <span>· {(dayConfirmedMin / 60).toFixed(1)}h</span>}
          {dayUnscheduledCount > 0 && <span>· {L(`待办 ${dayUnscheduledCount}`, `${dayUnscheduledCount} todo`)}</span>}
          {dayDraftCount > 0 && (
            <span className="text-[var(--amber-fg)] font-semibold">· {L(`草案 ${dayDraftCount}`, `${dayDraftCount} draft`)}</span>
          )}
        </span>

        {isToday ? (
          <span
            title={L(`今天是 ${todayStr}（定时 ${dayTimedCount} 项，未定时待办 ${dayUnscheduledCount} 项）`, `Today is ${todayStr} (${dayTimedCount} timed, ${dayUnscheduledCount} unscheduled)`)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--primary-soft)] border border-[var(--primary)]/35 text-[var(--primary)] text-[0.64rem] leading-none font-semibold tabular-nums whitespace-nowrap shrink-0"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--primary)] shrink-0" />
            <span className="@[430px]:inline hidden">{L('今天', 'Today')}</span>
            <span className="@[430px]:hidden inline">{L(`今天 · ${dayTimedCount}项`, `Today · ${dayTimedCount}`)}</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={onJumpToday}
            title={L(`今天是 ${todayStr}，点击回到今天`, `Today is ${todayStr}. Jump to today`)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] text-[0.64rem] leading-none text-[var(--fg-muted)] hover:text-[var(--primary)] tabular-nums whitespace-nowrap cursor-pointer transition shrink-0"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--fg-muted)]/60 shrink-0" />
            <span className="hidden @[420px]:inline">
              {L('今天', 'Today')} {shortToday} ({deltaFromToday > 0 ? `+${deltaFromToday}${L('天', 'd')}` : `${deltaFromToday}${L('天', 'd')}`})
            </span>
            <span className="@[420px]:hidden inline">{L('今', 'T')} {shortToday}</span>
          </button>
        )}
      </div>
    </header>
  );
}

export interface CalendarControlBarProps {
  calendarView: CalendarViewMode;
  agendaRange: AgendaRange;
  todayStr: string;
  selectedDate: string;
  timelineCollapsed: boolean;
  timelineFitAll: boolean;
  monthDensity?: 'focus' | 'all';
  showLunar?: boolean;
  position: 'middle' | 'bottom';
  onToggleShowLunar?: (next: boolean) => void;
  onChangeCalendarView: (mode: CalendarViewMode) => void;
  onChangeAgendaRange: (range: AgendaRange) => void;
  onChangeMonthDensity?: (mode: 'focus' | 'all') => void;
  onSelectTimelineMode: (mode: TimelineMode) => void;
  onShiftMonth: (delta: number) => void;
  onShiftPrevMinor: () => void;
  onShiftNextMinor: () => void;
  onJumpToday: () => void;
  onQuickAdd?: () => void;
  onOpenMobileNav?: () => void;
  mobileNavBadge?: number;
}

export function CalendarControlBar({
  calendarView,
  agendaRange,
  todayStr,
  selectedDate,
  timelineCollapsed,
  timelineFitAll,
  monthDensity = 'focus',
  showLunar = true,
  position,
  onToggleShowLunar,
  onChangeCalendarView,
  onChangeAgendaRange,
  onChangeMonthDensity,
  onSelectTimelineMode,
  onShiftMonth,
  onShiftPrevMinor,
  onShiftNextMinor,
  onJumpToday,
  onQuickAdd,
  onOpenMobileNav,
  mobileNavBadge,
}: CalendarControlBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const isWeekRange = calendarView === 'week' || (calendarView === 'agenda' && agendaRange === 'week');
  const minorPrevLabel = isWeekRange
    ? L('上一周', 'Prev week')
    : calendarView === 'agenda' && agendaRange === 'last7'
      ? L('前 7 天', 'Prev 7d')
      : calendarView === 'agenda' && agendaRange === 'last30'
        ? L('前 30 天', 'Prev 30d')
        : calendarView === 'agenda' && agendaRange === 'custom'
          ? L('上一区间', 'Prev range')
          : L('上一天', 'Prev day');
  const minorNextLabel = isWeekRange
    ? L('下一周', 'Next week')
    : calendarView === 'agenda' && agendaRange === 'last7'
      ? L('后 7 天', 'Next 7d')
      : calendarView === 'agenda' && agendaRange === 'last30'
        ? L('后 30 天', 'Next 30d')
        : calendarView === 'agenda' && agendaRange === 'custom'
          ? L('下一区间', 'Next range')
          : L('下一天', 'Next day');

  const currentViewOpt = VIEW_OPTIONS.find((o) => o.id === calendarView) || VIEW_OPTIONS[0];
  const currentTimelineMode: TimelineMode = timelineCollapsed ? 'collapsed' : timelineFitAll ? 'fit' : '30px';
  const isToday = selectedDate === todayStr;

  return (
    <div
      id="calendarControlBar"
      className={`flex items-center justify-between gap-1 px-1.5 sm:px-2 py-1.5 bg-[var(--sidebar)] shrink-0 min-w-0 z-20 ${
        position === 'middle' ? 'border-y border-[var(--border)]' : 'border-t border-[var(--border)]'
      }`}
    >
      {/* Left: Mobile Menu + Date Jump Controls */}
      <div className="flex items-center gap-0.5 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            title={L('打开功能菜单', 'Open menu')}
            aria-label={L('打开功能菜单', 'Open menu')}
            className="relative cc-btn cc-btn-ghost !p-1 sm:hidden shrink-0"
          >
            <Menu className="w-4 h-4" />
            {mobileNavBadge ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-[0.9rem] h-3.5 px-1 inline-flex items-center justify-center text-[0.55rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]">
                {mobileNavBadge}
              </span>
            ) : null}
          </button>
        )}
        <button
          type="button"
          className="cc-btn !px-1 !py-0.5 shrink-0"
          onClick={() => onShiftMonth(-1)}
          title={L('上个月', 'Previous month')}
          aria-label={L('上个月', 'Previous month')}
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          className="cc-btn !px-1 !py-0.5 shrink-0"
          onClick={onShiftPrevMinor}
          title={minorPrevLabel}
          aria-label={minorPrevLabel}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          className={`cc-btn !px-1.5 !py-0.5 !text-[0.64rem] shrink-0 ${
            isToday
              ? '!bg-[var(--primary-soft)] !text-[var(--primary)] !border-[var(--primary)]/40 font-semibold'
              : '!border-[var(--primary)]/60 font-semibold'
          }`}
          onClick={onJumpToday}
          title={L(`回到今天 (${todayStr})`, `Jump to today (${todayStr})`)}
        >
          {L('今天', 'Today')}
        </button>
        <button
          type="button"
          className="cc-btn !px-1 !py-0.5 shrink-0"
          onClick={onShiftNextMinor}
          title={minorNextLabel}
          aria-label={minorNextLabel}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          className="cc-btn !px-1 !py-0.5 shrink-0"
          onClick={() => onShiftMonth(1)}
          title={L('下个月', 'Next month')}
          aria-label={L('下个月', 'Next month')}
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right: Timeline Mode Quick Chip + Quick Add + Upward Aggregated View Menu */}
      <div className="flex items-center gap-1 shrink-0">
        {calendarView === 'basic' && (
          <button
            type="button"
            onClick={() => {
              if (timelineCollapsed) onSelectTimelineMode('30px');
              else onSelectTimelineMode(timelineFitAll ? '30px' : 'fit');
            }}
            title={
              timelineCollapsed
                ? L('展开底部时间轴', 'Expand timeline')
                : timelineFitAll
                  ? L('切换为每小时 30px 滚动', 'Switch to 30px/h scroll')
                  : L('切换为全图一屏总览', 'Fit timeline to screen')
            }
            className="hidden @[420px]:inline-flex cc-btn cc-btn-ghost !px-1.5 !py-0.5 !text-[0.64rem] tabular-nums shrink-0"
          >
            {timelineCollapsed ? L('展开轴', 'Timeline') : timelineFitAll ? L('全图', 'Fit') : L('30px/时', '30px/h')}
          </button>
        )}

        {calendarView === 'month' && onChangeMonthDensity && (
          <button
            type="button"
            onClick={() => onChangeMonthDensity(monthDensity === 'focus' ? 'all' : 'focus')}
            title={L('纯月视图显示模式：核心（短期长条+重点日程，隐藏基础作息）/ 全部（含作息与长期规划）', 'Month density: Focus (short bars + key events) / All')}
            className="cc-btn cc-btn-ghost !px-1.5 !py-0.5 !text-[0.64rem] shrink-0"
          >
            {monthDensity === 'focus' ? L('核心', 'Focus') : L('全部', 'All')}
          </button>
        )}

        {onQuickAdd && (
          <button
            type="button"
            onClick={onQuickAdd}
            title={L('新建日程', 'New event')}
            aria-label={L('新建日程', 'New event')}
            className="cc-btn cc-btn-primary !p-1 sm:hidden shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={L(`当前：${currentViewOpt.label} · 切换日历视图与显示设置`, `Current: ${currentViewOpt.label} · Switch view & options`)}
            className={`cc-btn !px-1.5 !py-0.5 !text-[0.64rem] sm:!text-[0.66rem] gap-0.5 shrink-0 ${
              menuOpen ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)]' : ''
            }`}
          >
            <span>{L('视图', 'View')}</span>
            <ChevronDown className={`w-3 h-3 opacity-75 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={L('日历视图与显示设置', 'Calendar view & display settings')}
              className="absolute right-0 bottom-full mb-1.5 z-40 w-[13.5rem] rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-[var(--shadow)] p-2 flex flex-col gap-2"
            >
              <div className="flex flex-col gap-1">
                <div className="px-0.5 text-[0.6rem] font-semibold text-[var(--fg-muted)] tracking-wide">
                  {L('视图', 'View')}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {VIEW_OPTIONS.map((opt) => {
                    const active = calendarView === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        title={opt.title}
                        onClick={() => {
                          onChangeCalendarView(opt.id);
                          setMenuOpen(false);
                        }}
                        className={`px-1.5 py-1 rounded-lg text-[0.7rem] text-center cursor-pointer border transition ${
                          active
                            ? 'bg-[var(--primary-soft)] border-[var(--primary)]/50 text-[var(--primary)] font-semibold'
                            : 'bg-[var(--bg)] border-transparent text-[var(--fg)] hover:bg-[var(--card-elev)]'
                        }`}
                      >
                        {opt.id === 'month' ? L('纯月', 'Month') : opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {calendarView === 'basic' && (
                <div className="flex flex-col gap-1 pt-1.5 border-t border-[var(--border-subtle)]">
                  <div className="px-0.5 text-[0.6rem] font-semibold text-[var(--fg-muted)] tracking-wide">
                    {L('底部时间轴', 'Bottom timeline')}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: '30px', label: '30px' },
                      { id: 'fit', label: L('全图', 'Fit') },
                      { id: 'collapsed', label: L('收起', 'Hide') },
                    ] as const).map((opt) => {
                      const active = currentTimelineMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            onSelectTimelineMode(opt.id);
                            setMenuOpen(false);
                          }}
                          className={`px-1.5 py-1 rounded-lg text-[0.68rem] text-center cursor-pointer border transition ${
                            active
                              ? 'bg-[var(--primary-soft)] border-[var(--primary)]/50 text-[var(--primary)] font-semibold'
                              : 'bg-[var(--bg)] border-transparent text-[var(--fg)] hover:bg-[var(--card-elev)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {calendarView === 'month' && onChangeMonthDensity && (
                <div className="flex flex-col gap-1 pt-1.5 border-t border-[var(--border-subtle)]">
                  <div className="px-0.5 text-[0.6rem] font-semibold text-[var(--fg-muted)] tracking-wide">
                    {L('纯月显示', 'Month density')}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      { id: 'focus', label: L('核心', 'Focus') },
                      { id: 'all', label: L('全部', 'All') },
                    ] as const).map((opt) => {
                      const active = monthDensity === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          title={opt.id === 'focus' ? L('仅短期跨日长条与核心日程（隐藏基础作息）', 'Short multi-day bars & key events only') : L('显示全部长期规划与日常日程', 'Show all plans and routine events')}
                          onClick={() => {
                            onChangeMonthDensity(opt.id);
                            setMenuOpen(false);
                          }}
                          className={`px-1.5 py-1 rounded-lg text-[0.7rem] text-center cursor-pointer border transition ${
                            active
                              ? 'bg-[var(--primary-soft)] border-[var(--primary)]/50 text-[var(--primary)] font-semibold'
                              : 'bg-[var(--bg)] border-transparent text-[var(--fg)] hover:bg-[var(--card-elev)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {calendarView === 'agenda' && (
                <div className="flex flex-col gap-1 pt-1.5 border-t border-[var(--border-subtle)]">
                  <div className="px-0.5 text-[0.6rem] font-semibold text-[var(--fg-muted)] tracking-wide">
                    {L('日程范围', 'Agenda range')}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {AGENDA_RANGE_OPTIONS.map((opt) => {
                      const active = agendaRange === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            onChangeAgendaRange(opt.id);
                            setMenuOpen(false);
                          }}
                          className={`px-1 py-1 rounded-lg text-[0.66rem] text-center cursor-pointer border transition truncate ${
                            active
                              ? 'bg-[var(--primary-soft)] border-[var(--primary)]/50 text-[var(--primary)] font-semibold'
                              : 'bg-[var(--bg)] border-transparent text-[var(--fg)] hover:bg-[var(--card-elev)]'
                          }`}
                        >
                          {opt.id === 'week' ? L('本周', 'Week') : opt.id === 'custom' ? L('自定义', 'Custom') : opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {onToggleShowLunar && (
                <div className="pt-1.5 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={showLunar}
                    onClick={() => {
                      onToggleShowLunar(!showLunar);
                      setMenuOpen(false);
                    }}
                    className={`flex items-center justify-between gap-2 w-full px-2 py-1 rounded-lg text-[0.7rem] text-left cursor-pointer border transition ${
                      showLunar
                        ? 'bg-[var(--primary-soft)] border-[var(--primary)]/40 text-[var(--primary)] font-semibold'
                        : 'bg-[var(--bg)] border-transparent text-[var(--fg)] hover:bg-[var(--card-elev)]'
                    }`}
                  >
                    <span>{L('显示农历', 'Show Lunar')}</span>
                    {showLunar && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
