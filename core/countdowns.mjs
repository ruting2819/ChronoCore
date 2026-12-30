// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import {
  formatMinutes,
  getAllSettings,
  getLocalToday,
  parseTimeToMinutes,
} from './schema.mjs';
import {
  addDaysLocal,
  createValidationError,
  findConflictsForInterval,
  hydrateTaskRow,
  parseLocalDate,
  validateCategoryCode,
  validateDateStr,
  validateTimeBounds,
} from './planning.mjs';

function diffDaysLocal(fromStr, toStr) {
  if (!fromStr || !toStr) return null;
  const a = parseLocalDate(fromStr);
  const b = parseLocalDate(toStr);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function clampMonthlyDate(year, monthIdx, monthlyDay) {
  const maxDay = new Date(year, monthIdx + 1, 0).getDate();
  const d = Math.max(1, Math.min(Number(monthlyDay) || 1, maxDay));
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function computeNextPeriodicDueDate({
  cycleMode = 'from_completion',
  intervalDays = null,
  monthlyDay = null,
  anchorDate = null,
  lastDoneAt = null,
  refDate = getLocalToday(),
  advanceAfterDone = false,
}) {
  const mode = cycleMode === 'fixed_schedule' ? 'fixed_schedule' : 'from_completion';
  const safeInterval = intervalDays !== null && intervalDays !== undefined && intervalDays !== ''
    ? Math.max(1, Math.min(3650, Math.round(Number(intervalDays))))
    : null;
  const safeMonthly = monthlyDay !== null && monthlyDay !== undefined && monthlyDay !== ''
    ? Math.max(1, Math.min(31, Math.round(Number(monthlyDay))))
    : null;

  const baseAnchor = anchorDate || lastDoneAt || refDate;

  if (mode === 'from_completion') {
    const startFrom = lastDoneAt || baseAnchor;
    if (safeInterval) {
      return addDaysLocal(startFrom, safeInterval);
    }
    if (safeMonthly) {
      const dt = parseLocalDate(startFrom);
      let cand = clampMonthlyDate(dt.getFullYear(), dt.getMonth(), safeMonthly);
      if (cand <= startFrom) {
        const nextMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 1);
        cand = clampMonthlyDate(nextMonth.getFullYear(), nextMonth.getMonth(), safeMonthly);
      }
      return cand;
    }
    return addDaysLocal(startFrom, 7);
  }

  // fixed_schedule
  if (safeMonthly) {
    const pivot = advanceAfterDone && lastDoneAt
      ? addDaysLocal(lastDoneAt, 1)
      : (anchorDate || refDate);
    const dt = parseLocalDate(pivot);
    let cand = clampMonthlyDate(dt.getFullYear(), dt.getMonth(), safeMonthly);
    if (cand < pivot) {
      const nextMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 1);
      cand = clampMonthlyDate(nextMonth.getFullYear(), nextMonth.getMonth(), safeMonthly);
    }
    return cand;
  }

  const step = safeInterval || 7;
  let cursor = baseAnchor;
  if (advanceAfterDone && lastDoneAt) {
    const floorDate = addDaysLocal(lastDoneAt, 1);
    if (cursor < floorDate) {
      const diff = diffDaysLocal(cursor, floorDate);
      const jumps = Math.ceil(diff / step);
      cursor = addDaysLocal(cursor, jumps * step);
    }
    return cursor;
  }
  return cursor;
}

