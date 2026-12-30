// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { formatMinutes, normalizeCategoryCode } from '../core/schema.mjs';
import { computeQueryStatsFromTasks, computeTaskSummaryByMonthCategory } from '../core/time_stats.mjs';

export const MAX_QUERY_ROUNDS = 3;
export const MAX_QUERIES_PER_ROUND = 4;
const MAX_RESULT_JSON_CHARS = 18000;

export const READ_QUERY_TOOL_NAMES = Object.freeze([
  'query_tasks',
  'query_stats',
  'search_memos',
  'query_plans_routines',
  'query_countdowns',
  'query_day_records',
  'query_life_events',
]);

const TOOL_SET = new Set(READ_QUERY_TOOL_NAMES);

function truncateStr(val, maxLen = 200) {
  const s = String(val ?? '').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
}

function safeDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function clampInt(val, defVal, minVal, maxVal) {
  const n = Number(val);
  if (!Number.isFinite(n)) return defVal;
  return Math.max(minVal, Math.min(maxVal, Math.trunc(n)));
}

function safeJsonArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function fmtDateRangeLabel(start, end) {
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  if (start) return `${start} 起`;
  if (end) return `截至 ${end}`;
  return '全时段';
}

function buildQuerySummary(tool, args = {}) {
  const range = fmtDateRangeLabel(args.start_date, args.end_date);
  const kw = args.keyword ? ` · 含「${truncateStr(args.keyword, 16)}」` : '';
  const cat = args.category_code ? ` · #${args.category_code}` : '';
  switch (tool) {
    case 'query_tasks': {
      const modeLbl = args.mode === 'summary' ? '汇总' : '明细';
      return `任务${modeLbl}：${range}${cat}${args.status ? ` · ${args.status}` : ''}${kw}`;
    }
    case 'query_stats': {
      const grp = args.group_by || 'category';
      return `统计（按${grp}）：${range}${cat}`;
    }
    case 'search_memos': {
      const tag = args.tag ? ` · #${truncateStr(args.tag, 12)}` : '';
      const arch = args.include_archived ? ' · 含归档' : '';
      return `备忘：${range}${cat}${tag}${arch}${kw}`;
    }
    case 'query_plans_routines': {
      const t = args.type === 'plans' ? '计划' : args.type === 'routines' ? 'Routine' : '计划与 Routine';
      return `${t}${args.status ? ` · ${args.status}` : ''}${args.horizon ? ` · ${args.horizon}` : ''}${kw}`;
    }
    case 'query_countdowns': {
      const logPart = args.include_logs ? ` · 含打卡(${fmtDateRangeLabel(args.log_start_date, args.log_end_date)})` : '';
      return `倒计时${args.status ? ` · ${args.status}` : ''}${logPart}${kw}`;
    }
    case 'query_day_records':
      return `作息记录：${range}`;
    case 'query_life_events': {
      const modeLbl = args.mode === 'summary' ? '汇总' : '明细';
      const dir = args.direction ? ` · ${args.direction}` : '';
      const lcat = args.category ? ` · ${truncateStr(args.category, 12)}` : '';
      return `生活事件${modeLbl}：${range}${dir}${lcat}${kw}`;
    }
    default:
      return `${tool}`;
  }
}

