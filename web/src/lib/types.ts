export type EnergySlot = 'morning' | 'afternoon' | 'evening' | 'any';
export type TaskStatus = 'todo' | 'done' | 'cancelled';
export type ConfirmState = 'draft' | 'confirmed';
export type AiProvider = 'agy' | 'http';

export interface Category {
  code: string;
  name: string;
  color_light: string;
  color_dark: string;
  accent: string;
  sort_order: number;
  energy_slot: EnergySlot;
  description: string;
  usage?: number;
}

export interface CategoryPresetSummary {
  id: string;
  name: string;
  description: string;
  count: number;
  codes: string[];
}

export interface Subtask {
  text: string;
  done: boolean;
  category_code?: string | null;
}

export interface Task {
  id: number;
  date: string;
  title: string;
  start_min: number | null;
  end_min: number | null;
  duration_min: number | null;
  start_time: string | null;
  end_time: string | null;
  status: TaskStatus;
  confirm_state: ConfirmState;
  category_code: string | null;
  sub_category: string | null;
  extra_tags: string[];
  wikilinks: string[];
  notes: string;
  subtasks: Subtask[];
  sort_order: number;
  source: string;
  external_id: string | null;
  routine_id: number | null;
  plan_id: number | null;
  deleted_at?: string | null;
}

export interface LifeEvent {
  id: number;
  date: string;
  time_min: number | null;
  time_str: string | null;
  event_type: string;
  title: string;
  amount: number | null;
  direction: string | null;
  category: string | null;
}

export interface FreeSlot {
  start_min: number;
  end_min: number;
  duration_min: number;
  start_time: string;
  end_time: string;
}

export interface DayWindow {
  wake_time: string;
  sleep_time: string;
  day_start_min: number;
  day_end_min: number;
  buffer_min: number;
  daily_max_minutes: number;
}

export interface RoutineStats30d {
  expected_days: number;
  done_days: number;
  rate_pct: number;
  streak_days: number;
}

export interface Routine {
  id: number;
  title: string;
  category_code: string | null;
  freq_type: 'daily' | 'weekdays' | 'weekends' | 'weekly';
  days_of_week: number[];
  preferred_start_min: number | null;
  preferred_start_time: string | null;
  duration_min: number;
  priority: number;
  energy_slot: EnergySlot;
  active: boolean;
  notes: string;
  stats_30d?: RoutineStats30d;
}

export interface Plan {
  id: number;
  title: string;
  horizon: 'long' | 'short';
  parent_id: number | null;
  parent_title?: string | null;
  children_count: number;
  category_code: string | null;
  priority: number;
  energy_slot: EnergySlot;
  start_date: string | null;
  target_date: string | null;
  est_hours: number | null;
  chunk_min: number;
  progress: number;
  computed_progress?: number;
  progress_mode: 'auto' | 'manual';
  status: 'active' | 'paused' | 'done' | 'archived';
  notes: string;
  logged_hours: number;
}

export type MemoCleanupMode = 'soft_delete' | 'archive' | 'keep';
export type MemoSortMode = 'pinned_updated' | 'created_desc' | 'updated_desc' | 'remind_asc' | 'date_asc' | 'date_desc' | 'title_asc';

export interface HealthInfo {
  ok: boolean;
  service: string;
  today: string;
  total_days: number;
  total_tasks: number;
  draft_tasks: number;
  trash_tasks: number;
  active_routines: number;
  active_plans: number;
  active_memos?: number;
  trash_memos?: number;
  active_countdowns?: number;
  due_countdowns?: number;
  pending_proposals?: number;
  total_events: number;
  earliest_date: string | null;
  latest_date: string | null;
}

