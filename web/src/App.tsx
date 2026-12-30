// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Calendar,
  CalendarClock,
  Check,
  Clock,
  HelpCircle,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Target,
  X,
} from 'lucide-react';
import { apiFetch } from './lib/api';
import { IS_GLOBAL, L } from './lib/edition';
import { addDays, addMonths, catShortLabel, diffDays, fmtLocalDate, getMonthGridRange, getWeekStart, parseLocalDate, parsePresetTags, readWeekStartPreference, type WeekStart } from './lib/date';
import { readShowLunarPreference, writeShowLunarPreference } from './lib/holidays';
import { useAlphaTheme } from './lib/theme';
import { computeDayOccupancy } from '../../core/time_stats.mjs';
import type {
  AiProposal,
  AnalyticsResponse,
  AppSettings,
  Category,
  CliStatus,
  Countdown,
  DaysResponse,
  HealthInfo,
  LifeEvent,
  Memo,
  Plan,
  Routine,
  Task,
} from './lib/types';
import { CalendarControlBar, CalendarInfoBar, type AgendaRange, type CalendarViewMode, type TimelineMode } from './components/CalendarToolbar';
import MonthBoard from './components/MonthBoard';
import HorizontalTimeline from './components/HorizontalTimeline';
import WeekBoard from './components/WeekBoard';
import DayTimeline from './components/DayTimeline';
import AgendaView from './components/AgendaView';
import AiChatPanel from './components/AiChatPanel';
import ProposalCard from './components/ProposalCard';
import PlanningView from './components/PlanningView';
import AnalyticsView from './components/AnalyticsView';
import SearchView from './components/SearchView';
import CountdownsView, { CountdownModal } from './components/CountdownsView';
import SettingsView from './components/SettingsView';
import OnboardingFlow from './components/OnboardingFlow';
import UserGuideView from './components/UserGuideView';
import { MemosView } from './components/MemosView';
import { DraftConfirmModal, MemoConvertModal, MemoModal, PlanModal, RolloverModal, RoutineModal, TaskModal } from './components/Modals';

type ViewMode = 'timeline' | 'countdowns' | 'memos' | 'planning' | 'analytics' | 'search' | 'guide' | 'settings';
type FeatureTab = 'review' | 'ai';
type MobilePane = 'calendar' | 'workbench';

