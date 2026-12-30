import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Database, Loader2, Plus, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { L } from '../lib/edition';
import { apiFetch, streamAiChat } from '../lib/api';
import { minToTime, timeToMin } from '../lib/date';
import ProposalCard from './ProposalCard';
import type {
  AiHistoryMessage,
  AiPendingQuery,
  AiProposal,
  AiProvider,
  AiQueryTrace,
  AiSession,
  CliStatus,
  Task,
} from '../lib/types';

const DEFAULT_HTTP_MODEL = 'deepseek-chat';
const WELCOME_MESSAGE: ChatItem = {
  id: 'welcome',
  role: 'bot',
  text: L(
    '你好！所有 AI 内容改动均受后端硬审批闸门限制：我只会生成「待审变更提案 / Diff 预览」，必须由你点击「确认落库」后才会真正写入数据库。',
    'Hi! Every AI edit passes through a strict approval gate: I only create diff preview proposals, and nothing is written until you tap Approve.'
  ),
};

interface DraftCardState {
  task: Task;
  start: string;
  end: string;
  status: 'pending' | 'confirmed' | 'skipped';
}

interface ChatItem {
  id: string;
  role: 'user' | 'bot';
  text: string;
  isError?: boolean;
  meta?: string;
  drafts?: DraftCardState[];
  proposals?: AiProposal[];
  queryTraces?: AiQueryTrace[];
  pendingQueries?: AiPendingQuery[];
  pendingQueriesStatus?: 'pending' | 'approved' | 'rejected';
  originalUserMessage?: string;
}

interface AiChatPanelProps {
  selectedDate: string;
  cliStatus: CliStatus | null;
  onRefreshCliStatus: () => void;
  onMutated: () => Promise<void>;
  onProposalsChanged: () => Promise<void>;
  onToast: (msg: string) => void;
  onOpenSettings: () => void;
}

