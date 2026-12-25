// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import {
  formatMinutes,
  getAllSettings,
  getLocalNowMinutes,
  getLocalToday,
  parseTimeToMinutes,
  EW_SUBCATEGORY_PRESETS,
} from '../core/schema.mjs';
import { parseQuickTaskText, inferEwSubCategory } from '../core/parser.mjs';
import {
  addDaysLocal,
  computeFreeSlots,
  confirmDraftTasks,
  createValidationError,
  discardDraftTasks,
  doesRoutineMatchDate,
  findConflictsForInterval,
  generateDayDraft,
  generateRangeDraft,
  getDayWindow,
  getHydratedPlans,
  getHydratedRoutines,
  getRolloverCandidates,
  hydrateTaskRow,
  rolloverTasks,
  validateCategoryCode,
  validateDateStr,
  validateTimeBounds,
} from '../core/planning.mjs';
import {
  listMemos,
  listPendingReviewMemos,
  createMemo,
  updateMemo,
  deleteMemo,
  snoozeMemo,
  convertMemoToTask,
} from '../core/memos.mjs';
import {
  listCountdowns,
  createCountdown,
  updateCountdown,
  deleteCountdown,
  checkinCountdown,
} from '../core/countdowns.mjs';

/**
 * L1 AI Collaboration Layer:
 * Aggregates context across Core Schedule + Routines + Short/Long Plans + Free Slots + Rollover + vertical modules,
 * and provides unified ingestion & full CRUD cross-module dispatch endpoints.
 */
