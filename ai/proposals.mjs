// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { formatMinutes, getLocalToday, parseTimeToMinutes } from '../core/schema.mjs';
import { parseQuickTaskText, inferEwSubCategory } from '../core/parser.mjs';
import {
  createValidationError,
  findConflictsForInterval,
  hydrateTaskRow,
  safeJsonParse,
  validateCategoryCode,
  validateDateStr,
  validateTimeBounds,
} from '../core/planning.mjs';
import { hydrateMemoRow } from '../core/memos.mjs';
import { hydrateCountdownRow } from '../core/countdowns.mjs';

const BLOCKED_AI_ACTIONS = new Set(['confirm_draft', 'discard_draft']);

function resolveEntityType(actionType) {
  if (actionType.startsWith('memo_')) return 'memo';
  if (actionType.startsWith('routine_')) return 'routine';
  if (actionType.startsWith('plan_')) return 'plan';
  if (actionType.startsWith('countdown_')) return 'countdown';
  if (!['core_schedule', 'propose_draft', 'generate_draft', 'generate_week_draft', 'rollover'].includes(actionType) && !actionType.startsWith('task_')) {
    return actionType;
  }
  return 'task';
}

function hydrateProposalRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    session_id: row.session_id || '',
    message_id: row.message_id || null,
    source: row.source || 'ai_chat',
    action_type: row.action_type,
    target_entity: row.target_entity || 'task',
    target_id: row.target_id || null,
    payload: safeJsonParse(row.payload_json, {}),
    before_snapshot: row.before_snapshot_json ? safeJsonParse(row.before_snapshot_json, null) : null,
    diff_summary: row.diff_summary || '',
    status: row.status || 'pending',
    result: row.result_json ? safeJsonParse(row.result_json, null) : null,
    error_text: row.error_text || null,
    created_at: row.created_at,
    decided_at: row.decided_at || null,
  };
}

function fmtRange(startTime, endTime, isGlobal = false) {
  if (!startTime && !endTime) return isGlobal ? 'Unscheduled To-Do' : '未定时待办';
  if (startTime && endTime) return `${startTime}-${endTime}`;
  return startTime || endTime || '';
}

function getTaskSnapshot(db, id) {
  if (!id || !Number.isFinite(Number(id))) return null;
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id));
  if (!row) return null;
  const h = hydrateTaskRow(row);
  return {
    id: h.id,
    date: h.date,
    title: h.title,
    start_time: h.start_time,
    end_time: h.end_time,
    start_min: h.start_min,
    end_min: h.end_min,
    category_code: h.category_code,
    sub_category: h.sub_category,
    status: h.status,
    deleted_at: h.deleted_at,
  };
}

function getMemoSnapshot(db, id) {
  if (!id || !Number.isFinite(Number(id))) return null;
  const row = db.prepare('SELECT * FROM memos WHERE id = ?').get(Number(id));
  if (!row) return null;
  const h = hydrateMemoRow(row);
  return {
    id: h.id,
    title: h.title,
    content: h.content,
    date: h.date,
    category_code: h.category_code,
    tags: h.tags,
    pinned: h.pinned,
    archived: h.archived,
    next_remind_at: h.next_remind_at,
  };
}

function getRoutineSnapshot(db, id) {
  if (!id || !Number.isFinite(Number(id))) return null;
  const row = db.prepare('SELECT * FROM routines WHERE id = ?').get(Number(id));
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    freq_type: row.freq_type,
    preferred_start_time: formatMinutes(row.preferred_start_min),
    duration_min: row.duration_min,
    category_code: row.category_code,
    active: Boolean(row.active),
  };
}

function getPlanSnapshot(db, id) {
  if (!id || !Number.isFinite(Number(id))) return null;
  const row = db.prepare('SELECT * FROM plans WHERE id = ?').get(Number(id));
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    horizon: row.horizon,
    priority: row.priority,
    target_date: row.target_date,
    chunk_min: row.chunk_min,
    progress: row.progress,
    status: row.status,
  };
}