function sanitizeArgs(tool, rawArgs) {
  const a = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
  const out = {};
  const startDate = safeDate(a.start_date);
  const endDate = safeDate(a.end_date);
  if (startDate) out.start_date = startDate;
  if (endDate) out.end_date = endDate;
  if (a.keyword) out.keyword = truncateStr(a.keyword, 60);

  if (tool === 'query_tasks') {
    if (a.category_code) out.category_code = normalizeCategoryCode(a.category_code);
    if (a.sub_category) out.sub_category = truncateStr(a.sub_category, 32);
    if (['todo', 'done', 'cancelled'].includes(a.status)) out.status = a.status;
    if (a.include_drafts) out.include_drafts = true;
    out.mode = a.mode === 'summary' ? 'summary' : 'list';
    out.limit = clampInt(a.limit, 40, 1, 60);
  } else if (tool === 'query_stats') {
    if (a.category_code) out.category_code = normalizeCategoryCode(a.category_code);
    out.group_by = ['category', 'month', 'day', 'subcategory'].includes(a.group_by) ? a.group_by : 'category';
  } else if (tool === 'search_memos') {
    if (a.category_code) out.category_code = normalizeCategoryCode(a.category_code);
    if (a.tag) out.tag = truncateStr(a.tag, 24);
    if (a.include_archived) out.include_archived = true;
    out.limit = clampInt(a.limit, 30, 1, 50);
  } else if (tool === 'query_plans_routines') {
    out.type = ['all', 'plans', 'routines'].includes(a.type) ? a.type : 'all';
    if (['active', 'paused', 'done', 'archived'].includes(a.status)) out.status = a.status;
    if (['long', 'short'].includes(a.horizon)) out.horizon = a.horizon;
    if (a.active_only !== undefined) out.active_only = Boolean(a.active_only);
  } else if (tool === 'query_countdowns') {
    if (['active', 'done', 'paused'].includes(a.status)) out.status = a.status;
    if (a.include_logs) out.include_logs = true;
    const ls = safeDate(a.log_start_date);
    const le = safeDate(a.log_end_date);
    if (ls) out.log_start_date = ls;
    if (le) out.log_end_date = le;
    out.limit = clampInt(a.limit, 40, 1, 40);
  } else if (tool === 'query_day_records') {
    out.limit = clampInt(a.limit, 60, 1, 60);
  } else if (tool === 'query_life_events') {
    if (a.category) out.category = truncateStr(a.category, 32);
    if (a.direction) out.direction = truncateStr(a.direction, 16);
    if (a.min_amount !== undefined && a.min_amount !== null && Number.isFinite(Number(a.min_amount))) {
      out.min_amount = Number(a.min_amount);
    }
    if (a.max_amount !== undefined && a.max_amount !== null && Number.isFinite(Number(a.max_amount))) {
      out.max_amount = Number(a.max_amount);
    }
    out.mode = a.mode === 'summary' ? 'summary' : 'list';
    out.limit = clampInt(a.limit, 40, 1, 60);
  }
  return out;
}

/**
 * Validate and normalize model-requested read queries.
 * Unknown tools are dropped; capped at MAX_QUERIES_PER_ROUND.
 */
export function normalizeQueryRequest(rawQueries) {
  if (!Array.isArray(rawQueries)) return [];
  const normalized = [];
  for (const item of rawQueries) {
    if (!item || typeof item !== 'object') continue;
    const tool = String(item.tool || item.name || '').trim();
    if (!TOOL_SET.has(tool)) continue;
    const args = sanitizeArgs(tool, item.args || item.params || {});
    normalized.push({
      tool,
      args,
      summary: buildQuerySummary(tool, args),
    });
    if (normalized.length >= MAX_QUERIES_PER_ROUND) break;
  }
  return normalized;
}

