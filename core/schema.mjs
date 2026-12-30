// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

export const DEFAULT_CATEGORIES = [
  { code: 'EW',  name: 'Education Work（学业/科研）',       color_light: '#e1bdff', color_dark: '#490070', accent: '#a855f7', sort_order: 1, energy_slot: 'morning',   description: '论文、实验、课程作业（二级子标签拆细）' },
  { code: 'PW',  name: 'Personal Work（个人建设）',        color_light: '#75b1ff', color_dark: '#002680', accent: '#3b82f6', sort_order: 2, energy_slot: 'any',       description: '个人项目、AI工具、笔记维护、复盘' },
  { code: 'JP',  name: 'Job Planned（兼职/项目）',         color_light: '#ffa1a1', color_dark: '#6e3737', accent: '#f87171', sort_order: 3, energy_slot: 'evening',   description: '兼职、项目、有计划的工作（兼容 #JB）' },
  { code: 'PE',  name: 'Physical Education（运动健身）',   color_light: '#ebfffa', color_dark: '#00705a', accent: '#10b981', sort_order: 4, energy_slot: 'evening',   description: '游泳、瑜伽、跑步等体育活动' },
  { code: 'EA',  name: 'Entertaining Activity（娱乐休闲）',color_light: '#e9ffd6', color_dark: '#156100', accent: '#84cc16', sort_order: 5, energy_slot: 'evening',   description: '游戏、视频、休闲社交' },
  { code: 'FD',  name: 'Fundamental（基础作息）',          color_light: '#d4d4d8', color_dark: '#3f3f46', accent: '#94a3b8', sort_order: 6, energy_slot: 'any',       description: '洗漱、饮食、休息等基础需求' },
  { code: 'PA',  name: 'Personal Activity（生活事务）',    color_light: '#f3d1aa', color_dark: '#7c4427', accent: '#f59e0b', sort_order: 7, energy_slot: 'afternoon', description: '就医、报销、日常手续' },
  { code: 'TD',  name: 'Transportation（出行/交通）',      color_light: '#f9ffa3', color_dark: '#6b6d00', accent: '#eab308', sort_order: 8, energy_slot: 'any',       description: '通勤、地铁、外出移动' },
  { code: 'DDL', name: 'Deadline（红标截止提醒）',         color_light: '#ff4242', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 9, energy_slot: 'morning',   description: '正交紧急标签，建议搭配核心分类使用' },
];