export default function AiChatPanel({
  selectedDate,
  cliStatus,
  onRefreshCliStatus,
  onMutated,
  onProposalsChanged,
  onToast,
  onOpenSettings,
}: AiChatPanelProps) {
  const [provider] = useState<AiProvider>('http');
  const [model, setModel] = useState(cliStatus?.http?.model || DEFAULT_HTTP_MODEL);
  const [sessionId, setSessionId] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [liveThinking, setLiveThinking] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [messages, setMessages] = useState<ChatItem[]>([WELCOME_MESSAGE]);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = (el?: HTMLTextAreaElement | null) => {
    const target = el ?? textareaRef.current;
    if (!target) return;
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 288)}px`;
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ session: AiSession | null; messages: AiHistoryMessage[] }>('/api/ai/history');
        if (!active) return;
        if (res.session?.id) setSessionId(res.session.id);
        if (Array.isArray(res.messages) && res.messages.length > 0) {
          setMessages(
            res.messages.map((m) => ({
              id: m.id,
              role: m.role,
              text: m.text,
              isError: m.isError,
              meta: m.meta,
              drafts: m.drafts?.map((d) => ({
                task: d.task,
                start: d.task.start_min !== null ? minToTime(d.task.start_min) : '',
                end: d.task.end_min !== null ? minToTime(d.task.end_min) : '',
                status: d.status,
              })),
              proposals: m.proposals || [],
              queryTraces: m.queryTraces || [],
            }))
          );
        }
      } catch {
        // Keep welcome message on initial fetch failure
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setModel(cliStatus?.http?.model || DEFAULT_HTTP_MODEL);
  }, [cliStatus?.http?.model]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveStatus, liveThinking]);

  const startNewSession = async () => {
    if (busy) return;
    try {
      const res = await apiFetch<{ session: AiSession }>('/api/ai/sessions', {
        method: 'POST',
        body: JSON.stringify({ provider, model }),
      });
      setSessionId(res.session.id);
      setMessages([WELCOME_MESSAGE]);
      onToast(L('已开启新对话', 'Started new chat'));
    } catch (err) {
      onToast(`${L('新建对话失败：', 'Failed to start chat: ')}${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const sendMessage = async (
    textOverride?: string,
    opts?: { approvedQueries?: AiPendingQuery[]; skipUserSave?: boolean; sourceCardId?: string }
  ) => {
    const msg = (textOverride ?? input).trim();
    if (!msg || busy) return;
    if (!opts?.skipUserSave) {
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = '';
      }
    }
    setBusy(true);
    setLiveStatus(
      opts?.approvedQueries?.length
        ? L(`已批准读取 ${opts.approvedQueries.length} 项数据，正在检索并生成回答…`, `Approved ${opts.approvedQueries.length} queries, searching...`)
        : provider === 'http'
          ? L('正在请求轻量 HTTP 模型…', 'Calling HTTP model...')
          : L('正在请求本机 CLI…', 'Calling local CLI...')
    );
    setLiveThinking('');
    setElapsedSec(0);

    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    if (!opts?.skipUserSave) {
      setMessages((prev) => [
        ...(prev.length === 1 && prev[0].id === 'welcome' ? [] : prev),
        { id: `u-${Date.now()}`, role: 'user', text: msg },
      ]);
    } else if (opts.sourceCardId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === opts.sourceCardId ? { ...m, pendingQueriesStatus: 'approved' } : m))
      );
    }

    try {
      const res = await streamAiChat(
        {
          message: msg,
          date: selectedDate,
          days: 3,
          provider,
          model,
          session_id: sessionId || undefined,
          ...(opts?.approvedQueries ? { approved_queries: opts.approvedQueries } : {}),
          ...(opts?.skipUserSave ? { skip_user_save: true } : {}),
        },
        {
          onStatus: (detail) => setLiveStatus(detail),
          onThinking: (text) => setLiveThinking(text),
        }
      );

      if (res) {
        if (res.session_id) setSessionId(res.session_id);
        const queryTraces = Array.isArray(res.query_traces) ? res.query_traces : [];

        if (res.needs_read_approval && Array.isArray(res.pending_queries) && res.pending_queries.length > 0) {
          setMessages((prev) => [
            ...prev,
            {
              id: `ra-${Date.now()}`,
              role: 'bot',
              text: res.reply || L('为准确回答你的问题，需要读取以下历史数据，请确认是否允许：', 'To answer accurately, I need read-only access to the following records:'),
              queryTraces,
              pendingQueries: res.pending_queries,
              pendingQueriesStatus: 'pending',
              originalUserMessage: msg,
            },
          ]);
          return;
        }

        const stagedProposals = Array.isArray(res.proposals) ? res.proposals : [];
        const metaParts = [res.provider === 'http' ? 'HTTP API' : 'Local CLI'];
        if (res.model) metaParts.push(res.model);
        if (res.duration_seconds != null) metaParts.push(`${res.duration_seconds}s`);
        if (queryTraces.length > 0) metaParts.push(L(`查库${queryTraces.length}次`, `${queryTraces.length} queries`));
        if (stagedProposals.length > 0) metaParts.push(L(`${stagedProposals.length}项待审`, `${stagedProposals.length} pending`));

        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'bot',
            text: res.reply || L('已生成待审变更提案，请确认后落库。', 'Staged change proposals for your approval.'),
            meta: metaParts.join(' · '),
            proposals: stagedProposals,
            queryTraces,
          },
        ]);
        if (stagedProposals.length > 0) {
          await onProposalsChanged();
        }
        if ((res.blocked || []).length > 0) {
          onToast(L(`已拦截 ${res.blocked!.length} 项越权自动确认动作`, `Blocked ${res.blocked!.length} unauthorized auto-confirm action(s)`));
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'bot', text: errMsg, isError: true },
      ]);
    } finally {
      clearInterval(timer);
      setBusy(false);
      setLiveStatus('');
      setLiveThinking('');
    }
  };

  const rejectReadApproval = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, pendingQueriesStatus: 'rejected' } : m))
    );
    onToast(L('已拒绝本次历史数据读取', 'Read request declined'));
  };

  const updateDraftCard = (msgId: string, taskId: number, patch: Partial<DraftCardState>) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              drafts: m.drafts?.map((d) => (d.task.id === taskId ? { ...d, ...patch } : d)),
            }
      )
    );
  };

  const confirmDraft = async (msgId: string, card: DraftCardState) => {
    await apiFetch('/api/planning/confirm', {
      method: 'POST',
      body: JSON.stringify({
        updates: [{ id: card.task.id, start_min: timeToMin(card.start), end_min: timeToMin(card.end) }],
      }),
    });
    updateDraftCard(msgId, card.task.id, { status: 'confirmed' });
    onToast(`${L('已确认：', 'Confirmed: ')}${card.task.title}`);
    await onMutated();
  };

  const skipDraft = async (msgId: string, card: DraftCardState) => {
    await apiFetch('/api/planning/discard', {
      method: 'POST',
      body: JSON.stringify({ ids: [card.task.id] }),
    });
    updateDraftCard(msgId, card.task.id, { status: 'skipped' });
    await onMutated();
  };

  const updateProposalInMsg = (msgId: string, updated: AiProposal) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              proposals: m.proposals?.map((p) => (p.id === updated.id ? updated : p)),
            }
      )
    );
  };

  const approveProposal = async (msgId: string, p: AiProposal, payloadPatch?: Record<string, unknown>) => {
    const res = await apiFetch<{ proposal: AiProposal }>(`/api/ai/proposals/${p.id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payloadPatch ? { payload: payloadPatch } : {}),
    });
    updateProposalInMsg(msgId, res.proposal);
    onToast(L('已确认落库', 'Approved & applied'));
    await Promise.all([onMutated(), onProposalsChanged()]);
  };

  const rejectProposal = async (msgId: string, p: AiProposal) => {
    const res = await apiFetch<{ proposal: AiProposal }>(`/api/ai/proposals/${p.id}/reject`, {
      method: 'POST',
    });
    updateProposalInMsg(msgId, res.proposal);
    onToast(L('已拒绝变更提案', 'Proposal rejected'));
    await onProposalsChanged();
  };

  const batchMsgProposals = async (msgId: string, list: AiProposal[], decision: 'approve' | 'reject') => {
    const ids = list.filter((p) => p.status === 'pending').map((p) => p.id);
    if (!ids.length) return;
    await apiFetch('/api/ai/proposals/batch', {
      method: 'POST',
      body: JSON.stringify({ ids, decision }),
    });
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              proposals: m.proposals?.map((p) =>
                ids.includes(p.id) ? { ...p, status: decision === 'approve' ? 'approved' : 'rejected' } : p
              ),
            }
      )
    );
    onToast(decision === 'approve' ? L(`已批量确认 ${ids.length} 项`, `Approved ${ids.length} items`) : L(`已批量拒绝 ${ids.length} 项`, `Rejected ${ids.length} items`));
    await Promise.all([onMutated(), onProposalsChanged()]);
  };

  const compactModelLabel = (id: string, label: string) => {
    const map: Record<string, string> = {
      'deepseek-chat': 'DeepSeek V3',
      'deepseek-reasoner': 'DeepSeek R1',
      'gemini-4-hydrogen-medium': 'Hydrogen M',
      'gemini-4-hydrogen-low': 'Hydrogen L',
      'gemini-4-hydrogen-high': 'Hydrogen H',
      '': L('CLI 默认', 'CLI default'),
    };
    if (id in map) return map[id];
    return label.replace(/\s*[（(].*?[)）]\s*/g, '').trim() || id;
  };

  const isChannelReady = Boolean(cliStatus?.http?.configured);

  const httpModelOptions = (() => {
    const base = cliStatus?.http?.models && cliStatus.http.models.length > 0
      ? [...cliStatus.http.models]
      : [
          { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)' },
          { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)' },
        ];
    if (model && !base.some((m) => m.id === model)) {
      base.unshift({ id: model, label: model });
    }
    return base;
  })();

  return (
    <div id="aiChatPanel" className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Subtle Hard-Approval Guard Banner */}
      <div className="flex items-center gap-1.5 px-2.5 py-1 border-b border-[var(--border-subtle)] bg-[var(--bg)]/70 cc-t-meta shrink-0">
        <ShieldCheck className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
        <span className="truncate">{L('硬审批模式：所有 AI 改动须经你手动确认后才落库', 'Approval Gate: all AI edits require your manual confirmation')}</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2.5">
        {loadingHistory && (
          <div className="text-center text-[0.68rem] text-[var(--fg-muted)] py-1">{L('正在恢复历史对话…', 'Restoring chat history...')}</div>
        )}
        {messages.map((m) => {
          const pendingProps = (m.proposals || []).filter((p) => p.status === 'pending');
          return (
          <div key={m.id} className={`flex flex-col gap-1.5 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[94%] px-2.5 py-1.5 rounded-xl cc-t-body whitespace-pre-wrap break-words ${
                m.role === 'user'
                  ? 'bg-[var(--primary)] text-[var(--primary-fg)] rounded-br-sm'
                  : m.isError
                    ? 'bg-[var(--danger-soft)] border border-[var(--danger)]/50 text-[var(--danger)] rounded-bl-sm'
                    : 'bg-[var(--card)] border border-[var(--border)] rounded-bl-sm'
              }`}
            >
              {m.text}
              {m.meta && <div className="cc-t-meta opacity-75 mt-1">{m.meta}</div>}
              {m.queryTraces && m.queryTraces.length > 0 && (
                <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)]/80">
                  <button
                    type="button"
                    onClick={() => setExpandedTraces((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                    className="flex items-center gap-1 text-[0.66rem] text-[var(--fg-muted)] hover:text-[var(--primary)] cursor-pointer bg-transparent border-0 p-0"
                  >
                    <Database className="w-3 h-3 shrink-0" />
                    <span>{L(`查询溯源（${m.queryTraces.length} 次只读查库）`, `Query trace (${m.queryTraces.length} read-only)`)}</span>
                    {expandedTraces[m.id] ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  </button>
                  {expandedTraces[m.id] && (
                    <div className="mt-1 flex flex-col gap-1">
                      {m.queryTraces.map((tr, idx) => (
                        <div
                          key={`${m.id}-tr-${idx}`}
                          className="text-[0.64rem] text-[var(--fg-muted)] bg-[var(--bg)]/80 border border-[var(--border-subtle)] rounded px-1.5 py-0.5 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{tr.summary}</span>
                          <span className={`shrink-0 tabular-nums ${tr.ok ? '' : 'text-[var(--danger)]'}`}>
                            {tr.ok ? `${tr.hit_count}${L('条', '')}${tr.truncated ? L('·已截断', '·truncated') : ''}` : L('失败', 'failed')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {m.pendingQueries && m.pendingQueries.length > 0 && (
              <div className="w-full bg-[var(--card)] border border-[var(--primary)]/45 rounded-lg p-2 flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5 text-[0.7rem] font-semibold text-[var(--primary)]">
                  <Database className="w-3.5 h-3.5 shrink-0" />
                  <span>{L('数据读取确认（严格读审批）', 'Read Access Approval')}</span>
                </div>
                <div className="flex flex-col gap-1">
                  {m.pendingQueries.map((q, idx) => (
                    <div
                      key={`${m.id}-pq-${idx}`}
                      className="text-[0.66rem] text-[var(--fg)] bg-[var(--bg)] border border-[var(--border-subtle)] rounded px-2 py-1 flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{q.summary}</span>
                      <code className="text-[0.6rem] text-[var(--fg-muted)] shrink-0">{q.tool}</code>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  {m.pendingQueriesStatus === 'pending' ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => rejectReadApproval(m.id)}
                        className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.68rem]"
                      >
                        <X className="w-3 h-3" /> {L('拒绝读取', 'Decline')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void sendMessage(m.originalUserMessage || L('继续回答', 'Continue'), {
                            approvedQueries: m.pendingQueries,
                            skipUserSave: true,
                            sourceCardId: m.id,
                          })
                        }
                        className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.68rem]"
                      >
                        <Check className="w-3 h-3" /> {L('允许读取并继续', 'Allow & Continue')}
                      </button>
                    </>
                  ) : (
                    <span className={`text-[0.66rem] font-semibold ${m.pendingQueriesStatus === 'approved' ? 'text-[var(--success)]' : 'text-[var(--fg-muted)]'}`}>
                      {m.pendingQueriesStatus === 'approved' ? L('✓ 已允许读取并继续', '✓ Allowed & continued') : L('已拒绝读取', 'Declined')}
                    </span>
                  )}
                </div>
              </div>
            )}

            {m.proposals && m.proposals.length > 0 && (
              <div className="w-full flex flex-col gap-1.5">
                {pendingProps.length > 1 && (
                  <div className="flex items-center justify-between gap-1 px-1">
                    <span className="cc-t-meta text-[var(--amber)] font-semibold">
                      {L(`待审 ${pendingProps.length} 项变更`, `${pendingProps.length} pending`)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void batchMsgProposals(m.id, m.proposals!, 'reject')}
                        className="cc-btn cc-btn-danger !py-0.5 !px-1.5 !text-[0.62rem]"
                      >
                        {L('全部拒绝', 'Reject all')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void batchMsgProposals(m.id, m.proposals!, 'approve')}
                        className="cc-btn cc-btn-success !py-0.5 !px-1.5 !text-[0.62rem]"
                      >
                        {L('全部确认', 'Approve all')}
                      </button>
                    </div>
                  </div>
                )}
                {m.proposals.map((p) => (
                  <ProposalCard
                    key={p.id}
                    proposal={p}
                    onApprove={(item, patch) => approveProposal(m.id, item, patch)}
                    onReject={(item) => rejectProposal(m.id, item)}
                  />
                ))}
              </div>
            )}

            {m.drafts?.map((card) => (
              <div
                key={card.task.id}
                className="w-full bg-[var(--amber-soft)] border border-dashed border-[var(--amber)] rounded-lg p-2 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2 cc-t-item">
                  <span className="truncate">{card.task.title}</span>
                  <span className="cc-t-meta px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] shrink-0">
                    {card.task.category_code ? `#${card.task.category_code}` : L('待定', 'TBD')}
                    {card.task.sub_category ? ` · ${card.task.sub_category}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[0.68rem] text-[var(--fg-muted)]">{card.task.date.slice(5)}</span>
                  <input
                    type="time"
                    disabled={card.status !== 'pending'}
                    value={card.start}
                    onChange={(e) => updateDraftCard(m.id, card.task.id, { start: e.target.value })}
                    className="cc-input !py-0.5 !px-1 !text-[0.7rem] w-[4.8rem] tabular-nums"
                  />
                  <span className="text-[0.68rem] text-[var(--fg-muted)]">~</span>
                  <input
                    type="time"
                    disabled={card.status !== 'pending'}
                    value={card.end}
                    onChange={(e) => updateDraftCard(m.id, card.task.id, { end: e.target.value })}
                    className="cc-input !py-0.5 !px-1 !text-[0.7rem] w-[4.8rem] tabular-nums"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  {card.status === 'pending' ? (
                    <>
                      <button type="button" onClick={() => skipDraft(m.id, card)} className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.68rem]">
                        <X className="w-3 h-3" /> {L('跳过', 'Skip')}
                      </button>
                      <button type="button" onClick={() => confirmDraft(m.id, card)} className="cc-btn cc-btn-success !py-0.5 !px-2 !text-[0.68rem]">
                        <Check className="w-3 h-3" /> {L('确认排期', 'Confirm')}
                      </button>
                    </>
                  ) : (
                    <span className={`text-[0.68rem] font-semibold ${card.status === 'confirmed' ? 'text-[var(--success)]' : 'text-[var(--fg-muted)]'}`}>
                      {card.status === 'confirmed' ? L('✓ 已确认写入时间轴', '✓ Added to timeline') : L('已跳过', 'Skipped')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          );
        })}

        {/* Live SSE Progress Indicator */}
        {busy && (
          <div className="bg-[var(--card)] border border-[var(--primary)]/40 rounded-lg p-2 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-[0.72rem] text-[var(--primary)] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="flex-1 truncate">{liveStatus || L('思考中…', 'Thinking...')}</span>
              <span className="tabular-nums text-[0.66rem] text-[var(--fg-muted)]">{elapsedSec}s</span>
            </div>
            {liveThinking && (
              <div className="text-[0.68rem] text-[var(--fg-muted)] italic line-clamp-2 flex items-start gap-1">
                <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                <span>{liveThinking}</span>
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Chat Form */}
      <form
        id="aiChatForm"
        onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
        className="flex items-end gap-1.5 p-2 border-t border-[var(--border-subtle)] bg-[var(--sidebar)] shrink-0"
      >
        <textarea
          ref={textareaRef}
          rows={2}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            resizeTextarea(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              sendMessage();
            }
          }}
          placeholder={L('如：下午留2小时做项目方案，晚上去跑步...（Enter 发送，Shift+Enter 换行）', 'e.g. Block 2h this afternoon for writing, gym at 6pm... (Enter to send)')}
          className="cc-input flex-1 min-w-0 max-h-72 overflow-y-auto resize-none leading-snug py-1.5"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="cc-btn cc-btn-primary !px-2.5 self-end h-8 shrink-0"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        </button>
      </form>

      {/* Bottom Row 1: Quick Prompt Chips (4 compact chips in a single row for narrow pane) */}
      <div className="grid grid-cols-4 gap-1 px-1.5 py-1 border-t border-[var(--border-subtle)] bg-[var(--sidebar)] shrink-0">
        {[
          { label: L('排今天', 'Plan Today'), prompt: L('帮我看看今天空闲时段，结合 Routine 和高优短期计划草拟一份安排', 'Check my free slots today and draft a schedule using my routines and top plans') },
          { label: L('排待办', 'Schedule To-Dos'), prompt: L('把我今天未定时间的待办事项，结合空闲时段安排到合适的时间段', 'Assign suitable time blocks for my unscheduled to-dos today') },
          { label: L('理顺延', 'Rollover'), prompt: L('把近7天未完成的任务梳理一下，帮我决定哪些顺延到今天', 'Review unfinished tasks from the last 7 days and suggest which to move to today') },
          { label: L('排3天', 'Plan 3d'), prompt: L('帮我规划未来3天的重要推进块，避开已有日程', 'Plan focused blocks for the next 3 days around my existing schedule') },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={busy}
            title={chip.prompt}
            onClick={() => sendMessage(chip.prompt)}
            className="border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] text-[0.66rem] px-1 py-1 rounded-md cursor-pointer hover:border-[var(--primary)] disabled:opacity-50 truncate whitespace-nowrap text-center"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Bottom Row 2: Compact Dual-Channel Status & Model Selector */}
      <div className="flex items-center gap-1 px-1.5 py-1 border-t border-[var(--border-subtle)] bg-[var(--sidebar)] shrink-0">
        <button
          type="button"
          onClick={onRefreshCliStatus}
          title={L('刷新 AI 通道状态', 'Refresh AI status')}
          aria-label={L('刷新 AI 通道状态', 'Refresh AI status')}
          className={`w-2 h-2 rounded-full shrink-0 cursor-pointer ${
            isChannelReady ? 'bg-[var(--success)] shadow-[0_0_6px_var(--success)]' : 'bg-[var(--amber)]'
          }`}
        />
        <span className="text-[0.64rem] px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)] shrink-0">
          API
        </span>

        {cliStatus?.http?.configured ? (
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="cc-input !py-0.5 !px-1 !text-[0.66rem] flex-1 min-w-0"
            title={httpModelOptions.find((m) => m.id === model)?.label || L('选择 HTTP 模型', 'Select model')}
          >
            {httpModelOptions.map((m) => (
              <option key={m.id} value={m.id}>{compactModelLabel(m.id, m.label)}</option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            title={L('点此填入 API Key', 'Add API Key')}
            className="text-[0.66rem] text-[var(--amber)] font-medium truncate flex-1 text-left cursor-pointer hover:underline"
          >
            🔑 {L('填 API Key', 'API Key')}
          </button>
        )}

        <button
          type="button"
          onClick={startNewSession}
          disabled={busy}
          title={L('开启新对话', 'New chat')}
          aria-label={L('开启新对话', 'New chat')}
          className="cc-btn cc-btn-ghost !p-0 w-6 h-6 shrink-0 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