export interface Memo {
  id: number;
  title: string;
  content: string;
  date: string | null;
  category_code: string | null;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  next_remind_at?: string | null;
  remind_interval_days?: number | null;
  snooze_until?: string | null;
  stale_days?: number;
  due_reason?: 'scheduled_remind' | 'stale';
  due_date?: string | null;
  source: string;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CountdownLog {
  id: number;
  countdown_id: number;
  done_date: string;
  note: string;
  created_at: string;
}

export interface Countdown {
  id: number;
  kind: 'once' | 'periodic';
  title: string;
  group_tag: string;
  category_code: string | null;
  target_date: string | null;
  target_time_min: number | null;
  target_time: string | null;
  linked_task_id: number | null;
  linked_plan_id: number | null;
  linked_task?: {
    id: number;
    date: string;
    title: string;
    status: TaskStatus;
    start_time: string | null;
    end_time: string | null;
    category_code: string | null;
  } | null;
  linked_plan?: {
    id: number;
    title: string;
    target_date: string | null;
    status: string;
    horizon: 'long' | 'short';
    category_code: string | null;
    progress: number;
  } | null;
  cycle_mode: 'from_completion' | 'fixed_schedule';
  interval_days: number | null;
  monthly_day: number | null;
  anchor_date: string | null;
  last_done_at: string | null;
  next_due_date: string | null;
  due_date: string | null;
  days_remaining: number | null;
  remind_before_days: number;
  urgency: 'overdue' | 'due_today' | 'soon' | 'normal';
  status: 'active' | 'done' | 'paused';
  notes: string;
  recent_logs?: CountdownLog[];
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PendingNotification {
  dedupe_key: string;
  kind: 'countdown' | 'memo';
  sub_kind: string;
  urgency: 'overdue' | 'due_today' | 'soon' | 'normal';
  title: string;
  summary: string;
  due_date: string | null;
  days_remaining: number | null;
  entity_id: number;
  jump_view: 'countdowns' | 'memos';
}

export interface PendingNotificationsResponse {
  ok: boolean;
  enabled: boolean;
  generated_at: string;
  today: string;
  count: number;
  countdowns_count: number;
  memos_count: number;
  items: PendingNotification[];
}

export interface AppSettings {
  default_wake_time: string;
  default_sleep_time: string;
  daily_max_minutes: string;
  task_buffer_min: string;
  max_plans_per_day: string;
  default_agy_model: string;
  ai_provider: AiProvider;
  ai_strict_read_approval?: string;
  calendar_show_lunar?: string;
  calendar_week_start?: 'monday' | 'sunday';
  llm_base_url: string;
  llm_api_key: string;
  llm_api_key_set?: boolean;
  llm_model: string;
  timeline_start_min: string;
  timeline_end_min: string;
  timeline_default_zoomed: string;
  timeline_default_collapsed: string;
  timeline_show_events: string;
  memo_preset_tags: string;
  memo_stale_days: string;
  countdown_remind_before_days: string;
  notifications_enabled: string;
}

export interface HttpProviderPreset {
  id: string;
  name: string;
  base_url: string;
  official: boolean;
  note: string;
  models: { id: string; label: string }[];
}

export interface CliStatus {
  available: boolean;
  is_mock: boolean;
  binary: string | null;
  workspace: string;
  has_agents_md: boolean;
  model: string;
  provider: AiProvider;
  http: {
    configured: boolean;
    is_mock: boolean;
    base_url: string;
    model: string;
    has_api_key: boolean;
    models?: { id: string; label: string }[];
    presets?: HttpProviderPreset[];
  };
  models?: { id: string; label: string }[];
  models_source?: string;
}

export interface ConflictInfo {
  id: number;
  title: string;
  source: string;
  confirm_state: string;
  range: string;
}

export interface PlanningSummary {
  date: string;
  day_window: DayWindow;
  confirmed_count: number;
  draft_count: number;
  free_minutes: number;
  free_hours: number;
  free_slots: FreeSlot[];
  drafts: (Task & { conflicts: ConflictInfo[] })[];
  rollover_count: number;
  rollover_tasks: Task[];
}

export interface DaysResponse {
  start: string;
  end: string;
  days: Record<string, { wake_time?: string; sleep_time?: string }>;
  tasksByDate: Record<string, Task[]>;
  eventsByDate: Record<string, LifeEvent[]>;
  freeSlotsByDate: Record<string, FreeSlot[]>;
  dayWindowsByDate: Record<string, DayWindow>;
}

export interface AnalyticsProjectStat {
  plan_id: number | null;
  title: string;
  horizon: 'long' | 'short' | null;
  status: string | null;
  start_date: string | null;
  target_date: string | null;
  count: number;
  done_count?: number;
  minutes: number;
  raw_minutes?: number;
  overlap_minutes?: number;
  hours: number;
  pct: number;
}

export interface AnalyticsPlanStat extends AnalyticsProjectStat {
  plan_id: number;
  category_code: string | null;
  accent: string;
}

export interface AnalyticsResponse {
  start: string;
  end: string;
  summary: {
    active_days: number;
    total_tasks: number;
    done_tasks: number;
    timed_tasks: number;
    total_minutes?: number;
    raw_minutes?: number;
    overlap_minutes?: number;
    category_sum_minutes?: number;
    cross_category_overlap_minutes?: number;
    total_hours: number;
    completion_rate: number;
    avg_daily_hours: number;
  };
  byCategory: {
    code: string;
    name: string;
    accent: string;
    count: number;
    done_count?: number;
    minutes: number;
    raw_minutes?: number;
    overlap_minutes?: number;
    hours: number;
    pct: number;
    projects?: AnalyticsProjectStat[];
  }[];
  byPlan?: AnalyticsPlanStat[];
  ewSubcategories: {
    sub_category: string;
    count: number;
    done_count?: number;
    minutes: number;
    raw_minutes?: number;
    overlap_minutes?: number;
    hours: number;
    pct: number;
  }[];
  monthlyTrend: {
    month: string;
    active_days: number;
    task_count: number;
    done_count?: number;
    total_minutes: number;
    raw_minutes?: number;
    overlap_minutes?: number;
  }[];
  dailyHeatmap: {
    date: string;
    task_count: number;
    done_count?: number;
    total_minutes: number;
    raw_minutes?: number;
    overlap_minutes?: number;
  }[];
}

export interface AiSession {
  id: string;
  title: string;
  provider: AiProvider;
  model: string;
  cli_conversation_id: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface AiHistoryDraft {
  task: Task;
  status: 'pending' | 'confirmed' | 'skipped';
}

export interface AiProposal {
  id: number;
  session_id: string;
  message_id: number | null;
  source: string;
  action_type: string;
  target_entity: 'task' | 'memo' | 'routine' | 'plan' | 'countdown' | string;
  target_id: number | null;
  payload: Record<string, unknown> & {
    title?: string;
    date?: string;
    start_min?: number | null;
    end_min?: number | null;
    start_time?: string | null;
    end_time?: string | null;
    category_code?: string | null;
    sub_category?: string | null;
    content?: string;
    tags?: string[];
    source_todo_id?: number | null;
    conflicts?: ConflictInfo[];
  };
  before_snapshot: Record<string, unknown> | Record<string, unknown>[] | null;
  diff_summary: string;
  status: 'pending' | 'approved' | 'rejected';
  result?: Record<string, unknown> | null;
  error_text?: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface AiQueryTrace {
  tool: string;
  summary: string;
  hit_count: number;
  truncated?: boolean;
  ok: boolean;
  error?: string;
}

export interface AiPendingQuery {
  tool: string;
  args: Record<string, unknown>;
  summary: string;
}

export interface AiHistoryMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  isError?: boolean;
  meta?: string;
  created_at?: string;
  drafts?: AiHistoryDraft[];
  proposals?: AiProposal[];
  queryTraces?: AiQueryTrace[];
}

export interface AiChatResult {
  ok: boolean;
  staged?: boolean;
  needs_read_approval?: boolean;
  pending_queries?: AiPendingQuery[];
  query_traces?: AiQueryTrace[];
  session_id?: string;
  conversation_id?: string;
  provider: AiProvider;
  reply: string;
  actions: Record<string, unknown>[];
  proposals?: AiProposal[];
  blocked?: { target: string; reason: string }[];
  results: {
    target: string;
    ok?: boolean;
    task?: Task;
    tasks?: Task[];
    created?: Task[];
    memo?: Memo;
    error?: string;
  }[];
  model: string;
  duration_seconds: number | null;
  parsed_json: boolean;
}