function getCountdownSnapshot(db, id) {
  if (!id || !Number.isFinite(Number(id))) return null;
  const row = db.prepare('SELECT * FROM countdowns WHERE id = ?').get(Number(id));
  if (!row) return null;
  const h = hydrateCountdownRow(db, row);
  return {
    id: h.id,
    kind: h.kind,
    title: h.title,
    group_tag: h.group_tag,
    target_date: h.target_date,
    next_due_date: h.next_due_date,
    cycle_mode: h.cycle_mode,
    interval_days: h.interval_days,
    monthly_day: h.monthly_day,
    status: h.status,
    last_done_at: h.last_done_at,
  };
}

function buildSnapshotAndSummary(db, actionType, payload, edition = 'cn') {
  const isGlobal = edition === 'global';
  const id = payload.id ? Number(payload.id) : null;
  const ids = Array.isArray(payload.ids) ? payload.ids.map(Number).filter(Number.isFinite) : (id ? [id] : []);
  let targetId = id || (ids.length === 1 ? ids[0] : null);
  let before = null;
  let summary = '';

  if (actionType === 'core_schedule' || actionType === 'propose_draft') {
    const t = Array.isArray(payload.tasks) && payload.tasks[0] ? payload.tasks[0] : payload;
    const date = t.date || payload.date || getLocalToday();
    const sm = t.start_min !== undefined && t.start_min !== null && t.start_min !== '' ? Number(t.start_min) : parseTimeToMinutes(t.start_time);
    const em = t.end_min !== undefined && t.end_min !== null && t.end_min !== '' ? Number(t.end_min) : (t.end_time ? parseTimeToMinutes(t.end_time) : (sm !== null ? sm + (Number(t.duration_min) || 30) : null));
    const range = fmtRange(formatMinutes(sm), formatMinutes(em), isGlobal);
    const cat = t.category_code ? ` (#${t.category_code}${t.sub_category ? `·${t.sub_category}` : ''})` : '';
    const srcTodo = t.source_todo_id || payload.source_todo_id;
    if (srcTodo) {
      before = getTaskSnapshot(db, Number(srcTodo));
      summary = isGlobal
        ? `Schedule to-do #${srcTodo}: ${date} ${range} ${t.title || ''}${cat} (replaces unscheduled to-do)`
        : `待办 #${srcTodo} 排入日程：${date} ${range} ${t.title || ''}${cat}（确认后原未定时待办将消除）`;
    } else {
      summary = isGlobal
        ? `Add ${sm === null ? 'to-do' : 'event'}: ${date} ${range} ${t.title || '(Untitled)'}${cat}`
        : `新增${sm === null ? '待办' : '日程'}：${date} ${range} ${t.title || '(未命名)'}${cat}`;
    }
    if (sm !== null && em !== null) {
      const conflicts = findConflictsForInterval(db, date, sm, em, { excludeTaskId: srcTodo ? Number(srcTodo) : null });
      if (conflicts.length) {
        payload.conflicts = conflicts;
        summary += isGlobal
          ? ` · ⚠ Overlaps with ${conflicts.map(c => `${c.title}(${c.range})`).join(', ')}`
          : ` · ⚠与 ${conflicts.map(c => `${c.title}(${c.range})`).join('、')} 重叠`;
      } else {
        delete payload.conflicts;
      }
    }
  } else if (actionType === 'task_update' || actionType === 'task_reschedule') {
    before = getTaskSnapshot(db, targetId);
    const nextDate = payload.date || before?.date || '';
    const sm = payload.start_min !== undefined ? payload.start_min : (payload.start_time !== undefined ? parseTimeToMinutes(payload.start_time) : before?.start_min);
    const em = payload.end_min !== undefined ? payload.end_min : (payload.end_time !== undefined ? parseTimeToMinutes(payload.end_time) : before?.end_min);
    const nextRange = fmtRange(formatMinutes(sm), formatMinutes(em), isGlobal);
    const nextTitle = payload.title ?? before?.title ?? '';
    if (actionType === 'task_reschedule' && before && before.start_min === null && sm !== null) {
      summary = isGlobal
        ? `Schedule to-do #${targetId}: ${nextTitle} → ${nextDate} ${nextRange} (in-place update)`
        : `待办转日程 #${targetId}：${nextTitle} → ${nextDate} ${nextRange}（原地转化，不留重复）`;
    } else {
      summary = isGlobal
        ? `Update task #${targetId}: ${nextTitle} (${nextDate} ${nextRange})`
        : `修改任务 #${targetId}：${nextTitle}（${nextDate} ${nextRange}）`;
    }
    if (nextDate && sm !== null && em !== null && Number.isFinite(Number(sm)) && Number.isFinite(Number(em))) {
      const conflicts = findConflictsForInterval(db, nextDate, Number(sm), Number(em), { excludeTaskId: targetId });
      if (conflicts.length) {
        payload.conflicts = conflicts;
        summary += isGlobal
          ? ` · ⚠ Overlaps with ${conflicts.map(c => `${c.title}(${c.range})`).join(', ')}`
          : ` · ⚠与 ${conflicts.map(c => `${c.title}(${c.range})`).join('、')} 重叠`;
      } else {
        delete payload.conflicts;
      }
    }
  } else if (actionType === 'task_complete') {
    before = ids.length ? ids.map(i => getTaskSnapshot(db, i)).filter(Boolean) : null;
    const statusLabel = isGlobal
      ? (payload.status === 'todo' ? 'To Do' : payload.status === 'cancelled' ? 'Cancelled' : 'Done')
      : (payload.status === 'todo' ? '待完成' : payload.status === 'cancelled' ? '已取消' : '已完成');
    summary = isGlobal
      ? `Mark task ${ids.map(i => `#${i}`).join(', ')} as "${statusLabel}"`
      : `标记任务 ${ids.map(i => `#${i}`).join(', ')} 为「${statusLabel}」`;
  } else if (actionType === 'task_delete') {
    before = ids.length ? ids.map(i => getTaskSnapshot(db, i)).filter(Boolean) : null;
    const titles = Array.isArray(before) ? before.map(b => b.title).slice(0, 3).join(isGlobal ? ', ' : '、') : '';
    summary = isGlobal
      ? `Delete task ${ids.map(i => `#${i}`).join(', ')}${titles ? ` (${titles})` : ''}`
      : `删除任务 ${ids.map(i => `#${i}`).join(', ')}${titles ? `（${titles}）` : ''}`;
  } else if (actionType === 'task_restore') {
    before = ids.length ? ids.map(i => getTaskSnapshot(db, i)).filter(Boolean) : null;
    summary = isGlobal
      ? `Restore task ${ids.map(i => `#${i}`).join(', ')}`
      : `恢复任务 ${ids.map(i => `#${i}`).join(', ')}`;
  } else if (actionType === 'rollover') {
    before = ids.length ? ids.map(i => getTaskSnapshot(db, i)).filter(Boolean) : null;
    const actLabel = isGlobal
      ? (payload.action === 'cancel' ? 'Cancel' : `Move to ${payload.targetDate || payload.date || getLocalToday()}`)
      : (payload.action === 'cancel' ? '标为不做' : `顺延至 ${payload.targetDate || payload.date || getLocalToday()}`);
    summary = isGlobal
      ? `Rollover tasks ${ids.map(i => `#${i}`).join(', ')}: ${actLabel}`
      : `批量处理未完成任务 ${ids.map(i => `#${i}`).join(', ')}：${actLabel}`;
  } else if (actionType === 'memo_create') {
    const tags = Array.isArray(payload.tags) && payload.tags.length ? ` [${payload.tags.join('/')}]` : '';
    summary = isGlobal
      ? `Add memo: ${payload.title || String(payload.content || '').slice(0, 30)}${tags}`
      : `新增备忘：${payload.title || String(payload.content || '').slice(0, 30)}${tags}`;
  } else if (actionType === 'memo_update') {
    before = getMemoSnapshot(db, targetId);
    const tagPart = Array.isArray(payload.tags) ? ` [${payload.tags.join('/')}]` : '';
    summary = isGlobal
      ? `Update memo #${targetId}: ${payload.title || before?.title || String(payload.content || before?.content || '').slice(0, 28)}${tagPart}`
      : `修改备忘 #${targetId}：${payload.title || before?.title || String(payload.content || before?.content || '').slice(0, 28)}${tagPart}`;
  } else if (actionType === 'memo_snooze') {
    before = getMemoSnapshot(db, targetId);
    const daysTxt = isGlobal
      ? (payload.until ? `until ${payload.until}` : `+${Math.max(1, Math.round(Number(payload.days) || 3))} days`)
      : (payload.until ? `至 ${payload.until}` : `延后 ${Math.max(1, Math.round(Number(payload.days) || 3))} 天`);
    summary = isGlobal
      ? `Snooze memo #${targetId} (${before?.title || String(before?.content || '').slice(0, 20)}): ${daysTxt}`
      : `延后备忘 #${targetId}（${before?.title || String(before?.content || '').slice(0, 20)}）提醒：${daysTxt}`;
  } else if (actionType === 'memo_delete') {
    before = ids.length ? ids.map(i => getMemoSnapshot(db, i)).filter(Boolean) : null;
    summary = isGlobal
      ? `Delete memo ${ids.map(i => `#${i}`).join(', ')}`
      : `删除备忘 ${ids.map(i => `#${i}`).join(', ')}`;
  } else if (actionType === 'memo_to_task') {
    before = getMemoSnapshot(db, targetId);
    const date = payload.date || before?.date || getLocalToday();
    const sm = payload.start_min !== undefined && payload.start_min !== null && payload.start_min !== '' ? Number(payload.start_min) : parseTimeToMinutes(payload.start_time);
    const em = payload.end_min !== undefined && payload.end_min !== null && payload.end_min !== '' ? Number(payload.end_min) : (payload.end_time ? parseTimeToMinutes(payload.end_time) : (sm !== null ? sm + (Number(payload.duration_min) || 30) : null));
    const modeLabel = isGlobal
      ? (payload.cleanup_mode === 'keep' || payload.keep_memo ? 'keep memo' : (payload.cleanup_mode === 'archive' || payload.archive_memo ? 'archive memo' : 'remove memo'))
      : (payload.cleanup_mode === 'keep' || payload.keep_memo ? '保留原备忘' : (payload.cleanup_mode === 'archive' || payload.archive_memo ? '归档原备忘' : '清理原备忘'));
    summary = isGlobal
      ? `Convert memo #${targetId} to ${sm === null ? 'to-do' : 'event'}: ${date} ${fmtRange(formatMinutes(sm), formatMinutes(em), true)} (${modeLabel})`
      : `备忘 #${targetId} 转为${sm === null ? '待办' : '日程'}：${date} ${fmtRange(formatMinutes(sm), formatMinutes(em))}（${modeLabel}）`;
  } else if (actionType === 'routine_upsert') {
    before = targetId ? getRoutineSnapshot(db, targetId) : null;
    summary = isGlobal
      ? `${targetId ? `Update routine #${targetId}` : 'Add routine'}: ${payload.title || before?.title || ''} (${payload.freq_type || before?.freq_type || 'daily'})`
      : `${targetId ? `修改 Routine #${targetId}` : '新增 Routine'}：${payload.title || before?.title || ''}（${payload.freq_type || before?.freq_type || 'daily'}）`;
  } else if (actionType === 'plan_upsert') {
    before = targetId ? getPlanSnapshot(db, targetId) : null;
    summary = isGlobal
      ? `${targetId ? `Update plan #${targetId}` : 'Add plan'}: ${payload.title || before?.title || ''}`
      : `${targetId ? `修改计划 #${targetId}` : '新增计划'}：${payload.title || before?.title || ''}`;
  } else if (actionType === 'countdown_upsert') {
    before = targetId ? getCountdownSnapshot(db, targetId) : null;
    const kindLbl = isGlobal
      ? ((payload.kind || before?.kind) === 'periodic' ? 'periodic countdown' : 'countdown')
      : ((payload.kind || before?.kind) === 'periodic' ? '周期倒计时' : '单次倒计时');
    summary = isGlobal
      ? `${targetId ? `Update ${kindLbl} #${targetId}` : `Add ${kindLbl}`}: ${payload.title || before?.title || ''}`
      : `${targetId ? `修改${kindLbl} #${targetId}` : `新增${kindLbl}`}：${payload.title || before?.title || ''}`;
  } else if (actionType === 'countdown_checkin') {
    before = getCountdownSnapshot(db, targetId);
    summary = isGlobal
      ? `Check in countdown #${targetId}: ${before?.title || ''} (${payload.done_date || getLocalToday()})`
      : `倒计时打卡重置 #${targetId}：${before?.title || ''}（${payload.done_date || getLocalToday()}）`;
  } else if (actionType === 'countdown_delete') {
    before = ids.length ? ids.map(i => getCountdownSnapshot(db, i)).filter(Boolean) : null;
    summary = isGlobal
      ? `Delete countdown ${ids.map(i => `#${i}`).join(', ')}`
      : `删除倒计时 ${ids.map(i => `#${i}`).join(', ')}`;
  } else if (actionType === 'generate_draft') {
    summary = isGlobal
      ? `Generate routine & plan draft for ${payload.date || getLocalToday()}`
      : `生成 ${payload.date || getLocalToday()} 的 Routine/计划排程草案`;
  } else if (actionType === 'generate_week_draft') {
    summary = isGlobal
      ? `Generate ${payload.days || 7}-day draft starting ${payload.start_date || payload.date || getLocalToday()}`
      : `批量生成 ${payload.start_date || payload.date || getLocalToday()} 起 ${payload.days || 7} 天规划草案`;
  } else {
    summary = isGlobal ? `${actionType} proposal` : `${actionType} 变更提案`;
  }

  return { targetId, before, summary };
}