export function buildAiContext(db, dateStr, daysCount = 2) {
  const today = dateStr ? validateDateStr(dateStr, 'date') : getLocalToday();
  const span = Math.max(1, Math.min(Number(daysCount) || 2, 7));
  const dates = Array.from({ length: span }, (_, i) => addDaysLocal(today, i));
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const tomorrow = addDaysLocal(today, 1);

  const rawSettings = getAllSettings(db);
  const settings = {
    ...rawSettings,
    llm_api_key_set: Boolean(rawSettings.llm_api_key),
    llm_api_key: '',
  };
  const dayWindow = getDayWindow(db, today);
  const categories = db.prepare('SELECT code, name, energy_slot, description FROM categories ORDER BY sort_order ASC').all();
  const tasks = db.prepare(`
    SELECT id, date, title, start_min, end_min, duration_min, status, confirm_state,
           category_code, sub_category, source, external_id, routine_id, plan_id, notes
    FROM tasks WHERE deleted_at IS NULL AND date >= ? AND date <= ?
    ORDER BY date ASC, (start_min IS NULL) ASC, start_min ASC
  `).all(startDate, endDate).map(t => ({
    ...t,
    confirm_state: t.confirm_state || 'confirmed',
    start_time: formatMinutes(t.start_min),
    end_time: formatMinutes(t.end_min),
  }));

  const events = db.prepare(`
    SELECT date, time_min, title, amount, direction, category, counterparty, source
    FROM life_events WHERE date >= ? AND date <= ?
    ORDER BY date ASC, time_min ASC
  `).all(startDate, endDate).map(e => ({ ...e, time_str: formatMinutes(e.time_min) }));

  const routines = getHydratedRoutines(db, today).filter(r => r.active).map(r => ({
    ...r,
    matches_today: doesRoutineMatchDate(r, today),
    matching_dates: dates.filter(d => doesRoutineMatchDate(r, d)),
  }));

  const activePlans = getHydratedPlans(db, { status: 'active' });
  const longPlans = activePlans.filter(p => p.horizon === 'long');
  const shortPlans = activePlans.filter(p => p.horizon === 'short');
  const rollover = getRolloverCandidates(db, today, 7);
  const memos = listMemos(db, { archived: '0', limit: 30 }).memos;
  const pendingReviewMemos = listPendingReviewMemos(db, today);
  const countdowns = listCountdowns(db, { today, status: 'active' }).countdowns;
  const unscheduledTodos = tasks.filter(t => t.confirm_state !== 'draft' && t.start_min === null && t.status === 'todo');
  const pendingProposalsRow = db.prepare("SELECT COUNT(*) AS c FROM ai_change_proposals WHERE status = 'pending'").get();
  const pendingProposals = db.prepare(`
    SELECT id, action_type, target_id, diff_summary
    FROM ai_change_proposals
    WHERE status = 'pending'
    ORDER BY id DESC
    LIMIT 15
  `).all();
  const currentTime = formatMinutes(getLocalNowMinutes());
  const taskCoverage = db.prepare(`
    SELECT MIN(date) AS earliest_date, MAX(date) AS latest_date, COUNT(*) AS total_tasks
    FROM tasks WHERE deleted_at IS NULL
  `).get() || {};
  const memoCountRow = db.prepare('SELECT COUNT(*) AS c FROM memos WHERE deleted_at IS NULL').get() || {};
  const eventCountRow = db.prepare('SELECT COUNT(*) AS c FROM life_events').get() || {};
  const dbCoverage = {
    earliest_date: taskCoverage.earliest_date || null,
    latest_date: taskCoverage.latest_date || null,
    total_tasks: Number(taskCoverage.total_tasks || 0),
    total_memos: Number(memoCountRow.c || 0),
    total_life_events: Number(eventCountRow.c || 0),
  };

  const freeSlotsByDate = {};
  const draftsByDate = {};
  for (const d of dates) {
    const win = getDayWindow(db, d);
    const dayTasks = tasks.filter(t => t.date === d);
    freeSlotsByDate[d] = computeFreeSlots(dayTasks, {
      dayStartMin: win.day_start_min,
      dayEndMin: win.day_end_min,
      minGapMin: 20,
      includeDrafts: false,
    });
    draftsByDate[d] = dayTasks.filter(t => t.confirm_state === 'draft');
  }

  return {
    system: 'ChronoCore',
    date: today,
    current_time: currentTime,
    tomorrow,
    dates,
    day_window: dayWindow,
    settings,
    categories,
    ew_subcategories: EW_SUBCATEGORY_PRESETS,
    tasks: tasks.filter(t => t.confirm_state !== 'draft'),
    unscheduled_todos: unscheduledTodos,
    drafts: tasks.filter(t => t.confirm_state === 'draft'),
    drafts_by_date: draftsByDate,
    free_slots_by_date: freeSlotsByDate,
    rollover_candidates: rollover.tasks,
    routines,
    plans: {
      long: longPlans,
      short: shortPlans,
    },
    memos,
    pending_review_memos: pendingReviewMemos,
    countdowns,
    pending_proposals_count: pendingProposalsRow?.c || 0,
    pending_proposals: pendingProposals,
    db_coverage: dbCoverage,
    events,
    modules: [
      { id: 'core_schedule', status: 'active', description: '通用日程增删改查与时间总线写入（经 AI 变更提案审批后落库）' },
      { id: 'planning', status: 'active', description: 'Routine / 短期计划 / 长期计划 / 整周排期 / 滚转 / 草案确认闭环' },
      { id: 'memos', status: 'active', description: '轻量备忘录（双层折叠、标签分组、久置再推送与转待办/日程）' },
      { id: 'countdowns', status: 'active', description: '单次双向联动倒计时与周期性倒计时（完成日起 / 固定周期）' },
      { id: 'ai_cli', status: 'active', description: 'AI 规划接口（后端硬审批闸门：全部写操作均先提交待审提案）' },
    ],
    endpoints: {
      context: 'GET /api/ai/context?date=YYYY-MM-DD&days=2',
      chat: 'POST /api/ai/chat',
      cli_status: 'GET /api/ai/cli/status',
      ingest: 'POST /api/ai/ingest (默认进入待审提案队列)',
      dispatch: 'POST /api/ai/dispatch (默认进入待审提案队列)',
      proposals: 'GET /api/ai/proposals',
      planning_summary: 'GET /api/planning/summary?date=YYYY-MM-DD',
      generate_draft: 'POST /api/planning/generate-draft',
      generate_week: 'POST /api/planning/generate-week',
      confirm_draft: 'POST /api/planning/confirm',
      discard_draft: 'POST /api/planning/discard',
      rollover: 'GET|POST /api/planning/rollover',
      routines: 'GET|POST /api/routines',
      plans: 'GET|POST /api/plans',
      memos: 'GET|POST /api/memos',
      countdowns: 'GET|POST /api/countdowns',
      notifications_pending: 'GET /api/notifications/pending',
      settings: 'GET|PATCH /api/settings',
      backup: 'POST /api/backup',
    },
    dispatch_actions: [
      'core_schedule',
      'propose_draft',
      'generate_draft',
      'generate_week_draft',
      'task_update',
      'task_complete',
      'task_reschedule',
      'task_delete',
      'task_restore',
      'rollover',
      'routine_upsert',
      'plan_upsert',
      'memo_create',
      'memo_update',
      'memo_snooze',
      'memo_delete',
      'memo_to_task',
      'countdown_upsert',
      'countdown_checkin',
      'countdown_delete',
    ],
  };
}

