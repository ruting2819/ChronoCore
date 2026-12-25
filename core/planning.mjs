// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import {
  formatMinutes,
  getAllSettings,
  getLocalToday,
  normalizeCategoryCode,
  parseTimeToMinutes,
} from './schema.mjs';
import { parseStringArray, parseSubtasks, parseTagList } from './export_tags.mjs';

export const ENERGY_SLOTS = new Set(['morning', 'afternoon', 'evening', 'any']);
export const ENERGY_WINDOWS = {
  morning:   [480, 720],   // 08:00 - 12:00
  afternoon: [780, 1080],  // 13:00 - 18:00
  evening:   [1080, 1380], // 18:00 - 23:00
  any:       [480, 1380],
};

export function createValidationError(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

export function validateDateStr(str, fieldName = 'date') {
  const s = String(str || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw createValidationError(`${fieldName} 必须是 YYYY-MM-DD 格式`);
  }
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    throw createValidationError(`${fieldName} 不是有效日期: ${s}`);
  }
  return s;
}

export function validateCategoryCode(db, rawCode) {
  if (rawCode === null || rawCode === undefined || rawCode === '') return null;
  const code = normalizeCategoryCode(rawCode);
  if (!code) return null;
  const row = db.prepare('SELECT code FROM categories WHERE code = ?').get(code);
  if (!row) {
    throw createValidationError(`未知分类代码: ${rawCode}`);
  }
  return code;
}

export function validateTimeBounds(startMin, endMin) {
  let sm = startMin === null || startMin === undefined || startMin === '' ? null : Number(startMin);
  let em = endMin === null || endMin === undefined || endMin === '' ? null : Number(endMin);
  if (sm !== null && (!Number.isFinite(sm) || sm < 0 || sm > 1799)) {
    throw createValidationError('start_min 必须在 0~1799 之间');
  }
  if (em !== null && (!Number.isFinite(em) || em < 0 || em > 1800)) {
    throw createValidationError('end_min 必须在 0~1800 之间');
  }
  if (sm !== null && em !== null) {
    if (em < sm && em < 720 && sm >= 1080) {
      // Cross-midnight shorthand (e.g. 23:00 -> 01:00)
      em += 1440;
    } else if (em <= sm) {
      em = sm + 30;
    }
    if (em - sm > 1440) {
      throw createValidationError('单个任务时长不能超过 24 小时');
    }
  } else if (sm !== null) {
    em = sm + 30;
  } else {
    em = null;
  }
  const durationMin = sm !== null && em !== null ? em - sm : null;
  return { start_min: sm, end_min: em, duration_min: durationMin };
}

export function safeJsonParse(str, fallback) {
  try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
}

export function hydrateTaskRow(row) {
  if (!row) return null;
  return {
    ...row,
    confirm_state: row.confirm_state || 'confirmed',
    extra_tags: parseTagList(row.extra_tags, { excludeCodes: row.category_code ? [row.category_code] : [] }),
    wikilinks: parseStringArray(row.wikilinks),
    subtasks: parseSubtasks(row.subtasks),
    start_time: formatMinutes(row.start_min),
    end_time: formatMinutes(row.end_min),
  };
}

export function hydrateRoutineRow(row) {
  if (!row) return null;
  return {
    ...row,
    active: Boolean(row.active),
    energy_slot: row.energy_slot || 'any',
    days_of_week: safeJsonParse(row.days_of_week, []),
    preferred_start_time: formatMinutes(row.preferred_start_min),
  };
}

export function parseLocalDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatLocalDate(d) {
  return getLocalToday(d);
}

export function addDaysLocal(dateStr, delta) {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

export function getWeekday(dateStr) {
  return parseLocalDate(dateStr).getDay(); // 0=Sun..6=Sat
}

export function getDayWindow(db, dateStr) {
  const settings = getAllSettings(db);
  const rec = db.prepare('SELECT wake_time, sleep_time FROM day_records WHERE date = ?').get(dateStr);
  const wakeStr = (rec && rec.wake_time) || settings.default_wake_time || '08:00';
  const sleepStr = (rec && rec.sleep_time) || settings.default_sleep_time || '23:00';
  let startMin = parseTimeToMinutes(wakeStr);
  let endMin = parseTimeToMinutes(sleepStr);
  if (startMin === null) startMin = 480;
  if (endMin === null) endMin = 1380;
  if (endMin <= startMin) endMin += 1440; // late night sleep (e.g. 00:30)
  return {
    wake_time: wakeStr,
    sleep_time: sleepStr,
    day_start_min: startMin,
    day_end_min: endMin,
    buffer_min: Math.max(0, Number(settings.task_buffer_min) || 0),
    daily_max_minutes: Math.max(60, Number(settings.daily_max_minutes) || 480),
  };
}

export function doesRoutineMatchDate(routine, dateStr) {
  if (!routine || !routine.active) return false;
  const wd = getWeekday(dateStr);
  const days = Array.isArray(routine.days_of_week) ? routine.days_of_week : safeJsonParse(routine.days_of_week, []);
  switch (routine.freq_type) {
    case 'daily': return true;
    case 'weekdays': return wd >= 1 && wd <= 5;
    case 'weekends': return wd === 0 || wd === 6;
    case 'weekly': return days.map(Number).includes(wd);
    default: return true;
  }
}

export function mergeIntervals(intervals) {
  const sorted = intervals
    .filter(iv => iv && Number.isFinite(iv.start_min) && Number.isFinite(iv.end_min) && iv.end_min > iv.start_min)
    .map(iv => ({ start_min: iv.start_min, end_min: iv.end_min }))
    .sort((a, b) => a.start_min - b.start_min || a.end_min - b.end_min);

  const merged = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (!last || iv.start_min > last.end_min) merged.push({ ...iv });
    else if (iv.end_min > last.end_min) last.end_min = iv.end_min;
  }
  return merged;
}