function expandActions(act, edition = 'cn') {
  const isGlobal = edition === 'global';
  const target = String(act?.target || 'core_schedule').trim();
  if (target === 'core_schedule' || target === 'propose_draft') {
    const defaultDate = act.date || getLocalToday();
    if (Array.isArray(act.tasks) && act.tasks.length > 0) {
      return act.tasks.map(t => {
        const d = t.date || defaultDate;
        const sm = t.start_min !== undefined && t.start_min !== null && t.start_min !== ''
          ? Number(t.start_min)
          : parseTimeToMinutes(t.start_time);
        const em = t.end_min !== undefined && t.end_min !== null && t.end_min !== ''
          ? Number(t.end_min)
          : (t.end_time ? parseTimeToMinutes(t.end_time) : (sm !== null ? sm + (Number(t.duration_min) || 30) : null));
        return {
          actionType: target,
          payload: {
            date: d,
            title: String(t.title || '').trim() || (isGlobal ? '(Untitled)' : '(未命名日程)'),
            start_min: sm,
            end_min: em,
            start_time: formatMinutes(sm),
            end_time: formatMinutes(em),
            category_code: t.category_code || null,
            sub_category: t.sub_category || (t.category_code === 'EW' ? inferEwSubCategory(t.title || '', t.extra_tags || []) : null),
            notes: t.notes || '',
            source_todo_id: t.source_todo_id || act.source_todo_id || null,
            external_id: t.external_id || null,
          },
        };
      });
    }
    if (act.text) {
      const lines = String(act.text).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      return lines.map(line => {
        const p = parseQuickTaskText(line.replace(/^[-*+]\s*(\[.?\]\s*)?/, ''), { edition });
        return {
          actionType: target,
          payload: {
            date: defaultDate,
            title: p.title,
            start_min: p.start_min,
            end_min: p.end_min,
            start_time: formatMinutes(p.start_min),
            end_time: formatMinutes(p.end_min),
            category_code: p.category_code || null,
            sub_category: p.sub_category || (p.category_code === 'EW' ? inferEwSubCategory(p.title, p.extra_tags || []) : null),
            extra_tags: p.extra_tags || [],
            notes: '',
            source_todo_id: act.source_todo_id || null,
          },
        };
      });
    }
  }
  return [{ actionType: target, payload: { ...act } }];
}