export function hydrateCountdownRow(db, row, todayStr = getLocalToday(), defaultRemindDays = 3) {
  if (!row) return null;
  let linkedTask = null;
  let linkedPlan = null;
  let effectiveTitle = row.title;
  let effectiveTargetDate = row.target_date;
  let effectiveStatus = row.status || 'active';

  if (row.kind === 'once' && row.linked_task_id) {
    const t = db.prepare('SELECT id, date, title, status, start_min, end_min, category_code, deleted_at FROM tasks WHERE id = ?').get(row.linked_task_id);
    if (t && !t.deleted_at) {
      linkedTask = {
        id: t.id,
        date: t.date,
        title: t.title,
        status: t.status,
        start_time: formatMinutes(t.start_min),
        end_time: formatMinutes(t.end_min),
        category_code: t.category_code,
      };
      effectiveTitle = t.title || row.title;
      effectiveTargetDate = t.date || row.target_date;
      if (t.status === 'done' && effectiveStatus === 'active') effectiveStatus = 'done';
      if (t.status === 'todo' && effectiveStatus === 'done' && !row.last_done_at) effectiveStatus = 'active';
    }
  } else if (row.kind === 'once' && row.linked_plan_id) {
    const p = db.prepare('SELECT id, title, target_date, status, horizon, category_code, progress FROM plans WHERE id = ?').get(row.linked_plan_id);
    if (p) {
      linkedPlan = {
        id: p.id,
        title: p.title,
        target_date: p.target_date,
        status: p.status,
        horizon: p.horizon,
        category_code: p.category_code,
        progress: p.progress,
      };
      effectiveTitle = p.title || row.title;
      if (p.target_date) effectiveTargetDate = p.target_date;
      if ((p.status === 'done' || p.status === 'archived') && effectiveStatus === 'active') effectiveStatus = 'done';
    }
  }

  const dueDate = row.kind === 'periodic' ? (row.next_due_date || row.anchor_date || todayStr) : effectiveTargetDate;
  const daysRemaining = dueDate ? diffDaysLocal(todayStr, dueDate) : null;
  const remindBefore = row.remind_before_days !== null && row.remind_before_days !== undefined
    ? Math.max(0, Number(row.remind_before_days))
    : Math.max(0, Number(defaultRemindDays) || 3);

  let urgency = 'normal';
  if (effectiveStatus === 'active' && daysRemaining !== null) {
    if (daysRemaining < 0) urgency = 'overdue';
    else if (daysRemaining === 0) urgency = 'due_today';
    else if (daysRemaining <= remindBefore) urgency = 'soon';
  }

  const recentLogs = db.prepare(`
    SELECT id, countdown_id, done_date, note, created_at
    FROM countdown_logs WHERE countdown_id = ?
    ORDER BY done_date DESC, id DESC LIMIT 5
  `).all(row.id);

  return {
    ...row,
    title: effectiveTitle,
    target_date: effectiveTargetDate,
    target_time: formatMinutes(row.target_time_min),
    status: effectiveStatus,
    due_date: dueDate,
    days_remaining: daysRemaining,
    remind_before_days: remindBefore,
    urgency,
    linked_task: linkedTask,
    linked_plan: linkedPlan,
    recent_logs: recentLogs,
  };
}