export function computeFreeSlots(tasks, { dayStartMin = 480, dayEndMin = 1380, minGapMin = 20, includeDrafts = false } = {}) {
  const busy = tasks
    .filter(t => !t.deleted_at && t.status !== 'cancelled' && t.start_min !== null && t.end_min !== null)
    .filter(t => includeDrafts || (t.confirm_state || 'confirmed') !== 'draft')
    .map(t => ({
      start_min: Math.max(dayStartMin, t.start_min),
      end_min: Math.min(dayEndMin, t.end_min),
    }))
    .filter(iv => iv.end_min > iv.start_min);

  const merged = mergeIntervals(busy);
  const free = [];
  let cursor = dayStartMin;

  for (const iv of merged) {
    if (iv.start_min - cursor >= minGapMin) {
      free.push({
        start_min: cursor,
        end_min: iv.start_min,
        duration_min: iv.start_min - cursor,
        start_time: formatMinutes(cursor),
        end_time: formatMinutes(iv.start_min),
      });
    }
    cursor = Math.max(cursor, iv.end_min);
  }
  if (dayEndMin - cursor >= minGapMin) {
    free.push({
      start_min: cursor,
      end_min: dayEndMin,
      duration_min: dayEndMin - cursor,
      start_time: formatMinutes(cursor),
      end_time: formatMinutes(dayEndMin),
    });
  }
  return free;
}

function overlapsAny(startMin, endMin, busyList) {
  return busyList.some(iv => startMin < iv.end_min && endMin > iv.start_min);
}

function findGapInWindow(busyList, dur, winStart, winEnd, preferredStartMin = null, bufferMin = 0) {
  if (winEnd - winStart < dur) return null;
  const padded = busyList.map(iv => ({ start_min: iv.start_min - bufferMin, end_min: iv.end_min + bufferMin }));
  const merged = mergeIntervals(padded);
  const free = [];
  let cursor = winStart;
  for (const iv of merged) {
    if (iv.end_min <= winStart) continue;
    if (iv.start_min >= winEnd) break;
    const gEnd = Math.min(iv.start_min, winEnd);
    if (gEnd - cursor >= dur) free.push({ start_min: cursor, end_min: gEnd });
    cursor = Math.max(cursor, iv.end_min);
  }
  if (winEnd - cursor >= dur) free.push({ start_min: cursor, end_min: winEnd });
  if (!free.length) return null;

  if (preferredStartMin !== null && preferredStartMin !== undefined) {
    let bestStart = free[0].start_min;
    let bestDist = Infinity;
    for (const gap of free) {
      const clamped = Math.max(gap.start_min, Math.min(Number(preferredStartMin), gap.end_min - dur));
      const dist = Math.abs(clamped - Number(preferredStartMin));
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = Math.round(clamped / 10) * 10;
      }
    }
    return { start_min: bestStart, end_min: bestStart + dur };
  }
  const s = Math.round(free[0].start_min / 10) * 10;
  return { start_min: s, end_min: s + dur };
}

export function findBestSlot(busyList, durationMin, preferredStartMin = null, dayStartMin = 480, dayEndMin = 1380, opts = {}) {
  const dur = Math.max(15, Math.min(Number(durationMin) || 60, 480));
  const energySlot = ENERGY_SLOTS.has(opts.energySlot) ? opts.energySlot : 'any';
  const bufferMin = Math.max(0, Number(opts.bufferMin ?? 0));

  if (preferredStartMin !== null && preferredStartMin !== undefined) {
    const pStart = Number(preferredStartMin);
    const pEnd = pStart + dur;
    if (pStart >= dayStartMin && pEnd <= dayEndMin && !overlapsAny(pStart, pEnd, busyList)) {
      return { start_min: pStart, end_min: pEnd, conflict: false, shifted: false, energy_matched: true };
    }
  }

  // 1) Try matching energy slot window first (with buffer)
  if (energySlot !== 'any') {
    const [ewS, ewE] = ENERGY_WINDOWS[energySlot];
    const winS = Math.max(dayStartMin, ewS);
    const winE = Math.min(dayEndMin, ewE);
    const gap = findGapInWindow(busyList, dur, winS, winE, preferredStartMin, bufferMin);
    if (gap) {
      return { ...gap, conflict: false, shifted: preferredStartMin != null, energy_matched: true };
    }
  }

  // 2) Try full day window with buffer
  const withBuf = findGapInWindow(busyList, dur, dayStartMin, dayEndMin, preferredStartMin, bufferMin);
  if (withBuf) {
    return { ...withBuf, conflict: false, shifted: preferredStartMin != null, energy_matched: energySlot === 'any' };
  }

  // 3) Try full day window without buffer
  if (bufferMin > 0) {
    const noBuf = findGapInWindow(busyList, dur, dayStartMin, dayEndMin, preferredStartMin, 0);
    if (noBuf) {
      return { ...noBuf, conflict: false, shifted: preferredStartMin != null, energy_matched: energySlot === 'any' };
    }
  }

  const fallbackStart = preferredStartMin !== null && preferredStartMin !== undefined ? Number(preferredStartMin) : dayStartMin;
  return { start_min: fallbackStart, end_min: fallbackStart + dur, conflict: true, shifted: false, energy_matched: false };
}

export function findConflictsForInterval(db, date, startMin, endMin, { excludeTaskId = null, excludeExternalId = null } = {}) {
  if (startMin === null || endMin === null || startMin === undefined || endMin === undefined) return [];
  const rows = db.prepare(`
    SELECT id, title, start_min, end_min, source, confirm_state, status
    FROM tasks
    WHERE date = ?
      AND deleted_at IS NULL
      AND status != 'cancelled'
      AND start_min IS NOT NULL AND end_min IS NOT NULL
      AND start_min < ? AND end_min > ?
      AND (? IS NULL OR id != ?)
      AND (external_id IS NULL OR ? IS NULL OR external_id != ?)
    ORDER BY start_min ASC
  `).all(date, endMin, startMin, excludeTaskId, excludeTaskId, excludeExternalId, excludeExternalId);

  return rows.map(o => ({
    id: o.id,
    title: o.title,
    source: o.source,
    confirm_state: o.confirm_state || 'confirmed',
    range: `${formatMinutes(o.start_min)}-${formatMinutes(o.end_min)}`,
  }));
}