/**
 * Stage AI actions into ai_change_proposals WITHOUT touching any business table.
 * Hard gate: confirm_draft / discard_draft from AI are blocked outright.
 */
export function stageAiActions(db, actions, { sessionId = '', messageId = null, source = 'ai_chat', edition = 'cn' } = {}) {
  const isGlobal = edition === 'global';
  const list = Array.isArray(actions) ? actions : [];
  const proposals = [];
  const blocked = [];

  const ins = db.prepare(`
    INSERT INTO ai_change_proposals (
      session_id, message_id, source, action_type, target_entity, target_id,
      payload_json, before_snapshot_json, diff_summary, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `);

  for (const act of list) {
    const rawTarget = String(act?.target || 'core_schedule').trim();
    if (BLOCKED_AI_ACTIONS.has(rawTarget)) {
      blocked.push({
        target: rawTarget,
        reason: isGlobal
          ? 'Security gate: AI cannot auto-confirm or discard drafts. Tap the approval button in the UI.'
          : '安全限制：AI 无权自行确认或丢弃草案，必须由用户在界面点击按钮审批落库。',
      });
      continue;
    }
    const expanded = expandActions(act, edition);
    for (const item of expanded) {
      const payload = { ...item.payload };
      const { targetId, before, summary } = buildSnapshotAndSummary(db, item.actionType, payload, edition);
      const entity = resolveEntityType(item.actionType);
      const info = ins.run(
        String(sessionId || ''),
        messageId ? Number(messageId) : null,
        String(source || 'ai_chat'),
        item.actionType,
        entity,
        targetId || null,
        JSON.stringify(payload),
        before !== null ? JSON.stringify(before) : null,
        summary
      );
      const row = db.prepare('SELECT * FROM ai_change_proposals WHERE id = ?').get(Number(info.lastInsertRowid));
      proposals.push(hydrateProposalRow(row));
    }
  }

  return {
    ok: true,
    staged: true,
    count: proposals.length,
    proposals,
    blocked,
  };
}