export default function App() {
  const { isDark } = useAlphaTheme();

  const [view, setView] = useState<ViewMode>('timeline');
  const [ftab, setFtab] = useState<FeatureTab>('ai');
  const [mobilePane, setMobilePane] = useState<MobilePane>('calendar');
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [navExpanded, setNavExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [timelineFitAll, setTimelineFitAll] = useState(false);
  const [calendarView, setCalendarView] = useState<CalendarViewMode>('basic');
  const [monthDensity, setMonthDensity] = useState<'focus' | 'all'>('focus');
  const [agendaRange, setAgendaRange] = useState<AgendaRange>('day');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const initToday = fmtLocalDate(new Date());
  const [todayStr, setTodayStr] = useState(initToday);
  const [selectedDate, setSelectedDate] = useState(initToday);
  const [earliestDataDate, setEarliestDataDate] = useState<string | null>(null);
  const [latestDataDate, setLatestDataDate] = useState<string | null>(null);
  const [calYear, setCalYear] = useState(parseLocalDate(initToday).getFullYear());
  const [calMonth, setCalMonth] = useState(parseLocalDate(initToday).getMonth());
  const [monthScrollNonce, setMonthScrollNonce] = useState(0);
  const scrollSyncTimerRef = useRef<number | null>(null);

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [ewSubcategories, setEwSubcategories] = useState<string[]>(IS_GLOBAL ? [] : ['科研实验', '论文写作', '课程作业', '文献阅读', '工具整理']);
  const [timelineStartMin, setTimelineStartMin] = useState(420);
  const [timelineEndMin, setTimelineEndMin] = useState(1620);
  const [presetTags, setPresetTags] = useState<string[]>(IS_GLOBAL ? ['To Buy', 'To Do', 'Task Notes', 'Ideas'] : ['想买', '要做的事', '任务细节', '灵感']);
  const [showEvents, setShowEvents] = useState(false);
  const [showLunar, setShowLunar] = useState<boolean>(() => readShowLunarPreference());
  const [weekStart, setWeekStart] = useState<WeekStart>(() => readWeekStartPreference());
  const [showArchivedPlans, setShowArchivedPlans] = useState(false);

  const [monthTasksByDate, setMonthTasksByDate] = useState<Record<string, Task[]>>({});
  const [weekTasksByDate, setWeekTasksByDate] = useState<Record<string, Task[]>>({});
  const [weekEventsByDate, setWeekEventsByDate] = useState<Record<string, LifeEvent[]>>({});
  const [agendaCustomStart, setAgendaCustomStart] = useState<string>(() => addDays(initToday, -6));
  const [agendaCustomEnd, setAgendaCustomEnd] = useState<string>(initToday);
  const [agendaTasksByDate, setAgendaTasksByDate] = useState<Record<string, Task[]>>({});
  const [agendaEventsByDate, setAgendaEventsByDate] = useState<Record<string, LifeEvent[]>>({});
  const [agendaLoading, setAgendaLoading] = useState(false);
  const [tasksByDate, setTasksByDate] = useState<Record<string, Task[]>>({});
  const [eventsByDate, setEventsByDate] = useState<Record<string, LifeEvent[]>>({});
  const [freeSlotsByDate, setFreeSlotsByDate] = useState<DaysResponse['freeSlotsByDate']>({});

  const [plans, setPlans] = useState<Plan[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [memosTotal, setMemosTotal] = useState<number | undefined>(undefined);
  const [memosLimit, setMemosLimit] = useState<number>(200);
  const [memoRefreshKey, setMemoRefreshKey] = useState<number>(0);
  const [pendingReviewMemos, setPendingReviewMemos] = useState<Memo[]>([]);
  const [showAllPendingMemos, setShowAllPendingMemos] = useState(false);
  const [expandedPendingMemoIds, setExpandedPendingMemoIds] = useState<Set<number>>(new Set());
  const [countdowns, setCountdowns] = useState<Countdown[]>([]);
  const [pendingProposals, setPendingProposals] = useState<AiProposal[]>([]);
  const [futureTasks, setFutureTasks] = useState<Task[]>([]);
  const [rolloverTasks, setRolloverTasks] = useState<Task[]>([]);
  const [cliStatus, setCliStatus] = useState<CliStatus | null>(null);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsResponse | null>(null);

  // Modals
  const [taskModalData, setTaskModalData] = useState<Partial<Task> | null>(null);
  const [memoModalData, setMemoModalData] = useState<Partial<Memo> | null>(null);
  const [memoConvertTarget, setMemoConvertTarget] = useState<Memo | null>(null);
  const [countdownModalData, setCountdownModalData] = useState<Partial<Countdown> | null>(null);
  const [pendingConvertMemo, setPendingConvertMemo] = useState<Memo | null>(null);
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [showRolloverModal, setShowRolloverModal] = useState(false);
  const [routineModalData, setRoutineModalData] = useState<Partial<Routine> | null>(null);
  const [planModalData, setPlanModalData] = useState<{ plan: Partial<Plan>; horizon: 'long' | 'short' } | null>(null);

  // Toast with optional Undo action
  const [toast, setToast] = useState<{ msg: string; actionLabel?: string; onAction?: () => Promise<void> } | null>(null);
  const showToast = useCallback((msg: string, actionLabel?: string, onAction?: () => Promise<void>) => {
    setToast({ msg, actionLabel, onAction });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.actionLabel ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const showConflictToast = useCallback((prefix: string, conflicts?: { title: string; range: string }[]) => {
    if (conflicts && conflicts.length) {
      showToast(`${prefix} · ⚠ ${L('与', 'Overlaps')} ${conflicts.slice(0, 2).map((c) => `${c.title}(${c.range})`).join(L('、', ', '))}${L(' 重叠', '')}`);
    } else {
      showToast(prefix);
    }
  }, [showToast]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.code, c])), [categories]);
  const activePlans = useMemo(() => plans.filter((p) => p.status === 'active'), [plans]);

  const loadedMonthRangeRef = useRef<{ start: string; end: string } | null>(null);
  const monthLoadingRef = useRef<Set<string>>(new Set());

  const mergeMonthRange = useCallback(async (startStr: string, endStr: string, force = false) => {
    const reqKey = `${startStr}:${endStr}`;
    if (!force && monthLoadingRef.current.has(reqKey)) return;
    monthLoadingRef.current.add(reqKey);
    try {
      const res = await apiFetch<DaysResponse>(`/api/days?start=${startStr}&end=${endStr}`);
      const incoming = res.tasksByDate || {};
      setMonthTasksByDate((prev) => {
        const next = { ...prev };
        // Clear existing entries inside fetched window so deletions reflect properly
        for (const k of Object.keys(next)) {
          if (k >= startStr && k <= endStr && !(k in incoming)) {
            delete next[k];
          }
        }
        return { ...next, ...incoming };
      });
      const cur = loadedMonthRangeRef.current;
      loadedMonthRangeRef.current = cur
        ? { start: startStr < cur.start ? startStr : cur.start, end: endStr > cur.end ? endStr : cur.end }
        : { start: startStr, end: endStr };
    } finally {
      monthLoadingRef.current.delete(reqKey);
    }
  }, []);

  const loadMonthBoard = useCallback(async (y: number, m: number) => {
    const { startStr, endStr } = getMonthGridRange(y, m);
    const cur = loadedMonthRangeRef.current;
    const reqStart = cur && cur.start < startStr ? cur.start : startStr;
    const reqEnd = cur && cur.end > endStr ? cur.end : endStr;
    await mergeMonthRange(reqStart, reqEnd, true);
  }, [mergeMonthRange]);

  const handleVisibleRangeChange = useCallback(
    (startStr: string, endStr: string) => {
      const cur = loadedMonthRangeRef.current;
      if (!cur) {
        void mergeMonthRange(startStr, endStr);
        return;
      }
      if (startStr < cur.start) {
        void mergeMonthRange(startStr, addDays(cur.start, -1));
      }
      if (endStr > cur.end) {
        void mergeMonthRange(addDays(cur.end, 1), endStr);
      }
    },
    [mergeMonthRange]
  );

  const handleVisibleMonthChange = useCallback((y: number, m: number) => {
    setCalYear((prev) => (prev === y ? prev : y));
    setCalMonth((prev) => (prev === m ? prev : m));

    const selDt = parseLocalDate(selectedDate);
    if (selDt.getFullYear() === y && selDt.getMonth() === m) return;

    const todayDt = parseLocalDate(todayStr);
    const nextDate =
      todayDt.getFullYear() === y && todayDt.getMonth() === m
        ? todayStr
        : fmtLocalDate(new Date(y, m, 1));
    setSelectedDate(nextDate);

    if (scrollSyncTimerRef.current !== null) {
      window.clearTimeout(scrollSyncTimerRef.current);
    }
    scrollSyncTimerRef.current = window.setTimeout(() => {
      scrollSyncTimerRef.current = null;
      void Promise.all([loadTimeline(nextDate), loadRollover(nextDate)]);
    }, 160);
  }, [selectedDate, todayStr]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (scrollSyncTimerRef.current !== null) {
        window.clearTimeout(scrollSyncTimerRef.current);
      }
    };
  }, []);

  const loadWeekBoard = useCallback(async (dateStr: string) => {
    const mon = getWeekStart(dateStr, weekStart);
    const sun = addDays(mon, 6);
    const res = await apiFetch<DaysResponse>(`/api/days?start=${mon}&end=${sun}`);
    setWeekTasksByDate(res.tasksByDate || {});
    setWeekEventsByDate(res.eventsByDate || {});
  }, [weekStart]);

  const { agendaStartStr, agendaEndStr } = useMemo(() => {
    if (agendaRange === 'day') {
      return { agendaStartStr: selectedDate, agendaEndStr: selectedDate };
    }
    if (agendaRange === 'week') {
      const mon = getWeekStart(selectedDate, weekStart);
      return { agendaStartStr: mon, agendaEndStr: addDays(mon, 6) };
    }
    if (agendaRange === 'last7') {
      return { agendaStartStr: addDays(selectedDate, -6), agendaEndStr: selectedDate };
    }
    if (agendaRange === 'last30') {
      return { agendaStartStr: addDays(selectedDate, -29), agendaEndStr: selectedDate };
    }
    const s = agendaCustomStart <= agendaCustomEnd ? agendaCustomStart : agendaCustomEnd;
    const e = agendaCustomStart <= agendaCustomEnd ? agendaCustomEnd : agendaCustomStart;
    return { agendaStartStr: s, agendaEndStr: e };
  }, [agendaRange, selectedDate, agendaCustomStart, agendaCustomEnd]);

  const loadAgendaRange = useCallback(async (startStr: string, endStr: string) => {
    setAgendaLoading(true);
    try {
      const res = await apiFetch<DaysResponse>(`/api/days?start=${startStr}&end=${endStr}`);
      setAgendaTasksByDate(res.tasksByDate || {});
      setAgendaEventsByDate(res.eventsByDate || {});
    } finally {
      setAgendaLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view !== 'timeline' || calendarView !== 'agenda') return;
    if (agendaRange === 'last7' || agendaRange === 'last30' || agendaRange === 'custom') {
      void loadAgendaRange(agendaStartStr, agendaEndStr);
    }
  }, [view, calendarView, agendaRange, agendaStartStr, agendaEndStr, loadAgendaRange]);

  const handleToggleShowLunar = useCallback(async (next: boolean) => {
    setShowLunar(next);
    writeShowLunarPreference(next);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ calendar_show_lunar: next ? '1' : '0' }),
      });
    } catch {
      // Local preference already persisted
    }
  }, []);

  const loadTimeline = useCallback(async (date: string) => {
    const res = await apiFetch<DaysResponse>(`/api/days?start=${date}&end=${date}`);
    setTasksByDate(res.tasksByDate || {});
    setEventsByDate(res.eventsByDate || {});
    setFreeSlotsByDate(res.freeSlotsByDate || {});
  }, []);

  const loadPlansAndRoutines = useCallback(async (date: string) => {
    const [pRes, rRes] = await Promise.all([
      apiFetch<{ plans: Plan[] }>('/api/plans'),
      apiFetch<{ routines: Routine[] }>(`/api/routines?date=${date}`),
    ]);
    setPlans(pRes.plans || []);
    setRoutines(rRes.routines || []);
  }, []);

  const loadMemos = useCallback(async (overrideLimit?: number) => {
    const lim = overrideLimit ?? memosLimit;
    const [mRes, revRes] = await Promise.all([
      apiFetch<{ total?: number; memos: Memo[] }>(`/api/memos?archived=0&limit=${lim}`).catch(() => ({ total: undefined, memos: [] })),
      apiFetch<{ memos: Memo[] }>('/api/memos/pending-review').catch(() => ({ memos: [] })),
    ]);
    setMemos(mRes.memos || []);
    setMemosTotal(typeof mRes.total === 'number' ? mRes.total : undefined);
    setPendingReviewMemos(revRes.memos || []);
    setMemoRefreshKey((k) => k + 1);
  }, [memosLimit]);

  const loadCountdowns = useCallback(async (todayRef?: string) => {
    const qs = todayRef ? `?today=${todayRef}` : '';
    const res = await apiFetch<{ countdowns: Countdown[] }>(`/api/countdowns${qs}`).catch(() => ({ countdowns: [] }));
    setCountdowns(res.countdowns || []);
  }, []);

  const loadProposals = useCallback(async () => {
    const res = await apiFetch<{ proposals: AiProposal[] }>('/api/ai/proposals?status=pending&limit=100').catch(() => ({ proposals: [] }));
    setPendingProposals(res.proposals || []);
  }, []);

  const loadFutureTasks = useCallback(async (todayRef: string) => {
    const res = await apiFetch<{ tasks: Task[] }>(`/api/tasks?start=${todayRef}&status=todo&limit=60`).catch(() => ({ tasks: [] }));
    setFutureTasks(res.tasks || []);
  }, []);

  const applyAppSettings = useCallback((settings?: Partial<AppSettings> | null, isInitial = false) => {
    if (!settings) return;
    if (settings.timeline_start_min !== undefined) setTimelineStartMin(Number(settings.timeline_start_min) || 420);
    if (settings.timeline_end_min !== undefined) setTimelineEndMin(Number(settings.timeline_end_min) || 1620);
    if (settings.timeline_show_events !== undefined) setShowEvents(settings.timeline_show_events === '1');
    if (settings.calendar_show_lunar !== undefined) setShowLunar(readShowLunarPreference(settings.calendar_show_lunar));
    if (settings.calendar_week_start !== undefined) setWeekStart(readWeekStartPreference(settings.calendar_week_start));
    if (settings.memo_preset_tags !== undefined) setPresetTags(parsePresetTags(settings.memo_preset_tags));
    if (isInitial) {
      // timeline_default_zoomed: '1' = 默认缩小到全图, '0' = 默认每小时固定 30px（复用后端既有键）
      if (settings.timeline_default_zoomed !== undefined) setTimelineFitAll(settings.timeline_default_zoomed === '1');
      if (settings.timeline_default_collapsed !== undefined) setTimelineCollapsed(settings.timeline_default_collapsed === '1');
    }
  }, []);

  const loadRollover = useCallback(async (date: string) => {
    const res = await apiFetch<{ tasks: Task[] }>(`/api/planning/rollover?date=${date}&days=7`).catch(() => ({ tasks: [] }));
    setRolloverTasks(res.tasks || []);
  }, []);

  // Cross-midnight auto-advance for todayStr (5-min tick + visibility resume)
  useEffect(() => {
    const checkDayRollover = () => {
      const realToday = fmtLocalDate(new Date());
      if (realToday !== todayStr) {
        const wasOnOldToday = selectedDate === todayStr;
        setTodayStr(realToday);
        if (wasOnOldToday) {
          setSelectedDate(realToday);
          const dt = parseLocalDate(realToday);
          setCalYear(dt.getFullYear());
          setCalMonth(dt.getMonth());
          void Promise.all([loadTimeline(realToday), loadRollover(realToday), loadCountdowns(realToday)]);
        } else {
          void loadCountdowns(realToday);
        }
      }
    };
    const timer = window.setInterval(checkDayRollover, 5 * 60 * 1000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkDayRollover();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [todayStr, selectedDate, loadTimeline, loadRollover, loadCountdowns]);

  const loadCliStatus = useCallback(async () => {
    const res = await apiFetch<CliStatus>('/api/ai/cli/status?models=1').catch(() => null);
    setCliStatus(res);
  }, []);

  const loadAnalytics = useCallback(async (start?: string, end?: string, refEarliest?: string | null, refLatest?: string | null, refToday?: string) => {
    const tStr = refToday || todayStr;
    const latest = refLatest !== undefined ? refLatest : latestDataDate;
    const earliest = refEarliest !== undefined ? refEarliest : earliestDataDate;
    const tYear = Number(tStr.slice(0, 4)) || new Date().getFullYear();
    const endYear = latest ? Math.max(Number(latest.slice(0, 4)) || tYear, tYear) : tYear;
    const startYear = earliest ? Math.min(Number(earliest.slice(0, 4)) || endYear, endYear) : endYear;
    const s = start || `${startYear}-01-01`;
    const e = end || `${endYear}-12-31`;
    const res = await apiFetch<AnalyticsResponse>(`/api/analytics?start=${s}&end=${e}`);
    setAnalyticsData(res);
  }, [todayStr, latestDataDate, earliestDataDate]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadTimeline(selectedDate),
      loadWeekBoard(selectedDate),
      loadMonthBoard(calYear, calMonth),
      loadPlansAndRoutines(selectedDate),
      loadMemos(),
      loadCountdowns(todayStr),
      loadProposals(),
      loadFutureTasks(todayStr),
      loadRollover(selectedDate),
      ...(calendarView === 'agenda' && (agendaRange === 'last7' || agendaRange === 'last30' || agendaRange === 'custom')
        ? [loadAgendaRange(agendaStartStr, agendaEndStr)]
        : []),
    ]);
  }, [
    selectedDate,
    calYear,
    calMonth,
    todayStr,
    calendarView,
    agendaRange,
    agendaStartStr,
    agendaEndStr,
    loadTimeline,
    loadWeekBoard,
    loadMonthBoard,
    loadAgendaRange,
    loadPlansAndRoutines,
    loadMemos,
    loadCountdowns,
    loadProposals,
    loadFutureTasks,
    loadRollover,
  ]);

  // Initial boot
  useEffect(() => {
    (async () => {
      const [h, catRes, setRes] = await Promise.all([
        apiFetch<HealthInfo>('/api/health'),
        apiFetch<{ categories: Category[]; ew_subcategories?: string[] }>('/api/categories'),
        apiFetch<{ settings: AppSettings }>('/api/settings').catch(() => ({ settings: null })),
      ]);
      setHealth(h);
      setCategories(catRes.categories);
      if (catRes.ew_subcategories?.length) setEwSubcategories(catRes.ew_subcategories);
      applyAppSettings(setRes.settings, true);
      const t = h.today || fmtLocalDate(new Date());
      setTodayStr(t);
      setEarliestDataDate(h.earliest_date || null);
      setLatestDataDate(h.latest_date || t);

      const params = new URLSearchParams(window.location.search);
      const isEmptyDb =
        (h.total_tasks || 0) === 0 &&
        (h.draft_tasks || 0) === 0 &&
        (h.active_memos || 0) === 0 &&
        (h.active_plans || 0) === 0 &&
        (h.active_routines || 0) === 0 &&
        (h.active_countdowns || 0) === 0;
      let dismissed = false;
      try {
        dismissed = localStorage.getItem('cc_onboarding_dismissed_v1') === '1';
      } catch {
        dismissed = false;
      }
      if (params.get('onboarding') === '1' || (isEmptyDb && !dismissed)) {
        setShowOnboarding(true);
      }
      const qView = params.get('view') as ViewMode | null;
      const validViews: ViewMode[] = ['timeline', 'countdowns', 'memos', 'planning', 'analytics', 'search', 'guide', 'settings'];
      const initView = qView && validViews.includes(qView) ? qView : null;
      if (initView) setView(initView);

      const qDate = params.get('date');
      const initDate = qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate) ? qDate : t;
      setSelectedDate(initDate);
      const dt = parseLocalDate(initDate);
      setCalYear(dt.getFullYear());
      setCalMonth(dt.getMonth());
      await Promise.all([
        loadTimeline(initDate),
        loadWeekBoard(initDate),
        loadMonthBoard(dt.getFullYear(), dt.getMonth()),
        loadPlansAndRoutines(initDate),
        loadMemos(),
        loadCountdowns(t),
        loadProposals(),
        loadFutureTasks(t),
        loadRollover(initDate),
        loadCliStatus(),
        initView === 'analytics' ? loadAnalytics(undefined, undefined, h.earliest_date || null, h.latest_date || t, t) : Promise.resolve(),
      ]);
    })().catch((err) => showToast(`${L('初始化失败: ', 'Init failed: ')}${err instanceof Error ? err.message : String(err)}`));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const jumpToDate = async (dateStr: string, stayOnCalendar = false) => {
    if (scrollSyncTimerRef.current !== null) {
      window.clearTimeout(scrollSyncTimerRef.current);
      scrollSyncTimerRef.current = null;
    }
    setSelectedDate(dateStr);
    const dt = parseLocalDate(dateStr);
    const changedMonth = dt.getFullYear() !== calYear || dt.getMonth() !== calMonth;
    setCalYear(dt.getFullYear());
    setCalMonth(dt.getMonth());
    setMonthScrollNonce((n) => n + 1);
    await Promise.all([
      loadTimeline(dateStr),
      loadWeekBoard(dateStr),
      loadRollover(dateStr),
      changedMonth ? loadMonthBoard(dt.getFullYear(), dt.getMonth()) : Promise.resolve(),
    ]);
    if (stayOnCalendar) {
      setMobilePane('calendar');
    }
  };

  const selectTimelineMode = (mode: TimelineMode) => {
    if (mode === '30px') {
      setTimelineCollapsed(false);
      setTimelineFitAll(false);
    } else if (mode === 'fit') {
      setTimelineCollapsed(false);
      setTimelineFitAll(true);
    } else {
      setTimelineCollapsed(true);
    }
  };

  const shiftMonth = async (delta: number) => {
    const targetFirst = fmtLocalDate(new Date(calYear, calMonth + delta, 1));
    if (targetFirst.slice(0, 7) === todayStr.slice(0, 7)) {
      await jumpToDate(todayStr, false);
      return;
    }
    await jumpToDate(addMonths(selectedDate, delta), false);
  };

  const generateDayDraft = async (openModal = true) => {
    if (batchBusy) return;
    setBatchBusy(true);
    try {
      const res = await apiFetch<{ created_count: number; skipped: unknown[] }>('/api/planning/generate-draft', {
        method: 'POST',
        body: JSON.stringify({ date: selectedDate }),
      });
      showToast(res.created_count > 0 ? L(`已为 ${selectedDate.slice(5)} 生成 ${res.created_count} 条草案`, `Generated ${res.created_count} draft(s) for ${selectedDate.slice(5)}`) : (res.skipped.length ? L('当天已命中全部 Routine 与计划草案', 'All routines & plans already drafted') : L('暂无启用的 Routine 或短期计划', 'No active routines or plans')));
      await refreshAll();
      if (openModal) setShowDraftModal(true);
    } finally {
      setBatchBusy(false);
    }
  };

  const autoScheduleSingleTask = async (t: Task) => {
    const res = await apiFetch<{ task: Task; conflicts?: { title: string; range: string }[] }>(
      `/api/tasks/${t.id}/auto-schedule`,
      { method: 'POST', body: JSON.stringify({ date: selectedDate }) }
    );
    showConflictToast(L(`已排入 ${res.task.start_time}-${res.task.end_time}`, `Scheduled ${res.task.start_time}-${res.task.end_time}`), res.conflicts);
    await refreshAll();
  };

  const autoScheduleDayTodos = async () => {
    if (batchBusy) return;
    const undone = dayUnscheduled.filter((t) => t.status !== 'done');
    if (undone.length === 0) return;
    setBatchBusy(true);
    try {
      for (const t of undone) {
        await apiFetch(`/api/tasks/${t.id}/auto-schedule`, {
          method: 'POST',
          body: JSON.stringify({ date: selectedDate }),
        });
      }
      showToast(L(`已将 ${undone.length} 项待办{L('自动排', 'Fit')}入今日空档`, `Auto-scheduled ${undone.length} to-do(s) into free slots`));
      await refreshAll();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleCreateMemo = async (payload: {
    title?: string;
    content: string;
    date?: string | null;
    category_code?: string | null;
    tags?: string[];
    pinned?: boolean;
  }) => {
    await apiFetch('/api/memos', { method: 'POST', body: JSON.stringify(payload) });
    showToast(L('已记下备忘', 'Memo saved'));
    await loadMemos();
  };

  const handleTogglePinMemo = async (memo: Memo) => {
    await apiFetch(`/api/memos/${memo.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !memo.pinned }),
    });
    await loadMemos();
  };

  const handleToggleArchiveMemo = async (memo: Memo) => {
    await apiFetch(`/api/memos/${memo.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ archived: !memo.archived }),
    });
    showToast(memo.archived ? L('已还原备忘', 'Memo restored') : L('已归档备忘', 'Memo archived'));
    await loadMemos();
  };

  const handleDeleteMemo = async (memo: Memo) => {
    await apiFetch(`/api/memos/${memo.id}`, { method: 'DELETE' });
    showToast(L('已删除备忘', 'Memo deleted'), L('撤销', 'Undo'), async () => {
      await apiFetch(`/api/memos/${memo.id}/restore`, { method: 'POST' });
      showToast(L('已恢复备忘', 'Memo restored'));
      await loadMemos();
    });
    await loadMemos();
  };

  const handleSnoozeMemo = async (memo: Memo, days = 3) => {
    await apiFetch(`/api/memos/${memo.id}/snooze`, {
      method: 'POST',
      body: JSON.stringify({ days }),
    });
    showToast(L(`已延后 ${days} 天再提醒`, `Snoozed for ${days} days`));
    await loadMemos();
  };

  const handleReviewMemo = async (memo: Memo) => {
    const res = await apiFetch<{ memo: Memo }>(`/api/memos/${memo.id}/review`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const nextDue = res.memo?.next_remind_at;
    showToast(nextDue ? L(`已复查，下次提醒：${nextDue.slice(5)}`, `Reviewed · next ${nextDue.slice(5)}`) : L('已标记为已复查', 'Marked as reviewed'));
    await loadMemos();
  };

  const handleUpdateMemoContent = async (memo: Memo, nextContent: string) => {
    await apiFetch(`/api/memos/${memo.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ content: nextContent, tags: memo.tags }),
    });
    await loadMemos();
  };

  const handleBatchMemos = async (action: string, ids: number[], tag?: string) => {
    const res = await apiFetch<{ count: number }>('/api/memos/batch', {
      method: 'POST',
      body: JSON.stringify({ action, ids, ...(tag ? { tag } : {}) }),
    });
    const labelMap: Record<string, string> = {
      archive: `已{L('归档', 'Archive')} ${res.count} 条备忘`,
      unarchive: L(`已还原 ${res.count} 条备忘`, `Restored ${res.count} memo(s)`),
      delete: L(`已删除 ${res.count} 条备忘`, `Deleted ${res.count} memo(s)`),
      add_tag: L(`已为 ${res.count} 条备忘添加 #${tag || ''}`, `Tagged ${res.count} memo(s) #${tag || ''}`),
      remove_tag: L(`已从 ${res.count} 条备忘移除 #${tag || ''}`, `Removed #${tag || ''} from ${res.count} memo(s)`),
    };
    showToast(labelMap[action] || L(`已处理 ${res.count} 条备忘`, `Updated ${res.count} memo(s)`));
    await loadMemos();
  };

  const handleManageMemoTag = async (payload: { action: 'rename' | 'merge' | 'delete'; from_tag: string; to_tag?: string }) => {
    const res = await apiFetch<{ affected_memos: number; preset_tags: string[] }>('/api/memos/tags/manage', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (Array.isArray(res.preset_tags)) {
      setPresetTags(res.preset_tags);
    }
    const opLabel = payload.action === 'delete' ? L('删除', 'deleted') : payload.action === 'merge' ? L('合并', 'merged') : L('重命名', 'renamed');
    showToast(L(`标签${opLabel}完成（更新 ${res.affected_memos} 条备忘）`, `Tag ${opLabel} (${res.affected_memos} memo(s) updated)`));
    await loadMemos();
  };

  const handleLoadMoreMemos = async () => {
    const nextLim = memosLimit + 200;
    setMemosLimit(nextLim);
    await loadMemos(nextLim);
  };

  const cleanupConvertedSourceMemo = async (label: string) => {
    const src = pendingConvertMemo;
    setPendingConvertMemo(null);
    if (!src) {
      showToast(label);
      await refreshAll();
      return;
    }
    await apiFetch(`/api/memos/${src.id}`, { method: 'DELETE' });
    showToast(L(`${label}，并已清理原备忘`, `${label}; original memo removed`), L('撤销清理', 'Undo'), async () => {
      await apiFetch(`/api/memos/${src.id}/restore`, { method: 'POST' });
      showToast(L('已恢复原备忘', 'Memo restored'));
      await loadMemos();
    });
    await refreshAll();
  };

  const openConvertMemoToRoutine = (memo: Memo) => {
    const firstLine = (String(memo.content || '').split(/\r?\n/).find((l) => l.trim()) || memo.content || '').trim();
    setPendingConvertMemo(memo);
    setRoutineModalData({
      title: memo.title || firstLine.slice(0, 60),
      freq_type: 'daily',
      days_of_week: [],
      category_code: memo.category_code || null,
      notes: memo.content,
    });
  };

  const openConvertMemoToPlan = (memo: Memo) => {
    const firstLine = (String(memo.content || '').split(/\r?\n/).find((l) => l.trim()) || memo.content || '').trim();
    setPendingConvertMemo(memo);
    setPlanModalData({
      horizon: 'short',
      plan: {
        title: memo.title || firstLine.slice(0, 60),
        horizon: 'short',
        category_code: memo.category_code || null,
        target_date: memo.date || null,
        notes: memo.content,
      },
    });
  };

  const openConvertMemoToCountdown = (memo: Memo) => {
    const firstLine = (String(memo.content || '').split(/\r?\n/).find((l) => l.trim()) || memo.content || '').trim();
    setPendingConvertMemo(memo);
    setCountdownModalData({
      kind: 'once',
      title: memo.title || firstLine.slice(0, 60),
      target_date: memo.date || memo.next_remind_at || todayStr,
      category_code: memo.category_code || null,
      notes: memo.content,
    });
  };

  const handleConvertMemoToTask = async (memo: Memo) => {
    const targetDate = memo.date || selectedDate;
    await apiFetch(`/api/memos/${memo.id}/to-task`, {
      method: 'POST',
      body: JSON.stringify({ date: targetDate, cleanup_mode: 'soft_delete' }),
    });
    showToast(L(`已转入 ${targetDate.slice(5)} 待办并清理原备忘`, `Moved to ${targetDate.slice(5)} to-do; memo removed`), L('撤销清理', 'Undo'), async () => {
      await apiFetch(`/api/memos/${memo.id}/restore`, { method: 'POST' });
      showToast(L('已恢复原备忘', 'Memo restored'));
      await loadMemos();
    });
    await refreshAll();
  };

  const handleApproveProposal = async (proposal: AiProposal, payloadPatch?: Record<string, unknown>) => {
    await apiFetch(`/api/ai/proposals/${proposal.id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payloadPatch ? { payload: payloadPatch } : {}),
    });
    showToast(L('已确认落库', 'Approved & applied'));
    await refreshAll();
  };

  const handleRejectProposal = async (proposal: AiProposal) => {
    await apiFetch(`/api/ai/proposals/${proposal.id}/reject`, { method: 'POST' });
    showToast(L('已拒绝变更提案', 'Proposal rejected'));
    await loadProposals();
  };

  const handleBatchProposals = async (decision: 'approve' | 'reject') => {
    const ids = pendingProposals.map((p) => p.id);
    if (!ids.length) return;
    await apiFetch('/api/ai/proposals/batch', {
      method: 'POST',
      body: JSON.stringify({ ids, decision }),
    });
    showToast(decision === 'approve' ? L(`已{L('批量确认', 'Review All')} ${ids.length} 项变更`, `Approved ${ids.length} proposals`) : L(`已批量拒绝 ${ids.length} 项变更`, `Rejected ${ids.length} proposals`));
    await refreshAll();
  };

  const dueCountdowns = useMemo(
    () => countdowns.filter((c) => c.status === 'active' && (c.urgency === 'overdue' || c.urgency === 'due_today' || c.urgency === 'soon')),
    [countdowns]
  );

  const dayAllTasks = tasksByDate[selectedDate] || [];
  const dayConfirmed = dayAllTasks.filter((t) => t.confirm_state !== 'draft');
  const dayDrafts = dayAllTasks.filter((t) => t.confirm_state === 'draft');
  const dayUnscheduled = dayConfirmed.filter((t) => t.start_min === null);
  const undoneUnscheduledCount = dayUnscheduled.filter((t) => t.status !== 'done').length;
  const dayFreeSlots = freeSlotsByDate[selectedDate] || [];
  const dayFreeMin = dayFreeSlots.reduce((acc, s) => acc + s.duration_min, 0);
  const dayEvents = eventsByDate[selectedDate] || [];
  const reviewBadgeCount =
    pendingProposals.length +
    dayDrafts.length +
    undoneUnscheduledCount +
    dueCountdowns.length +
    pendingReviewMemos.length;

  const dayOccupancy = computeDayOccupancy(dayConfirmed);
  const totalConfirmedMin = dayOccupancy.total_minutes;
  const dayOverlapMin = dayOccupancy.overlap_minutes || 0;
  const dayCrossCatOverlapMin = dayOccupancy.cross_category_overlap_minutes || 0;
  const dayCategorySumMin = dayOccupancy.category_sum_minutes || 0;
  const doneCnt = dayConfirmed.filter((t) => t.status === 'done').length;
  const energyBarTotalMin = totalConfirmedMin + dayFreeMin;
  const sortedCatMins: [string, number][] = (dayOccupancy.byCategory || [])
    .filter((c: any) => c.minutes > 0)
    .map((c: any) => [c.code === 'UNCATEGORIZED' ? 'OTHER' : c.code, c.minutes]);
  const barScale =
    dayCategorySumMin > totalConfirmedMin && dayCategorySumMin > 0
      ? totalConfirmedMin / dayCategorySumMin
      : 1;

  const switchView = (next: ViewMode) => {
    setView(next);
    setMobilePane('calendar');
    setMobileNavOpen(false);
    if (next === 'countdowns') {
      void loadCountdowns(todayStr);
      void loadFutureTasks(todayStr);
    }
    if (next === 'memos') void loadMemos();
    if (next === 'planning') void loadPlansAndRoutines(selectedDate);
    if (next === 'analytics') void loadAnalytics();
  };

  useEffect(() => {
    if (!mobileNavOpen && !navExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mobileNavOpen) setMobileNavOpen(false);
      else if (navExpanded && window.innerWidth < 1024) setNavExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, navExpanded]);

  const navItems: { id: ViewMode; label: string; icon: typeof Calendar; badge?: number }[] = [
    { id: 'timeline', label: L('日历总览', 'Calendar'), icon: Calendar },
    { id: 'memos', label: L('备忘录', 'Memos'), icon: StickyNote, badge: pendingReviewMemos.length || undefined },
    { id: 'countdowns', label: L('倒计时', 'Countdowns'), icon: Clock, badge: dueCountdowns.length || undefined },
    { id: 'planning', label: L('规划', 'Plans'), icon: Target, badge: dayDrafts.length || undefined },
    { id: 'analytics', label: L('精力复盘', 'Analytics'), icon: BarChart3 },
    { id: 'search', label: L('历史记忆', 'Search'), icon: Search },
  ];

  const viewTitle =
    view === 'settings'
      ? L('全局设置', 'Settings')
      : view === 'guide'
        ? L('使用说明', 'User Guide')
        : (navItems.find((n) => n.id === view)?.label || 'ChronoCore');

  // Android hardware back / edge-swipe back navigation handler
  useEffect(() => {
    window.__CHRONO_BACK__ = (): boolean => {
      if (taskModalData) { setTaskModalData(null); return true; }
      if (memoModalData) { setMemoModalData(null); return true; }
      if (memoConvertTarget) { setMemoConvertTarget(null); return true; }
      if (showDraftModal) { setShowDraftModal(false); return true; }
      if (showRolloverModal) { setShowRolloverModal(false); return true; }
      if (routineModalData) { setRoutineModalData(null); setPendingConvertMemo(null); return true; }
      if (planModalData) { setPlanModalData(null); setPendingConvertMemo(null); return true; }
      if (countdownModalData) { setCountdownModalData(null); setPendingConvertMemo(null); return true; }
      if (mobileNavOpen) { setMobileNavOpen(false); return true; }
      if (navExpanded) { setNavExpanded(false); return true; }
      if (mobilePane === 'workbench') { setMobilePane('calendar'); return true; }
      if (view !== 'timeline') { setView('timeline'); return true; }
      return false;
    };
    return () => {
      delete window.__CHRONO_BACK__;
    };
  }, [
    taskModalData,
    memoModalData,
    memoConvertTarget,
    showDraftModal,
    showRolloverModal,
    routineModalData,
    planModalData,
    countdownModalData,
    mobileNavOpen,
    navExpanded,
    mobilePane,
    view,
  ]);

  return (
    <div className="cc-safe-shell flex flex-col sm:flex-row h-screen h-[100dvh] overflow-hidden bg-[var(--bg)] text-[var(--fg)]">
      {/* FAR-LEFT COLLAPSIBLE NAVIGATION RAIL (Tablet / Foldable / Desktop >=640px) */}
      {/* On 640px..1023px, expanded rail overlays instead of squeezing Calendar/AI */}
      {navExpanded && (
        <>
          <div
            className="hidden sm:block lg:hidden fixed inset-0 z-40 bg-black/35"
            onClick={() => setNavExpanded(false)}
          />
          <div className="hidden sm:block lg:hidden w-[2.75rem] shrink-0" aria-hidden="true" />
        </>
      )}
      <aside
        id="navRail"
        className={`hidden sm:flex flex-col shrink-0 bg-[var(--sidebar)] border-r border-[var(--border)] py-2 overflow-y-auto transition-[width] duration-150 ${
          navExpanded
            ? 'fixed inset-y-0 left-0 z-50 lg:relative lg:z-30 shadow-[var(--shadow)] lg:shadow-none w-[10.5rem] px-2 items-stretch'
            : 'relative z-30 w-[2.75rem] px-1 items-center'
        }`}
      >
        <div className={`flex items-center gap-1.5 pb-2 mb-2 border-b border-[var(--border-subtle)] ${navExpanded ? 'justify-between px-1' : 'justify-center flex-col gap-2'}`}>
          {navExpanded && (
            <div className="flex items-center gap-1.5 font-bold text-[0.86rem] truncate">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)] shrink-0" />
              <span className="truncate">ChronoCore</span>
            </div>
          )}
          {!navExpanded && (
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)]" title="ChronoCore" />
          )}
          <button
            type="button"
            onClick={() => setNavExpanded((v) => !v)}
            className="cc-btn cc-btn-ghost !p-1.5"
            title={navExpanded ? L('收起侧边栏', 'Collapse sidebar') : L('展开侧边栏', 'Expand sidebar')}
          >
            {navExpanded ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>
        </div>

        {navExpanded && health && (
          <div className="text-[0.64rem] text-[var(--fg-muted)] bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 mb-2 truncate tabular-nums">
            {health.total_days}{L('天 · ', 'd · ')}{health.total_tasks}{L('条', ' tasks')}
          </div>
        )}

        <nav className="flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchView(item.id)}
                title={item.label}
                className={`relative flex items-center rounded-lg cc-t-ui cursor-pointer transition ${
                  navExpanded ? 'gap-2 px-2.5 py-2 justify-start' : 'w-9 h-9 justify-center'
                } ${
                  active
                    ? 'bg-[var(--primary-soft)] text-[var(--primary)] font-semibold'
                    : 'text-[var(--fg-muted)] hover:bg-[var(--card)] hover:text-[var(--fg)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {navExpanded && <span className="truncate">{item.label}</span>}
                {item.badge ? (
                  <span
                    className={`${
                      navExpanded ? 'ml-auto' : 'absolute -top-0.5 -right-0.5'
                    } min-w-[1rem] h-4 px-1 inline-flex items-center justify-center text-[0.58rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className={`mt-auto flex flex-col gap-1.5 pt-2 border-t border-[var(--border)] ${navExpanded ? 'items-stretch' : 'items-center'}`}>
          <button
            type="button"
            onClick={() => setTaskModalData({ date: selectedDate, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' })}
            title={L('新建日程', 'New Event')}
            className={`cc-btn cc-btn-primary ${navExpanded ? 'w-full justify-center py-1.5' : '!p-0 w-9 h-9'}`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {navExpanded && <span>{L('新建日程', 'New Event')}</span>}
          </button>
          <button
            type="button"
            onClick={() => setShowRolloverModal(true)}
            title={rolloverTasks.length > 0 ? L(`未完成顺延（近 7 天 ${rolloverTasks.length} 项）`, `Rollover (${rolloverTasks.length} overdue)`) : L('未完成顺延（近 7 天）', 'Rollover (last 7d)')}
            className={`relative cc-btn cc-btn-ghost ${navExpanded ? 'w-full justify-start px-2.5 py-1.5' : '!p-0 w-9 h-9'} ${rolloverTasks.length > 0 ? 'text-[var(--amber)]' : ''}`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            {navExpanded && <span>{L('未完成顺延', 'Rollover')}</span>}
            {rolloverTasks.length > 0 && (
              <span
                className={`${
                  navExpanded ? 'ml-auto' : 'absolute -top-0.5 -right-0.5'
                } min-w-[1rem] h-4 px-1 inline-flex items-center justify-center text-[0.58rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]`}
              >
                {rolloverTasks.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => switchView('guide')}
            title={L('使用说明', 'User Guide')}
            className={`cc-btn cc-btn-ghost ${navExpanded ? 'w-full justify-start px-2.5 py-1.5' : '!p-0 w-9 h-9'} ${view === 'guide' ? '!bg-[var(--primary-soft)] !text-[var(--primary)]' : ''}`}
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            {navExpanded && <span>{L('使用说明', 'User Guide')}</span>}
          </button>
          <button
            type="button"
            onClick={() => switchView('settings')}
            title={L('全局设置', 'Settings')}
            className={`cc-btn cc-btn-ghost ${navExpanded ? 'w-full justify-start px-2.5 py-1.5' : '!p-0 w-9 h-9'} ${view === 'settings' ? '!bg-[var(--primary-soft)] !text-[var(--primary)]' : ''}`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {navExpanded && <span>{L('设置', 'Settings')}</span>}
          </button>
        </div>
      </aside>

      {/* NARROW MOBILE SLIDE-OVER DRAWER (<640px) */}
      {mobileNavOpen && (
        <div className="sm:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/45" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-[13rem] max-w-[78vw] h-full bg-[var(--sidebar)] border-r border-[var(--border)] p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pl-[calc(0.75rem+env(safe-area-inset-left))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex flex-col gap-2 overflow-y-auto shadow-[var(--shadow)]">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5 font-bold text-[0.9rem]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)]" />
                <span>ChronoCore</span>
              </div>
              <button type="button" onClick={() => setMobileNavOpen(false)} className="cc-btn cc-btn-ghost !p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            {health && (
              <div className="text-[0.68rem] text-[var(--fg-muted)] bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 tabular-nums">
                {health.total_days}{L('天 · ', 'd · ')}{health.total_tasks}{L('条', ' tasks')}
              </div>
            )}
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = mobilePane === 'calendar' && view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchView(item.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-[0.8rem] font-medium cursor-pointer ${
                      active
                        ? 'bg-[var(--primary-soft)] text-[var(--primary)] font-semibold'
                        : 'text-[var(--fg-muted)] hover:bg-[var(--card)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                    {item.badge ? (
                      <span className="ml-auto px-1.5 text-[0.62rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]">{item.badge}</span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
            <div className="mt-auto flex flex-col gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setTaskModalData({ date: selectedDate, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' });
                }}
                className="cc-btn cc-btn-primary w-full py-2"
              >
                <Plus className="w-4 h-4" /> {L('新建日程', 'New Event')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShowRolloverModal(true);
                }}
                className="cc-btn cc-btn-ghost w-full justify-start px-2.5 py-2"
              >
                <RotateCcw className="w-4 h-4" /> {L('未完成顺延', 'Rollover')}
                {rolloverTasks.length > 0 && (
                  <span className="ml-auto px-1.5 text-[0.62rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]">
                    {rolloverTasks.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  switchView('guide');
                }}
                className="cc-btn cc-btn-ghost w-full justify-start px-2.5 py-2"
              >
                <HelpCircle className="w-4 h-4" /> {L('使用说明', 'User Guide')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  switchView('settings');
                }}
                className="cc-btn cc-btn-ghost w-full justify-start px-2.5 py-2"
              >
                <Settings className="w-4 h-4" /> {L('全局设置', 'Settings')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* MAIN CONTENT WRAPPER (flush to top) */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {/* Slim Mobile Header on non-timeline views OR Review/AI pane (<640px) */}
        {(mobilePane === 'workbench' || view !== 'timeline') && (
          <div className="flex sm:hidden items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--sidebar)] border-b border-[var(--border)] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                title={L('打开功能菜单', 'Open menu')}
                aria-label={L('打开功能菜单', 'Open menu')}
                className="relative cc-btn cc-btn-ghost !p-1.5 shrink-0"
              >
                <Menu className="w-4 h-4" />
                {rolloverTasks.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[0.9rem] h-3.5 px-1 inline-flex items-center justify-center text-[0.55rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]">
                    {rolloverTasks.length}
                  </span>
                )}
              </button>
              <strong className="cc-t-h1 truncate">
                {mobilePane === 'workbench'
                  ? (ftab === 'review' ? L(`审核 · ${selectedDate.slice(5)}`, `Review · ${selectedDate.slice(5)}`) : L(`AI 规划 · ${selectedDate.slice(5)}`, `AI · ${selectedDate.slice(5)}`))
                  : viewTitle}
              </strong>
            </div>
            {!(mobilePane === 'calendar' && view === 'memos') && (
              <button
                type="button"
                onClick={() => setTaskModalData({ date: selectedDate, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' })}
                className="cc-btn cc-btn-primary !py-1 !px-2 !text-[0.72rem] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> {L('新建', 'Add')}
              </button>
            )}
          </div>
        )}

        {/* GLOBAL 2-PANE WORKBENCH (Left switches across all 5 views; Right global drawer stays mounted for AI & Review) */}
        <div
          id="workbench"
          className={`relative cc-workbench flex-1 ${rightCollapsed ? 'expand-calendar' : ''}`}
        >
          {/* LEFT MAIN AREA: Active View */}
          <div
            id="leftMainCol"
            className={`${mobilePane === 'calendar' ? 'flex flex-1 min-h-0' : 'hidden sm:flex min-h-0'} [container-type:inline-size] flex-col overflow-hidden ${rightCollapsed ? '' : 'sm:border-r-[3px] sm:border-[color-mix(in_oklab,var(--primary)_32%,var(--border))]'} bg-[var(--bg)] min-w-0`}
          >
            {view === 'timeline' && (() => {
              const controlPosition: 'middle' | 'bottom' =
                calendarView === 'basic' && !timelineCollapsed ? 'middle' : 'bottom';
              const dayTimedCount = dayAllTasks.filter((t) => t.start_min !== null).length;
              const controlBar = (
                <CalendarControlBar
                  calendarView={calendarView}
                  agendaRange={agendaRange}
                  todayStr={todayStr}
                  selectedDate={selectedDate}
                  timelineCollapsed={timelineCollapsed}
                  timelineFitAll={timelineFitAll}
                  monthDensity={monthDensity}
                  showLunar={showLunar}
                  position={controlPosition}
                  onToggleShowLunar={(next) => void handleToggleShowLunar(next)}
                  onChangeCalendarView={setCalendarView}
                  onChangeAgendaRange={setAgendaRange}
                  onChangeMonthDensity={setMonthDensity}
                  onSelectTimelineMode={selectTimelineMode}
                  onShiftMonth={shiftMonth}
                  onShiftPrevMinor={() => {
                    if (calendarView === 'agenda' && agendaRange === 'custom') {
                      const span = Math.max(1, diffDays(agendaStartStr, agendaEndStr) + 1);
                      setAgendaCustomStart(addDays(agendaStartStr, -span));
                      setAgendaCustomEnd(addDays(agendaEndStr, -span));
                      return;
                    }
                    const step =
                      calendarView === 'week' || (calendarView === 'agenda' && (agendaRange === 'week' || agendaRange === 'last7'))
                        ? -7
                        : calendarView === 'agenda' && agendaRange === 'last30'
                          ? -30
                          : -1;
                    void jumpToDate(addDays(selectedDate, step), false);
                  }}
                  onShiftNextMinor={() => {
                    if (calendarView === 'agenda' && agendaRange === 'custom') {
                      const span = Math.max(1, diffDays(agendaStartStr, agendaEndStr) + 1);
                      setAgendaCustomStart(addDays(agendaStartStr, span));
                      setAgendaCustomEnd(addDays(agendaEndStr, span));
                      return;
                    }
                    const step =
                      calendarView === 'week' || (calendarView === 'agenda' && (agendaRange === 'week' || agendaRange === 'last7'))
                        ? 7
                        : calendarView === 'agenda' && agendaRange === 'last30'
                          ? 30
                          : 1;
                    void jumpToDate(addDays(selectedDate, step), false);
                  }}
                  onJumpToday={() => void jumpToDate(todayStr, false)}
                  onQuickAdd={() => setTaskModalData({ date: selectedDate, start_min: 9 * 60, end_min: 10 * 60, status: 'todo' })}
                  onOpenMobileNav={() => setMobileNavOpen(true)}
                  mobileNavBadge={rolloverTasks.length || undefined}
                />
              );

              return (
                <>
                  <CalendarInfoBar
                    calendarView={calendarView}
                    agendaRange={agendaRange}
                    agendaStart={agendaStartStr}
                    agendaEnd={agendaEndStr}
                    todayStr={todayStr}
                    selectedDate={selectedDate}
                    calYear={calYear}
                    calMonth={calMonth}
                    showLunar={showLunar}
                    dayTimedCount={dayTimedCount}
                    dayConfirmedMin={totalConfirmedMin}
                    dayUnscheduledCount={dayUnscheduled.length}
                    dayDraftCount={dayDrafts.length}
                    onJumpToday={() => void jumpToDate(todayStr, false)}
                  />

                  {calendarView === 'basic' && (
                    <>
                      <div className={timelineCollapsed ? 'flex flex-col flex-1 min-h-0 overflow-hidden' : 'flex flex-col flex-[4] min-h-0 overflow-hidden'}>
                        <MonthBoard
                          todayStr={todayStr}
                          selectedDate={selectedDate}
                          calYear={calYear}
                          calMonth={calMonth}
                          monthTasksByDate={monthTasksByDate}
                          activePlans={activePlans}
                          catMap={catMap}
                          showLunar={showLunar}
                          weekStart={weekStart}
                          scrollNonce={monthScrollNonce}
                          onSelectDate={(d) => jumpToDate(d, false)}
                          onOpenPlan={(p) => setPlanModalData({ plan: p, horizon: p.horizon })}
                          onVisibleRangeChange={handleVisibleRangeChange}
                          onVisibleMonthChange={handleVisibleMonthChange}
                        />
                      </div>

                      {controlBar}

                      {!timelineCollapsed && (
                        <div className="flex flex-col flex-[1] min-h-[8.5rem] overflow-hidden">
                          <HorizontalTimeline
                            todayStr={todayStr}
                            selectedDate={selectedDate}
                            timelineStartMin={timelineStartMin}
                            timelineEndMin={timelineEndMin}
                            tasks={dayAllTasks}
                            events={dayEvents}
                            showEvents={showEvents}
                            isDark={isDark}
                            catMap={catMap}
                            fitAll={timelineFitAll}
                            hideHeader
                            onOpenTask={(t) => setTaskModalData(t)}
                            onToggleDone={async (t, done) => {
                              await apiFetch(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: done ? 'done' : 'todo' }) });
                              await refreshAll();
                            }}
                            onConfirmDraft={async (t) => {
                              await apiFetch('/api/planning/confirm', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                              showToast(`${L('已确认：', 'Confirmed: ')}${t.title}`);
                              await refreshAll();
                            }}
                            onDiscardDraft={async (t) => {
                              await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                              showToast(`${L('已跳过：', 'Skipped: ')}${t.title}`);
                              await refreshAll();
                            }}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {calendarView === 'month' && (
                    <>
                      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                        <MonthBoard
                          todayStr={todayStr}
                          selectedDate={selectedDate}
                          calYear={calYear}
                          calMonth={calMonth}
                          monthTasksByDate={monthTasksByDate}
                          activePlans={activePlans}
                          catMap={catMap}
                          expanded
                          expandedMode={monthDensity}
                          showLunar={showLunar}
                          weekStart={weekStart}
                          scrollNonce={monthScrollNonce}
                          onSelectDate={(d) => jumpToDate(d, false)}
                          onOpenTask={(t) => setTaskModalData(t)}
                          onOpenPlan={(p) => setPlanModalData({ plan: p, horizon: p.horizon })}
                          onVisibleRangeChange={handleVisibleRangeChange}
                          onVisibleMonthChange={handleVisibleMonthChange}
                        />
                      </div>
                      {controlBar}
                    </>
                  )}

                  {calendarView === 'week' && (
                    <>
                      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                        <WeekBoard
                          todayStr={todayStr}
                          selectedDate={selectedDate}
                          timelineStartMin={timelineStartMin}
                          timelineEndMin={timelineEndMin}
                          tasksByDate={weekTasksByDate}
                          eventsByDate={weekEventsByDate}
                          activePlans={activePlans}
                          showEvents={showEvents}
                          showLunar={showLunar}
                          weekStart={weekStart}
                          isDark={isDark}
                          catMap={catMap}
                          onSelectDate={(d) => jumpToDate(d, false)}
                          onOpenTask={(t) => setTaskModalData(t)}
                          onToggleDone={async (t, done) => {
                            await apiFetch(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: done ? 'done' : 'todo' }) });
                            await refreshAll();
                          }}
                        />
                      </div>
                      {controlBar}
                    </>
                  )}

                  {calendarView === 'day' && (
                    <>
                      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                        <DayTimeline
                          todayStr={todayStr}
                          selectedDate={selectedDate}
                          timelineStartMin={timelineStartMin}
                          timelineEndMin={timelineEndMin}
                          tasks={dayAllTasks}
                          events={dayEvents}
                          activePlans={activePlans}
                          showEvents={showEvents}
                          showLunar={showLunar}
                          isDark={isDark}
                          catMap={catMap}
                          onOpenTask={(t) => setTaskModalData(t)}
                          onToggleDone={async (t, done) => {
                            await apiFetch(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: done ? 'done' : 'todo' }) });
                            await refreshAll();
                          }}
                          onConfirmDraft={async (t) => {
                            await apiFetch('/api/planning/confirm', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                            showToast(`${L('已确认：', 'Confirmed: ')}${t.title}`);
                            await refreshAll();
                          }}
                          onDiscardDraft={async (t) => {
                            await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                            showToast(`${L('已跳过：', 'Skipped: ')}${t.title}`);
                            await refreshAll();
                          }}
                        />
                      </div>
                      {controlBar}
                    </>
                  )}

                  {calendarView === 'agenda' && (
                    <>
                      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                        <AgendaView
                          todayStr={todayStr}
                          selectedDate={selectedDate}
                          range={agendaRange}
                          startDate={agendaStartStr}
                          endDate={agendaEndStr}
                          timelineStartMin={timelineStartMin}
                          timelineEndMin={timelineEndMin}
                          tasksByDate={
                            agendaRange === 'day'
                              ? tasksByDate
                              : agendaRange === 'week'
                                ? weekTasksByDate
                                : agendaTasksByDate
                          }
                          eventsByDate={
                            agendaRange === 'day'
                              ? eventsByDate
                              : agendaRange === 'week'
                                ? weekEventsByDate
                                : agendaEventsByDate
                          }
                          activePlans={activePlans}
                          showEvents={showEvents}
                          showLunar={showLunar}
                          loading={agendaLoading}
                          isDark={isDark}
                          catMap={catMap}
                          onSelectDate={(d) => jumpToDate(d, false)}
                          onChangeRange={setAgendaRange}
                          onChangeCustomRange={(s, e) => {
                            setAgendaCustomStart(s);
                            setAgendaCustomEnd(e);
                          }}
                          onOpenTask={(t) => setTaskModalData(t)}
                          onToggleDone={async (t, done) => {
                            await apiFetch(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: done ? 'done' : 'todo' }) });
                            await refreshAll();
                          }}
                          onConfirmDraft={async (t) => {
                            await apiFetch('/api/planning/confirm', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                            showToast(`${L('已确认：', 'Confirmed: ')}${t.title}`);
                            await refreshAll();
                          }}
                          onDiscardDraft={async (t) => {
                            await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ ids: [t.id] }) });
                            showToast(`${L('已跳过：', 'Skipped: ')}${t.title}`);
                            await refreshAll();
                          }}
                        />
                      </div>
                      {controlBar}
                    </>
                  )}
                </>
              );
            })()}

            {view === 'countdowns' && (
              <CountdownsView
                todayStr={todayStr}
                countdowns={countdowns}
                categories={categories}
                catMap={catMap}
                plans={plans}
                futureTasks={futureTasks}
                isDark={isDark}
                onChanged={refreshAll}
                onJumpDate={(d) => { setView('timeline'); void jumpToDate(d, true); }}
                onToast={showToast}
              />
            )}

            {view === 'memos' && (
              <MemosView
                selectedDate={selectedDate}
                memos={memos}
                memosTotal={memosTotal}
                pendingReviewMemos={pendingReviewMemos}
                categories={categories}
                catMap={catMap}
                presetTags={presetTags}
                isDark={isDark}
                onCreateMemo={handleCreateMemo}
                onEditMemo={(m) => setMemoModalData(m)}
                onTogglePin={handleTogglePinMemo}
                onToggleArchive={handleToggleArchiveMemo}
                onDeleteMemo={handleDeleteMemo}
                onConvertToTask={handleConvertMemoToTask}
                onConvertToSchedule={(m) => setMemoConvertTarget(m)}
                onConvertToRoutine={openConvertMemoToRoutine}
                onConvertToPlan={openConvertMemoToPlan}
                onConvertToCountdown={openConvertMemoToCountdown}
                onSnoozeMemo={handleSnoozeMemo}
                onReviewMemo={handleReviewMemo}
                onUpdateMemoContent={handleUpdateMemoContent}
                onBatchMemos={handleBatchMemos}
                onManageTag={handleManageMemoTag}
                onLoadMoreMemos={handleLoadMoreMemos}
                onJumpDate={(d) => { setView('timeline'); void jumpToDate(d, true); }}
              />
            )}

            {view === 'planning' && (
              <PlanningView
                selectedDate={selectedDate}
                plans={plans}
                routines={routines}
                catMap={catMap}
                isDark={isDark}
                showArchived={showArchivedPlans}
                onToggleArchived={setShowArchivedPlans}
                onAddPlan={(horizon) => setPlanModalData({ plan: {}, horizon })}
                onEditPlan={(plan) => setPlanModalData({ plan, horizon: plan.horizon })}
                onSchedulePlan={async (p) => {
                  const res = await apiFetch<{ task: Task; conflicts?: { title: string; range: string }[] }>(`/api/plans/${p.id}/schedule`, {
                    method: 'POST',
                    body: JSON.stringify({ date: selectedDate }),
                  });
                  showConflictToast(L(`已排入草案 ${res.task.start_time}-${res.task.end_time}`, `Drafted ${res.task.start_time}-${res.task.end_time}`), res.conflicts);
                  await refreshAll();
                }}
                onAddRoutine={(kind) =>
                  setRoutineModalData(
                    kind === 'daily'
                      ? { freq_type: 'daily', days_of_week: [] }
                      : { freq_type: 'weekly', days_of_week: [parseLocalDate(selectedDate).getDay()] }
                  )
                }
                onEditRoutine={(r) => setRoutineModalData(r)}
                onToggleRoutineActive={async (r, active) => {
                  await apiFetch(`/api/routines/${r.id}`, { method: 'PATCH', body: JSON.stringify({ active }) });
                  await loadPlansAndRoutines(selectedDate);
                }}
                onGenDay={() => generateDayDraft(true)}
              />
            )}

            {view === 'analytics' && (
              <AnalyticsView
                data={analyticsData}
                earliestDataDate={earliestDataDate}
                latestDataDate={latestDataDate || todayStr}
                todayStr={todayStr}
                onLoad={(s, e) => void loadAnalytics(s, e)}
                onRenameCategory={async (code, name) => {
                  await apiFetch(`/api/categories/${code}`, { method: 'PATCH', body: JSON.stringify({ name }) });
                  const catRes = await apiFetch<{ categories: Category[] }>('/api/categories');
                  setCategories(catRes.categories);
                  showToast(L(`已更新 #${code} 名称`, `Renamed #${code}`));
                  await loadAnalytics();
                }}
                onJumpDate={(d) => { setView('timeline'); jumpToDate(d, true); }}
              />
            )}

            {view === 'search' && (
              <SearchView
                categories={categories}
                catMap={catMap}
                presetTags={presetTags}
                refreshKey={memoRefreshKey}
                isDark={isDark}
                onJumpDate={(d) => { setView('timeline'); jumpToDate(d, true); }}
                onEditMemo={(m) => setMemoModalData(m)}
                onOpenMemos={() => switchView('memos')}
              />
            )}

            {view === 'guide' && (
              <UserGuideView
                onOpenSettings={() => switchView('settings')}
                onOpenOnboarding={() => setShowOnboarding(true)}
                onToast={showToast}
              />
            )}

            {view === 'settings' && (
              <SettingsView
                selectedDate={selectedDate}
                categories={categories}
                onSavedSettings={async (next) => {
                  applyAppSettings(next, false);
                  await Promise.all([loadTimeline(selectedDate), loadCliStatus(), loadMemos(), loadCountdowns(todayStr)]);
                }}
                onCategoriesChanged={async () => {
                  const catRes = await apiFetch<{ categories: Category[] }>('/api/categories');
                  setCategories(catRes.categories);
                }}
                onRestoredAny={refreshAll}
                onToast={showToast}
                onOpenOnboarding={() => setShowOnboarding(true)}
              />
            )}
          </div>

          {/* RIGHT PANE EXPAND HANDLE WHEN COLLAPSED */}
          {rightCollapsed && (
            <button
              type="button"
              onClick={() => setRightCollapsed(false)}
              title={L('展开右侧全局抽屉（AI / 审核）', 'Open Review / AI panel')}
              className="hidden sm:inline-flex items-center justify-center fixed sm:absolute right-0 top-1/2 -translate-y-1/2 z-30 w-6 h-12 rounded-l-lg bg-[var(--card)] border border-r-0 border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--card-elev)] shadow-sm cursor-pointer transition"
            >
              <PanelRightOpen className="w-3.5 h-3.5" />
            </button>
          )}

          {/* GLOBAL RIGHT DRAWER: AI + Review (Energy Detail + Drafts + Today Todos) */}
          <aside
            id="detailPane"
            className={`${
              mobilePane === 'workbench'
                ? (rightCollapsed ? 'flex flex-1 min-h-0 sm:hidden' : 'flex flex-1 min-h-0')
                : (rightCollapsed ? 'hidden' : 'hidden sm:flex min-h-0')
            } flex-col overflow-hidden bg-[var(--sidebar)] min-w-0 ${rightCollapsed ? '' : 'sm:shadow-[-4px_0_16px_rgba(0,0,0,0.22)]'}`}
          >
            <section id="rightWorkbenchSection" className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--sidebar)]">
              <div className={ftab === 'ai' ? 'flex flex-col flex-1 min-h-0 overflow-hidden' : 'hidden'}>
                <AiChatPanel
                  selectedDate={selectedDate}
                  cliStatus={cliStatus}
                  onRefreshCliStatus={loadCliStatus}
                  onMutated={refreshAll}
                  onProposalsChanged={loadProposals}
                  onToast={showToast}
                  onOpenSettings={() => switchView('settings')}
                />
              </div>

              {ftab === 'review' && (
                <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2.5">
                  {/* 0A. Due / Overdue Countdowns Alert Strip */}
                  {dueCountdowns.length > 0 && (
                    <div className="cc-card p-2.5 border-[var(--danger)]/45 bg-[var(--danger-soft)]/25 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="cc-t-h2 flex items-center gap-1.5 text-[var(--danger)]">
                          <Clock className="w-3.5 h-3.5" /> {L('临期 / 超期倒计时', 'Due Soon / Overdue')} ({dueCountdowns.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => switchView('countdowns')}
                          className="cc-t-meta text-[var(--primary)] hover:underline cursor-pointer bg-transparent border-0"
                        >
                          {L('全部 →', 'All →')}
                        </button>
                      </div>
                      {dueCountdowns.slice(0, 5).map((c) => (
                        <div key={c.id} className="flex flex-wrap items-center justify-between gap-1.5 p-1.5 rounded bg-[var(--card)] border border-[var(--border-subtle)]">
                          <div className="min-w-[8rem] flex-1">
                            <div className="cc-t-item break-words leading-snug">{c.title}</div>
                            <div className="cc-t-meta">
                              {c.group_tag} · {c.days_remaining! < 0 ? L(`超期 ${Math.abs(c.days_remaining!)} 天`, `${Math.abs(c.days_remaining!)}d overdue`) : c.days_remaining === 0 ? L('今天到期', 'Due today') : L(`剩 ${c.days_remaining} 天`, `${c.days_remaining}d left`)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 ml-auto">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/countdowns/${c.id}/checkin`, { method: 'POST', body: JSON.stringify({ done_date: todayStr }) });
                                showToast(c.kind === 'periodic' ? L(`已打卡重置：${c.title}`, `Checked in: ${c.title}`) : L(`已完成：${c.title}`, `Completed: ${c.title}`));
                                await refreshAll();
                              }}
                              className="cc-btn cc-btn-success !py-0.5 !px-1.5 !text-[0.62rem]"
                            >
                              {c.kind === 'periodic' ? L('打卡', 'Check') : L('完成', 'Done')}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/countdowns/${c.id}/to-task`, { method: 'POST', body: JSON.stringify({ date: todayStr }) });
                                showToast(L(`已转今日待办：${c.title}`, `Added to today: ${c.title}`));
                                await refreshAll();
                              }}
                              className="cc-btn !py-0.5 !px-1.5 !text-[0.62rem]"
                            >
                              {L('转待办', 'To-Do')}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 0B. AI Pending Change Proposals (Hard Approval Queue) */}
                  {pendingProposals.length > 0 && (
                    <div className="cc-card p-2.5 border-[var(--amber)]/55 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="cc-t-h2 flex items-center gap-1.5 text-[var(--amber-fg)]">
                          <ShieldCheck className="w-3.5 h-3.5" /> {L('AI 待审变更提案', 'Pending AI Proposals')} ({pendingProposals.length})
                        </span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => void handleBatchProposals('reject')} className="cc-btn cc-btn-danger !py-0.5 !px-1.5 !text-[0.62rem]">
                            {L('全部拒绝', 'Reject all')}
                          </button>
                          <button type="button" onClick={() => void handleBatchProposals('approve')} className="cc-btn cc-btn-success !py-0.5 !px-1.5 !text-[0.62rem]">
                            {L('全部确认', 'Approve all')}
                          </button>
                        </div>
                      </div>
                      {pendingProposals.map((p) => (
                        <ProposalCard
                          key={p.id}
                          proposal={p}
                          onApprove={handleApproveProposal}
                          onReject={handleRejectProposal}
                        />
                      ))}
                    </div>
                  )}

                  {/* 0C. Pending Review / Stale Memos */}
                  {pendingReviewMemos.length > 0 && (
                    <div className="cc-card p-2.5 border-[var(--primary)]/40 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="cc-t-h2 flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5 text-[var(--primary)]" /> {L('待清理备忘', 'Memos to Review')} ({pendingReviewMemos.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => switchView('memos')}
                          className="cc-t-meta text-[var(--primary)] hover:underline cursor-pointer bg-transparent border-0"
                        >
                          {L('整理 →', 'Manage →')}
                        </button>
                      </div>
                      {(showAllPendingMemos ? pendingReviewMemos : pendingReviewMemos.slice(0, 6)).map((m) => {
                        const isExp = expandedPendingMemoIds.has(m.id);
                        return (
                          <div key={m.id} className="p-1.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPendingMemoIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(m.id)) next.delete(m.id);
                                  else next.add(m.id);
                                  return next;
                                })
                              }
                              className="min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                              title={isExp ? L('点击折叠', 'Collapse') : L('点击展开全文', 'Expand')}
                            >
                              <div className="cc-t-item truncate">{m.title || m.content.slice(0, 32)}</div>
                              {isExp && (
                                <div className="cc-t-meta text-[var(--fg)]/85 whitespace-pre-wrap break-words mt-0.5 border-l-2 border-[var(--border)] pl-1.5">
                                  {m.content}
                                </div>
                              )}
                              <div className="cc-t-meta mt-0.5">
                                {m.due_reason === 'scheduled_remind'
                                  ? L(`复查日 ${m.due_date}${m.remind_interval_days ? ` (每${m.remind_interval_days}d)` : ''}`, `Review ${m.due_date}${m.remind_interval_days ? ` (/${m.remind_interval_days}d)` : ''}`)
                                  : L(`已滞留 ${m.stale_days} 天`, `Stale ${m.stale_days}d`)}
                              </div>
                            </button>
                            <div className="flex items-center gap-1 flex-wrap justify-end">
                              <button type="button" onClick={() => void handleReviewMemo(m)} className="cc-btn !py-0.5 !px-1.5 !text-[0.6rem] text-[var(--success)]">{L('已复查', 'Reviewed')}</button>
                              <button type="button" onClick={() => setMemoModalData(m)} className="cc-btn !py-0.5 !px-1.5 !text-[0.6rem]">{L('编辑', 'Edit')}</button>
                              <button type="button" onClick={() => void handleSnoozeMemo(m, 3)} className="cc-btn !py-0.5 !px-1.5 !text-[0.6rem]">{L('+3天', '+3d')}</button>
                              <button type="button" onClick={() => void handleToggleArchiveMemo(m)} className="cc-btn !py-0.5 !px-1.5 !text-[0.6rem]">{L('归档', 'Archive')}</button>
                              <button type="button" onClick={() => void handleConvertMemoToTask(m)} className="cc-btn !py-0.5 !px-1.5 !text-[0.6rem]">{L('转待办', 'To-Do')}</button>
                              <button type="button" onClick={() => setMemoConvertTarget(m)} className="cc-btn cc-btn-primary !py-0.5 !px-1.5 !text-[0.6rem]">
                                <CalendarClock className="w-2.5 h-2.5" /> {L('日程', 'Event')}
                              </button>
                              <button type="button" onClick={() => void handleDeleteMemo(m)} className="cc-btn cc-btn-danger !py-0.5 !px-1.5 !text-[0.6rem]">{L('删', 'Del')}</button>
                            </div>
                          </div>
                        );
                      })}
                      {pendingReviewMemos.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllPendingMemos((v) => !v)}
                          className="cc-btn cc-btn-ghost !py-0.5 !text-[0.64rem] self-center text-[var(--primary)]"
                        >
                          {showAllPendingMemos ? L('收起', 'Hide') : L(`展开全部 (${pendingReviewMemos.length})`, `Show all (${pendingReviewMemos.length})`)}
                        </button>
                      )}
                    </div>
                  )}

                  {/* 1. Detailed Energy & Time Distribution Card */}
                  <div className="cc-card p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="cc-t-h2">{L('精力分布 · ', 'Time · ')}{selectedDate.slice(5)}</span>
                      <span className="cc-t-meta tabular-nums">{L('完成', 'Done')} {doneCnt}/{dayConfirmed.length}</span>
                    </div>
                    <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-[var(--bg)] gap-px">
                      {energyBarTotalMin > 0 ? (
                        <>
                          {sortedCatMins.map(([code, m]) => (
                            <div
                              key={code}
                              style={{
                                width: `${((m * barScale) / energyBarTotalMin) * 100}%`,
                                backgroundColor: catMap.get(code)?.accent || '#64748b',
                              }}
                              title={`${catMap.get(code)?.name || code}: ${(m / 60).toFixed(1)}h`}
                            />
                          ))}
                          {dayFreeMin > 0 && (
                            <div
                              style={{
                                width: `${(dayFreeMin / energyBarTotalMin) * 100}%`,
                                backgroundColor: 'color-mix(in oklab, var(--fg-muted) 32%, var(--card))',
                              }}
                              title={L(`待用空闲: ${(dayFreeMin / 60).toFixed(1)}h`, `Free: ${(dayFreeMin / 60).toFixed(1)}h`)}
                            />
                          )}
                        </>
                      ) : (
                        <div className="w-full h-full bg-[var(--border-subtle)]" />
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap cc-t-meta">
                      <span>
                        {L('已确认', 'Confirmed')} <strong className="text-[var(--fg)]">{(totalConfirmedMin / 60).toFixed(1)}h</strong>
                        {dayOverlapMin > 0 && (
                          <span
                            className="ml-1 text-[var(--amber)]"
                            title={L(`已按实际墙钟合并重叠时段，去重 ${dayOverlapMin} 分钟（不重复累加）`, `Overlaps merged (-${dayOverlapMin}m)`)}
                          >
                            {L(`· 去重 ${dayOverlapMin}m`, `· -${dayOverlapMin}m`)}
                          </span>
                        )}
                      </span>
                      <span>{L('待用空闲', 'Free')} <strong className="text-[var(--success)]">{(dayFreeMin / 60).toFixed(1)}h</strong></span>
                      {dayDrafts.length > 0 && <span className="text-[var(--amber)] font-semibold">{L('待审草案', 'Drafts')} {dayDrafts.length}</span>}
                    </div>
                    {dayCrossCatOverlapMin > 0 && (
                      <div className="rounded border border-[var(--amber)]/40 bg-[var(--amber-soft)]/35 px-2 py-1 text-[0.65rem] leading-snug text-[var(--amber)]">
                        {L('含跨分类并发重叠 ', 'Includes ')}<strong className="tabular-nums">{dayCrossCatOverlapMin}</strong>{L(' 分钟（各分类分别计入，总占用不重复累加）', ' min cross-category overlap (not double-counted in total)')}
                      </div>
                    )}
                    {(sortedCatMins.length > 0 || dayFreeMin > 0) && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                        {sortedCatMins.map(([code, m]) => {
                          const cat = catMap.get(code);
                          const pct = energyBarTotalMin > 0 ? Math.round((m / energyBarTotalMin) * 100) : 0;
                          return (
                            <span
                              key={code}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] cc-t-meta"
                            >
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat?.accent || '#64748b' }} />
                              <span className="text-[var(--fg)]">{cat?.name || `#${code}`}</span>
                              <span className="tabular-nums">{(m / 60).toFixed(1)}h ({pct}%)</span>
                            </span>
                          );
                        })}
                        {dayFreeMin > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border-subtle)] cc-t-meta">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: 'color-mix(in oklab, var(--fg-muted) 45%, var(--card))' }}
                            />
                            <span>{L('待用空闲', 'Free')}</span>
                            <span className="tabular-nums">
                              {(dayFreeMin / 60).toFixed(1)}h ({energyBarTotalMin > 0 ? Math.round((dayFreeMin / energyBarTotalMin) * 100) : 0}%)
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Today Draft Review Card */}
                  <div className="cc-card p-2.5 border-[var(--primary)]/40 bg-[linear-gradient(180deg,var(--primary-soft),var(--card))]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="cc-t-h2">{L('今日规划草案', 'Draft Schedule')}</span>
                      <span className="cc-t-meta">{L(`待审 ${dayDrafts.length} 条`, `${dayDrafts.length} pending`)}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" disabled={batchBusy} onClick={() => generateDayDraft(true)} className="cc-btn cc-btn-primary flex-1">
                        {batchBusy ? L('生成中…', 'Generating...') : L('✨ 生成今日草案', '✨ Draft Today')}
                      </button>
                      <button type="button" onClick={() => setShowDraftModal(true)} className="cc-btn flex-1">{L('批量确认', 'Review All')}</button>
                    </div>
                    <div className="flex flex-col gap-1.5 mt-2">
                      {dayDrafts.length === 0 ? (
                        <div className="cc-t-ui text-[var(--fg-muted)]">{L('暂无待确认草案', 'No pending drafts')}</div>
                      ) : (
                        dayDrafts.map((d) => (
                          <div key={d.id} className="flex items-center gap-1.5 p-1.5 rounded-lg bg-[var(--amber-soft)] border border-dashed border-[var(--amber)]">
                            <div onClick={() => setTaskModalData(d)} className="flex-1 min-w-0 cursor-pointer">
                              <div className="cc-t-meta text-[var(--amber-fg)]">
                                {d.start_time ? `${d.start_time}-${d.end_time}` : L('未定时', 'Anytime')} · {d.routine_id ? 'Routine' : d.plan_id ? L('计划', 'Plan') : L('AI草案', 'AI Draft')}
                              </div>
                              <div className="cc-t-item truncate">{d.title}</div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch('/api/planning/confirm', { method: 'POST', body: JSON.stringify({ ids: [d.id] }) });
                                showToast(L(`已确认：${d.title}`, `Confirmed: ${d.title}`));
                                await refreshAll();
                              }}
                              className="p-1 rounded border border-[var(--success)] text-[var(--success)] cursor-pointer bg-[var(--card)]"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch('/api/planning/discard', { method: 'POST', body: JSON.stringify({ ids: [d.id] }) });
                                showToast(L(`已跳过：${d.title}`, `Skipped: ${d.title}`));
                                await refreshAll();
                              }}
                              className="p-1 rounded border border-[var(--danger)] text-[var(--danger)] cursor-pointer bg-[var(--card)]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* 3. Today Unscheduled Todos Card */}
                  <div className="cc-card p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="cc-t-h2">{L('今日待办（未定时）', 'Unscheduled To-Dos')}</span>
                        <span className="cc-t-meta px-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">
                          {dayUnscheduled.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {undoneUnscheduledCount > 0 && (
                          <button
                            type="button"
                            disabled={batchBusy}
                            onClick={autoScheduleDayTodos}
                            className="cc-btn !py-0.5 !px-2 !text-[0.68rem]"
                            title="把所有未完成待办按顺序{L('自动排', 'Fit')}进今日空档"
                          >
                            <Sparkles className="w-3 h-3" /> {batchBusy ? L('排程中…', 'Scheduling...') : L('排空档', 'Auto-Fit')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setTaskModalData({ date: selectedDate, start_min: null, end_min: null, status: 'todo' })}
                          className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem]"
                        >
                          <Plus className="w-3 h-3" /> {L('待办', 'To-Do')}
                        </button>
                      </div>
                    </div>

                    {dayUnscheduled.length === 0 ? (
                      <div className="cc-t-meta py-2 text-center">{L('当天暂无未定时待办，可随时添加或让 AI 记入', 'No unscheduled to-dos today.')}</div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {dayUnscheduled.map((t) => {
                          const cat = t.category_code ? catMap.get(t.category_code) : undefined;
                          return (
                            <div
                              key={t.id}
                              style={{ borderLeftColor: cat?.accent || 'var(--primary)' }}
                              className={`bg-[var(--bg)] border border-[var(--border-subtle)] border-l-[3px] rounded-lg p-2 flex flex-col gap-1.5 transition ${
                                t.status === 'done' ? 'opacity-60' : ''
                              }`}
                            >
                              {/* Row 1: Checkbox + Category Badge + Action Buttons */}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <input
                                  type="checkbox"
                                  checked={t.status === 'done'}
                                  onChange={async (e) => {
                                    await apiFetch(`/api/tasks/${t.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ status: e.target.checked ? 'done' : 'todo' }),
                                    });
                                    await refreshAll();
                                  }}
                                  className="w-3.5 h-3.5 accent-[var(--success)] cursor-pointer shrink-0"
                                />
                                {t.category_code && (
                                  <span
                                    className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] cc-t-meta font-semibold whitespace-nowrap shrink-0"
                                    title={`#${t.category_code}`}
                                  >
                                    {cat ? catShortLabel(cat.code, cat.name) : t.category_code}
                                    {t.sub_category ? ` · ${t.sub_category}` : ''}
                                  </span>
                                )}
                                {t.status !== 'done' && (
                                  <div className="flex items-center gap-1 shrink-0 ml-auto">
                                    <button
                                      type="button"
                                      onClick={() => autoScheduleSingleTask(t)}
                                      className="cc-btn cc-btn-primary !py-0.5 !px-1.5 !text-[0.65rem]"
                                      title={L('自动塞进今日最合适的空档', 'Auto-fit into best free slot today')}
                                    >
                                      {L('自动排', 'Fit')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setTaskModalData({ ...t, start_min: 14 * 60, end_min: 15 * 60 })}
                                      className="cc-btn !py-0.5 !px-1.5 !text-[0.65rem]"
                                    >
                                      {L('选时', 'Time')}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Row 2: Full-Width Title & Note */}
                              <div onClick={() => setTaskModalData(t)} className="w-full min-w-0 cursor-pointer">
                                <div className={`cc-t-item break-words leading-snug ${t.status === 'done' ? 'line-through' : ''}`}>
                                  {t.title}
                                </div>
                                {t.notes && (
                                  <div className="cc-t-meta truncate mt-0.5">{t.notes.split('\n')[0]}</div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 4. Optional Day Events */}
                  {showEvents && dayEvents.length > 0 && (
                    <div className="cc-card p-2.5">
                      <div className="cc-t-h2 mb-2">{L('当日消费足迹', 'Daily Events')} ({dayEvents.length})</div>
                      <div className="flex flex-col gap-1.5">
                        {dayEvents.map((ev) => {
                          const isInc = ev.direction === 'income' || ev.direction === 'refund';
                          return (
                            <div key={ev.id} className={`flex items-center justify-between gap-2 p-1.5 rounded bg-[var(--bg)] border-l-[3px] ${isInc ? 'border-[var(--success)]' : 'border-[var(--amber)]'} text-[0.73rem]`}>
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">{ev.title}</div>
                                <div className="text-[0.65rem] text-[var(--fg-muted)]">{ev.time_str || '--:--'} · {ev.category || ev.event_type}</div>
                              </div>
                              <span className={`font-bold tabular-nums ${isInc ? 'text-[var(--success)]' : 'text-[var(--amber-fg)]'}`}>
                                {isInc ? '+' : '-'}¥{Math.abs(ev.amount ?? 0).toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* RIGHT VERY BOTTOM (Row 3): 2 GLOBAL DRAWER TABS (审核 / AI) + COLLAPSE BUTTON (Desktop/Tablet >=640px only; <640px uses bottom nav) */}
            <div className="hidden sm:flex items-center gap-1 px-2 py-1.5 border-t border-[var(--border)] bg-[var(--sidebar)] shrink-0">
              <div className="grid grid-cols-2 gap-1 flex-1 min-w-0">
                {([
                  {
                    id: 'review',
                    label: L('审核', 'Review'),
                    icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
                    badge: reviewBadgeCount,
                    badgeTone: (pendingProposals.length > 0 || dueCountdowns.length > 0 || dayDrafts.length > 0) ? 'bg-[var(--amber)] text-[#1c1917]' : 'bg-[var(--primary)] text-[var(--primary-fg)]',
                  },
                  { id: 'ai', label: 'AI', icon: <Bot className="w-3.5 h-3.5 shrink-0" /> },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    title={tab.label}
                    aria-label={tab.label}
                    onClick={() => setFtab(tab.id)}
                    className={`relative flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-[0.74rem] font-medium cursor-pointer transition ${
                      ftab === tab.id
                        ? 'bg-[var(--card)] border-[var(--primary)] text-[var(--primary)] font-semibold'
                        : 'bg-[var(--bg)] border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {'badge' in tab && tab.badge ? (
                      <span className={`min-w-[0.95rem] h-3.5 px-1 inline-flex items-center justify-center text-[0.56rem] font-bold rounded-full ${tab.badgeTone}`}>
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setRightCollapsed(true)}
                title={L('折叠右侧全局抽屉', 'Collapse panel')}
                aria-label={L('折叠右侧全局抽屉', 'Collapse panel')}
                className="cc-btn cc-btn-ghost !p-1.5 hidden sm:inline-flex shrink-0"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>
          </aside>
        </div>

      {/* NARROW MOBILE BOTTOM NAV (<640px) */}
      <nav className="grid grid-cols-5 sm:hidden bg-[var(--sidebar)] border-t border-[var(--border)] px-1 py-1 shrink-0">
        {([
          { id: 'calendar', label: L('月历', 'Calendar'), icon: <Calendar className="w-4 h-4" /> },
          { id: 'memos', label: L('备忘', 'Memos'), icon: <StickyNote className="w-4 h-4" /> },
          { id: 'planning', label: L('规划', 'Plans'), icon: <Target className="w-4 h-4" /> },
          { id: 'review', label: L('审核', 'Review'), icon: <Sparkles className="w-4 h-4" />, badge: reviewBadgeCount },
          { id: 'ai', label: 'AI', icon: <Bot className="w-4 h-4" /> },
        ] as const).map((mb) => {
          const active = mb.id === 'planning'
            ? mobilePane === 'calendar' && view === 'planning'
            : mb.id === 'memos'
              ? mobilePane === 'calendar' && view === 'memos'
              : mb.id === 'calendar'
                ? mobilePane === 'calendar' && view === 'timeline'
                : mobilePane === 'workbench' && ftab === mb.id;
          return (
            <button
              key={mb.id}
              type="button"
              onClick={() => {
                if (mb.id === 'planning') switchView('planning');
                else if (mb.id === 'memos') switchView('memos');
                else if (mb.id === 'calendar') {
                  setView('timeline');
                  setMobilePane('calendar');
                } else {
                  setMobilePane('workbench');
                  setFtab(mb.id);
                }
              }}
              className={`relative flex flex-col items-center gap-0.5 py-1 rounded-lg text-[0.65rem] cursor-pointer ${
                active ? 'text-[var(--primary)] bg-[var(--primary-soft)] font-semibold' : 'text-[var(--fg-muted)]'
              }`}
            >
              {mb.icon}
              <span>{mb.label}</span>
              {'badge' in mb && mb.badge ? (
                <span className="absolute top-0.5 right-[22%] min-w-[0.9rem] h-3.5 px-1 inline-flex items-center justify-center text-[0.55rem] font-bold rounded-full bg-[var(--amber)] text-[#1c1917]">
                  {mb.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
      </div>

      {/* MODALS */}
      {taskModalData && (
        <TaskModal
          key={`${taskModalData.id ?? 'new'}-${taskModalData.date ?? ''}-${taskModalData.start_min ?? ''}-${taskModalData.end_min ?? ''}`}
          task={taskModalData}
          defaultDate={selectedDate}
          categories={categories}
          ewSubcategories={ewSubcategories}
          plans={plans}
          isDark={isDark}
          onClose={() => setTaskModalData(null)}
          onSaved={async (msg, conflicts) => { setTaskModalData(null); showConflictToast(msg, conflicts); await refreshAll(); }}
          onDeleted={async (id) => {
            setTaskModalData(null);
            showToast(L('已移入回收站', 'Moved to trash'), L('撤销', 'Undo'), async () => {
              await apiFetch(`/api/tasks/${id}/restore`, { method: 'POST' });
              showToast(L('已撤销删除', 'Undone'));
              await refreshAll();
            });
            await refreshAll();
          }}
          onConfirmed={async () => { setTaskModalData(null); showToast(L('已确认排期', 'Confirmed')); await refreshAll(); }}
        />
      )}

      {memoModalData && (
        <MemoModal
          memo={memoModalData}
          defaultDate={selectedDate}
          categories={categories}
          presetTags={presetTags}
          isDark={isDark}
          onClose={() => setMemoModalData(null)}
          onSaved={async (msg) => {
            showToast(msg);
            await loadMemos();
          }}
          onDeleted={async (id) => {
            showToast(L('已删除备忘', 'Memo deleted'), L('撤销', 'Undo'), async () => {
              await apiFetch(`/api/memos/${id}/restore`, { method: 'POST' });
              showToast(L('已恢复备忘', 'Memo restored'));
              await loadMemos();
            });
            await loadMemos();
          }}
          onConvertToTask={handleConvertMemoToTask}
          onConvertToSchedule={(m) => setMemoConvertTarget(m)}
          onConvertToRoutine={openConvertMemoToRoutine}
          onConvertToPlan={openConvertMemoToPlan}
          onConvertToCountdown={openConvertMemoToCountdown}
        />
      )}

      {memoConvertTarget && (
        <MemoConvertModal
          memo={memoConvertTarget}
          defaultDate={selectedDate}
          categories={categories}
          isDark={isDark}
          freeSlotsByDate={freeSlotsByDate}
          onClose={() => setMemoConvertTarget(null)}
          onConverted={async (mode, cleanupMode, targetDate, conflicts) => {
            const label = mode === 'timed' ? L('日程', 'Event') : L('待办', 'To-Do');
            if (cleanupMode === 'soft_delete') {
              const targetId = memoConvertTarget.id;
              showToast(
                L(`已转入 ${targetDate.slice(5)} ${label}并清理原备忘${conflicts?.length ? '（⚠时段重叠）' : ''}`, `Converted to ${targetDate.slice(5)} ${label}${conflicts?.length ? ' (overlap warning)' : ''}`),
                L('撤销清理', 'Undo'),
                async () => {
                  await apiFetch(`/api/memos/${targetId}/restore`, { method: 'POST' });
                  showToast(L('已恢复原备忘', 'Memo restored'));
                  await loadMemos();
                }
              );
            } else {
              showConflictToast(L(`已转入 ${targetDate.slice(5)} ${label}`, `Converted to ${targetDate.slice(5)} ${label}`), conflicts);
            }
            await refreshAll();
          }}
        />
      )}

      {showDraftModal && (
        <DraftConfirmModal
          date={selectedDate}
          onClose={() => setShowDraftModal(false)}
          onChanged={refreshAll}
          onToast={showToast}
        />
      )}

      {showRolloverModal && (
        <RolloverModal
          targetDate={selectedDate}
          tasks={rolloverTasks}
          catMap={catMap}
          onClose={() => setShowRolloverModal(false)}
          onChanged={refreshAll}
          onToast={showToast}
        />
      )}

      {routineModalData && (
        <RoutineModal
          routine={routineModalData}
          categories={categories}
          isDark={isDark}
          onClose={() => { setRoutineModalData(null); setPendingConvertMemo(null); }}
          onSaved={async (msg) => {
            if (pendingConvertMemo) await cleanupConvertedSourceMemo(msg);
            else { showToast(msg); await refreshAll(); }
          }}
        />
      )}

      {planModalData && (
        <PlanModal
          plan={planModalData.plan}
          defaultHorizon={planModalData.horizon}
          allPlans={plans}
          categories={categories}
          isDark={isDark}
          onClose={() => { setPlanModalData(null); setPendingConvertMemo(null); }}
          onSaved={async (msg) => {
            if (pendingConvertMemo) await cleanupConvertedSourceMemo(msg);
            else { showToast(msg); await refreshAll(); }
          }}
        />
      )}

      {countdownModalData && (
        <CountdownModal
          initial={countdownModalData}
          todayStr={todayStr}
          categories={categories}
          plans={plans}
          futureTasks={futureTasks}
          onClose={() => { setCountdownModalData(null); setPendingConvertMemo(null); }}
          onSaved={async (msg) => {
            setCountdownModalData(null);
            if (pendingConvertMemo) await cleanupConvertedSourceMemo(msg);
            else { showToast(msg); await refreshAll(); }
          }}
        />
      )}

      {/* ONBOARDING FLOW (Release empty-DB cold start) */}
      {showOnboarding && (
        <OnboardingFlow
          onToast={showToast}
          onFinished={async (opts) => {
            try {
              localStorage.setItem('cc_onboarding_dismissed_v1', '1');
            } catch {
              // ignore storage errors
            }
            setShowOnboarding(false);
            const [catRes, setRes] = await Promise.all([
              apiFetch<{ categories: Category[]; ew_subcategories?: string[] }>('/api/categories').catch(() => null),
              apiFetch<{ settings: AppSettings }>('/api/settings').catch(() => null),
              loadCliStatus(),
              refreshAll(),
            ]);
            if (catRes?.categories) setCategories(catRes.categories);
            if (catRes?.ew_subcategories?.length) setEwSubcategories(catRes.ew_subcategories);
            if (setRes?.settings) applyAppSettings(setRes.settings, false);
            if (!opts?.skipped) showToast(L('初始化完成，欢迎使用 ChronoCore', 'Setup complete. Welcome to ChronoCore!'));
          }}
        />
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-16 sm:bottom-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--card)] border border-[var(--primary)] shadow-[var(--shadow)] text-[0.78rem] whitespace-nowrap">
          <span>{toast.msg}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={async () => {
                const fn = toast.onAction!;
                setToast(null);
                await fn();
              }}
              className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem]"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