export function getHydratedRoutines(db, refDate = getLocalToday()) {
  const rows = db.prepare(`
    SELECT * FROM routines
    ORDER BY active DESC, priority ASC, (preferred_start_min IS NULL) ASC, preferred_start_min ASC, id ASC
  `).all().map(hydrateRoutineRow);

  const start30 = addDaysLocal(refDate, -29);
  const doneRows = db.prepare(`
    SELECT routine_id, date
    FROM tasks
    WHERE routine_id IS NOT NULL
      AND deleted_at IS NULL
      AND confirm_state != 'draft'
      AND status = 'done'
      AND date >= ? AND date <= ?
  `).all(start30, refDate);

  const doneDatesByRoutine = new Map();
  for (const r of doneRows) {
    if (!doneDatesByRoutine.has(r.routine_id)) doneDatesByRoutine.set(r.routine_id, new Set());
    doneDatesByRoutine.get(r.routine_id).add(r.date);
  }

  return rows.map(r => {
    const doneSet = doneDatesByRoutine.get(r.id) || new Set();
    let expectedDays = 0;
    let doneDays = 0;
    for (let i = 0; i < 30; i++) {
      const d = addDaysLocal(refDate, -i);
      if (doesRoutineMatchDate(r, d)) {
        expectedDays++;
        if (doneSet.has(d)) doneDays++;
      }
    }
    let streakDays = 0;
    for (let i = 0; i < 60; i++) {
      const d = addDaysLocal(refDate, -i);
      if (!doesRoutineMatchDate(r, d)) continue;
      if (doneSet.has(d)) streakDays++;
      else if (i === 0) continue; // today not done yet shouldn't break streak
      else break;
    }
    return {
      ...r,
      stats_30d: {
        expected_days: expectedDays,
        done_days: doneDays,
        rate_pct: expectedDays ? Math.round((doneDays / expectedDays) * 100) : 0,
        streak_days: streakDays,
      },
    };
  });
}