export const CATEGORY_PRESETS = [
  {
    id: 'academic',
    name: '个人科研 / 学生（9 项）',
    description: '学业科研、个人建设、兼职项目、运动娱乐、作息事务与 DDL 全套分类',
    categories: DEFAULT_CATEGORIES,
  },
  {
    id: 'workplace',
    name: '通用职场效率（7 项）',
    description: '适合日常上班族：深度工作、会议协作、学习成长、健康、生活、休闲与截止',
    categories: [
      { code: 'WORK',   name: '深度工作', color_light: '#dbeafe', color_dark: '#1e3a8a', accent: '#3b82f6', sort_order: 1, energy_slot: 'morning',   description: '核心业务、方案文档、编程产出' },
      { code: 'MEET',   name: '会议协作', color_light: '#f3e8ff', color_dark: '#4c1d95', accent: '#8b5cf6', sort_order: 2, energy_slot: 'afternoon', description: '站会、评审、沟通对齐' },
      { code: 'GROW',   name: '学习成长', color_light: '#dcfce7', color_dark: '#14532d', accent: '#22c55e', sort_order: 3, energy_slot: 'any',       description: '阅读、课程、技能复盘' },
      { code: 'HEALTH', name: '运动健康', color_light: '#ccfbf1', color_dark: '#115e59', accent: '#14b8a6', sort_order: 4, energy_slot: 'evening',   description: '健身、跑步、就医体检' },
      { code: 'LIFE',   name: '生活作息', color_light: '#fef3c7', color_dark: '#78350f', accent: '#f59e0b', sort_order: 5, energy_slot: 'any',       description: '用餐、通勤、采买家务' },
      { code: 'FUN',    name: '娱乐社交', color_light: '#fce7f3', color_dark: '#831843', accent: '#ec4899', sort_order: 6, energy_slot: 'evening',   description: '放松休闲、聚会娱乐' },
      { code: 'DDL',    name: '截止提醒', color_light: '#fee2e2', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 7, energy_slot: 'morning',   description: '重要截止节点提醒' },
    ],
  },
  {
    id: 'minimal',
    name: '极简专注（4 项）',
    description: '只保留专注产出、生活事务、运动健康与截止提醒，零分类负担',
    categories: [
      { code: 'FOCUS',  name: '专注产出', color_light: '#dbeafe', color_dark: '#1e3a8a', accent: '#3b82f6', sort_order: 1, energy_slot: 'morning', description: '核心学习、工作与创作' },
      { code: 'LIFE',   name: '生活事务', color_light: '#e4e4e7', color_dark: '#3f3f46', accent: '#94a3b8', sort_order: 2, energy_slot: 'any',     description: '吃饭、休息、出行与琐事' },
      { code: 'HEALTH', name: '运动健康', color_light: '#d1fae5', color_dark: '#065f46', accent: '#10b981', sort_order: 3, energy_slot: 'evening', description: '运动锻炼、健康管理' },
      { code: 'DDL',    name: '截止提醒', color_light: '#fee2e2', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 4, energy_slot: 'morning', description: '重要截止节点提醒' },
    ],
  },
];

function clampHexByte(n) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

