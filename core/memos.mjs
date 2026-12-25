// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import {
  CATEGORY_ALIASES,
  KNOWN_CATEGORY_CODES,
  getAllSettings,
  getLocalToday,
  parseTimeToMinutes,
} from './schema.mjs';
import { inferEwSubCategory } from './parser.mjs';
import {
  addDaysLocal,
  autoScheduleTask,
  createValidationError,
  findConflictsForInterval,
  hydrateTaskRow,
  parseLocalDate,
  safeJsonParse,
  validateCategoryCode,
  validateDateStr,
  validateTimeBounds,
} from './planning.mjs';
import { parseTagList } from './export_tags.mjs';

const CATEGORY_TOKENS = new Set([
  ...KNOWN_CATEGORY_CODES,
  ...Object.keys(CATEGORY_ALIASES),
]);

const INLINE_TAG_RE = /(?:^|[\s([（{])#([\p{L}\p{N}_-]{1,24})/gu;

function escapeLike(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

function getDbCategoryTokens(db) {
  const tokens = new Set(Object.keys(CATEGORY_ALIASES));
  if (db) {
    try {
      const rows = db.prepare('SELECT code FROM categories').all();
      if (Array.isArray(rows) && rows.length > 0) {
        for (const r of rows) {
          if (r && r.code) tokens.add(String(r.code).trim().toUpperCase());
        }
        return tokens;
      }
    } catch {
      /* fallback below */
    }
  }
  for (const code of KNOWN_CATEGORY_CODES) tokens.add(code);
  return tokens;
}

function extractInlineTagsFromContent(content, categoryTokens = CATEGORY_TOKENS) {
  if (!content) return [];
  const found = [];
  const matches = String(content).matchAll(INLINE_TAG_RE);
  for (const m of matches) {
    const candidate = m[1];
    if (!candidate) continue;
    if (categoryTokens.has(candidate.toUpperCase())) continue;
    found.push(candidate);
  }
  return found;
}

export function hydrateMemoRow(row) {
  if (!row) return null;
  return {
    ...row,
    tags: parseTagList(row.tags, { excludeCodes: row.category_code ? [row.category_code] : [], maxCount: 24 }),
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    next_remind_at: row.next_remind_at || null,
    remind_interval_days: row.remind_interval_days !== null && row.remind_interval_days !== undefined ? Number(row.remind_interval_days) : null,
    snooze_until: row.snooze_until || null,
  };
}

export function normalizeTags(rawTags, content = '', opts = {}) {
  const maxCount = Number.isFinite(Number(opts.maxCount)) && Number(opts.maxCount) > 0
    ? Math.trunc(Number(opts.maxCount))
    : 24;
  const excludeCodes = opts.excludeCodes || [];
  const excludeUpper = new Set([...excludeCodes].filter(Boolean).map((c) => String(c).trim().replace(/^#+/, '').toUpperCase()));
  const categoryTokens = opts.categoryTokens
    ? new Set([...opts.categoryTokens].filter(Boolean).map((c) => String(c).trim().replace(/^#+/, '').toUpperCase()))
    : CATEGORY_TOKENS;
  const extractInline = opts.extractInline !== false;

  const result = parseTagList(rawTags, { excludeCodes, maxCount });
  const seen = new Set(result.map((t) => t.toLowerCase()));

  const pushTag = (raw) => {
    const clean = String(raw || '').trim().replace(/^#+/, '').trim();
    if (!clean) return;
    if (excludeUpper.has(clean.toUpperCase())) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    if (result.length >= maxCount) return;
    seen.add(key);
    result.push(clean);
  };

  if (extractInline && content) {
    for (const candidate of extractInlineTagsFromContent(content, categoryTokens)) {
      pushTag(candidate);
    }
  }

  return result;
}

const VALID_SORT_SQL = {
  pinned_updated: 'ORDER BY pinned DESC, updated_at DESC, id DESC',
  updated_desc: 'ORDER BY updated_at DESC, id DESC',
  created_desc: 'ORDER BY created_at DESC, id DESC',
  remind_asc: "ORDER BY pinned DESC, (next_remind_at IS NULL) ASC, next_remind_at ASC, updated_at DESC, id DESC",
  date_asc: "ORDER BY pinned DESC, (date IS NULL) ASC, date ASC, updated_at DESC, id DESC",
  date_desc: "ORDER BY pinned DESC, (date IS NULL) ASC, date DESC, updated_at DESC, id DESC",
  title_asc: "ORDER BY pinned DESC, LOWER(COALESCE(NULLIF(title, ''), content)) ASC, id DESC",
};

const TAG_ARRAY_EXPR = "CASE WHEN json_valid(memos.tags) THEN memos.tags ELSE '[]' END";

const sqliteJsonSupportCache = new WeakMap();

export function supportsSqliteJson(db) {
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

export function listMemos(db, opts = {}) {
  const q = String(opts.q || '').trim();
  const date = String(opts.date || '').trim();
  const start = String(opts.start || '').trim();
  const end = String(opts.end || '').trim();
  const category = String(opts.category || '').trim();
  const tag = String(opts.tag || '').trim();
  const tagsRaw = opts.tags !== undefined && opts.tags !== null ? String(opts.tags).trim() : '';
  const tagMode = String(opts.tag_mode || 'and').toLowerCase() === 'or' ? 'or' : 'and';
  const pinned = opts.pinned !== undefined && opts.pinned !== null ? String(opts.pinned).trim() : '';
  const archived = opts.archived !== undefined && opts.archived !== null && String(opts.archived).trim() !== ''
    ? String(opts.archived).trim()
    : '0';
  const trashOnly = opts.trash === true || opts.trash === '1';
  const includeDeleted = opts.include_deleted === true || opts.include_deleted === '1';
  const sortKey = String(opts.sort || 'pinned_updated').trim();
  const limit = Math.min(Math.max(Number(opts.limit || 100), 1), 2000);
  const offset = Math.max(Number(opts.offset || 0), 0);

  const where = [];
  const params = [];
  if (trashOnly) {
    where.push('deleted_at IS NOT NULL');
  } else {
    if (!includeDeleted) where.push('deleted_at IS NULL');
    if (archived === '0') where.push('archived = 0');
    else if (archived === '1') where.push('archived = 1');
  }

  if (pinned === '1' || pinned === 'true') where.push('pinned = 1');
  else if (pinned === '0' || pinned === 'false') where.push('pinned = 0');

  if (date) {
    where.push('date = ?');
    params.push(validateDateStr(date, 'date'));
  }
  if (start) {
    where.push('COALESCE(date, substr(created_at, 1, 10)) >= ?');
    params.push(validateDateStr(start, 'start'));
  }
  if (end) {
    where.push('COALESCE(date, substr(created_at, 1, 10)) <= ?');
    params.push(validateDateStr(end, 'end'));
  }
  if (category === 'UNCATEGORIZED') {
    where.push('category_code IS NULL');
  } else if (category) {
    where.push('category_code = ?');
    params.push(validateCategoryCode(db, category));
  }

  const tagFilters = [];
  if (tag) tagFilters.push(tag);
  if (tagsRaw) {
    for (const part of tagsRaw.split(/[,，]+/)) {
      const clean = part.trim().replace(/^#+/, '');
      if (clean && !tagFilters.includes(clean)) tagFilters.push(clean);
    }
  }

  const qTokens = q ? q.split(/\s+/).filter(Boolean).slice(0, 6) : [];
  const needJsonFilter = qTokens.length > 0 || tagFilters.length > 0;
  const hasJson = !needJsonFilter || supportsSqliteJson(db);
  const orderSql = trashOnly
    ? 'ORDER BY deleted_at DESC, id DESC'
    : (VALID_SORT_SQL[sortKey] || VALID_SORT_SQL.pinned_updated);

  if (needJsonFilter && !hasJson) {
    const baseWhereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const candidates = db.prepare(`
      SELECT * FROM memos ${baseWhereSql}
      ${orderSql}
    `).all(...params).map(hydrateMemoRow);

    const matched = candidates.filter((m) => {
      if (qTokens.length > 0) {
        const titleLow = String(m.title || '').toLowerCase();
        const contentLow = String(m.content || '').toLowerCase();
        const tagsLow = (m.tags || []).map((tg) => String(tg || '').toLowerCase());
        for (const tok of qTokens) {
          const tLow = tok.toLowerCase();
          if (!titleLow.includes(tLow) && !contentLow.includes(tLow) && !tagsLow.some((tg) => tg.includes(tLow))) {
            return false;
          }
        }
      }
      if (tagFilters.length > 0) {
        const tagsLow = (m.tags || []).map((tg) => String(tg || '').toLowerCase());
        const checks = tagFilters.map((tf) => {
          if (tf === 'UNTAGGED') return tagsLow.length === 0;
          const cleanLower = tf.replace(/^#+/, '').toLowerCase();
          return tagsLow.includes(cleanLower);
        });
        if (tagMode === 'or' ? !checks.some(Boolean) : !checks.every(Boolean)) {
          return false;
        }
      }
      return true;
    });

    return {
      total: matched.length,
      limit,
      offset,
      memos: matched.slice(offset, offset + limit),
    };
  }

  if (qTokens.length > 0) {
    for (const tok of qTokens) {
      const lk = `%${escapeLike(tok)}%`;
      where.push(`(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM json_each(${TAG_ARRAY_EXPR}) WHERE value LIKE ? ESCAPE '\\'))`);
      params.push(lk, lk, lk);
    }
  }

  if (tagFilters.length > 0) {
    const clauses = [];
    for (const tf of tagFilters) {
      if (tf === 'UNTAGGED') {
        clauses.push(`NOT EXISTS (SELECT 1 FROM json_each(${TAG_ARRAY_EXPR}))`);
      } else {
        clauses.push(`EXISTS (SELECT 1 FROM json_each(${TAG_ARRAY_EXPR}) WHERE LOWER(value) = LOWER(?))`);
        params.push(tf.replace(/^#+/, ''));
      }
    }
    where.push(tagMode === 'or' ? `(${clauses.join(' OR ')})` : clauses.join(' AND '));
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM memos ${whereSql}`).get(...params)?.c || 0);
  const rows = db.prepare(`
    SELECT * FROM memos ${whereSql}
    ${orderSql}
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset).map(hydrateMemoRow);

  return { total, limit, offset, memos: rows };
}

export function listPendingReviewMemos(db, todayStr = getLocalToday()) {
  const settings = getAllSettings(db);
  const staleDays = Math.max(1, Math.min(365, Number(settings.memo_stale_days) || 7));
  const rows = db.prepare(`
    SELECT * FROM memos
    WHERE deleted_at IS NULL AND archived = 0
      AND (snooze_until IS NULL OR snooze_until <= ?)
    ORDER BY pinned DESC, updated_at ASC
  `).all(todayStr).map(hydrateMemoRow);

  const todayDt = parseLocalDate(todayStr);
  const result = [];
  for (const m of rows) {
    const updatedDay = String(m.updated_at || m.created_at || todayStr).slice(0, 10);
    const ageDays = Math.max(0, Math.round((todayDt.getTime() - parseLocalDate(updatedDay).getTime()) / 86400000));
    if (m.next_remind_at && m.next_remind_at <= todayStr) {
      result.push({
        ...m,
        stale_days: ageDays,
        due_reason: 'scheduled_remind',
        due_date: m.next_remind_at,
      });
    } else if (!m.next_remind_at && ageDays >= staleDays) {
      result.push({
        ...m,
        stale_days: ageDays,
        due_reason: 'stale',
        due_date: addDaysLocal(updatedDay, staleDays),
      });
    }
  }
  return result;
}

export function snoozeMemo(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  const existing = db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) return null;

  const today = getLocalToday();
  const days = Math.max(1, Math.min(365, Math.round(Number(payload.days) || 3)));
  const until = payload.until ? validateDateStr(payload.until, 'until') : addDaysLocal(today, days);
  // Only push next_remind_at forward if the memo already had a scheduled remind date;
  // never pollute stale memos with a permanent next_remind_at or overwrite updated_at.
  const nextRemind = existing.next_remind_at
    ? (existing.next_remind_at > until ? existing.next_remind_at : until)
    : null;

  db.prepare(`
    UPDATE memos
    SET snooze_until = ?, next_remind_at = ?
    WHERE id = ?
  `).run(until, nextRemind, numId);
  return hydrateMemoRow(db.prepare('SELECT * FROM memos WHERE id = ?').get(numId));
}

export function reviewMemo(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  const existing = db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) return null;

  const today = payload.today ? validateDateStr(payload.today, 'today') : getLocalToday();
  const intervalRaw = payload.remind_interval_days !== undefined
    ? payload.remind_interval_days
    : existing.remind_interval_days;
  const interval = intervalRaw !== null && intervalRaw !== undefined && intervalRaw !== '' && Number.isFinite(Number(intervalRaw)) && Number(intervalRaw) > 0
    ? Math.max(1, Math.min(365, Math.round(Number(intervalRaw))))
    : null;

  const nextRemindAt = interval ? addDaysLocal(today, interval) : null;
  db.prepare(`
    UPDATE memos
    SET next_remind_at = ?, remind_interval_days = ?, snooze_until = NULL, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(nextRemindAt, interval, numId);

  return { ok: true, memo: hydrateMemoRow(db.prepare('SELECT * FROM memos WHERE id = ?').get(numId)) };
}

export function createMemo(db, payload = {}, defaultSource = 'web') {
  const title = String(payload.title || '').trim();
  const content = String(payload.content ?? '').trim() || title;
  if (!content) throw createValidationError('备忘内容不能为空');

  const date = payload.date !== undefined && payload.date !== null && String(payload.date).trim() !== ''
    ? validateDateStr(payload.date, 'date')
    : null;
  const categoryCode = validateCategoryCode(db, payload.category_code);
  const categoryTokens = getDbCategoryTokens(db);
  const tags = normalizeTags(payload.tags, content, {
    excludeCodes: categoryCode ? [categoryCode] : [],
    categoryTokens,
    extractInline: payload.extract_inline_tags !== false,
    maxCount: 24,
  });
  const pinned = payload.pinned ? 1 : 0;
  const archived = payload.archived ? 1 : 0;
  const nextRemindAt = payload.next_remind_at !== undefined && payload.next_remind_at !== null && String(payload.next_remind_at).trim() !== ''
    ? validateDateStr(payload.next_remind_at, 'next_remind_at')
    : null;
  const remindIntervalDays = payload.remind_interval_days !== undefined && payload.remind_interval_days !== null && payload.remind_interval_days !== ''
    ? Math.max(1, Math.min(365, Math.round(Number(payload.remind_interval_days))))
    : null;
  const snoozeUntil = payload.snooze_until !== undefined && payload.snooze_until !== null && String(payload.snooze_until).trim() !== ''
    ? validateDateStr(payload.snooze_until, 'snooze_until')
    : null;
  const source = String(payload.source || defaultSource).trim() || defaultSource;

  const info = db.prepare(`
    INSERT INTO memos (title, content, date, category_code, tags, pinned, archived, next_remind_at, remind_interval_days, snooze_until, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title, content, date, categoryCode || null, JSON.stringify(tags), pinned, archived, nextRemindAt, remindIntervalDays, snoozeUntil, source);

  const row = db.prepare('SELECT * FROM memos WHERE id = ?').get(Number(info.lastInsertRowid));
  return hydrateMemoRow(row);
}

export function updateMemo(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  const existing = db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!existing) return null;

  const title = payload.title !== undefined ? String(payload.title || '').trim() : existing.title;
  let content = payload.content !== undefined ? String(payload.content ?? '').trim() : existing.content;
  if (!content && title) content = title;
  if (!content) throw createValidationError('备忘内容不能为空');

  const date = payload.date !== undefined
    ? (payload.date !== null && String(payload.date).trim() !== '' ? validateDateStr(payload.date, 'date') : null)
    : existing.date;
  const categoryCode = payload.category_code !== undefined
    ? validateCategoryCode(db, payload.category_code)
    : existing.category_code;

  const categoryTokens = getDbCategoryTokens(db);
  const excludeCodes = categoryCode ? [categoryCode] : [];
  let tags;
  if (payload.tags !== undefined) {
    // Respect explicit tags edits — do not resurrect deleted inline tags from content
    tags = normalizeTags(payload.tags, content, {
      excludeCodes,
      categoryTokens,
      extractInline: payload.extract_inline_tags === true,
      maxCount: 24,
    });
  } else if (payload.content !== undefined) {
    // Only add newly introduced inline #tags that were not already in existing.content
    const prevInlineLower = new Set(
      extractInlineTagsFromContent(existing.content, categoryTokens).map((t) => t.toLowerCase())
    );
    const nextInline = extractInlineTagsFromContent(content, categoryTokens)
      .filter((t) => !prevInlineLower.has(t.toLowerCase()));
    const baseTags = parseTagList(existing.tags, { excludeCodes, maxCount: 24 });
    tags = normalizeTags([...baseTags, ...nextInline], '', {
      excludeCodes,
      categoryTokens,
      extractInline: false,
      maxCount: 24,
    });
  } else {
    tags = normalizeTags(safeJsonParse(existing.tags, []), '', {
      excludeCodes,
      categoryTokens,
      extractInline: false,
      maxCount: 24,
    });
  }

  const pinned = payload.pinned !== undefined ? (payload.pinned ? 1 : 0) : existing.pinned;
  const archived = payload.archived !== undefined ? (payload.archived ? 1 : 0) : existing.archived;
  const nextRemindAt = payload.next_remind_at !== undefined
    ? (payload.next_remind_at !== null && String(payload.next_remind_at).trim() !== '' ? validateDateStr(payload.next_remind_at, 'next_remind_at') : null)
    : existing.next_remind_at;
  const remindIntervalDays = payload.remind_interval_days !== undefined
    ? (payload.remind_interval_days !== null && payload.remind_interval_days !== '' ? Math.max(1, Math.min(365, Math.round(Number(payload.remind_interval_days)))) : null)
    : existing.remind_interval_days;
  const snoozeUntil = payload.snooze_until !== undefined
    ? (payload.snooze_until !== null && String(payload.snooze_until).trim() !== '' ? validateDateStr(payload.snooze_until, 'snooze_until') : null)
    : existing.snooze_until;

  const isPinOnly =
    payload.pinned !== undefined &&
    payload.title === undefined &&
    payload.content === undefined &&
    payload.date === undefined &&
    payload.category_code === undefined &&
    payload.tags === undefined &&
    payload.archived === undefined &&
    payload.next_remind_at === undefined &&
    payload.remind_interval_days === undefined &&
    payload.snooze_until === undefined;

  if (isPinOnly) {
    db.prepare('UPDATE memos SET pinned = ? WHERE id = ?').run(pinned, numId);
  } else {
    db.prepare(`
      UPDATE memos
      SET title = ?, content = ?, date = ?, category_code = ?, tags = ?, pinned = ?, archived = ?,
          next_remind_at = ?, remind_interval_days = ?, snooze_until = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(title, content, date, categoryCode || null, JSON.stringify(tags), pinned, archived, nextRemindAt, remindIntervalDays, snoozeUntil, numId);
  }

  return hydrateMemoRow(db.prepare('SELECT * FROM memos WHERE id = ?').get(numId));
}

export function deleteMemo(db, id, { hard = false } = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  if (hard) {
    const info = db.prepare('DELETE FROM memos WHERE id = ?').run(numId);
    return info.changes > 0;
  }
  const info = db.prepare(`
    UPDATE memos SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
    WHERE id = ? AND deleted_at IS NULL
  `).run(numId);
  return info.changes > 0;
}

export function restoreMemo(db, id) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  const info = db.prepare(`
    UPDATE memos SET deleted_at = NULL, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(numId);
  if (info.changes === 0) return null;
  return hydrateMemoRow(db.prepare('SELECT * FROM memos WHERE id = ?').get(numId));
}

export function clearMemoTrash(db) {
  const info = db.prepare('DELETE FROM memos WHERE deleted_at IS NOT NULL').run();
  return { ok: true, deleted_count: info.changes };
}

export function batchMemos(db, payload = {}) {
  const action = String(payload.action || '').trim();
  const ids = Array.isArray(payload.ids)
    ? [...new Set(payload.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if (!ids.length) throw createValidationError('请提供有效的备忘 ids[]');

  let count = 0;
  db.exec('BEGIN');
  try {
    if (action === 'archive') {
      const stmt = db.prepare("UPDATE memos SET archived = 1, updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL");
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'unarchive') {
      const stmt = db.prepare("UPDATE memos SET archived = 0, updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL");
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'pin') {
      const stmt = db.prepare('UPDATE memos SET pinned = 1 WHERE id = ? AND deleted_at IS NULL');
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'unpin') {
      const stmt = db.prepare('UPDATE memos SET pinned = 0 WHERE id = ? AND deleted_at IS NULL');
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'delete') {
      const stmt = db.prepare("UPDATE memos SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL");
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'hard_delete') {
      const stmt = db.prepare('DELETE FROM memos WHERE id = ?');
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'restore') {
      const stmt = db.prepare("UPDATE memos SET deleted_at = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?");
      for (const id of ids) count += stmt.run(id).changes;
    } else if (action === 'add_tag' || action === 'remove_tag') {
      const cleanTag = String(payload.tag || '').trim().replace(/^#+/, '').trim();
      if (!cleanTag) throw createValidationError('请提供有效的标签名');
      const selStmt = db.prepare('SELECT id, tags, category_code FROM memos WHERE id = ? AND deleted_at IS NULL');
      const updStmt = db.prepare("UPDATE memos SET tags = ?, updated_at = datetime('now', 'localtime') WHERE id = ?");
      for (const id of ids) {
        const row = selStmt.get(id);
        if (!row) continue;
        const excludeCodes = row.category_code ? [row.category_code] : [];
        const curTags = parseTagList(row.tags, { excludeCodes, maxCount: 24 });
        const nextTags = action === 'add_tag'
          ? parseTagList([...curTags, cleanTag], { excludeCodes, maxCount: 24 })
          : curTags.filter((t) => t.toLowerCase() !== cleanTag.toLowerCase());
        if (JSON.stringify(nextTags) !== JSON.stringify(curTags)) {
          updStmt.run(JSON.stringify(nextTags), id);
          count++;
        }
      }
    } else {
      throw createValidationError(`不支持的备忘批量动作: ${action}`);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, action, count };
}

export function manageMemoTag(db, payload = {}) {
  const action = String(payload.action || '').trim();
  const fromTag = String(payload.from_tag || '').trim().replace(/^#+/, '').trim();
  const toTag = String(payload.to_tag || '').trim().replace(/^#+/, '').trim();
  if (!fromTag) throw createValidationError('请提供原标签名 from_tag');
  if (!['rename', 'merge', 'delete'].includes(action)) {
    throw createValidationError(`不支持的标签管理操作: ${action}`);
  }
  if ((action === 'rename' || action === 'merge') && !toTag) {
    throw createValidationError('请提供目标标签名 to_tag');
  }

  let affected = 0;
  let nextPresets = [];
  db.exec('BEGIN');
  try {
    const rows = db.prepare('SELECT id, tags, category_code FROM memos WHERE deleted_at IS NULL').all();
    const updStmt = db.prepare('UPDATE memos SET tags = ? WHERE id = ?');
    const fromLower = fromTag.toLowerCase();

    for (const row of rows) {
      const excludeCodes = row.category_code ? [row.category_code] : [];
      const curTags = parseTagList(row.tags, { excludeCodes, maxCount: 24 });
      if (!curTags.some((t) => t.toLowerCase() === fromLower)) continue;
      let nextTags;
      if (action === 'delete') {
        nextTags = curTags.filter((t) => t.toLowerCase() !== fromLower);
      } else {
        const replaced = curTags.map((t) => (t.toLowerCase() === fromLower ? toTag : t));
        nextTags = parseTagList(replaced, { excludeCodes, maxCount: 24 });
      }
      updStmt.run(JSON.stringify(nextTags), row.id);
      affected++;
    }

    const settings = getAllSettings(db);
    const curPresets = parseTagList(settings.memo_preset_tags, { maxCount: 40 });
    if (action === 'delete') {
      nextPresets = curPresets.filter((t) => t.toLowerCase() !== fromLower);
    } else {
      const replaced = curPresets.map((t) => (t.toLowerCase() === fromLower ? toTag : t));
      nextPresets = parseTagList(replaced, { maxCount: 40 });
    }
    db.prepare(`
      INSERT OR REPLACE INTO settings (key, value, updated_at)
      VALUES ('memo_preset_tags', ?, datetime('now', 'localtime'))
    `).run(JSON.stringify(nextPresets));

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { ok: true, action, affected_memos: affected, preset_tags: nextPresets };
}

export function convertMemoToTask(db, id, payload = {}) {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) {
    throw createValidationError('无效的备忘 id');
  }
  const memo = db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(numId);
  if (!memo) {
    const err = new Error('Memo not found');
    err.status = 404;
    throw err;
  }

  const targetDate = payload.date ? validateDateStr(payload.date, 'date') : (memo.date || getLocalToday());
  const firstLine = (String(memo.content || '').split(/\r?\n/).find(l => l.trim()) || memo.content || '').trim();
  const title = String(payload.title || '').trim() || memo.title || firstLine.slice(0, 80);
  const notes = payload.notes !== undefined
    ? String(payload.notes)
    : (memo.title || String(memo.content).includes('\n') || String(memo.content).length > 80 ? memo.content : '');

  let sm = payload.start_min !== undefined && payload.start_min !== null && payload.start_min !== ''
    ? Number(payload.start_min)
    : null;
  let em = payload.end_min !== undefined && payload.end_min !== null && payload.end_min !== ''
    ? Number(payload.end_min)
    : null;
  if (sm === null && payload.start_time) sm = parseTimeToMinutes(payload.start_time);
  if (em === null && payload.end_time) em = parseTimeToMinutes(payload.end_time);
  if (sm !== null && em === null) em = sm + (Number(payload.duration_min) || 30);
  const bounds = validateTimeBounds(sm, em);

  const categoryCode = payload.category_code !== undefined
    ? validateCategoryCode(db, payload.category_code)
    : memo.category_code;
  const memoTags = parseTagList(
    payload.extra_tags !== undefined ? payload.extra_tags : memo.tags,
    { excludeCodes: categoryCode ? [categoryCode] : [], maxCount: 24 }
  );
  const subCategory = payload.sub_category !== undefined
    ? (payload.sub_category ? String(payload.sub_category).trim() : null)
    : (categoryCode === 'EW' ? inferEwSubCategory(title, memoTags) : null);
  const confirmState = payload.confirm_state === 'draft' ? 'draft' : 'confirmed';
  const source = String(payload.source || 'web').trim() || 'web';

  db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, ?)`).run(targetDate, source);
  const maxOrd = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM tasks WHERE date = ?').get(targetDate).m;

  const result = db.prepare(`
    INSERT INTO tasks (
      date, title, start_min, end_min, duration_min, status, confirm_state,
      category_code, sub_category, extra_tags, wikilinks, notes, subtasks, sort_order, source
    ) VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, '[]', ?, '[]', ?, ?)
  `).run(
    targetDate, title, bounds.start_min, bounds.end_min, bounds.duration_min, confirmState,
    categoryCode || null, subCategory || null, JSON.stringify(memoTags), notes, maxOrd + 1, source
  );
  const createdId = Number(result.lastInsertRowid);
  let conflicts = findConflictsForInterval(db, targetDate, bounds.start_min, bounds.end_min, { excludeTaskId: createdId });

  if (payload.auto_schedule === true && bounds.start_min === null) {
    const autoRes = autoScheduleTask(db, createdId, {
      date: targetDate,
      duration_min: Number(payload.duration_min) || 30,
    });
    if (autoRes && Array.isArray(autoRes.conflicts)) {
      conflicts = autoRes.conflicts;
    }
  }

  let cleanupMode = String(payload.cleanup_mode || '').trim();
  if (!cleanupMode) {
    if (payload.keep_memo === true) cleanupMode = 'keep';
    else if (payload.archive_memo === true) cleanupMode = 'archive';
    else cleanupMode = 'soft_delete';
  }
  if (cleanupMode === 'soft_delete') {
    db.prepare(`UPDATE memos SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ?`).run(numId);
  } else if (cleanupMode === 'archive') {
    db.prepare(`UPDATE memos SET archived = 1, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(numId);
  }
  const updatedMemo = hydrateMemoRow(db.prepare('SELECT * FROM memos WHERE id = ?').get(numId));
  const taskRow = db.prepare('SELECT * FROM tasks WHERE id = ?').get(createdId);

  return { ok: true, task: hydrateTaskRow(taskRow), memo: updatedMemo, cleanup_mode: cleanupMode, conflicts };
}