export function listAiProposals(db, opts = {}) {
  const where = [];
  const params = [];
  if (opts.status && opts.status !== 'all') {
    where.push('status = ?');
    params.push(String(opts.status));
  }
  if (opts.sessionId) {
    where.push('session_id = ?');
    params.push(String(opts.sessionId));
  }
  if (Array.isArray(opts.ids) && opts.ids.length > 0) {
    const validIds = opts.ids.map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (validIds.length > 0) {
      where.push(`id IN (${validIds.map(() => '?').join(',')})`);
      params.push(...validIds);
    } else {
      return [];
    }
  }
  const limit = Math.max(1, Math.min(200, Number(opts.limit) || 100));
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return db.prepare(`
    SELECT * FROM ai_change_proposals ${whereSql}
    ORDER BY id DESC LIMIT ?
  `).all(...params, limit).map(hydrateProposalRow);
}

export function getAiProposalById(db, id) {
  const row = db.prepare('SELECT * FROM ai_change_proposals WHERE id = ?').get(Number(id));
  return hydrateProposalRow(row);
}

export function linkProposalsToMessage(db, proposalIds, messageId) {
  if (!messageId || !Array.isArray(proposalIds) || !proposalIds.length) return;
  const upd = db.prepare('UPDATE ai_change_proposals SET message_id = ? WHERE id = ?');
  for (const pid of proposalIds) {
    if (Number.isInteger(Number(pid)) && Number(pid) > 0) {
      upd.run(Number(messageId), Number(pid));
    }
  }
}