export function deriveCategoryColors(accentHex = '#3b82f6') {
  const m = String(accentHex || '').trim().match(/^#?([0-9a-f]{6})$/i);
  const hex = m ? m[1] : '3b82f6';
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const mix = (tr, tg, tb, ratio) => `#${clampHexByte(r * (1 - ratio) + tr * ratio)}${clampHexByte(g * (1 - ratio) + tg * ratio)}${clampHexByte(b * (1 - ratio) + tb * ratio)}`;
  return {
    accent: `#${hex.toLowerCase()}`,
    color_light: mix(255, 255, 255, 0.78),
    color_dark: mix(15, 23, 42, 0.62),
  };
}

export function getCategoryUsageMap(db) {
  const map = new Map();
  const add = (rows) => {
    for (const r of rows) {
      if (!r.category_code) continue;
      map.set(r.category_code, (map.get(r.category_code) || 0) + Number(r.c || 0));
    }
  };
  add(db.prepare('SELECT category_code, COUNT(*) AS c FROM tasks WHERE deleted_at IS NULL AND category_code IS NOT NULL GROUP BY category_code').all());
  add(db.prepare('SELECT category_code, COUNT(*) AS c FROM routines WHERE category_code IS NOT NULL GROUP BY category_code').all());
  add(db.prepare('SELECT category_code, COUNT(*) AS c FROM plans WHERE category_code IS NOT NULL GROUP BY category_code').all());
  add(db.prepare('SELECT category_code, COUNT(*) AS c FROM memos WHERE deleted_at IS NULL AND category_code IS NOT NULL GROUP BY category_code').all());
  add(db.prepare('SELECT category_code, COUNT(*) AS c FROM countdowns WHERE deleted_at IS NULL AND category_code IS NOT NULL GROUP BY category_code').all());
  return map;
}

export const CATEGORY_ALIASES = {
  JB: 'JP',
  TR: 'TD',
  TRANS: 'TD',
};

export const EW_SUBCATEGORY_PRESETS = ['科研实验', '论文写作', '课程作业', '文献阅读', '工具整理'];

export const GLOBAL_DEFAULT_CATEGORIES = [
  { code: 'WORK',   name: 'Deep Work',        color_light: '#dbeafe', color_dark: '#1e3a8a', accent: '#3b82f6', sort_order: 1, energy_slot: 'morning',   description: 'Core projects, writing, coding, and focused output' },
  { code: 'MEET',   name: 'Meetings',         color_light: '#f3e8ff', color_dark: '#4c1d95', accent: '#8b5cf6', sort_order: 2, energy_slot: 'afternoon', description: 'Standups, reviews, calls, and collaboration' },
  { code: 'STUDY',  name: 'Learning',         color_light: '#dcfce7', color_dark: '#14532d', accent: '#22c55e', sort_order: 3, energy_slot: 'any',       description: 'Reading, courses, research, and skill practice' },
  { code: 'HEALTH', name: 'Health & Fitness', color_light: '#ccfbf1', color_dark: '#115e59', accent: '#14b8a6', sort_order: 4, energy_slot: 'evening',   description: 'Workouts, running, medical visits, and recovery' },
  { code: 'LIFE',   name: 'Life & Routines',  color_light: '#fef3c7', color_dark: '#78350f', accent: '#f59e0b', sort_order: 5, energy_slot: 'any',       description: 'Meals, commuting, errands, and household chores' },
  { code: 'FUN',    name: 'Leisure & Social', color_light: '#fce7f3', color_dark: '#831843', accent: '#ec4899', sort_order: 6, energy_slot: 'evening',   description: 'Hobbies, entertainment, friends, and rest' },
  { code: 'DDL',    name: 'Deadline',         color_light: '#fee2e2', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 7, energy_slot: 'morning',   description: 'Urgent due dates and milestone reminders' },
];

export const GLOBAL_CATEGORY_PRESETS = [
  {
    id: 'workplace',
    name: 'Productivity & Work (7)',
    description: 'Balanced setup for knowledge workers: deep work, meetings, learning, health, life, leisure, and deadlines.',
    categories: GLOBAL_DEFAULT_CATEGORIES,
  },
  {
    id: 'student',
    name: 'Academic & Research (8)',
    description: 'Study, projects, work, health, leisure, routines, admin errands, and deadlines.',
    categories: [
      { code: 'STUDY',  name: 'Study & Classes',  color_light: '#e1bdff', color_dark: '#490070', accent: '#a855f7', sort_order: 1, energy_slot: 'morning',   description: 'Lectures, papers, labs, and coursework' },
      { code: 'PROJ',   name: 'Personal Projects',color_light: '#dbeafe', color_dark: '#1e3a8a', accent: '#3b82f6', sort_order: 2, energy_slot: 'any',       description: 'Side projects, tools, writing, and reviews' },
      { code: 'WORK',   name: 'Work & TA',        color_light: '#fecaca', color_dark: '#7f1d1d', accent: '#f87171', sort_order: 3, energy_slot: 'evening',   description: 'Part-time work, tutoring, or assistantship' },
      { code: 'HEALTH', name: 'Health & Fitness', color_light: '#ccfbf1', color_dark: '#115e59', accent: '#14b8a6', sort_order: 4, energy_slot: 'evening',   description: 'Gym, swimming, yoga, and outdoor runs' },
      { code: 'FUN',    name: 'Leisure & Social', color_light: '#dcfce7', color_dark: '#14532d', accent: '#84cc16', sort_order: 5, energy_slot: 'evening',   description: 'Games, shows, hangouts, and hobbies' },
      { code: 'LIFE',   name: 'Daily Routines',   color_light: '#e4e4e7', color_dark: '#3f3f46', accent: '#94a3b8', sort_order: 6, energy_slot: 'any',       description: 'Meals, sleep, hygiene, and commute' },
      { code: 'ADMIN',  name: 'Errands & Admin',  color_light: '#fef3c7', color_dark: '#78350f', accent: '#f59e0b', sort_order: 7, energy_slot: 'afternoon', description: 'Paperwork, groceries, appointments' },
      { code: 'DDL',    name: 'Deadline',         color_light: '#fee2e2', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 8, energy_slot: 'morning',   description: 'Urgent due dates and exam reminders' },
    ],
  },
  {
    id: 'minimal',
    name: 'Minimal Focus (4)',
    description: 'Four essential tags for zero-overhead planning: focus, life, health, and deadlines.',
    categories: [
      { code: 'FOCUS',  name: 'Deep Focus',       color_light: '#dbeafe', color_dark: '#1e3a8a', accent: '#3b82f6', sort_order: 1, energy_slot: 'morning', description: 'Core work, study, and creative output' },
      { code: 'LIFE',   name: 'Life & Admin',     color_light: '#e4e4e7', color_dark: '#3f3f46', accent: '#94a3b8', sort_order: 2, energy_slot: 'any',     description: 'Meals, commute, rest, and errands' },
      { code: 'HEALTH', name: 'Health & Fitness', color_light: '#d1fae5', color_dark: '#065f46', accent: '#10b981', sort_order: 3, energy_slot: 'evening', description: 'Exercise, sports, and wellness' },
      { code: 'DDL',    name: 'Deadline',         color_light: '#fee2e2', color_dark: '#7f1d1d', accent: '#ef4444', sort_order: 4, energy_slot: 'morning', description: 'Important due dates and reminders' },
    ],
  },
];

export const DEFAULT_SETTINGS = {
  default_wake_time: '08:00',
  default_sleep_time: '23:00',
  daily_max_minutes: '480',
  task_buffer_min: '10',
  max_plans_per_day: '3',
  default_agy_model: 'gemini-4-hydrogen-medium',
  ai_provider: 'http',
  ai_strict_read_approval: '0',
  llm_base_url: 'https://api.deepseek.com/v1',
  llm_api_key: '',
  llm_model: 'deepseek-chat',
  timeline_start_min: '420',
  timeline_end_min: '1620',
  timeline_default_zoomed: '0',
  timeline_default_collapsed: '0',
  timeline_show_events: '0',
  calendar_show_lunar: '1',
  calendar_week_start: 'monday',
  memo_preset_tags: '["想买","要做的事","任务细节","灵感"]',
  memo_stale_days: '7',
  countdown_remind_before_days: '3',
  notifications_enabled: '1',
};

export const GLOBAL_DEFAULT_SETTINGS = {
  ...DEFAULT_SETTINGS,
  llm_base_url: 'https://api.openai.com/v1',
  llm_model: 'gpt-4o-mini',
  calendar_show_lunar: '0',
  calendar_week_start: 'sunday',
  memo_preset_tags: '["To Buy","To Do","Task Notes","Ideas"]',
};

export const KNOWN_CATEGORY_CODES = new Set([
  ...DEFAULT_CATEGORIES.map(c => c.code),
  ...GLOBAL_DEFAULT_CATEGORIES.map(c => c.code),
  'STUDY',
  'PROJ',
  'ADMIN',
]);

export function normalizeCategoryCode(code) {
  if (!code) return null;
  const upper = String(code).trim().replace(/^#/, '').toUpperCase();
  if (!upper) return null;
  return CATEGORY_ALIASES[upper] || upper;
}

export function getLocalToday(refDate = new Date()) {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  const d = String(refDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalNowMinutes(refDate = new Date()) {
  return refDate.getHours() * 60 + refDate.getMinutes();
}

export function getLocalTimestamp(refDate = new Date()) {
  const datePart = getLocalToday(refDate);
  const hh = String(refDate.getHours()).padStart(2, '0');
  const mm = String(refDate.getMinutes()).padStart(2, '0');
  const ss = String(refDate.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}:${ss}`;
}

function addColumnIfMissing(db, table, colName, colDefSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some(c => c.name === colName)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${colName} ${colDefSql};`);
  }
}

export function initSchema(db, opts = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color_light TEXT NOT NULL,
      color_dark TEXT NOT NULL,
      accent TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 99,
      energy_slot TEXT NOT NULL DEFAULT 'any',
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS day_records (
      date TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'web',
      source_file TEXT,
      wake_time TEXT,
      sleep_time TEXT,
      location TEXT,
      weather TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category_code TEXT,
      freq_type TEXT NOT NULL DEFAULT 'daily',
      days_of_week TEXT NOT NULL DEFAULT '[]',
      preferred_start_min INTEGER,
      duration_min INTEGER NOT NULL DEFAULT 60,
      priority INTEGER NOT NULL DEFAULT 2,
      energy_slot TEXT NOT NULL DEFAULT 'any',
      active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_code) REFERENCES categories(code) ON UPDATE CASCADE ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      horizon TEXT NOT NULL DEFAULT 'short',
      parent_id INTEGER,
      category_code TEXT,
      priority INTEGER NOT NULL DEFAULT 2,
      energy_slot TEXT NOT NULL DEFAULT 'any',
      start_date TEXT,
      target_date TEXT,
      est_hours REAL,
      chunk_min INTEGER NOT NULL DEFAULT 60,
      progress INTEGER NOT NULL DEFAULT 0,
      progress_mode TEXT NOT NULL DEFAULT 'manual',
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (parent_id) REFERENCES plans(id) ON DELETE SET NULL,
      FOREIGN KEY (category_code) REFERENCES categories(code) ON UPDATE CASCADE ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      title TEXT NOT NULL,
      start_min INTEGER,
      end_min INTEGER,
      duration_min INTEGER,
      status TEXT NOT NULL DEFAULT 'todo',
      confirm_state TEXT NOT NULL DEFAULT 'confirmed',
      category_code TEXT,
      sub_category TEXT,
      extra_tags TEXT NOT NULL DEFAULT '[]',
      wikilinks TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      subtasks TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'web',
      external_id TEXT,
      routine_id INTEGER,
      plan_id INTEGER,
      raw_line TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_code) REFERENCES categories(code) ON UPDATE CASCADE ON DELETE SET NULL,
      FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE SET NULL,
      FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS life_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      time_min INTEGER,
      event_type TEXT NOT NULL DEFAULT 'expense',
      title TEXT NOT NULL,
      amount REAL,
      direction TEXT,
      category TEXT,
      counterparty TEXT,
      source TEXT NOT NULL DEFAULT 'external',
      external_id TEXT UNIQUE,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS ai_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '日程规划对话',
      provider TEXT NOT NULL DEFAULT 'http',
      model TEXT NOT NULL DEFAULT '',
      cli_conversation_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      is_error INTEGER NOT NULL DEFAULT 0,
      meta TEXT NOT NULL DEFAULT '',
      draft_task_ids TEXT NOT NULL DEFAULT '[]',
      proposal_ids TEXT NOT NULL DEFAULT '[]',
      query_traces TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (session_id) REFERENCES ai_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_change_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL DEFAULT '',
      message_id INTEGER,
      source TEXT NOT NULL DEFAULT 'ai_chat',
      action_type TEXT NOT NULL,
      target_entity TEXT NOT NULL DEFAULT 'task',
      target_id INTEGER,
      payload_json TEXT NOT NULL DEFAULT '{}',
      before_snapshot_json TEXT,
      diff_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      result_json TEXT,
      error_text TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      decided_at TEXT
    );

    CREATE TABLE IF NOT EXISTS memos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      date TEXT,
      category_code TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      pinned INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      next_remind_at TEXT,
      remind_interval_days INTEGER,
      snooze_until TEXT,
      source TEXT NOT NULL DEFAULT 'web',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_code) REFERENCES categories(code) ON UPDATE CASCADE ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS countdowns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'once',
      title TEXT NOT NULL,
      group_tag TEXT NOT NULL DEFAULT '生活',
      category_code TEXT,
      target_date TEXT,
      target_time_min INTEGER,
      linked_task_id INTEGER,
      linked_plan_id INTEGER,
      cycle_mode TEXT NOT NULL DEFAULT 'from_completion',
      interval_days INTEGER,
      monthly_day INTEGER,
      anchor_date TEXT,
      last_done_at TEXT,
      next_due_date TEXT,
      remind_before_days INTEGER,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_code) REFERENCES categories(code) ON UPDATE CASCADE ON DELETE SET NULL,
      FOREIGN KEY (linked_task_id) REFERENCES tasks(id) ON DELETE SET NULL,
      FOREIGN KEY (linked_plan_id) REFERENCES plans(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS countdown_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      countdown_id INTEGER NOT NULL,
      done_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (countdown_id) REFERENCES countdowns(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(date, start_min, sort_order);
    CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category_code);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_life_events_date ON life_events(date, time_min);
    CREATE INDEX IF NOT EXISTS idx_plans_horizon ON plans(horizon, status, priority);
    CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON ai_messages(session_id, id);
    CREATE INDEX IF NOT EXISTS idx_ai_proposals_status ON ai_change_proposals(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_proposals_session ON ai_change_proposals(session_id, message_id);
    CREATE INDEX IF NOT EXISTS idx_memos_active ON memos(deleted_at, archived, pinned DESC, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_memos_date ON memos(date) WHERE date IS NOT NULL AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_countdowns_active ON countdowns(deleted_at, status, kind, next_due_date);
    CREATE INDEX IF NOT EXISTS idx_countdown_logs_cid ON countdown_logs(countdown_id, done_date DESC);
  `);

  addColumnIfMissing(db, 'categories', 'energy_slot', "TEXT NOT NULL DEFAULT 'any'");
  addColumnIfMissing(db, 'categories', 'description', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'routines', 'energy_slot', "TEXT NOT NULL DEFAULT 'any'");
  addColumnIfMissing(db, 'plans', 'energy_slot', "TEXT NOT NULL DEFAULT 'any'");
  addColumnIfMissing(db, 'plans', 'progress_mode', "TEXT NOT NULL DEFAULT 'manual'");
  addColumnIfMissing(db, 'tasks', 'external_id', 'TEXT');
  addColumnIfMissing(db, 'tasks', 'confirm_state', "TEXT NOT NULL DEFAULT 'confirmed'");
  addColumnIfMissing(db, 'tasks', 'routine_id', 'INTEGER');
  addColumnIfMissing(db, 'tasks', 'plan_id', 'INTEGER');
  addColumnIfMissing(db, 'tasks', 'sub_category', 'TEXT');
  addColumnIfMissing(db, 'tasks', 'deleted_at', 'TEXT');
  addColumnIfMissing(db, 'ai_messages', 'proposal_ids', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(db, 'ai_messages', 'query_traces', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(db, 'memos', 'next_remind_at', 'TEXT');
  addColumnIfMissing(db, 'memos', 'remind_interval_days', 'INTEGER');
  addColumnIfMissing(db, 'memos', 'snooze_until', 'TEXT');

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_external_id ON tasks(external_id) WHERE external_id IS NOT NULL;');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_confirm ON tasks(date, confirm_state);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_plan ON tasks(plan_id) WHERE plan_id IS NOT NULL;');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_routine ON tasks(routine_id) WHERE routine_id IS NOT NULL;');
  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at) WHERE deleted_at IS NOT NULL;');

  const isGlobal = opts.edition === 'global';
  const baseSettings = isGlobal ? GLOBAL_DEFAULT_SETTINGS : DEFAULT_SETTINGS;
  const presetList = isGlobal ? GLOBAL_CATEGORY_PRESETS : CATEGORY_PRESETS;
  const fallbackCats = isGlobal ? GLOBAL_DEFAULT_CATEGORIES : DEFAULT_CATEGORIES;

  const upsertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(baseSettings)) {
    upsertSetting.run(k, String(v));
  }

  const presetOverride = opts.defaultPreset
    ? presetList.find(p => p.id === opts.defaultPreset)?.categories
    : null;
  const seedCats = presetOverride || fallbackCats;

  const existingCatCount = Number(db.prepare('SELECT COUNT(*) AS c FROM categories').get()?.c || 0);
  if (existingCatCount === 0) {
    const upsertCat = db.prepare(`
      INSERT OR IGNORE INTO categories (code, name, color_light, color_dark, accent, sort_order, energy_slot, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of seedCats) {
      upsertCat.run(c.code, c.name, c.color_light, c.color_dark, c.accent, c.sort_order, c.energy_slot, c.description);
    }
  }

  if (!isGlobal && !presetOverride) {
    const migrated = db.prepare("SELECT value FROM settings WHERE key = 'cat_v2_taxonomy_applied'").get();
    if (!migrated) {
      const updCat = db.prepare(`UPDATE categories SET name = ?, energy_slot = ?, description = ? WHERE code = ?`);
      for (const c of DEFAULT_CATEGORIES) {
        updCat.run(c.name, c.energy_slot, c.description, c.code);
      }
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('cat_v2_taxonomy_applied', '1')").run();
    }
  }

  const agyModelMigrated = db.prepare("SELECT value FROM settings WHERE key = 'agy_default_hydrogen_medium_v1'").get();
  if (!agyModelMigrated) {
    const cur = db.prepare("SELECT value FROM settings WHERE key = 'default_agy_model'").get();
    if (!cur || !String(cur.value || '').trim()) {
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('default_agy_model', 'gemini-4-hydrogen-medium', datetime('now', 'localtime'))").run();
    }
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('agy_default_hydrogen_medium_v1', '1')").run();
  }

  if (!isGlobal) {
    const deepseekMigrated = db.prepare("SELECT value FROM settings WHERE key = 'deepseek_http_default_v1'").get();
    if (!deepseekMigrated) {
      const curUrl = db.prepare("SELECT value FROM settings WHERE key = 'llm_base_url'").get();
      if (!curUrl || !String(curUrl.value || '').trim()) {
        db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('llm_base_url', 'https://api.deepseek.com/v1', datetime('now', 'localtime'))").run();
      }
      const curModel = db.prepare("SELECT value FROM settings WHERE key = 'llm_model'").get();
      if (!curModel || !String(curModel.value || '').trim()) {
        db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('llm_model', 'deepseek-chat', datetime('now', 'localtime'))").run();
      }
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('ai_provider', 'http', datetime('now', 'localtime'))").run();
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('deepseek_http_default_v1', '1')").run();
    }
  }
}

export function getAllSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function updateSettings(db, patch = {}) {
  const upd = db.prepare(`
    INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now', 'localtime'))
  `);
  for (const [k, v] of Object.entries(patch)) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) continue;
    if (k === 'llm_api_key' && (v === '' || v === null || v === undefined) && !patch.clear_llm_api_key) {
      continue;
    }
    upd.run(k, String(v ?? ''));
  }
  if (patch.clear_llm_api_key) {
    upd.run('llm_api_key', '');
  }
  return getAllSettings(db);
}

export function formatMinutes(min) {
  if (min === null || min === undefined) return null;
  const n = Number(min);
  if (!Number.isFinite(n)) return null;
  const wrapped = ((n % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const suffix = n >= 1440 ? '+1' : '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${suffix}`;
}

export function formatMinutesClock(min) {
  if (min === null || min === undefined) return null;
  const n = Number(min);
  if (!Number.isFinite(n)) return null;
  const wrapped = ((n % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

export function parseTimeToMinutes(str) {
  if (str === null || str === undefined || str === '') return null;
  const m = String(str).trim().match(/^(\d{1,2})[:：](\d{2})(\+1)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3] === '+1' && h < 12) h += 24;
  if (h < 0 || h > 29 || min < 0 || min > 59) return null;
  return h * 60 + min;
}