function runQueryTasks(db, args) {
  const where = ['deleted_at IS NULL'];
  const params = [];
  if (!args.include_drafts) {
    where.push("COALESCE(confirm_state, 'confirmed') != 'draft'");
  }
  if (args.start_date) {
    where.push('date >= ?');
    params.push(args.start_date);
  }
  if (args.end_date) {
    where.push('date <= ?');
    params.push(args.end_date);
  }
  if (args.category_code) {
    where.push('category_code = ?');
    params.push(args.category_code);
  }
  if (args.sub_category) {
    where.push('sub_category LIKE ?');
    params.push(`%${args.sub_category}%`);
  }
  if (args.status) {
    where.push('status = ?');
    params.push(args.status);
  }
  if (args.keyword) {
    where.push('(title LIKE ? OR notes LIKE ?)');
    const like = `%${args.keyword}%`;
    params.push(like, like);
  }
  const whereSql = where.join(' AND ');

  if (args.mode === 'summary') {
    const rows = db.prepare(`
      SELECT date, start_min, end_min, duration_min, status, category_code
      FROM tasks WHERE ${whereSql}
    `).all(...params);
    const summary = computeTaskSummaryByMonthCategory(rows, { limit: 60 });
    return {
      hit_count: summary.total_count,
      truncated: summary.truncated,
      data: {
        mode: 'summary',
        total_count: summary.total_count,
        active_days: summary.active_days,
        done_count: summary.done_count,
        total_hours: summary.total_hours,
        overlap_minutes: summary.overlap_minutes,
        by_month_category: summary.by_month_category,
      },
    };
  }

  const limit = clampInt(args.limit, 40, 1, 60);
  const countRow = db.prepare(`SELECT COUNT(*) AS c FROM tasks WHERE ${whereSql}`).get(...params);
  const totalCount = Number(countRow?.c || 0);
  const rows = db.prepare(`
    SELECT id, date, title, start_min, end_min, duration_min, status, confirm_state,
           category_code, sub_category, notes
    FROM tasks
    WHERE ${whereSql}
    ORDER BY date DESC, (start_min IS NULL) ASC, start_min ASC, id DESC
    LIMIT ?
  `).all(...params, limit);

  const items = rows.map(r => ({
    id: r.id,
    date: r.date,
    start: formatMinutes(r.start_min),
    end: formatMinutes(r.end_min),
    dur_min: r.duration_min ?? null,
    title: r.title,
    cat: r.category_code,
    sub_cat: r.sub_category || undefined,
    status: r.status,
    notes: r.notes ? truncateStr(r.notes, 100) : undefined,
  }));

  const truncated = totalCount > items.length;
  return {
    hit_count: totalCount,
    truncated,
    data: {
      mode: 'list',
      total_count: totalCount,
      returned: items.length,
      truncated,
      ...(truncated ? { hint: '结果已截断；如需全局概览请改用 mode:"summary" 或 query_stats，或缩小日期范围。' } : {}),
      items,
    },
  };
}

function runQueryStats(db, args) {
  const where = ["deleted_at IS NULL", "COALESCE(confirm_state, 'confirmed') != 'draft'"];
  const params = [];
  if (args.start_date) {
    where.push('date >= ?');
    params.push(args.start_date);
  }
  if (args.end_date) {
    where.push('date <= ?');
    params.push(args.end_date);
  }
  if (args.category_code) {
    where.push('category_code = ?');
    params.push(args.category_code);
  }
  const whereSql = where.join(' AND ');

  const groupBy = args.group_by || 'category';
  const rows = db.prepare(`
    SELECT date, start_min, end_min, duration_min, status, category_code, sub_category
    FROM tasks WHERE ${whereSql}
  `).all(...params);
  const stats = computeQueryStatsFromTasks(rows, { groupBy, limit: 60 });

  return {
    hit_count: stats.summary.total_tasks,
    truncated: stats.truncated,
    data: {
      group_by: groupBy,
      range: fmtDateRangeLabel(args.start_date, args.end_date),
      summary: stats.summary,
      groups: stats.groups,
      truncated: stats.truncated,
    },
  };
}

function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

const sqliteJsonSupportCache = new WeakMap();

function supportsSqliteJson(db) {
  if (!db || typeof db.prepare !== 'function') return false;
  if (sqliteJsonSupportCache.has(db)) return sqliteJsonSupportCache.get(db);
  let supported = false;
  try {
    const v = db.prepare("SELECT json_valid('[]') AS ok").get();
    const e = db.prepare("SELECT value FROM json_each('[\"x\"]')").all();
    supported = Number(v?.ok) === 1 && Array.isArray(e) && e.length === 1;
  } catch {
    supported = false;
  }
  sqliteJsonSupportCache.set(db, supported);
  return supported;
}