export function updateAiProposal(db, id, payloadPatch = {}) {
  const numId = Number(id);
  const existing = db.prepare('SELECT * FROM ai_change_proposals WHERE id = ?').get(numId);
  if (!existing) {
    const err = new Error('Proposal not found');
    err.status = 404;
    throw err;
  }
  if (existing.status !== 'pending') {
    throw createValidationError('仅待审批（pending）的变更提案允许编辑');
  }
  const prevPayload = safeJsonParse(existing.payload_json, {});
  const nextPayload = { ...prevPayload, ...payloadPatch };

  if (payloadPatch.date) validateDateStr(payloadPatch.date, 'date');
  if (payloadPatch.category_code !== undefined && payloadPatch.category_code !== null && payloadPatch.category_code !== '') {
    nextPayload.category_code = validateCategoryCode(db, payloadPatch.category_code);
  }
  if (payloadPatch.start_min !== undefined || payloadPatch.end_min !== undefined) {
    const bounds = validateTimeBounds(
      payloadPatch.start_min !== undefined ? payloadPatch.start_min : nextPayload.start_min,
      payloadPatch.end_min !== undefined ? payloadPatch.end_min : nextPayload.end_min
    );
    nextPayload.start_min = bounds.start_min;
    nextPayload.end_min = bounds.end_min;
    nextPayload.start_time = formatMinutes(bounds.start_min);
    nextPayload.end_time = formatMinutes(bounds.end_min);
  } else if (payloadPatch.start_time !== undefined || payloadPatch.end_time !== undefined) {
    const sm = payloadPatch.start_time !== undefined ? parseTimeToMinutes(payloadPatch.start_time) : nextPayload.start_min;
    const em = payloadPatch.end_time !== undefined ? parseTimeToMinutes(payloadPatch.end_time) : nextPayload.end_min;
    const bounds = validateTimeBounds(sm, em);
    nextPayload.start_min = bounds.start_min;
    nextPayload.end_min = bounds.end_min;
    nextPayload.start_time = formatMinutes(bounds.start_min);
    nextPayload.end_time = formatMinutes(bounds.end_min);
  }

  const { targetId, before, summary } = buildSnapshotAndSummary(db, existing.action_type, nextPayload);
  db.prepare(`
    UPDATE ai_change_proposals
    SET target_id = ?, payload_json = ?, before_snapshot_json = ?, diff_summary = ?
    WHERE id = ?
  `).run(
    targetId || existing.target_id,
    JSON.stringify(nextPayload),
    before !== null ? JSON.stringify(before) : existing.before_snapshot_json,
    summary,
    numId
  );
  return getAiProposalById(db, numId);
}