export function ingestTasks(db, body, defaultSource = 'ai_chat') {
  const dryRun = Boolean(body.dry_run);
  const defaultDate = body.date ? validateDateStr(body.date, 'date') : getLocalToday();
  const source = body.source || defaultSource;
  const defaultConfirmState = body.confirm_state === 'draft' || body.as_draft ? 'draft' : 'confirmed';
  const incoming = [];

  if (Array.isArray(body.tasks)) {
    for (const t of body.tasks) {
      const d = t.date ? validateDateStr(t.date, 'date') : defaultDate;
      let sm = t.start_min !== undefined && t.start_min !== null && t.start_min !== '' ? Number(t.start_min) : null;
      let em = t.end_min !== undefined && t.end_min !== null && t.end_min !== '' ? Number(t.end_min) : null;
      if (sm === null && t.start_time) sm = parseTimeToMinutes(t.start_time);
      if (em === null && t.end_time) em = parseTimeToMinutes(t.end_time);
      if (sm !== null && em === null) em = sm + (Number(t.duration_min) || 30);
      const bounds = validateTimeBounds(sm, em);

      const categoryCode = validateCategoryCode(db, t.category_code);
      const title = String(t.title || '').trim() || '(未命名日程)';
      const extraTags = Array.isArray(t.extra_tags) ? t.extra_tags : [];
      const subCategory = t.sub_category
        ? String(t.sub_category).trim()
        : (categoryCode === 'EW' ? inferEwSubCategory(title, extraTags) : null);

      const status = ['todo', 'done', 'cancelled'].includes(t.status) ? t.status : 'todo';
      incoming.push({
        date: d,
        title,
        start_min: bounds.start_min,
        end_min: bounds.end_min,
        duration_min: bounds.duration_min,
        status,
        confirm_state: t.confirm_state === 'draft' ? 'draft' : (t.confirm_state === 'confirmed' ? 'confirmed' : defaultConfirmState),
        category_code: categoryCode,
        sub_category: subCategory,
        extra_tags: extraTags,
        notes: String(t.notes || ''),
        subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
        external_id: t.external_id || null,
        routine_id: t.routine_id || null,
        plan_id: t.plan_id || null,
        source_todo_id: t.source_todo_id || body.source_todo_id || null,
        source: t.source || source,
      });
    }
  } else if (body.text) {
    const lines = String(body.text).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    for (const line of lines) {
      const p = parseQuickTaskText(line.replace(/^[-*+]\s*(\[.?\]\s*)?/, ''));
      const catCode = validateCategoryCode(db, p.category_code);
      incoming.push({
        date: defaultDate,
        title: p.title,
        start_min: p.start_min,
        end_min: p.end_min,
        duration_min: p.duration_min,
        status: 'todo',
        confirm_state: defaultConfirmState,
        category_code: catCode,
        sub_category: p.sub_category || (catCode === 'EW' ? inferEwSubCategory(p.title, p.extra_tags) : null),
        extra_tags: p.extra_tags || [],
        notes: '',
        subtasks: [],
        external_id: null,
        routine_id: null,
        plan_id: null,
        source,
      });
    }
  } else {
    throw createValidationError('请提供 tasks[] 或 text');
  }

  // Conflict detection across all sources on the time bus
  const conflicts = [];
  for (const item of incoming) {
    if (item.start_min === null || item.end_min === null) continue;
    const overlapping = findConflictsForInterval(db, item.date, item.start_min, item.end_min, {
      excludeExternalId: item.external_id || null,
    });
    if (overlapping.length) {
      conflicts.push({
        incoming_title: item.title,
        date: item.date,
        overlaps_with: overlapping,
      });
    }
  }

  if (dryRun) {
    return { dry_run: true, confirm_state: defaultConfirmState, count: incoming.length, preview: incoming, conflicts };
  }

  const created = [];
  db.exec('BEGIN');
  try {
    const ins = db.prepare(`
      INSERT INTO tasks (
        date, title, start_min, end_min, duration_min, status, confirm_state,
        category_code, sub_category, extra_tags, notes, subtasks, source, external_id, routine_id, plan_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(external_id) WHERE external_id IS NOT NULL DO UPDATE SET
        date = excluded.date,
        title = excluded.title,
        start_min = excluded.start_min,
        end_min = excluded.end_min,
        duration_min = excluded.duration_min,
        status = excluded.status,
        confirm_state = excluded.confirm_state,
        category_code = excluded.category_code,
        sub_category = excluded.sub_category,
        extra_tags = excluded.extra_tags,
        notes = excluded.notes,
        subtasks = excluded.subtasks,
        source = excluded.source,
        routine_id = excluded.routine_id,
        plan_id = excluded.plan_id,
        deleted_at = NULL,
        updated_at = datetime('now', 'localtime')
    `);
    for (const item of incoming) {
      db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, ?)`).run(item.date, item.source);
      const info = ins.run(
        item.date, item.title, item.start_min, item.end_min, item.duration_min,
        item.status, item.confirm_state, item.category_code, item.sub_category,
        JSON.stringify(item.extra_tags || []), item.notes, JSON.stringify(item.subtasks),
        item.source, item.external_id, item.routine_id, item.plan_id
      );
      const row = item.external_id
        ? db.prepare('SELECT * FROM tasks WHERE external_id = ?').get(item.external_id)
        : db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid);
      if (item.source_todo_id && Number.isFinite(Number(item.source_todo_id))) {
        const srcId = Number(item.source_todo_id);
        if (srcId !== Number(row?.id)) {
          db.prepare(`
            UPDATE tasks
            SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
            WHERE id = ? AND start_min IS NULL AND deleted_at IS NULL
          `).run(srcId);
        }
      }
      created.push(hydrateTaskRow(row));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, confirm_state: defaultConfirmState, count: created.length, tasks: created, conflicts };
}

function updateSingleTaskFromAction(db, act) {
  const id = Number(act.id);
  if (!Number.isFinite(id)) throw createValidationError('task_update / task_reschedule 需要有效的任务 id');
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!existing) return { ok: false, error: `任务不存在或已删除: ${id}` };

  const date = act.date ? validateDateStr(act.date, 'date') : existing.date;
  const title = act.title !== undefined ? (String(act.title).trim() || existing.title) : existing.title;
  const catCode = act.category_code !== undefined ? validateCategoryCode(db, act.category_code) : existing.category_code;

  let sm = act.start_min !== undefined ? act.start_min : (act.start_time !== undefined ? parseTimeToMinutes(act.start_time) : existing.start_min);
  let em = act.end_min !== undefined ? act.end_min : (act.end_time !== undefined ? parseTimeToMinutes(act.end_time) : existing.end_min);
  if (act.start_time !== undefined && act.end_time === undefined && act.end_min === undefined && existing.duration_min > 0 && sm !== null) {
    em = sm + existing.duration_min;
  }
  const bounds = validateTimeBounds(sm, em);
  const status = act.status && ['todo', 'done', 'cancelled'].includes(act.status) ? act.status : existing.status;
  const confirmState = act.confirm_state === 'draft' || act.confirm_state === 'confirmed' ? act.confirm_state : existing.confirm_state;
  const subCategory = act.sub_category !== undefined ? (act.sub_category ? String(act.sub_category).trim() : null) : existing.sub_category;

  db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'ai_chat')`).run(date);
  db.prepare(`
    UPDATE tasks
    SET date = ?, title = ?, start_min = ?, end_min = ?, duration_min = ?,
        status = ?, confirm_state = ?, category_code = ?, sub_category = ?, notes = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    date, title, bounds.start_min, bounds.end_min, bounds.duration_min,
    status, confirmState, catCode, subCategory,
    act.notes !== undefined ? String(act.notes) : existing.notes,
    id
  );
  const conflicts = findConflictsForInterval(db, date, bounds.start_min, bounds.end_min, { excludeTaskId: id });
  return { ok: true, task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)), conflicts };
}

/**
 * Unified AI Dispatcher: routes structured multi-module CRUD & planning actions in a single call.
 */
export function dispatchAiActions(db, body, moduleHandlers = {}) {
  const actions = Array.isArray(body.actions) ? body.actions : [];
  if (!actions.length) {
    return { ok: true, results: [{ target: 'core_schedule', ...ingestTasks(db, body, 'ai_chat') }] };
  }
  const results = [];
  for (const act of actions) {
    const target = act.target || 'core_schedule';
    try {
      if (target === 'core_schedule') {
        results.push({ target, ...ingestTasks(db, act, 'ai_chat') });
      } else if (target === 'propose_draft') {
        results.push({ target, ...ingestTasks(db, { ...act, confirm_state: 'draft', source: act.source || 'ai_draft' }, 'ai_draft') });
      } else if (target === 'confirm_draft') {
        results.push({ target, ...confirmDraftTasks(db, act) });
      } else if (target === 'discard_draft') {
        results.push({ target, ...discardDraftTasks(db, act) });
      } else if (target === 'generate_draft') {
        const d = act.date ? validateDateStr(act.date, 'date') : getLocalToday();
        results.push({ target, ...generateDayDraft(db, d, act) });
      } else if (target === 'generate_week_draft') {
        const d = act.start_date || act.date || getLocalToday();
        results.push({ target, ...generateRangeDraft(db, d, act.days || 7, act) });
      } else if (target === 'task_update' || target === 'task_reschedule') {
        results.push({ target, ...updateSingleTaskFromAction(db, act) });
      } else if (target === 'task_complete') {
        const ids = Array.isArray(act.ids) ? act.ids.map(Number).filter(Number.isFinite) : (act.id ? [Number(act.id)] : []);
        const status = ['done', 'todo', 'cancelled'].includes(act.status) ? act.status : 'done';
        const upd = db.prepare(`UPDATE tasks SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        let count = 0;
        for (const id of ids) count += upd.run(status, id).changes;
        results.push({ target, ok: true, status, count });
      } else if (target === 'task_delete') {
        const ids = Array.isArray(act.ids) ? act.ids.map(Number).filter(Number.isFinite) : (act.id ? [Number(act.id)] : []);
        const del = db.prepare(`UPDATE tasks SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        let count = 0;
        for (const id of ids) count += del.run(id).changes;
        results.push({ target, ok: true, soft_deleted: true, count });
      } else if (target === 'task_restore') {
        const ids = Array.isArray(act.ids) ? act.ids.map(Number).filter(Number.isFinite) : (act.id ? [Number(act.id)] : []);
        const rst = db.prepare(`UPDATE tasks SET deleted_at = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?`);
        let count = 0;
        for (const id of ids) count += rst.run(id).changes;
        results.push({ target, ok: true, count });
      } else if (target === 'rollover') {
        results.push({ target, ...rolloverTasks(db, act) });
      } else if (target === 'memo_create') {
        const memo = createMemo(db, act, 'ai_chat');
        results.push({ target, ok: true, memo });
      } else if (target === 'memo_update') {
        const id = Number(act.id);
        if (!Number.isFinite(id) || id <= 0) throw createValidationError('memo_update 需要有效的备忘 id');
        const memo = updateMemo(db, id, act);
        if (!memo) results.push({ target, ok: false, error: `备忘不存在或已删除: ${id}` });
        else results.push({ target, ok: true, memo });
      } else if (target === 'memo_snooze') {
        const id = Number(act.id);
        if (!Number.isFinite(id) || id <= 0) throw createValidationError('memo_snooze 需要有效的备忘 id');
        const memo = snoozeMemo(db, id, act);
        if (!memo) results.push({ target, ok: false, error: `备忘不存在或已删除: ${id}` });
        else results.push({ target, ok: true, memo });
      } else if (target === 'memo_delete') {
        const ids = Array.isArray(act.ids) ? act.ids.map(Number).filter(Number.isFinite) : (act.id ? [Number(act.id)] : []);
        let count = 0;
        for (const id of ids) if (deleteMemo(db, id, { hard: false })) count++;
        results.push({ target, ok: true, soft_deleted: true, count });
      } else if (target === 'memo_to_task') {
        const id = Number(act.id);
        if (!Number.isFinite(id) || id <= 0) throw createValidationError('memo_to_task 需要有效的备忘 id');
        results.push({ target, ...convertMemoToTask(db, id, { ...act, source: 'ai_approved' }) });
      } else if (target === 'countdown_upsert') {
        const cd = act.id ? updateCountdown(db, Number(act.id), act) : createCountdown(db, act);
        if (!cd) results.push({ target, ok: false, error: `倒计时不存在或已删除: ${act.id}` });
        else results.push({ target, ok: true, countdown: cd });
      } else if (target === 'countdown_checkin') {
        const id = Number(act.id);
        if (!Number.isFinite(id) || id <= 0) throw createValidationError('countdown_checkin 需要有效的倒计时 id');
        results.push({ target, ...checkinCountdown(db, id, act) });
      } else if (target === 'countdown_delete') {
        const ids = Array.isArray(act.ids) ? act.ids.map(Number).filter(Number.isFinite) : (act.id ? [Number(act.id)] : []);
        let count = 0;
        for (const id of ids) if (deleteCountdown(db, id, { hard: false })) count++;
        results.push({ target, ok: true, soft_deleted: true, count });
      } else if (moduleHandlers[target]) {
        results.push({ target, ...moduleHandlers[target](db, act) });
      } else {
        results.push({ target, ok: false, error: `Unknown module target: ${target}` });
      }
    } catch (err) {
      results.push({ target, ok: false, error: err.message || 'Action failed', status: err.status || 400 });
    }
  }
  return { ok: true, results };
}
