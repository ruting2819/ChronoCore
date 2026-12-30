import { useState } from 'react';
import { AlertTriangle, Check, Edit3, X } from 'lucide-react';
import { L } from '../lib/edition';
import { combineTimeWithNextDay, minToClockAndNextDay, minToDisplayTime } from '../lib/date';
import type { AiProposal } from '../lib/types';

interface ProposalCardProps {
  proposal: AiProposal;
  onApprove: (proposal: AiProposal, payloadPatch?: Record<string, unknown>) => Promise<void>;
  onReject: (proposal: AiProposal) => Promise<void>;
}

const ACTION_BADGE_MAP: Record<string, { label: string; tone: string }> = {
  core_schedule: { label: L('新增日程/待办', 'Add Event/To-Do'), tone: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' },
  propose_draft: { label: L('排期提案', 'Schedule Draft'), tone: 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border-[var(--amber)]/50' },
  task_update: { label: L('修改任务', 'Update Task'), tone: 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border-[var(--amber)]/50' },
  task_reschedule: { label: L('待办排时', 'Schedule To-Do'), tone: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' },
  task_complete: { label: L('标记状态', 'Set Status'), tone: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/45' },
  task_delete: { label: L('删除任务', 'Delete Task'), tone: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/50' },
  task_restore: { label: L('恢复任务', 'Restore Task'), tone: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/45' },
  rollover: { label: L('顺延处理', 'Rollover'), tone: 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border-[var(--amber)]/50' },
  memo_create: { label: L('新增备忘', 'Add Memo'), tone: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' },
  memo_update: { label: L('修改备忘', 'Update Memo'), tone: 'bg-[var(--amber-soft)] text-[var(--amber-fg)] border-[var(--amber)]/50' },
  memo_delete: { label: L('删除备忘', 'Delete Memo'), tone: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/50' },
  memo_to_task: { label: L('备忘转任务', 'Memo to Task'), tone: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' },
  countdown_upsert: { label: L('倒计时变更', 'Countdown'), tone: 'bg-[var(--primary-soft)] text-[var(--primary)] border-[var(--primary)]/40' },
  countdown_checkin: { label: L('倒计时打卡', 'Check In'), tone: 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/45' },
  countdown_delete: { label: L('删除倒计时', 'Delete Countdown'), tone: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[var(--danger)]/50' },
};

const EDITABLE_TIME_ACTIONS = new Set(['core_schedule', 'propose_draft', 'task_reschedule', 'task_update', 'memo_to_task']);

export default function ProposalCard({ proposal, onApprove, onReject }: ProposalCardProps) {
  const isPending = proposal.status === 'pending';
  const isDelete = proposal.action_type.endsWith('_delete');
  const canEdit = isPending && EDITABLE_TIME_ACTIONS.has(proposal.action_type);

  const initStart = minToClockAndNextDay(proposal.payload.start_min);
  const initEnd = minToClockAndNextDay(proposal.payload.end_min);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(String(proposal.payload.title || ''));
  const [date, setDate] = useState(String(proposal.payload.date || ''));
  const [startTime, setStartTime] = useState(initStart.time);
  const [startNext, setStartNext] = useState(initStart.nextDay);
  const [endTime, setEndTime] = useState(initEnd.time);
  const [endNext, setEndNext] = useState(initEnd.nextDay);
  const [busy, setBusy] = useState(false);

  const badge = ACTION_BADGE_MAP[proposal.action_type] || {
    label: proposal.action_type,
    tone: 'bg-[var(--card)] text-[var(--fg-muted)] border-[var(--border)]',
  };

  const beforeObj = proposal.before_snapshot && !Array.isArray(proposal.before_snapshot)
    ? proposal.before_snapshot
    : null;
  const conflicts = Array.isArray(proposal.payload.conflicts) ? proposal.payload.conflicts : [];

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const patch = editing
        ? {
            ...(title.trim() ? { title: title.trim() } : {}),
            ...(date ? { date } : {}),
            start_min: startTime ? combineTimeWithNextDay(startTime, startNext) : null,
            end_min: endTime ? combineTimeWithNextDay(endTime, endNext) : null,
          }
        : undefined;
      await onApprove(proposal, patch);
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onReject(proposal);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`w-full rounded-lg border p-2 flex flex-col gap-1.5 ${
        isDelete
          ? 'bg-[var(--danger-soft)]/50 border-dashed border-[var(--danger)]/70'
          : isPending
            ? 'bg-[var(--amber-soft)]/65 border-dashed border-[var(--amber)]'
            : 'bg-[var(--bg)] border-[var(--border-subtle)] opacity-80'
      }`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <span className={`text-[0.6rem] px-1.5 py-0.5 rounded border font-semibold shrink-0 ${badge.tone}`}>
            {badge.label}
          </span>
          <span className="cc-t-meta">#{proposal.id}</span>
          {Boolean(proposal.payload.source_todo_id) && (
            <span className="text-[0.58rem] px-1 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--primary)]">
              {L('转化待办', 'Convert to-do')} #{String(proposal.payload.source_todo_id)}
            </span>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            title={L('微调内容', 'Edit proposal')}
            className="cc-btn cc-btn-ghost !p-0.5 shrink-0"
          >
            <Edit3 className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="cc-t-ui text-[var(--fg)] break-words font-medium">{proposal.diff_summary}</div>

      {/* Before Snapshot Diff Preview */}
      {beforeObj && (
        <div className="text-[0.66rem] px-2 py-1 rounded bg-[var(--card)]/80 border border-[var(--border-subtle)] text-[var(--fg-muted)] break-words">
          <span className="font-semibold">{L('原值：', 'Before: ')}</span>
          {String(beforeObj.title || beforeObj.content || '')}
          {beforeObj.date ? ` · ${String(beforeObj.date)}` : ''}
          {typeof beforeObj.start_min === 'number'
            ? ` ${minToDisplayTime(beforeObj.start_min)}-${minToDisplayTime(beforeObj.end_min as number)}`
            : ''}
        </div>
      )}

      {/* Conflict Warning */}
      {conflicts.length > 0 && (
        <div className="flex items-center gap-1 text-[0.65rem] text-[var(--danger)]">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span className="truncate">
            {L('重叠：', 'Overlap: ')}{conflicts.map((c) => `${c.title}(${c.range})`).join(L('、', ', '))}
          </span>
        </div>
      )}

      {/* Inline Editable Fields */}
      {editing && isPending && (
        <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={L('标题', 'Title')}
            className="cc-input !py-0.5 !px-1.5 !text-[0.7rem]"
          />
          <div className="flex items-center gap-1 flex-wrap">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="cc-input !py-0.5 !px-1 !text-[0.68rem] w-[7.4rem]"
            />
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="cc-input !py-0.5 !px-1 !text-[0.68rem] w-[4.8rem] tabular-nums"
            />
            <button
              type="button"
              onClick={() => setStartNext((v) => !v)}
              className={`px-1 py-0.5 rounded border text-[0.6rem] cursor-pointer ${
                startNext ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-bold' : 'border-[var(--border)] text-[var(--fg-muted)]'
              }`}
              title={L('标记开始时间为次日凌晨(+1)', 'Mark start as next day (+1)')}
            >
              +1
            </button>
            <span className="text-[0.66rem] text-[var(--fg-muted)]">~</span>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="cc-input !py-0.5 !px-1 !text-[0.68rem] w-[4.8rem] tabular-nums"
            />
            <button
              type="button"
              onClick={() => setEndNext((v) => !v)}
              className={`px-1 py-0.5 rounded border text-[0.6rem] cursor-pointer ${
                endNext ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-bold' : 'border-[var(--border)] text-[var(--fg-muted)]'
              }`}
              title={L('标记结束时间为次日凌晨(+1)', 'Mark end as next day (+1)')}
            >
              +1
            </button>
          </div>
        </div>
      )}

      {/* Decision Footer */}
      <div className="flex items-center justify-end gap-1.5 pt-0.5">
        {isPending ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleReject}
              className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.66rem]"
            >
              <X className="w-3 h-3" /> {L('拒绝', 'Reject')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirm}
              className="cc-btn cc-btn-success !py-0.5 !px-2 !text-[0.66rem]"
            >
              <Check className="w-3 h-3" /> {L('确认落库', 'Approve')}
            </button>
          </>
        ) : (
          <span
            className={`text-[0.66rem] font-semibold ${
              proposal.status === 'approved' ? 'text-[var(--success)]' : 'text-[var(--fg-muted)]'
            }`}
          >
            {proposal.status === 'approved' ? L('✓ 已确认落库', '✓ Applied') : L('已拒绝（未改动数据）', 'Rejected (no changes made)')}
          </span>
        )}
      </div>
    </div>
  );
}