/**
 * Commit a single pending proposal into business tables.
 * Must only be invoked by explicit user-triggered UI approval endpoints.
 */
export function approveAiProposal(db, id, executeDispatchFn, { payloadPatch = null } = {}) {
  const numId = Number(id);
  let proposal = getAiProposalById(db, numId);
  if (!proposal) {
    const err = new Error('Proposal not found');
    err.status = 404;
    throw err;
  }
  if (proposal.status !== 'pending') {
    throw createValidationError(`提案 #${numId} 当前状态为 ${proposal.status}，无法重复审批`);
  }
  if (payloadPatch && typeof payloadPatch === 'object' && Object.keys(payloadPatch).length > 0) {
    proposal = updateAiProposal(db, numId, payloadPatch);
  }

  const payload = { ...proposal.payload };
  let actionToRun;
  if (proposal.action_type === 'core_schedule' || proposal.action_type === 'propose_draft') {
    actionToRun = {
      target: 'core_schedule',
      confirm_state: 'confirmed',
      source: 'ai_approved',
      source_todo_id: payload.source_todo_id || null,
      tasks: [payload],
    };
  } else if (proposal.action_type === 'memo_to_task') {
    actionToRun = {
      ...payload,
      target: 'memo_to_task',
      confirm_state: 'confirmed',
      cleanup_mode: payload.cleanup_mode || (payload.keep_memo ? 'keep' : (payload.archive_memo ? 'archive' : 'soft_delete')),
    };
  } else {
    actionToRun = { ...payload, target: proposal.action_type };
  }

  const out = executeDispatchFn([actionToRun]);
  const firstRes = (out?.results || [])[0] || { ok: false, error: '执行无返回' };
  if (firstRes.ok === false) {
    db.prepare(`UPDATE ai_change_proposals SET error_text = ? WHERE id = ?`).run(String(firstRes.error || '执行失败'), numId);
    const err = new Error(firstRes.error || '提案落库失败');
    err.status = firstRes.status || 400;
    throw err;
  }

  db.prepare(`
    UPDATE ai_change_proposals
    SET status = 'approved', result_json = ?, error_text = NULL, decided_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(JSON.stringify(firstRes), numId);

  return { ok: true, proposal: getAiProposalById(db, numId), result: firstRes };
}

export function rejectAiProposal(db, id) {
  const numId = Number(id);
  const existing = db.prepare('SELECT id, status FROM ai_change_proposals WHERE id = ?').get(numId);
  if (!existing) {
    const err = new Error('Proposal not found');
    err.status = 404;
    throw err;
  }
  if (existing.status !== 'pending') {
    return { ok: true, proposal: getAiProposalById(db, numId) };
  }
  db.prepare(`
    UPDATE ai_change_proposals
    SET status = 'rejected', decided_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(numId);
  return { ok: true, proposal: getAiProposalById(db, numId) };
}

export function batchDecideProposals(db, { ids = [], decision = 'approve' } = {}, executeDispatchFn) {
  const validIds = (Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (!validIds.length) throw createValidationError('请提供有效的 ids[]');
  const results = [];
  for (const id of validIds) {
    try {
      if (decision === 'reject') {
        results.push(rejectAiProposal(db, id));
      } else {
        results.push(approveAiProposal(db, id, executeDispatchFn));
      }
    } catch (err) {
      results.push({ ok: false, id, error: err.message || '处理失败' });
    }
  }
  return { ok: true, decision, count: results.filter(r => r.ok).length, results };
}