export function listCountdowns(db, opts = {}) {
  const today = opts.today ? validateDateStr(opts.today, 'today') : getLocalToday();
  const settings = getAllSettings(db);
  const defaultRemind = Number(settings.countdown_remind_before_days) || 3;
  const kind = String(opts.kind || '').trim();
  const groupTag = String(opts.group_tag || '').trim();
  const status = String(opts.status || '').trim();
  const includeDeleted = opts.include_deleted === true || opts.include_deleted === '1';

  const where = [];
  const params = [];
  if (!includeDeleted) where.push('deleted_at IS NULL');
  if (kind === 'once' || kind === 'periodic') {
    where.push('kind = ?');
    params.push(kind);
  }
  if (groupTag) {
    where.push('group_tag = ?');
    params.push(groupTag);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM countdowns ${whereSql} ORDER BY id DESC`).all(...params);
  let hydrated = rows.map(r => hydrateCountdownRow(db, r, today, defaultRemind));
  if (status) {
    hydrated = hydrated.filter(c => c.status === status);
  }

  hydrated.sort((a, b) => {
    const aActive = a.status === 'active' ? 0 : 1;
    const bActive = b.status === 'active' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const da = a.days_remaining === null ? 99999 : a.days_remaining;
    const dbv = b.days_remaining === null ? 99999 : b.days_remaining;
    if (da !== dbv) return da - dbv;
    return b.id - a.id;
  });

  return { today, total: hydrated.length, countdowns: hydrated };
}

export function listDueCountdowns(db, todayStr = getLocalToday()) {
  const res = listCountdowns(db, { today: todayStr, status: 'active' });
  return res.countdowns.filter(c => c.urgency === 'overdue' || c.urgency === 'due_today' || c.urgency === 'soon');
}

export function createCountdown(db, payload = {}) {
  const today = getLocalToday();
  const kind = payload.kind === 'periodic' ? 'periodic' : 'once';
  const groupTag = String(payload.group_tag || (kind === 'periodic' ? '生活' : '重要事件')).trim() || '生活';
  const categoryCode = validateCategoryCode(db, payload.category_code);
  const notes = String(payload.notes || '').trim();
  const remindBefore = payload.remind_before_days !== undefined && payload.remind_before_days !== null && payload.remind_before_days !== ''
    ? Math.max(0, Math.min(365, Math.round(Number(payload.remind_before_days))))
    : null;
  const status = ['active', 'done', 'paused'].includes(payload.status) ? payload.status : 'active';

  let title = String(payload.title || '').trim();
  let targetDate = payload.target_date ? validateDateStr(payload.target_date, 'target_date') : null;
  let targetTimeMin = null;
  if (payload.target_time_min !== undefined && payload.target_time_min !== null && payload.target_time_min !== '') {
    targetTimeMin = Number(payload.target_time_min);
  } else if (payload.target_time) {
    targetTimeMin = parseTimeToMinutes(payload.target_time);
  }

  let linkedTaskId = null;
  let linkedPlanId = null;
  if (kind === 'once') {
    if (payload.linked_task_id) {
      const tid = Number(payload.linked_task_id);
      const t = db.prepare('SELECT id, title, date, category_code FROM tasks WHERE id = ? AND deleted_at IS NULL').get(tid);
      if (!t) throw createValidationError(`关联任务不存在: ${tid}`);
      linkedTaskId = t.id;
      if (!title) title = t.title;
      if (!targetDate) targetDate = t.date;
    } else if (payload.linked_plan_id) {
      const pid = Number(payload.linked_plan_id);
      const p = db.prepare('SELECT id, title, target_date, category_code FROM plans WHERE id = ?').get(pid);
      if (!p) throw createValidationError(`关联计划不存在: ${pid}`);
      linkedPlanId = p.id;
      if (!title) title = p.title;
      if (!targetDate && p.target_date) targetDate = p.target_date;
    }
    if (!title) throw createValidationError('倒计时标题不能为空');
    if (!targetDate) throw createValidationError('单次倒计时需要指定目标日期（或关联带日期的任务/计划）');
  }

  let cycleMode = 'from_completion';
  let intervalDays = null;
  let monthlyDay = null;
  let anchorDate = null;
  let lastDoneAt = null;
  let nextDueDate = targetDate;

  if (kind === 'periodic') {
    if (!title) throw createValidationError('周期倒计时标题不能为空');
    cycleMode = payload.cycle_mode === 'fixed_schedule' ? 'fixed_schedule' : 'from_completion';
    intervalDays = payload.interval_days !== undefined && payload.interval_days !== null && payload.interval_days !== ''
      ? Math.max(1, Math.min(3650, Math.round(Number(payload.interval_days))))
      : null;
    monthlyDay = payload.monthly_day !== undefined && payload.monthly_day !== null && payload.monthly_day !== ''
      ? Math.max(1, Math.min(31, Math.round(Number(payload.monthly_day))))
      : null;
    if (!intervalDays && !monthlyDay) {
      intervalDays = 14;
    }
    anchorDate = payload.anchor_date ? validateDateStr(payload.anchor_date, 'anchor_date') : today;
    lastDoneAt = payload.last_done_at ? validateDateStr(payload.last_done_at, 'last_done_at') : null;
    if (payload.next_due_date) {
      nextDueDate = validateDateStr(payload.next_due_date, 'next_due_date');
    } else {
      nextDueDate = computeNextPeriodicDueDate({
        cycleMode,
        intervalDays,
        monthlyDay,
        anchorDate,
        lastDoneAt,
        refDate: today,
        advanceAfterDone: Boolean(lastDoneAt),
      });
    }
  }

  const info = db.prepare(`
    INSERT INTO countdowns (
      kind, title, group_tag, category_code, target_date, target_time_min,
      linked_task_id, linked_plan_id, cycle_mode, interval_days, monthly_day,
      anchor_date, last_done_at, next_due_date, remind_before_days, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    kind, title, groupTag, categoryCode || null, targetDate, targetTimeMin,
    linkedTaskId, linkedPlanId, cycleMode, intervalDays, monthlyDay,
    anchorDate, lastDoneAt, nextDueDate, remindBefore, status, notes
  );

  const row = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(Number(info.lastInsertRowid));
  const settings = getAllSettings(db);
  return hydrateCountdownRow(db, row, today, Number(settings.countdown_remind_before_days) || 3);
}

export function updateCountdown(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) throw createValidationError('无效的倒计时 id');
  const existing = db.prepare('SELECT * FROM countdowns WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) return null;

  const today = getLocalToday();
  const kind = payload.kind === 'periodic' || payload.kind === 'once' ? payload.kind : existing.kind;
  const title = payload.title !== undefined ? (String(payload.title || '').trim() || existing.title) : existing.title;
  const groupTag = payload.group_tag !== undefined ? (String(payload.group_tag || '').trim() || existing.group_tag) : existing.group_tag;
  const categoryCode = payload.category_code !== undefined ? validateCategoryCode(db, payload.category_code) : existing.category_code;
  const notes = payload.notes !== undefined ? String(payload.notes || '') : existing.notes;
  const status = payload.status && ['active', 'done', 'paused'].includes(payload.status) ? payload.status : existing.status;
  const remindBefore = payload.remind_before_days !== undefined
    ? (payload.remind_before_days === null || payload.remind_before_days === '' ? null : Math.max(0, Math.min(365, Math.round(Number(payload.remind_before_days)))))
    : existing.remind_before_days;

  let targetDate = payload.target_date !== undefined
    ? (payload.target_date ? validateDateStr(payload.target_date, 'target_date') : null)
    : existing.target_date;
  let targetTimeMin = existing.target_time_min;
  if (payload.target_time_min !== undefined) {
    targetTimeMin = payload.target_time_min === null || payload.target_time_min === '' ? null : Number(payload.target_time_min);
  } else if (payload.target_time !== undefined) {
    targetTimeMin = payload.target_time ? parseTimeToMinutes(payload.target_time) : null;
  }

  let linkedTaskId = payload.linked_task_id !== undefined ? (payload.linked_task_id ? Number(payload.linked_task_id) : null) : existing.linked_task_id;
  let linkedPlanId = payload.linked_plan_id !== undefined ? (payload.linked_plan_id ? Number(payload.linked_plan_id) : null) : existing.linked_plan_id;
  if (kind === 'periodic') {
    linkedTaskId = null;
    linkedPlanId = null;
  }

  const cycleMode = payload.cycle_mode === 'fixed_schedule' || payload.cycle_mode === 'from_completion'
    ? payload.cycle_mode
    : existing.cycle_mode;
  const intervalDays = payload.interval_days !== undefined
    ? (payload.interval_days === null || payload.interval_days === '' ? null : Math.max(1, Math.min(3650, Math.round(Number(payload.interval_days)))))
    : existing.interval_days;
  const monthlyDay = payload.monthly_day !== undefined
    ? (payload.monthly_day === null || payload.monthly_day === '' ? null : Math.max(1, Math.min(31, Math.round(Number(payload.monthly_day)))))
    : existing.monthly_day;
  const anchorDate = payload.anchor_date !== undefined
    ? (payload.anchor_date ? validateDateStr(payload.anchor_date, 'anchor_date') : null)
    : existing.anchor_date;
  const lastDoneAt = payload.last_done_at !== undefined
    ? (payload.last_done_at ? validateDateStr(payload.last_done_at, 'last_done_at') : null)
    : existing.last_done_at;

  let nextDueDate = existing.next_due_date;
  if (kind === 'once') {
    nextDueDate = targetDate;
  } else if (payload.next_due_date !== undefined) {
    nextDueDate = payload.next_due_date ? validateDateStr(payload.next_due_date, 'next_due_date') : existing.next_due_date;
  } else if (
    payload.cycle_mode !== undefined ||
    payload.interval_days !== undefined ||
    payload.monthly_day !== undefined ||
    payload.anchor_date !== undefined ||
    payload.last_done_at !== undefined
  ) {
    nextDueDate = computeNextPeriodicDueDate({
      cycleMode,
      intervalDays,
      monthlyDay,
      anchorDate: anchorDate || today,
      lastDoneAt,
      refDate: today,
      advanceAfterDone: Boolean(lastDoneAt),
    });
  }

  db.prepare(`
    UPDATE countdowns
    SET kind = ?, title = ?, group_tag = ?, category_code = ?, target_date = ?, target_time_min = ?,
        linked_task_id = ?, linked_plan_id = ?, cycle_mode = ?, interval_days = ?, monthly_day = ?,
        anchor_date = ?, last_done_at = ?, next_due_date = ?, remind_before_days = ?, status = ?, notes = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    kind, title, groupTag, categoryCode || null, targetDate, targetTimeMin,
    linkedTaskId, linkedPlanId, cycleMode, intervalDays, monthlyDay,
    anchorDate, lastDoneAt, nextDueDate, remindBefore, status, notes, numId
  );

  // Bidirectional sync when editing a linked once countdown's target_date or title
  if (kind === 'once' && linkedTaskId && (payload.target_date !== undefined || payload.title !== undefined)) {
    const t = db.prepare('SELECT id, date, title FROM tasks WHERE id = ? AND deleted_at IS NULL').get(linkedTaskId);
    if (t) {
      const nextDate = targetDate || t.date;
      db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(nextDate);
      db.prepare(`UPDATE tasks SET date = ?, title = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(nextDate, title, linkedTaskId);
    }
  } else if (kind === 'once' && linkedPlanId && (payload.target_date !== undefined || payload.title !== undefined)) {
    db.prepare(`UPDATE plans SET target_date = COALESCE(?, target_date), title = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(targetDate, title, linkedPlanId);
  }

  const row = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(numId);
  const settings = getAllSettings(db);
  return hydrateCountdownRow(db, row, today, Number(settings.countdown_remind_before_days) || 3);
}

export function deleteCountdown(db, id, { hard = false } = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) throw createValidationError('无效的倒计时 id');
  if (hard) {
    return db.prepare('DELETE FROM countdowns WHERE id = ?').run(numId).changes > 0;
  }
  return db.prepare(`
    UPDATE countdowns SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
    WHERE id = ? AND deleted_at IS NULL
  `).run(numId).changes > 0;
}

export function restoreCountdown(db, id) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) throw createValidationError('无效的倒计时 id');
  const info = db.prepare(`
    UPDATE countdowns SET deleted_at = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?
  `).run(numId);
  if (info.changes === 0) return null;
  const row = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(numId);
  const settings = getAllSettings(db);
  return hydrateCountdownRow(db, row, getLocalToday(), Number(settings.countdown_remind_before_days) || 3);
}

export function checkinCountdown(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) throw createValidationError('无效的倒计时 id');
  const existing = db.prepare('SELECT * FROM countdowns WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) {
    const err = new Error('Countdown not found');
    err.status = 404;
    throw err;
  }
  const doneDate = payload.done_date ? validateDateStr(payload.done_date, 'done_date') : getLocalToday();
  const note = String(payload.note || '').trim();

  db.prepare(`INSERT INTO countdown_logs (countdown_id, done_date, note) VALUES (?, ?, ?)`).run(numId, doneDate, note);

  if (existing.kind === 'periodic') {
    const nextDue = computeNextPeriodicDueDate({
      cycleMode: existing.cycle_mode,
      intervalDays: existing.interval_days,
      monthlyDay: existing.monthly_day,
      anchorDate: existing.anchor_date || doneDate,
      lastDoneAt: doneDate,
      refDate: doneDate,
      advanceAfterDone: true,
    });
    db.prepare(`
      UPDATE countdowns
      SET last_done_at = ?, next_due_date = ?, status = 'active', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(doneDate, nextDue, numId);
  } else {
    db.prepare(`
      UPDATE countdowns
      SET last_done_at = ?, status = 'done', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(doneDate, numId);
    if (existing.linked_task_id) {
      db.prepare(`UPDATE tasks SET status = 'done', updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`).run(existing.linked_task_id);
    }
  }

  const row = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(numId);
  const settings = getAllSettings(db);
  return {
    ok: true,
    countdown: hydrateCountdownRow(db, row, getLocalToday(), Number(settings.countdown_remind_before_days) || 3),
  };
}

export function createTaskFromCountdown(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) throw createValidationError('无效的倒计时 id');
  const existing = db.prepare('SELECT * FROM countdowns WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) {
    const err = new Error('Countdown not found');
    err.status = 404;
    throw err;
  }
  const today = getLocalToday();
  const targetDate = payload.date
    ? validateDateStr(payload.date, 'date')
    : (existing.kind === 'once' ? (existing.target_date || today) : today);
  const title = String(payload.title || existing.title).trim();

  let sm = payload.start_min !== undefined && payload.start_min !== null && payload.start_min !== '' ? Number(payload.start_min) : null;
  let em = payload.end_min !== undefined && payload.end_min !== null && payload.end_min !== '' ? Number(payload.end_min) : null;
  if (sm === null && payload.start_time) sm = parseTimeToMinutes(payload.start_time);
  if (em === null && payload.end_time) em = parseTimeToMinutes(payload.end_time);
  if (sm !== null && em === null) em = sm + (Number(payload.duration_min) || 30);
  const bounds = validateTimeBounds(sm, em);

  const defaultCat = existing.category_code || (existing.kind === 'once' ? 'DDL' : 'PA');
  const categoryCode = payload.category_code !== undefined ? validateCategoryCode(db, payload.category_code) : defaultCat;
  const notes = payload.notes !== undefined
    ? String(payload.notes)
    : `[来自倒计时 #${existing.id}] ${existing.notes || ''}`.trim();

  db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(targetDate);
  const maxOrd = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM tasks WHERE date = ?').get(targetDate).m;
  const info = db.prepare(`
    INSERT INTO tasks (
      date, title, start_min, end_min, duration_min, status, confirm_state,
      category_code, extra_tags, wikilinks, notes, subtasks, sort_order, source
    ) VALUES (?, ?, ?, ?, ?, 'todo', 'confirmed', ?, '[]', '[]', ?, '[]', ?, 'countdown')
  `).run(targetDate, title, bounds.start_min, bounds.end_min, bounds.duration_min, categoryCode || null, notes, maxOrd + 1);
  const taskId = Number(info.lastInsertRowid);

  if (existing.kind === 'once' && !existing.linked_task_id && !existing.linked_plan_id) {
    db.prepare(`UPDATE countdowns SET linked_task_id = ?, target_date = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(taskId, targetDate, numId);
  }

  const conflicts = findConflictsForInterval(db, targetDate, bounds.start_min, bounds.end_min, { excludeTaskId: taskId });
  const settings = getAllSettings(db);
  return {
    ok: true,
    task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId)),
    countdown: hydrateCountdownRow(db, db.prepare('SELECT * FROM countdowns WHERE id = ?').get(numId), today, Number(settings.countdown_remind_before_days) || 3),
    conflicts,
  };
}

export function syncCountdownsFromTask(db, taskId) {
  const t = db.prepare('SELECT id, date, title, status, deleted_at FROM tasks WHERE id = ?').get(Number(taskId));
  if (!t) return;
  if (t.deleted_at) {
    db.prepare(`UPDATE countdowns SET linked_task_id = NULL, updated_at = datetime('now', 'localtime') WHERE linked_task_id = ?`).run(t.id);
    return;
  }
  const nextStatus = t.status === 'done' ? 'done' : 'active';
  db.prepare(`
    UPDATE countdowns
    SET title = ?, target_date = ?, next_due_date = ?, status = ?, updated_at = datetime('now', 'localtime')
    WHERE linked_task_id = ? AND kind = 'once' AND deleted_at IS NULL
  `).run(t.title, t.date, t.date, nextStatus, t.id);
}

export function syncCountdownsFromPlan(db, planId) {
  const p = db.prepare('SELECT id, title, target_date, status FROM plans WHERE id = ?').get(Number(planId));
  if (!p) return;
  const nextStatus = p.status === 'done' || p.status === 'archived' ? 'done' : 'active';
  db.prepare(`
    UPDATE countdowns
    SET title = ?, target_date = COALESCE(?, target_date), next_due_date = COALESCE(?, next_due_date),
        status = ?, updated_at = datetime('now', 'localtime')
    WHERE linked_plan_id = ? AND kind = 'once' AND deleted_at IS NULL
  `).run(p.title, p.target_date, p.target_date, nextStatus, p.id);
}