export function getHydratedPlans(db, { horizon = '', status = '' } = {}) {
  const where = [];
  const params = [];
  if (horizon) { where.push('horizon = ?'); params.push(horizon); }
  if (status) { where.push('status = ?'); params.push(status); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const allRows = db.prepare(`
    SELECT * FROM plans ${whereSql}
    ORDER BY (status = 'active') DESC, priority ASC, (target_date IS NULL) ASC, target_date ASC, id DESC
  `).all(...params);

  const statsRows = db.prepare(`
    SELECT
      plan_id,
      SUM(CASE WHEN confirm_state != 'draft' THEN 1 ELSE 0 END) AS scheduled_count,
      SUM(CASE WHEN confirm_state != 'draft' AND status = 'done' THEN 1 ELSE 0 END) AS done_count,
      SUM(CASE WHEN confirm_state = 'draft' THEN 1 ELSE 0 END) AS draft_count,
      COALESCE(SUM(CASE WHEN confirm_state != 'draft' AND status != 'cancelled' AND duration_min > 0 THEN duration_min ELSE 0 END), 0) AS logged_minutes
    FROM tasks
    WHERE plan_id IS NOT NULL AND deleted_at IS NULL
    GROUP BY plan_id
  `).all();
  const statMap = new Map(statsRows.map(r => [r.plan_id, r]));

  const allParents = db.prepare('SELECT id, title, horizon, category_code, status FROM plans').all();
  const planMetaMap = new Map(allParents.map(p => [p.id, p]));

  const childrenByParent = new Map();
  for (const p of db.prepare("SELECT id, title, parent_id, status, progress, target_date FROM plans WHERE parent_id IS NOT NULL").all()) {
    if (!childrenByParent.has(p.parent_id)) childrenByParent.set(p.parent_id, []);
    childrenByParent.get(p.parent_id).push(p);
  }

  return allRows.map(row => {
    const st = statMap.get(row.id);
    const parent = row.parent_id ? planMetaMap.get(row.parent_id) || null : null;
    const children = childrenByParent.get(row.id) || [];
    const loggedMinutes = st ? Number(st.logged_minutes) : 0;
    const childLoggedMinutes = children.reduce((acc, ch) => acc + Number(statMap.get(ch.id)?.logged_minutes || 0), 0);
    const totalLoggedMinutes = loggedMinutes + childLoggedMinutes;
    const computedProgress = children.length
      ? Math.round(children.reduce((acc, ch) => acc + Number(ch.progress || 0), 0) / children.length)
      : Number(row.progress || 0);
    const effectiveProgress = (row.horizon === 'long' && row.progress_mode === 'auto' && children.length)
      ? computedProgress
      : Number(row.progress || 0);

    return {
      ...row,
      energy_slot: row.energy_slot || 'any',
      progress_mode: row.progress_mode || 'manual',
      progress: effectiveProgress,
      computed_progress: computedProgress,
      parent_title: parent ? parent.title : null,
      children_count: children.length,
      children,
      scheduled_count: st ? Number(st.scheduled_count) : 0,
      done_count: st ? Number(st.done_count) : 0,
      draft_count: st ? Number(st.draft_count) : 0,
      logged_minutes: totalLoggedMinutes,
      logged_hours: Number((totalLoggedMinutes / 60).toFixed(1)),
    };
  });
}

export function getRolloverCandidates(db, refDate = getLocalToday(), lookbackDays = 7) {
  const startDate = addDaysLocal(refDate, -Math.max(1, Math.min(Number(lookbackDays) || 7, 30)));
  const rows = db.prepare(`
    SELECT * FROM tasks
    WHERE deleted_at IS NULL
      AND confirm_state != 'draft'
      AND status = 'todo'
      AND date >= ? AND date < ?
    ORDER BY date DESC, (start_min IS NULL) ASC, start_min ASC, id ASC
  `).all(startDate, refDate).map(hydrateTaskRow);
  return { ref_date: refDate, start_date: startDate, count: rows.length, tasks: rows };
}

export function rolloverTasks(db, { ids = [], targetDate = getLocalToday(), action = 'move' } = {}) {
  const tDate = validateDateStr(targetDate, 'targetDate');
  const validIds = Array.isArray(ids) ? ids.map(Number).filter(Number.isFinite) : [];
  if (!validIds.length) return { ok: true, count: 0, action, target_date: tDate, tasks: [] };

  const updated = [];
  db.exec('BEGIN');
  try {
    if (action === 'cancel') {
      const stmt = db.prepare(`UPDATE tasks SET status = 'cancelled', updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
      for (const id of validIds) {
        if (stmt.run(id).changes > 0) updated.push(hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
      }
    } else {
      db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'planner')`).run(tDate);
      const stmt = db.prepare(`
        UPDATE tasks
        SET date = ?, start_min = NULL, end_min = NULL, duration_min = NULL,
            notes = CASE WHEN notes = '' THEN ? ELSE notes || '\n' || ? END,
            updated_at = datetime('now', 'localtime')
        WHERE id = ? AND deleted_at IS NULL
      `);
      for (const id of validIds) {
        const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id);
        if (!existing) continue;
        const noteTag = `[顺延自 ${existing.date}]`;
        const alreadyTagged = existing.notes && existing.notes.includes(noteTag);
        if (alreadyTagged) {
          db.prepare(`UPDATE tasks SET date = ?, start_min = NULL, end_min = NULL, duration_min = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(tDate, id);
        } else {
          stmt.run(tDate, noteTag, noteTag, id);
        }
        updated.push(hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, count: updated.length, action, target_date: tDate, tasks: updated };
}

export function getPlanningSummary(db, dateStr, opts = {}) {
  const win = getDayWindow(db, dateStr);
  const dayStartMin = Number(opts.dayStartMin ?? win.day_start_min);
  const dayEndMin = Number(opts.dayEndMin ?? win.day_end_min);

  const tasks = db.prepare(`
    SELECT * FROM tasks WHERE date = ? AND deleted_at IS NULL
    ORDER BY (start_min IS NULL) ASC, start_min ASC, sort_order ASC, id ASC
  `).all(dateStr).map(hydrateTaskRow);

  const confirmed = tasks.filter(t => t.confirm_state !== 'draft');
  const drafts = tasks.filter(t => t.confirm_state === 'draft').map(d => ({
    ...d,
    conflicts: findConflictsForInterval(db, dateStr, d.start_min, d.end_min, { excludeTaskId: d.id }),
  }));

  const freeSlots = computeFreeSlots(tasks, { dayStartMin, dayEndMin, minGapMin: 20, includeDrafts: false });
  const freeMinutes = freeSlots.reduce((acc, s) => acc + s.duration_min, 0);

  const routines = getHydratedRoutines(db, dateStr);
  const matchingRoutines = routines.filter(r => doesRoutineMatchDate(r, dateStr));

  const allPlans = getHydratedPlans(db, { status: 'active' });
  const activeLongPlans = allPlans.filter(p => p.horizon === 'long');
  const activeShortPlans = allPlans.filter(p => p.horizon === 'short');
  const rollover = getRolloverCandidates(db, dateStr, 7);

  return {
    date: dateStr,
    weekday: getWeekday(dateStr),
    day_window: win,
    confirmed_count: confirmed.length,
    draft_count: drafts.length,
    free_minutes: freeMinutes,
    free_hours: Number((freeMinutes / 60).toFixed(1)),
    free_slots: freeSlots,
    drafts,
    rollover_count: rollover.count,
    rollover_tasks: rollover.tasks,
    matching_routines: matchingRoutines,
    active_short_plans: activeShortPlans,
    active_long_plans: activeLongPlans,
  };
}

function getCatEnergySlotMap(db) {
  const rows = db.prepare('SELECT code, energy_slot FROM categories').all();
  return new Map(rows.map(r => [r.code, r.energy_slot || 'any']));
}

export function generateDayDraft(db, dateStr, opts = {}) {
  validateDateStr(dateStr, 'date');
  const win = getDayWindow(db, dateStr);
  const settings = getAllSettings(db);
  const {
    includeRoutines = true,
    includePlans = true,
    maxPlans = Number(settings.max_plans_per_day || 3),
    dayStartMin = win.day_start_min,
    dayEndMin = win.day_end_min,
    bufferMin = win.buffer_min,
    dailyMaxMinutes = win.daily_max_minutes,
    excludePlanIds = [],
    persist = true,
  } = opts;

  const catEnergy = getCatEnergySlotMap(db);
  const existingTasks = db.prepare("SELECT * FROM tasks WHERE date = ? AND deleted_at IS NULL AND status != 'cancelled'").all(dateStr);
  const busy = existingTasks
    .filter(t => t.start_min !== null && t.end_min !== null)
    .map(t => ({ start_min: t.start_min, end_min: t.end_min }));
  let scheduledMin = existingTasks.reduce((acc, t) => acc + (t.duration_min > 0 ? t.duration_min : 0), 0);

  const existingRoutineIds = new Set(existingTasks.filter(t => t.routine_id != null).map(t => Number(t.routine_id)));
  const existingPlanIds = new Set(existingTasks.filter(t => t.plan_id != null).map(t => Number(t.plan_id)));
  const skipPlanSet = new Set(excludePlanIds.map(Number));

  const proposals = [];
  const skipped = [];

  if (includeRoutines) {
    const routines = db.prepare('SELECT * FROM routines WHERE active = 1 ORDER BY (preferred_start_min IS NULL) ASC, preferred_start_min ASC, priority ASC, id ASC')
      .all().map(hydrateRoutineRow);

    for (const r of routines) {
      if (!doesRoutineMatchDate(r, dateStr)) continue;
      if (existingRoutineIds.has(r.id)) {
        skipped.push({ kind: 'routine', id: r.id, title: r.title, reason: '当天已有对应日程或草案' });
        continue;
      }
      const eSlot = r.energy_slot && r.energy_slot !== 'any' ? r.energy_slot : (catEnergy.get(r.category_code) || 'any');
      const slot = findBestSlot(busy, r.duration_min || 60, r.preferred_start_min, dayStartMin, dayEndMin, { energySlot: eSlot, bufferMin });
      busy.push({ start_min: slot.start_min, end_min: slot.end_min });
      scheduledMin += slot.end_min - slot.start_min;
      proposals.push({
        kind: 'routine',
        routine_id: r.id,
        plan_id: null,
        external_id: `draft:routine:${r.id}:${dateStr}`,
        date: dateStr,
        title: r.title,
        start_min: slot.start_min,
        end_min: slot.end_min,
        duration_min: slot.end_min - slot.start_min,
        category_code: r.category_code || null,
        notes: r.notes || (slot.shifted ? '已避开已有日程自动挪至空闲时段，请确认' : 'Routine 每日推荐草案，请确认'),
        shifted: slot.shifted,
        has_conflict: slot.conflict,
        source: 'planner_draft',
      });
    }
  }

  if (includePlans) {
    const shortPlans = db.prepare(`
      SELECT * FROM plans
      WHERE horizon = 'short' AND status = 'active'
      ORDER BY priority ASC, (target_date IS NULL) ASC, target_date ASC, id ASC
    `).all();

    let picked = 0;
    for (const p of shortPlans) {
      if (picked >= Number(maxPlans)) break;
      if (p.start_date && p.start_date > dateStr) continue;
      if (skipPlanSet.has(p.id)) continue;
      if (existingPlanIds.has(p.id)) {
        skipped.push({ kind: 'plan', id: p.id, title: p.title, reason: '当天已排入或存在草案' });
        continue;
      }
      const chunk = p.chunk_min || 60;
      if (scheduledMin + chunk > dailyMaxMinutes && picked > 0) {
        skipped.push({ kind: 'plan', id: p.id, title: p.title, reason: `已达每日排程上限 (${Math.round(dailyMaxMinutes / 60)}h)` });
        continue;
      }
      const eSlot = p.energy_slot && p.energy_slot !== 'any' ? p.energy_slot : (catEnergy.get(p.category_code) || 'any');
      const slot = findBestSlot(busy, chunk, null, dayStartMin, dayEndMin, { energySlot: eSlot, bufferMin });
      busy.push({ start_min: slot.start_min, end_min: slot.end_min });
      scheduledMin += slot.end_min - slot.start_min;
      proposals.push({
        kind: 'plan',
        routine_id: null,
        plan_id: p.id,
        external_id: `draft:plan:${p.id}:${dateStr}`,
        date: dateStr,
        title: p.title,
        start_min: slot.start_min,
        end_min: slot.end_min,
        duration_min: slot.end_min - slot.start_min,
        category_code: p.category_code || null,
        notes: p.target_date ? `来自短期计划（截止 ${p.target_date}），请确认时间` : '来自短期计划推荐草案，请确认时间',
        shifted: slot.shifted,
        has_conflict: slot.conflict,
        source: 'planner_draft',
      });
      picked++;
    }
  }

  const created = [];
  if (persist && proposals.length) {
    db.exec('BEGIN');
    try {
      db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'planner')`).run(dateStr);
      const ins = db.prepare(`
        INSERT INTO tasks (
          date, title, start_min, end_min, duration_min, status, confirm_state,
          category_code, notes, subtasks, source, external_id, routine_id, plan_id
        ) VALUES (?, ?, ?, ?, ?, 'todo', 'draft', ?, ?, '[]', ?, ?, ?, ?)
        ON CONFLICT(external_id) WHERE external_id IS NOT NULL DO UPDATE SET
          title = excluded.title,
          start_min = excluded.start_min,
          end_min = excluded.end_min,
          duration_min = excluded.duration_min,
          category_code = excluded.category_code,
          notes = excluded.notes,
          deleted_at = NULL,
          updated_at = datetime('now', 'localtime')
        WHERE tasks.confirm_state = 'draft'
      `);
      for (const item of proposals) {
        ins.run(
          item.date, item.title, item.start_min, item.end_min, item.duration_min,
          item.category_code, item.notes, item.source, item.external_id,
          item.routine_id, item.plan_id
        );
        const row = db.prepare('SELECT * FROM tasks WHERE external_id = ?').get(item.external_id);
        if (row) created.push(hydrateTaskRow(row));
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const summary = getPlanningSummary(db, dateStr, { dayStartMin, dayEndMin });
  return {
    ok: true,
    date: dateStr,
    persisted: persist,
    created_count: persist ? created.length : proposals.length,
    created: persist ? created : proposals.map(p => ({ ...p, start_time: formatMinutes(p.start_min), end_time: formatMinutes(p.end_min), confirm_state: 'draft' })),
    skipped,
    drafts: summary.drafts,
    free_slots: summary.free_slots,
    free_hours: summary.free_hours,
    day_window: win,
  };
}

export function generateRangeDraft(db, startDate, daysCount = 7, opts = {}) {
  const start = validateDateStr(startDate, 'start_date');
  const count = Math.max(1, Math.min(Number(daysCount) || 7, 14));
  const persist = opts.persist !== false;
  const dailyResults = [];
  const usedPlanIdsRecently = new Map(); // planId -> count across range

  for (let i = 0; i < count; i++) {
    const d = addDaysLocal(start, i);
    // Rotate active short plans so load balances cleanly across the week
    const overused = [...usedPlanIdsRecently.entries()]
      .filter(([, cnt]) => cnt >= Math.ceil((i + 1) / 2))
      .map(([id]) => id);
    const res = generateDayDraft(db, d, {
      ...opts,
      persist,
      excludePlanIds: overused,
    });
    for (const c of res.created || []) {
      if (c.plan_id) usedPlanIdsRecently.set(c.plan_id, (usedPlanIdsRecently.get(c.plan_id) || 0) + 1);
    }
    dailyResults.push({
      date: d,
      created_count: res.created_count,
      draft_count: res.drafts.length,
      free_hours: res.free_hours,
    });
  }

  return {
    ok: true,
    start_date: start,
    days: count,
    total_created: dailyResults.reduce((acc, r) => acc + r.created_count, 0),
    daily: dailyResults,
  };
}

export function scheduleSinglePlanAsDraft(db, planId, dateStr, opts = {}) {
  validateDateStr(dateStr, 'date');
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(Number(planId));
  if (!plan) {
    const err = new Error('Plan not found');
    err.status = 404;
    throw err;
  }
  const win = getDayWindow(db, dateStr);
  const catEnergy = getCatEnergySlotMap(db);
  const existingTasks = db.prepare("SELECT * FROM tasks WHERE date = ? AND deleted_at IS NULL AND status != 'cancelled'").all(dateStr);
  const busy = existingTasks
    .filter(t => t.start_min !== null && t.end_min !== null)
    .map(t => ({ start_min: t.start_min, end_min: t.end_min }));
  const dur = Number(opts.duration_min) || plan.chunk_min || 60;
  const preferred = opts.start_min !== undefined && opts.start_min !== null ? Number(opts.start_min) : null;
  const eSlot = plan.energy_slot && plan.energy_slot !== 'any' ? plan.energy_slot : (catEnergy.get(plan.category_code) || 'any');
  const slot = findBestSlot(busy, dur, preferred, win.day_start_min, win.day_end_min, { energySlot: eSlot, bufferMin: win.buffer_min });

  db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'planner')`).run(dateStr);
  const confirmState = opts.confirm ? 'confirmed' : 'draft';
  const extId = opts.allowDuplicate ? null : `draft:plan:${plan.id}:${dateStr}`;
  let row;
  if (extId) {
    db.prepare(`
      INSERT INTO tasks (
        date, title, start_min, end_min, duration_min, status, confirm_state,
        category_code, notes, subtasks, source, external_id, plan_id
      ) VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, '[]', 'planner_draft', ?, ?)
      ON CONFLICT(external_id) WHERE external_id IS NOT NULL DO UPDATE SET
        start_min = excluded.start_min,
        end_min = excluded.end_min,
        duration_min = excluded.duration_min,
        confirm_state = excluded.confirm_state,
        deleted_at = NULL,
        updated_at = datetime('now', 'localtime')
    `).run(
      dateStr, plan.title, slot.start_min, slot.end_min, slot.end_min - slot.start_min,
      confirmState, plan.category_code || null,
      plan.target_date ? `来自计划（截止 ${plan.target_date}）` : '来自计划排期',
      extId, plan.id
    );
    row = db.prepare('SELECT * FROM tasks WHERE external_id = ?').get(extId);
  } else {
    const res = db.prepare(`
      INSERT INTO tasks (
        date, title, start_min, end_min, duration_min, status, confirm_state,
        category_code, notes, subtasks, source, plan_id
      ) VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, '[]', 'planner_draft', ?)
    `).run(
      dateStr, plan.title, slot.start_min, slot.end_min, slot.end_min - slot.start_min,
      confirmState, plan.category_code || null,
      plan.target_date ? `来自计划（截止 ${plan.target_date}）` : '来自计划排期',
      plan.id
    );
    row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(res.lastInsertRowid);
  }

  return {
    ok: true,
    task: hydrateTaskRow(row),
    conflicts: findConflictsForInterval(db, dateStr, slot.start_min, slot.end_min, { excludeTaskId: row.id }),
  };
}

export function confirmDraftTasks(db, body = {}) {
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
  const updates = Array.isArray(body.updates) ? body.updates : [];
  const dateStr = body.date ? validateDateStr(body.date, 'date') : null;

  const confirmed = [];
  db.exec('BEGIN');
  try {
    for (const u of updates) {
      const id = Number(u.id);
      if (!Number.isFinite(id)) continue;
      const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id);
      if (!existing) continue;
      const sm = u.start_min !== undefined ? (u.start_min === null || u.start_min === '' ? null : Number(u.start_min)) : existing.start_min;
      const em = u.end_min !== undefined ? (u.end_min === null || u.end_min === '' ? null : Number(u.end_min)) : existing.end_min;
      const bounds = validateTimeBounds(sm, em);
      const nextDate = u.date ? validateDateStr(u.date, 'date') : existing.date;
      const nextCat = u.category_code !== undefined ? validateCategoryCode(db, u.category_code) : existing.category_code;
      const nextSub = u.sub_category !== undefined ? (u.sub_category ? String(u.sub_category).trim() : null) : existing.sub_category;
      let nextPlanId = existing.plan_id ?? null;
      if (u.plan_id !== undefined) {
        if (u.plan_id === null || u.plan_id === '') {
          nextPlanId = null;
        } else {
          const pid = Number(u.plan_id);
          if (Number.isInteger(pid) && pid > 0) nextPlanId = pid;
        }
      }
      const nextNotes = u.notes !== undefined ? String(u.notes) : existing.notes;
      const nextSubtasks = u.subtasks !== undefined && Array.isArray(u.subtasks) ? JSON.stringify(u.subtasks) : existing.subtasks;
      db.prepare(`
        UPDATE tasks
        SET date = ?, title = ?, start_min = ?, end_min = ?, duration_min = ?,
            category_code = ?, sub_category = ?, plan_id = ?, notes = ?, subtasks = ?,
            confirm_state = 'confirmed',
            updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(
        nextDate,
        u.title !== undefined ? (String(u.title).trim() || existing.title) : existing.title,
        bounds.start_min, bounds.end_min, bounds.duration_min,
        nextCat, nextSub, nextPlanId, nextNotes, nextSubtasks, id
      );
      confirmed.push(hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
      if (!ids.includes(id)) ids.push(id);
    }

    if (ids.length) {
      const upd = db.prepare(`
        UPDATE tasks
        SET confirm_state = 'confirmed', updated_at = datetime('now', 'localtime')
        WHERE id = ? AND confirm_state = 'draft' AND deleted_at IS NULL
      `);
      for (const id of ids) {
        const info = upd.run(id);
        if (info.changes > 0 && !confirmed.some(c => c.id === id)) {
          confirmed.push(hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
        }
      }
    } else if (dateStr) {
      const rows = db.prepare("SELECT id FROM tasks WHERE date = ? AND confirm_state = 'draft' AND deleted_at IS NULL").all(dateStr);
      const upd = db.prepare("UPDATE tasks SET confirm_state = 'confirmed', updated_at = datetime('now', 'localtime') WHERE id = ?");
      for (const r of rows) {
        upd.run(r.id);
        confirmed.push(hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(r.id)));
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { ok: true, confirmed_count: confirmed.length, tasks: confirmed };
}

export function discardDraftTasks(db, body = {}) {
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
  const dateStr = body.date ? validateDateStr(body.date, 'date') : null;

  let deleted = 0;
  if (ids.length) {
    const del = db.prepare("DELETE FROM tasks WHERE id = ? AND confirm_state = 'draft'");
    for (const id of ids) deleted += del.run(id).changes;
  } else if (dateStr) {
    deleted = db.prepare("DELETE FROM tasks WHERE date = ? AND confirm_state = 'draft'").run(dateStr).changes;
  }
  return { ok: true, deleted_count: deleted };
}

export function upsertRoutine(db, body = {}) {
  const id = body.id ? Number(body.id) : null;
  const days = Array.isArray(body.days_of_week) ? body.days_of_week.map(Number).filter(n => n >= 0 && n <= 6) : [];
  const prefStart = body.preferred_start_min !== undefined && body.preferred_start_min !== null && body.preferred_start_min !== ''
    ? Number(body.preferred_start_min)
    : (body.preferred_start_time ? parseTimeToMinutes(body.preferred_start_time) : null);
  const catCode = body.category_code !== undefined ? validateCategoryCode(db, body.category_code) : undefined;
  const energySlot = body.energy_slot && ENERGY_SLOTS.has(body.energy_slot) ? body.energy_slot : undefined;

  if (id) {
    const existing = db.prepare('SELECT * FROM routines WHERE id = ?').get(id);
    if (!existing) { const e = new Error('Routine not found'); e.status = 404; throw e; }
    db.prepare(`
      UPDATE routines
      SET title = ?, category_code = ?, freq_type = ?, days_of_week = ?,
          preferred_start_min = ?, duration_min = ?, priority = ?, energy_slot = ?, active = ?, notes = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
      catCode !== undefined ? catCode : existing.category_code,
      body.freq_type || existing.freq_type,
      body.days_of_week !== undefined ? JSON.stringify(days) : existing.days_of_week,
      body.preferred_start_min !== undefined || body.preferred_start_time !== undefined ? prefStart : existing.preferred_start_min,
      body.duration_min !== undefined ? Math.max(10, Number(body.duration_min) || 60) : existing.duration_min,
      body.priority !== undefined ? Number(body.priority) : existing.priority,
      energySlot || existing.energy_slot || 'any',
      body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
      body.notes !== undefined ? String(body.notes) : existing.notes,
      id
    );
    const updatedRoutine = db.prepare('SELECT * FROM routines WHERE id = ?').get(id);
    const nextDur = Math.max(10, Number(updatedRoutine.duration_min) || 60);
    const prefExplicit = body.preferred_start_min !== undefined || body.preferred_start_time !== undefined;
    const drafts = db.prepare("SELECT id, start_min, end_min, duration_min FROM tasks WHERE routine_id = ? AND confirm_state = 'draft' AND deleted_at IS NULL").all(id);
    const updDraft = db.prepare(`
      UPDATE tasks
      SET title = ?, category_code = ?, start_min = ?, end_min = ?, duration_min = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);
    for (const d of drafts) {
      let nextStart = d.start_min;
      let nextEnd = d.end_min;
      let nextDuration = nextDur;
      if (prefExplicit && prefStart !== null && Number.isFinite(prefStart)) {
        nextStart = Math.max(0, Math.min(1799, prefStart));
        nextEnd = Math.min(1800, nextStart + nextDur);
        nextDuration = Math.max(1, nextEnd - nextStart);
      } else if (nextStart !== null && Number.isFinite(nextStart)) {
        nextEnd = Math.min(1800, nextStart + nextDur);
        nextDuration = Math.max(1, nextEnd - nextStart);
      }
      updDraft.run(updatedRoutine.title, updatedRoutine.category_code, nextStart, nextEnd, nextDuration, d.id);
    }
    return getHydratedRoutines(db).find(r => r.id === id);
  }

  const title = String(body.title || '').trim();
  if (!title) throw createValidationError('title 不能为空');
  const info = db.prepare(`
    INSERT INTO routines (
      title, category_code, freq_type, days_of_week, preferred_start_min, duration_min, priority, energy_slot, active, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    title,
    catCode ?? null,
    body.freq_type || 'daily',
    JSON.stringify(days),
    prefStart,
    Math.max(10, Number(body.duration_min) || 60),
    Number(body.priority || 2),
    energySlot || 'any',
    body.active === undefined ? 1 : (body.active ? 1 : 0),
    String(body.notes || '')
  );
  return getHydratedRoutines(db).find(r => r.id === Number(info.lastInsertRowid));
}

export function upsertPlan(db, body = {}) {
  const id = body.id ? Number(body.id) : null;
  const catCode = body.category_code !== undefined ? validateCategoryCode(db, body.category_code) : undefined;
  const energySlot = body.energy_slot && ENERGY_SLOTS.has(body.energy_slot) ? body.energy_slot : undefined;
  const progressMode = body.progress_mode === 'auto' || body.progress_mode === 'manual' ? body.progress_mode : undefined;
  const startDate = body.start_date !== undefined ? (body.start_date ? validateDateStr(body.start_date, 'start_date') : null) : undefined;
  const targetDate = body.target_date !== undefined ? (body.target_date ? validateDateStr(body.target_date, 'target_date') : null) : undefined;

  if (id) {
    const existing = db.prepare('SELECT * FROM plans WHERE id = ?').get(id);
    if (!existing) { const e = new Error('Plan not found'); e.status = 404; throw e; }
    const progress = body.progress !== undefined ? Math.max(0, Math.min(100, Number(body.progress) || 0)) : existing.progress;
    const status = body.status || (progress === 100 && existing.status === 'active' ? 'done' : existing.status);
    db.prepare(`
      UPDATE plans
      SET title = ?, horizon = ?, parent_id = ?, category_code = ?, priority = ?, energy_slot = ?,
          start_date = ?, target_date = ?, est_hours = ?, chunk_min = ?, progress = ?, progress_mode = ?,
          status = ?, notes = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
      body.horizon === 'long' || body.horizon === 'short' ? body.horizon : existing.horizon,
      body.parent_id !== undefined ? (body.parent_id ? Number(body.parent_id) : null) : existing.parent_id,
      catCode !== undefined ? catCode : existing.category_code,
      body.priority !== undefined ? Number(body.priority) : existing.priority,
      energySlot || existing.energy_slot || 'any',
      startDate !== undefined ? startDate : existing.start_date,
      targetDate !== undefined ? targetDate : existing.target_date,
      body.est_hours !== undefined ? (body.est_hours === null || body.est_hours === '' ? null : Number(body.est_hours)) : existing.est_hours,
      body.chunk_min !== undefined ? Math.max(15, Number(body.chunk_min) || 60) : existing.chunk_min,
      progress,
      progressMode || existing.progress_mode || 'manual',
      status,
      body.notes !== undefined ? String(body.notes) : existing.notes,
      id
    );
    const updatedPlan = db.prepare('SELECT * FROM plans WHERE id = ?').get(id);
    const nextChunk = Math.max(15, Number(updatedPlan.chunk_min) || 60);
    const planDrafts = db.prepare("SELECT id, start_min, end_min, duration_min FROM tasks WHERE plan_id = ? AND confirm_state = 'draft' AND deleted_at IS NULL").all(id);
    const updPlanDraft = db.prepare(`
      UPDATE tasks
      SET title = ?, category_code = ?, start_min = ?, end_min = ?, duration_min = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);
    for (const d of planDrafts) {
      let nextEnd = d.end_min;
      let nextDuration = d.duration_min;
      if (body.chunk_min !== undefined) {
        if (d.start_min !== null && Number.isFinite(d.start_min)) {
          nextEnd = Math.min(1800, d.start_min + nextChunk);
          nextDuration = Math.max(1, nextEnd - d.start_min);
        } else {
          nextDuration = nextChunk;
        }
      }
      updPlanDraft.run(updatedPlan.title, updatedPlan.category_code, d.start_min, nextEnd, nextDuration, d.id);
    }
    return getHydratedPlans(db).find(p => p.id === id);
  }

  const title = String(body.title || '').trim();
  if (!title) throw createValidationError('title 不能为空');
  const horizon = body.horizon === 'long' ? 'long' : 'short';
  const info = db.prepare(`
    INSERT INTO plans (
      title, horizon, parent_id, category_code, priority, energy_slot,
      start_date, target_date, est_hours, chunk_min, progress, progress_mode, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    title,
    horizon,
    body.parent_id ? Number(body.parent_id) : null,
    catCode ?? null,
    Number(body.priority || 2),
    energySlot || 'any',
    startDate ?? null,
    targetDate ?? null,
    body.est_hours !== undefined && body.est_hours !== null && body.est_hours !== '' ? Number(body.est_hours) : null,
    Math.max(15, Number(body.chunk_min) || 60),
    Math.max(0, Math.min(100, Number(body.progress) || 0)),
    progressMode || (horizon === 'long' ? 'auto' : 'manual'),
    body.status || 'active',
    String(body.notes || '')
  );
  return getHydratedPlans(db).find(p => p.id === Number(info.lastInsertRowid));
}

export function autoScheduleTask(db, taskId, opts = {}) {
  const id = Number(taskId);
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!existing) {
    const e = new Error('Task not found');
    e.status = 404;
    throw e;
  }
  const dateStr = opts.date ? validateDateStr(opts.date, 'date') : existing.date;
  const win = getDayWindow(db, dateStr);
  const catEnergy = getCatEnergySlotMap(db);

  const busy = db.prepare(`
    SELECT start_min, end_min FROM tasks
    WHERE date = ? AND id != ? AND deleted_at IS NULL AND status != 'cancelled'
      AND start_min IS NOT NULL AND end_min IS NOT NULL
  `).all(dateStr, id);

  const duration = Math.max(
    15,
    Math.min(480, Number(opts.duration_min) || (existing.duration_min > 0 ? existing.duration_min : 60))
  );
  const energySlot = opts.energy_slot && ENERGY_SLOTS.has(opts.energy_slot)
    ? opts.energy_slot
    : (catEnergy.get(existing.category_code) || 'any');
  const preferredStart = opts.preferred_start_min !== undefined && opts.preferred_start_min !== null && opts.preferred_start_min !== ''
    ? Number(opts.preferred_start_min)
    : null;

  const slot = findBestSlot(busy, duration, preferredStart, win.day_start_min, win.day_end_min, {
    energySlot,
    bufferMin: win.buffer_min,
  });

  const confirmState = opts.as_draft ? 'draft' : (existing.confirm_state || 'confirmed');
  db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(dateStr);
  db.prepare(`
    UPDATE tasks
    SET date = ?, start_min = ?, end_min = ?, duration_min = ?, confirm_state = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(dateStr, slot.start_min, slot.end_min, slot.end_min - slot.start_min, confirmState, id);

  const conflicts = findConflictsForInterval(db, dateStr, slot.start_min, slot.end_min, { excludeTaskId: id });
  return {
    ok: true,
    task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)),
    shifted: slot.shifted,
    conflicts,
  };
}