function runSearchMemos(db, args) {
  const tagArrayExpr = "CASE WHEN json_valid(memos.tags) THEN memos.tags ELSE '[]' END";
  const where = ['deleted_at IS NULL'];
  const params = [];
  if (!args.include_archived) {
    where.push('archived = 0');
  }
  if (args.start_date) {
    where.push('COALESCE(date, substr(created_at, 1, 10)) >= ?');
    params.push(args.start_date);
  }
  if (args.end_date) {
    where.push('COALESCE(date, substr(created_at, 1, 10)) <= ?');
    params.push(args.end_date);
  }
  if (args.category_code) {
    where.push('category_code = ?');
    params.push(args.category_code);
  }

  const kwTokens = args.keyword ? String(args.keyword).trim().split(/\s+/).filter(Boolean).slice(0, 6) : [];
  const cleanTag = args.tag ? String(args.tag).trim().replace(/^#+/, '') : '';
  const needJsonFilter = kwTokens.length > 0 || Boolean(cleanTag);
  const limit = clampInt(args.limit, 30, 1, 50);

  let totalCount;
  let rows;
  if (needJsonFilter && !supportsSqliteJson(db)) {
    const baseWhereSql = where.join(' AND ');
    const candidates = db.prepare(`
      SELECT id, title, content, date, category_code, tags, pinned, archived, next_remind_at, created_at, updated_at
      FROM memos
      WHERE ${baseWhereSql}
      ORDER BY pinned DESC, updated_at DESC, id DESC
    `).all(...params);
    const matched = candidates.filter((r) => {
      const tagsArr = safeJsonArray(r.tags).map((tg) => String(tg || ''));
      const tagsLow = tagsArr.map((tg) => tg.toLowerCase());
      if (kwTokens.length > 0) {
        const titleLow = String(r.title || '').toLowerCase();
        const contentLow = String(r.content || '').toLowerCase();
        for (const tok of kwTokens) {
          const tLow = tok.toLowerCase();
          if (!titleLow.includes(tLow) && !contentLow.includes(tLow) && !tagsLow.some((tg) => tg.includes(tLow))) {
            return false;
          }
        }
      }
      if (cleanTag) {
        if (cleanTag === 'UNTAGGED') {
          if (tagsLow.length !== 0) return false;
        } else if (!tagsLow.includes(cleanTag.toLowerCase())) {
          return false;
        }
      }
      return true;
    });
    totalCount = matched.length;
    rows = matched.slice(0, limit);
  } else {
    if (kwTokens.length > 0) {
      for (const tok of kwTokens) {
        const like = `%${escapeLike(tok)}%`;
        where.push(`(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM json_each(${tagArrayExpr}) WHERE value LIKE ? ESCAPE '\\'))`);
        params.push(like, like, like);
      }
    }
    if (cleanTag) {
      if (cleanTag === 'UNTAGGED') {
        where.push(`NOT EXISTS (SELECT 1 FROM json_each(${tagArrayExpr}))`);
      } else {
        where.push(`EXISTS (SELECT 1 FROM json_each(${tagArrayExpr}) WHERE LOWER(value) = LOWER(?))`);
        params.push(cleanTag);
      }
    }
    const whereSql = where.join(' AND ');
    const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM memos WHERE ${whereSql}`).get(...params);
    totalCount = Number(totalRow?.c || 0);
    rows = db.prepare(`
      SELECT id, title, content, date, category_code, tags, pinned, archived, next_remind_at, created_at, updated_at
      FROM memos
      WHERE ${whereSql}
      ORDER BY pinned DESC, updated_at DESC, id DESC
      LIMIT ?
    `).all(...params, limit);
  }

  const items = rows.map(r => ({
    id: r.id,
    title: r.title || undefined,
    content: truncateStr(r.content, 240),
    date: r.date || null,
    cat: r.category_code || null,
    tags: safeJsonArray(r.tags),
    pinned: Boolean(r.pinned),
    archived: Boolean(r.archived),
    next_remind_at: r.next_remind_at || undefined,
    updated_at: r.updated_at,
  }));

  const truncated = totalCount > items.length;
  return {
    hit_count: totalCount,
    truncated,
    data: { total_count: totalCount, returned: items.length, truncated, items },
  };
}

function runQueryPlansRoutines(db, args) {
  const type = args.type || 'all';
  const result = {};
  let hitCount = 0;
  let truncated = false;

  if (type === 'all' || type === 'plans') {
    const where = ['1 = 1'];
    const params = [];
    if (args.status) {
      where.push('status = ?');
      params.push(args.status);
    }
    if (args.horizon) {
      where.push('horizon = ?');
      params.push(args.horizon);
    }
    if (args.keyword) {
      where.push('(title LIKE ? OR notes LIKE ?)');
      const like = `%${args.keyword}%`;
      params.push(like, like);
    }
    const rows = db.prepare(`
      SELECT id, title, horizon, parent_id, category_code, priority, energy_slot,
             start_date, target_date, est_hours, chunk_min, progress, status, notes
      FROM plans
      WHERE ${where.join(' AND ')}
      ORDER BY (status = 'active') DESC, priority ASC, id DESC
      LIMIT 51
    `).all(...params);
    if (rows.length > 50) truncated = true;
    const plans = rows.slice(0, 50).map(p => ({
      id: p.id,
      title: p.title,
      horizon: p.horizon,
      parent_id: p.parent_id || undefined,
      cat: p.category_code,
      prio: p.priority,
      start_date: p.start_date || undefined,
      target_date: p.target_date || undefined,
      est_hours: p.est_hours ?? undefined,
      chunk_min: p.chunk_min,
      progress: p.progress,
      status: p.status,
      notes: p.notes ? truncateStr(p.notes, 120) : undefined,
    }));
    result.plans = plans;
    hitCount += plans.length;
  }

  if (type === 'all' || type === 'routines') {
    const where = ['1 = 1'];
    const params = [];
    if (args.active_only) {
      where.push('active = 1');
    }
    if (args.keyword) {
      where.push('(title LIKE ? OR notes LIKE ?)');
      const like = `%${args.keyword}%`;
      params.push(like, like);
    }
    const rows = db.prepare(`
      SELECT id, title, category_code, freq_type, days_of_week, preferred_start_min,
             duration_min, priority, energy_slot, active, notes
      FROM routines
      WHERE ${where.join(' AND ')}
      ORDER BY active DESC, priority ASC, id DESC
      LIMIT 51
    `).all(...params);
    if (rows.length > 50) truncated = true;
    const routines = rows.slice(0, 50).map(r => ({
      id: r.id,
      title: r.title,
      cat: r.category_code,
      freq: r.freq_type,
      days: safeJsonArray(r.days_of_week),
      pref: formatMinutes(r.preferred_start_min),
      dur_min: r.duration_min,
      active: Boolean(r.active),
      notes: r.notes ? truncateStr(r.notes, 100) : undefined,
    }));
    result.routines = routines;
    hitCount += routines.length;
  }

  return {
    hit_count: hitCount,
    truncated,
    data: { ...result, truncated },
  };
}

function runQueryCountdowns(db, args) {
  const where = ['deleted_at IS NULL'];
  const params = [];
  if (args.status) {
    where.push('status = ?');
    params.push(args.status);
  }
  if (args.keyword) {
    where.push('(title LIKE ? OR group_tag LIKE ? OR notes LIKE ?)');
    const like = `%${args.keyword}%`;
    params.push(like, like, like);
  }
  const limit = clampInt(args.limit, 40, 1, 40);
  const rows = db.prepare(`
    SELECT id, kind, title, group_tag, category_code, target_date, next_due_date,
           cycle_mode, interval_days, monthly_day, last_done_at, status, notes
    FROM countdowns
    WHERE ${where.join(' AND ')}
    ORDER BY (status = 'active') DESC, COALESCE(next_due_date, target_date, '9999-12-31') ASC, id DESC
    LIMIT ?
  `).all(...params, limit + 1);
  let truncated = rows.length > limit;
  const countdowns = rows.slice(0, limit).map(c => ({
    id: c.id,
    kind: c.kind,
    title: c.title,
    group: c.group_tag,
    cat: c.category_code || undefined,
    target_date: c.target_date || undefined,
    next_due_date: c.next_due_date || undefined,
    cycle_mode: c.kind === 'periodic' ? c.cycle_mode : undefined,
    interval_days: c.interval_days || undefined,
    monthly_day: c.monthly_day || undefined,
    last_done_at: c.last_done_at || undefined,
    status: c.status,
    notes: c.notes ? truncateStr(c.notes, 100) : undefined,
  }));

  let logs = undefined;
  let logCount = 0;
  if (args.include_logs) {
    const lWhere = ['c.deleted_at IS NULL'];
    const lParams = [];
    if (args.log_start_date) {
      lWhere.push('l.done_date >= ?');
      lParams.push(args.log_start_date);
    }
    if (args.log_end_date) {
      lWhere.push('l.done_date <= ?');
      lParams.push(args.log_end_date);
    }
    if (args.keyword) {
      lWhere.push('(c.title LIKE ? OR l.note LIKE ?)');
      const like = `%${args.keyword}%`;
      lParams.push(like, like);
    }
    const logRows = db.prepare(`
      SELECT l.id, l.countdown_id, c.title AS countdown_title, l.done_date, l.note
      FROM countdown_logs l
      JOIN countdowns c ON c.id = l.countdown_id
      WHERE ${lWhere.join(' AND ')}
      ORDER BY l.done_date DESC, l.id DESC
      LIMIT 61
    `).all(...lParams);
    if (logRows.length > 60) truncated = true;
    logs = logRows.slice(0, 60).map(l => ({
      countdown_id: l.countdown_id,
      title: l.countdown_title,
      done_date: l.done_date,
      note: l.note ? truncateStr(l.note, 80) : undefined,
    }));
    logCount = logs.length;
  }

  return {
    hit_count: countdowns.length + logCount,
    truncated,
    data: {
      countdowns,
      ...(logs !== undefined ? { logs } : {}),
      truncated,
    },
  };
}

function runQueryDayRecords(db, args) {
  const where = ['1 = 1'];
  const params = [];
  if (args.start_date) {
    where.push('date >= ?');
    params.push(args.start_date);
  }
  if (args.end_date) {
    where.push('date <= ?');
    params.push(args.end_date);
  }
  const whereSql = where.join(' AND ');
  const limit = clampInt(args.limit, 60, 1, 60);
  const totalRow = db.prepare(`
    SELECT COUNT(*) AS total_days,
           SUM(CASE WHEN wake_time IS NOT NULL AND wake_time != '' THEN 1 ELSE 0 END) AS with_wake,
           SUM(CASE WHEN sleep_time IS NOT NULL AND sleep_time != '' THEN 1 ELSE 0 END) AS with_sleep
    FROM day_records WHERE ${whereSql}
  `).get(...params) || {};
  const totalDays = Number(totalRow.total_days || 0);
  const rows = db.prepare(`
    SELECT date, wake_time, sleep_time, location, weather
    FROM day_records
    WHERE ${whereSql}
    ORDER BY date DESC
    LIMIT ?
  `).all(...params, limit);
  const truncated = totalDays > rows.length;
  return {
    hit_count: totalDays,
    truncated,
    data: {
      total_days: totalDays,
      with_wake_count: Number(totalRow.with_wake || 0),
      with_sleep_count: Number(totalRow.with_sleep || 0),
      returned: rows.length,
      truncated,
      records: rows,
    },
  };
}

function runQueryLifeEvents(db, args) {
  const where = ['1 = 1'];
  const params = [];
  if (args.start_date) {
    where.push('date >= ?');
    params.push(args.start_date);
  }
  if (args.end_date) {
    where.push('date <= ?');
    params.push(args.end_date);
  }
  if (args.category) {
    where.push('category LIKE ?');
    params.push(`%${args.category}%`);
  }
  if (args.direction) {
    where.push('direction = ?');
    params.push(args.direction);
  }
  if (args.min_amount !== undefined) {
    where.push('amount >= ?');
    params.push(args.min_amount);
  }
  if (args.max_amount !== undefined) {
    where.push('amount <= ?');
    params.push(args.max_amount);
  }
  if (args.keyword) {
    where.push('(title LIKE ? OR counterparty LIKE ? OR category LIKE ?)');
    const like = `%${args.keyword}%`;
    params.push(like, like, like);
  }
  const whereSql = where.join(' AND ');

  if (args.mode === 'summary') {
    const totals = db.prepare(`
      SELECT COUNT(*) AS total_count,
             COALESCE(SUM(CASE WHEN amount IS NOT NULL THEN amount ELSE 0 END), 0) AS total_amount
      FROM life_events WHERE ${whereSql}
    `).get(...params) || {};
    const groups = db.prepare(`
      SELECT COALESCE(direction, 'other') AS direction,
             COALESCE(category, '未分类') AS category,
             COUNT(*) AS count,
             COALESCE(SUM(CASE WHEN amount IS NOT NULL THEN amount ELSE 0 END), 0) AS total_amount
      FROM life_events WHERE ${whereSql}
      GROUP BY COALESCE(direction, 'other'), COALESCE(category, '未分类')
      ORDER BY total_amount DESC, count DESC
      LIMIT 60
    `).all(...params).map(g => ({
      direction: g.direction,
      category: g.category,
      count: Number(g.count || 0),
      total_amount: Number((Number(g.total_amount) || 0).toFixed(2)),
    }));
    const totalCount = Number(totals.total_count || 0);
    return {
      hit_count: totalCount,
      truncated: groups.length >= 60,
      data: {
        mode: 'summary',
        total_count: totalCount,
        total_amount: Number((Number(totals.total_amount) || 0).toFixed(2)),
        by_direction_category: groups,
      },
    };
  }

  const limit = clampInt(args.limit, 40, 1, 60);
  const countRow = db.prepare(`SELECT COUNT(*) AS c FROM life_events WHERE ${whereSql}`).get(...params);
  const totalCount = Number(countRow?.c || 0);
  const rows = db.prepare(`
    SELECT id, date, time_min, event_type, title, amount, direction, category, counterparty
    FROM life_events
    WHERE ${whereSql}
    ORDER BY date DESC, (time_min IS NULL) ASC, time_min DESC, id DESC
    LIMIT ?
  `).all(...params, limit);
  const items = rows.map(e => ({
    id: e.id,
    date: e.date,
    time: formatMinutes(e.time_min),
    type: e.event_type,
    title: e.title,
    amount: e.amount ?? null,
    direction: e.direction || undefined,
    category: e.category || undefined,
    counterparty: e.counterparty || undefined,
  }));
  const truncated = totalCount > items.length;
  return {
    hit_count: totalCount,
    truncated,
    data: { total_count: totalCount, returned: items.length, truncated, items },
  };
}

export function executeReadQuery(db, query) {
  const tool = String(query?.tool || '').trim();
  if (!TOOL_SET.has(tool)) {
    return {
      ok: false,
      tool,
      summary: buildQuerySummary(tool, {}),
      hit_count: 0,
      truncated: false,
      error: `不支持的只读查询工具: ${tool}`,
      data: null,
    };
  }
  const args = sanitizeArgs(tool, query?.args || {});
  const summary = query?.summary || buildQuerySummary(tool, args);
  try {
    let out;
    if (tool === 'query_tasks') out = runQueryTasks(db, args);
    else if (tool === 'query_stats') out = runQueryStats(db, args);
    else if (tool === 'search_memos') out = runSearchMemos(db, args);
    else if (tool === 'query_plans_routines') out = runQueryPlansRoutines(db, args);
    else if (tool === 'query_countdowns') out = runQueryCountdowns(db, args);
    else if (tool === 'query_day_records') out = runQueryDayRecords(db, args);
    else if (tool === 'query_life_events') out = runQueryLifeEvents(db, args);
    return {
      ok: true,
      tool,
      summary,
      hit_count: out.hit_count,
      truncated: Boolean(out.truncated),
      data: out.data,
    };
  } catch (err) {
    return {
      ok: false,
      tool,
      summary,
      hit_count: 0,
      truncated: false,
      error: err?.message || '只读查询失败',
      data: null,
    };
  }
}

function shrinkPayloadArray(data, ratio = 0.5) {
  if (!data || typeof data !== 'object') return false;
  for (const key of ['items', 'records', 'groups', 'by_month_category', 'by_direction_category', 'logs', 'plans', 'routines', 'countdowns']) {
    if (Array.isArray(data[key]) && data[key].length > 5) {
      data[key] = data[key].slice(0, Math.max(5, Math.floor(data[key].length * ratio)));
      data.budget_truncated = true;
      return true;
    }
  }
  return false;
}

/**
 * Execute normalized read queries with strict character budget protection.
 */
export function executeReadQueries(db, queries) {
  const normalized = normalizeQueryRequest(queries);
  const results = [];
  const traces = [];

  for (const q of normalized) {
    const res = executeReadQuery(db, q);
    results.push({
      tool: res.tool,
      summary: res.summary,
      ok: res.ok,
      ...(res.ok ? { data: res.data } : { error: res.error }),
    });
    traces.push({
      tool: res.tool,
      summary: res.summary,
      hit_count: res.hit_count,
      truncated: res.truncated,
      ok: res.ok,
      ...(res.error ? { error: res.error } : {}),
    });
  }

  let budgetGuard = 0;
  while (JSON.stringify(results).length > MAX_RESULT_JSON_CHARS && budgetGuard < 8) {
    budgetGuard++;
    let shrunkAny = false;
    for (const r of results) {
      if (r.ok && shrinkPayloadArray(r.data, 0.55)) {
        shrunkAny = true;
      }
    }
    if (!shrunkAny) break;
  }

  if (budgetGuard > 0) {
    for (let i = 0; i < traces.length; i++) {
      if (results[i]?.data?.budget_truncated) {
        traces[i].truncated = true;
      }
    }
  }

  return { results, traces };
}

export function formatQueryToolSpecForPrompt(edition = 'cn') {
  if (edition === 'global') {
    return [
      '- `query_tasks`: Search historical or future tasks by date range, category, status, or keyword. args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "keyword"?: "", "category_code"?: "", "sub_category"?: "", "status"?: "todo|done|cancelled", "include_drafts"?: false, "mode"?: "list|summary", "limit"?: 40 }` (list max 60; prefer `mode:"summary"` for ranges > 1 month)',
      '- `query_stats`: Cross-period energy and time allocation stats. args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "group_by"?: "category|month|day|subcategory", "category_code"?: "" }`',
      '- `search_memos`: Search historical or archived memos. args: `{ "keyword"?: "", "tag"?: "", "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "include_archived"?: false, "limit"?: 30 }`',
      '- `query_plans_routines`: Query all long/short plans and routines. args: `{ "type"?: "all|plans|routines", "status"?: "active|paused|done|archived", "horizon"?: "long|short", "keyword"?: "", "active_only"?: false }`',
      '- `query_countdowns`: Query countdowns and check-in history logs. args: `{ "status"?: "active|done|paused", "keyword"?: "", "include_logs"?: false, "log_start_date"?: "YYYY-MM-DD", "log_end_date"?: "YYYY-MM-DD", "limit"?: 40 }`',
      '- `query_day_records`: Query historical wake/sleep, location, and weather logs. args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "limit"?: 60 }`',
      '- `query_life_events`: Query life events and transaction records. args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "keyword"?: "", "category"?: "", "direction"?: "", "min_amount"?: number, "max_amount"?: number, "mode"?: "list|summary", "limit"?: 40 }`',
    ].join('\n');
  }
  return [
    '- `query_tasks`：按时段/分类/状态/关键词检索历史或远期任务。args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "keyword"?: "", "category_code"?: "", "sub_category"?: "", "status"?: "todo|done|cancelled", "include_drafts"?: false, "mode"?: "list|summary", "limit"?: 40 }`（list 上限 60 条；跨度>1个月优先 `mode:"summary"`）',
    '- `query_stats`：跨时段精力统计与聚合分析。args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "group_by"?: "category|month|day|subcategory", "category_code"?: "" }`',
    '- `search_memos`：检索历史/归档备忘录。args: `{ "keyword"?: "", "tag"?: "", "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "include_archived"?: false, "limit"?: 30 }`',
    '- `query_plans_routines`：查询全部历史/当前长期与短期计划及 Routine。args: `{ "type"?: "all|plans|routines", "status"?: "active|paused|done|archived", "horizon"?: "long|short", "keyword"?: "", "active_only"?: false }`',
    '- `query_countdowns`：查询倒计时及历史打卡记录。args: `{ "status"?: "active|done|paused", "keyword"?: "", "include_logs"?: false, "log_start_date"?: "YYYY-MM-DD", "log_end_date"?: "YYYY-MM-DD", "limit"?: 40 }`',
    '- `query_day_records`：查询历史作息/地点/天气记录。args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "limit"?: 60 }`',
    '- `query_life_events`：查询生活事件与收支账单。args: `{ "start_date"?: "YYYY-MM-DD", "end_date"?: "YYYY-MM-DD", "keyword"?: "", "category"?: "", "direction"?: "", "min_amount"?: number, "max_amount"?: number, "mode"?: "list|summary", "limit"?: 40 }`',
  ].join('\n');
}
