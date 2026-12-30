// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import agentsMdRaw from '../../../ai/workspace/AGENTS.md?raw';
import agentsEnMdRaw from '../../../ai/workspace/AGENTS.en.md?raw';
import { EDITION, IS_GLOBAL, L } from './edition';
import {
  CATEGORY_PRESETS,
  DEFAULT_CATEGORIES,
  EW_SUBCATEGORY_PRESETS,
  GLOBAL_CATEGORY_PRESETS,
  GLOBAL_DEFAULT_CATEGORIES,
  deriveCategoryColors,
  formatMinutes,
  getAllSettings,
  getCategoryUsageMap,
  getLocalToday,
  initSchema,
  updateSettings,
} from '../../../core/schema.mjs';
import { inferEwSubCategory, parseQuickTaskText } from '../../../core/parser.mjs';
import {
  buildJsonExportPayload,
  buildMarkdownExport,
  importJsonExportBundle,
  parseStringArray,
  parseTagList,
  serializeTagList,
} from '../../../core/export_tags.mjs';
import { computeAnalyticsReport } from '../../../core/time_stats.mjs';
import {
  addDaysLocal,
  autoScheduleTask,
  computeFreeSlots,
  confirmDraftTasks,
  createValidationError,
  discardDraftTasks,
  findConflictsForInterval,
  generateDayDraft,
  generateRangeDraft,
  getDayWindow,
  getHydratedPlans,
  getHydratedRoutines,
  getPlanningSummary,
  getRolloverCandidates,
  hydrateTaskRow,
  rolloverTasks,
  safeJsonParse,
  scheduleSinglePlanAsDraft,
  upsertPlan,
  upsertRoutine,
  validateCategoryCode,
  validateDateStr,
  validateTimeBounds,
} from '../../../core/planning.mjs';
import {
  batchMemos,
  clearMemoTrash,
  convertMemoToTask,
  createMemo,
  deleteMemo,
  listMemos,
  listPendingReviewMemos,
  manageMemoTag,
  restoreMemo,
  reviewMemo,
  snoozeMemo,
  updateMemo,
} from '../../../core/memos.mjs';
import {
  checkinCountdown,
  createCountdown,
  createTaskFromCountdown,
  deleteCountdown,
  listCountdowns,
  listDueCountdowns,
  restoreCountdown,
  syncCountdownsFromPlan,
  syncCountdownsFromTask,
  updateCountdown,
} from '../../../core/countdowns.mjs';
import {
  approveAiProposal,
  batchDecideProposals,
  linkProposalsToMessage,
  listAiProposals,
  rejectAiProposal,
  stageAiActions,
  updateAiProposal,
} from '../../../ai/proposals.mjs';
import { buildAiContext, dispatchAiActions, ingestTasks } from '../../../ai/router.mjs';
import {
  MAX_QUERY_ROUNDS,
  executeReadQueries,
  formatQueryToolSpecForPrompt,
  normalizeQueryRequest,
} from '../../../ai/query_tools.mjs';
import type { AiChatResult, AiPendingQuery, AiProvider, AiQueryTrace, HttpProviderPreset } from './types';
import type { StreamEventHandlers } from './api';

export interface ChronoNativeBridge {
  sqlExec(sql: string): string;
  sqlAll(sql: string, paramsJson: string): string;
  sqlRun(sql: string, paramsJson: string): string;
  getSecureApiKey(): string;
  setSecureApiKey(apiKey: string): boolean;
  httpPostAsync(reqId: string, url: string, headersJson: string, body: string, timeoutMs: number): void;
  shareExportFile(filename: string, mimeType: string, content: string): boolean;
  createBackup(): string;
  listBackups(): string;
}

interface NativeHttpResponse {
  ok: boolean;
  status: number;
  body: string;
  error?: string;
}

declare global {
  interface Window {
    ChronoNative?: ChronoNativeBridge;
    __CHRONO_HTTP_CB__?: (reqId: string, payloadJson: string) => void;
    __CHRONO_BACK__?: () => boolean;
  }
}

export function isNativeOffline(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ChronoNative);
}

const CN_HTTP_PROVIDER_PRESETS: HttpProviderPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek（默认）',
    base_url: 'https://api.deepseek.com/v1',
    official: true,
    note: 'JSON 遵循稳；reasoner 自动省略 temperature / response_format',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3 · 极速/默认)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1 · 深度思考)' },
    ],
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    base_url: 'https://api.siliconflow.cn/v1',
    official: true,
    note: '聚合模型且有免费体验额度，适合新用户试水',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3 (SiliconFlow)' },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen2.5-72B-Instruct' },
    ],
  },
  {
    id: 'dashscope',
    name: '阿里云百炼（通义）',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    official: true,
    note: '国内稳定、速度快',
    models: [
      { id: 'qwen-plus', label: 'qwen-plus' },
      { id: 'qwen-turbo', label: 'qwen-turbo' },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱清言（GLM）',
    base_url: 'https://open.bigmodel.cn/api/paas/v4',
    official: true,
    note: 'flash 档极低价 / 免费',
    models: [
      { id: 'glm-4-flash', label: 'glm-4-flash' },
      { id: 'glm-4-plus', label: 'glm-4-plus' },
    ],
  },
  {
    id: 'moonshot',
    name: '月之暗面（Kimi）',
    base_url: 'https://api.moonshot.cn/v1',
    official: true,
    note: '国内直连稳',
    models: [{ id: 'moonshot-v1-8k', label: 'moonshot-v1-8k' }],
  },
  {
    id: 'volcengine',
    name: '火山方舟（豆包）',
    base_url: 'https://ark.cn-beijing.volces.com/api/v3',
    official: true,
    note: '请填写接入点 ID（ep-...）或模型 ID',
    models: [{ id: 'ep-请替换为接入点ID', label: '接入点 ID（ep-...）' }],
  },
  {
    id: 'openai',
    name: 'OpenAI / OpenRouter / 本地 Ollama',
    base_url: 'https://api.openai.com/v1',
    official: false,
    note: '兼容海外模型与局域网 Ollama（如 http://127.0.0.1:11434/v1）',
    models: [{ id: 'gpt-4o-mini', label: 'gpt-4o-mini' }],
  },
];

const GLOBAL_HTTP_PROVIDER_PRESETS: HttpProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI (Default)',
    base_url: 'https://api.openai.com/v1',
    official: true,
    note: 'Reliable structured JSON output; great for everyday scheduling',
    models: [
      { id: 'gpt-4o-mini', label: 'gpt-4o-mini (Fast / Default)' },
      { id: 'gpt-4o', label: 'gpt-4o (High Quality)' },
      { id: 'o3-mini', label: 'o3-mini (Reasoning)' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Multi-Model)',
    base_url: 'https://openrouter.ai/api/v1',
    official: true,
    note: 'Single API key for Claude, GPT, Gemini, and open models',
    models: [
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini (OpenAI-Compat)',
    base_url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    official: true,
    note: 'Fast responses with generous free tier on Google AI Studio',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq (Fast Inference)',
    base_url: 'https://api.groq.com/openai/v1',
    official: true,
    note: 'Ultra-low latency inference for Llama open-weight models',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek (Global API)',
    base_url: 'https://api.deepseek.com/v1',
    official: true,
    note: 'Low-cost API; reasoner omits temperature / response_format',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)' },
    ],
  },
  {
    id: 'ollama',
    name: 'Local Ollama / Custom Endpoint',
    base_url: 'http://127.0.0.1:11434/v1',
    official: false,
    note: 'LAN or local OpenAI-compatible server (e.g. Ollama, LM Studio)',
    models: [{ id: 'llama3.2', label: 'llama3.2' }],
  },
];

const HTTP_PROVIDER_PRESETS: HttpProviderPreset[] = IS_GLOBAL
  ? GLOBAL_HTTP_PROVIDER_PRESETS
  : CN_HTTP_PROVIDER_PRESETS;
const ACTIVE_CATEGORY_PRESETS = IS_GLOBAL ? GLOBAL_CATEGORY_PRESETS : CATEGORY_PRESETS;
const ACTIVE_DEFAULT_CATEGORIES = IS_GLOBAL ? GLOBAL_DEFAULT_CATEGORIES : DEFAULT_CATEGORIES;
const ACTIVE_AGENTS_MD = IS_GLOBAL ? agentsEnMdRaw : agentsMdRaw;

let _nativeDb: any = null;
const _pendingHttp = new Map<string, (res: NativeHttpResponse) => void>();

function ensureHttpCallbackInstalled() {
  if (typeof window === 'undefined') return;
  if (!window.__CHRONO_HTTP_CB__) {
    window.__CHRONO_HTTP_CB__ = (reqId: string, payloadJson: string) => {
      const cb = _pendingHttp.get(reqId);
      if (!cb) return;
      _pendingHttp.delete(reqId);
      try {
        cb(JSON.parse(payloadJson) as NativeHttpResponse);
      } catch {
        cb({ ok: false, status: 0, body: '', error: 'Invalid native HTTP response' });
      }
    };
  }
}

function getNativeBridge(): ChronoNativeBridge {
  const b = window.ChronoNative;
  if (!b) throw new Error('ChronoNative bridge is not available');
  return b;
}

function unwrapNativeJson<T>(rawJson: string): T {
  const parsed = JSON.parse(rawJson) as T & { __native_error__?: string };
  if (parsed && typeof parsed === 'object' && '__native_error__' in parsed && parsed.__native_error__) {
    throw new Error(String(parsed.__native_error__));
  }
  return parsed;
}

function getOfflineDb() {
  if (_nativeDb) return _nativeDb;
  const bridge = getNativeBridge();
  const db = {
    exec(sql: string) {
      unwrapNativeJson<{ ok: boolean }>(bridge.sqlExec(sql));
    },
    prepare(sql: string) {
      return {
        all(...params: any[]): any[] {
          return unwrapNativeJson<any[]>(bridge.sqlAll(sql, JSON.stringify(params)));
        },
        get(...params: any[]): any {
          const rows = unwrapNativeJson<any[]>(bridge.sqlAll(sql, JSON.stringify(params)));
          return rows.length > 0 ? rows[0] : undefined;
        },
        run(...params: any[]): { changes: number; lastInsertRowid: number } {
          return unwrapNativeJson<{ changes: number; lastInsertRowid: number }>(
            bridge.sqlRun(sql, JSON.stringify(params))
          );
        },
      };
    },
  };
  initSchema(db, { edition: EDITION, defaultPreset: 'workplace' });
  // Ensure API keys are never left in SQLite settings table on Android
  db.prepare("UPDATE settings SET value = '' WHERE key = 'llm_api_key' AND value != ''").run();
  _nativeDb = db;
  return db;
}

function maskNativeSettings(raw: Record<string, string>): Record<string, any> {
  const bridge = getNativeBridge();
  const hasKey = Boolean(bridge.getSecureApiKey());
  return {
    ...raw,
    ai_provider: 'http',
    llm_api_key: '',
    llm_api_key_set: hasKey,
  };
}

function getOfflineCliStatus(db: any) {
  const bridge = getNativeBridge();
  const settings = getAllSettings(db);
  const httpBaseUrl = String(settings.llm_base_url || (IS_GLOBAL ? 'https://api.openai.com/v1' : 'https://api.deepseek.com/v1')).trim();
  const httpModel = String(settings.llm_model || (IS_GLOBAL ? 'gpt-4o-mini' : 'deepseek-chat')).trim();
  const hasKey = Boolean(bridge.getSecureApiKey());
  const normUrl = httpBaseUrl.replace(/\/+$/, '');
  const matched = HTTP_PROVIDER_PRESETS.find((p) => p.base_url.replace(/\/+$/, '') === normUrl);
  const models = matched
    ? matched.models.map((m) => ({ ...m }))
    : IS_GLOBAL
      ? [
          { id: 'gpt-4o-mini', label: 'gpt-4o-mini (Fast / Default)' },
          { id: 'gpt-4o', label: 'gpt-4o (High Quality)' },
        ]
      : [
          { id: 'deepseek-chat', label: 'DeepSeek Chat (V3 · 极速/默认)' },
          { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1 · 深度思考)' },
        ];
  if (httpModel && !models.some((m) => m.id === httpModel)) {
    models.unshift({ id: httpModel, label: httpModel });
  }
  return {
    available: false,
    is_mock: false,
    binary: null,
    workspace: 'offline-device',
    has_agents_md: true,
    model: '',
    provider: 'http' as AiProvider,
    http: {
      configured: Boolean(httpBaseUrl && hasKey),
      is_mock: false,
      base_url: httpBaseUrl,
      model: httpModel,
      has_api_key: hasKey,
      models,
      presets: HTTP_PROVIDER_PRESETS,
    },
  };
}

function truncateText(str: unknown, maxLen = 120): string {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

function formatCategoryIndexForPrompt(categories: any[]): string {
  const list = Array.isArray(categories) && categories.length ? categories : ACTIVE_DEFAULT_CATEGORIES;
  return list
    .map((c) => {
      const parts: string[] = [];
      if (c.energy_slot && c.energy_slot !== 'any') parts.push(`${L('时段', 'slot')}:${c.energy_slot}`);
      if (c.description) parts.push(String(c.description).trim());
      if (!IS_GLOBAL && c.code === 'EW' && EW_SUBCATEGORY_PRESETS.length) {
        parts.push(`sub_category: ${EW_SUBCATEGORY_PRESETS.join(' | ')}`);
      }
      const meta = parts.length ? (IS_GLOBAL ? ` (${parts.join('; ')})` : `（${parts.join('；')}）`) : '';
      return `   - \`${c.code}\`: ${c.name}${meta}`;
    })
    .join('\n');
}

function buildSystemPrompt(db: any): string {
  const rows = db.prepare('SELECT code, name, energy_slot, description FROM categories ORDER BY sort_order ASC, code ASC').all();
  const cats = rows.length > 0 ? rows : ACTIVE_DEFAULT_CATEGORIES;
  let out = ACTIVE_AGENTS_MD.trim().replaceAll('{{CATEGORIES}}', formatCategoryIndexForPrompt(cats));
  const queryToolSpec = formatQueryToolSpecForPrompt(EDITION);
  if (out.includes('{{QUERY_TOOLS}}')) {
    out = out.replaceAll('{{QUERY_TOOLS}}', queryToolSpec);
  } else {
    out = `${out}\n\n## ${L('受控只读查询工具（queries[]）', 'Read-Only Query Tools (queries[])')}\n${queryToolSpec}`;
  }
  return out;
}

function buildCompactUserPrompt(message: string, context: Record<string, any>): string {
  const compactCtx = {
    today: context.date,
    current_time: context.current_time || null,
    day_window: context.day_window,
    free_slots_by_date: context.free_slots_by_date,
    confirmed_tasks: (context.tasks || []).slice(0, 40).map((t: any) => ({
      id: t.id,
      date: t.date,
      start: t.start_time,
      end: t.end_time,
      title: t.title,
      cat: t.category_code,
      status: t.status,
    })),
    unscheduled_todos: (context.tasks || [])
      .filter((t: any) => t.start_min === null && t.status === 'todo')
      .slice(0, 20)
      .map((t: any) => ({ id: t.id, date: t.date, title: t.title, cat: t.category_code })),
    drafts: (context.drafts || []).slice(0, 20).map((d: any) => ({
      id: d.id,
      date: d.date,
      start: d.start_time,
      end: d.end_time,
      title: d.title,
      cat: d.category_code,
    })),
    routines: (context.routines || []).slice(0, 20).map((r: any) => ({
      id: r.id,
      title: r.title,
      kind: r.freq_type === 'daily' ? 'daily' : 'weekly',
      freq: r.freq_type,
      days: r.days_of_week,
      pref: r.preferred_start_time,
      dur: r.duration_min,
      matches_today: r.matches_today,
    })),
    short_plans: (context.plans?.short || []).slice(0, 15).map((p: any) => ({
      id: p.id,
      title: p.title,
      prio: p.priority,
      chunk_min: p.chunk_min,
      target: p.target_date,
      progress: p.progress,
    })),
    memos: (context.memos || []).slice(0, 20).map((m: any) => ({
      id: m.id,
      title: m.title || undefined,
      content: truncateText(m.content, 160),
      date: m.date,
      cat: m.category_code,
      pinned: m.pinned,
      tags: m.tags,
      next_remind_at: m.next_remind_at,
    })),
    pending_review_memos: (context.pending_review_memos || []).slice(0, 15).map((m: any) => ({
      id: m.id,
      title: m.title || truncateText(m.content, 24),
      reason: m.due_reason,
      stale_days: m.stale_days,
    })),
    countdowns: (context.countdowns || []).slice(0, 20).map((c: any) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      group: c.group_tag,
      due_date: c.due_date,
      days_remaining: c.days_remaining,
      urgency: c.urgency,
      cycle_mode: c.kind === 'periodic' ? c.cycle_mode : undefined,
      interval_days: c.kind === 'periodic' ? c.interval_days : undefined,
    })),
    pending_proposals: (context.pending_proposals || []).slice(0, 15).map((p: any) => ({
      id: p.id,
      action_type: p.action_type,
      target_id: p.target_id,
      diff_summary: truncateText(p.diff_summary, 120),
    })),
    rollover_count: (context.rollover_candidates || []).length,
    db_coverage: context.db_coverage || null,
  };
  return `【当前时间上下文 JSON】\n${JSON.stringify(compactCtx)}\n\n【用户指令】\n${message}`;
}

function extractJsonPayload(text: string): Record<string, any> | null {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = fenced ? [fenced[1].trim(), raw] : [raw];
  for (const c of candidates) {
    try {
      return JSON.parse(c) as Record<string, any>;
    } catch {
      /* next */
    }
    const start = c.indexOf('{');
    const end = c.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(c.slice(start, end + 1)) as Record<string, any>;
      } catch {
        /* next */
      }
    }
  }
  return null;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function getLatestAiSession(db: any) {
  return db.prepare('SELECT * FROM ai_sessions ORDER BY updated_at DESC, rowid DESC LIMIT 1').get() || null;
}

function getAiSessionById(db: any, sessionId: string) {
  const id = String(sessionId || '').trim();
  if (!id) return null;
  return db.prepare('SELECT * FROM ai_sessions WHERE id = ?').get(id) || null;
}

function createAiSession(db: any, opts: { provider?: string; model?: string; title?: string } = {}) {
  const id = makeUuid();
  const safeModel = opts.model !== undefined && opts.model !== null ? String(opts.model).trim() : '';
  db.prepare(`
    INSERT INTO ai_sessions (id, title, provider, model, cli_conversation_id)
    VALUES (?, ?, 'http', ?, '')
  `).run(id, String(opts.title || '日程规划对话').slice(0, 60), safeModel);
  return db.prepare('SELECT * FROM ai_sessions WHERE id = ?').get(id);
}

function getOrCreateAiSession(db: any, sessionId = '', defaults: { provider?: string; model?: string } = {}) {
  const byId = getAiSessionById(db, sessionId);
  if (byId) return byId;
  const latest = getLatestAiSession(db);
  if (latest) return latest;
  return createAiSession(db, defaults);
}

function listAiSessions(db: any, limit = 20) {
  return db
    .prepare(`
      SELECT s.*, (SELECT COUNT(*) FROM ai_messages m WHERE m.session_id = s.id) AS message_count
      FROM ai_sessions s
      ORDER BY s.updated_at DESC, s.rowid DESC
      LIMIT ?
    `)
    .all(Math.max(1, Math.min(100, Number(limit) || 20)));
}

function getRecentHistoryForLlm(db: any, sessionId: string, limit = 10) {
  if (!sessionId) return [];
  const rows = db
    .prepare(`
      SELECT role, text FROM ai_messages
      WHERE session_id = ? AND is_error = 0
      ORDER BY id DESC
      LIMIT ?
    `)
    .all(sessionId, Math.max(1, Math.min(30, Number(limit) || 10)));
  return rows.reverse();
}

function getSessionMessages(db: any, sessionId: string) {
  if (!sessionId) return [];
  const rows = db
    .prepare(`
      SELECT id, session_id, role, text, is_error, meta, draft_task_ids, proposal_ids, query_traces, created_at
      FROM ai_messages
      WHERE session_id = ?
      ORDER BY id ASC
    `)
    .all(sessionId);

  const allDraftIds = new Set<number>();
  const parsedDraftIdsByMsg = new Map<number, number[]>();
  const allProposalIds = new Set<number>();
  const parsedProposalIdsByMsg = new Map<number, number[]>();

  for (const r of rows) {
    const dids = safeJsonParse<any[]>(r.draft_task_ids, [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    parsedDraftIdsByMsg.set(r.id, dids);
    for (const id of dids) allDraftIds.add(id);

    const pids = safeJsonParse<any[]>(r.proposal_ids, [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    parsedProposalIdsByMsg.set(r.id, pids);
    for (const pid of pids) allProposalIds.add(pid);
  }

  const taskMap = new Map<number, any>();
  if (allDraftIds.size > 0) {
    const idList = [...allDraftIds];
    const placeholders = idList.map(() => '?').join(',');
    const taskRows = db.prepare(`SELECT * FROM tasks WHERE id IN (${placeholders})`).all(...idList);
    for (const t of taskRows) taskMap.set(t.id, t);
  }

  const proposalMap = new Map<number, any>();
  if (allProposalIds.size > 0) {
    const list = listAiProposals(db, { ids: [...allProposalIds], status: 'all' });
    for (const p of list) proposalMap.set(p.id, p);
  }

  return rows.map((r: any) => {
    const ids = parsedDraftIdsByMsg.get(r.id) || [];
    const drafts: any[] = [];
    for (const tid of ids) {
      const rawTask = taskMap.get(tid);
      if (!rawTask) continue;
      const hydrated = hydrateTaskRow(rawTask);
      const status = rawTask.deleted_at ? 'skipped' : rawTask.confirm_state === 'confirmed' ? 'confirmed' : 'pending';
      drafts.push({ task: hydrated, status });
    }
    const pids = parsedProposalIdsByMsg.get(r.id) || [];
    const proposals = pids.map((pid) => proposalMap.get(pid)).filter(Boolean);
    const queryTraces = safeJsonParse<AiQueryTrace[]>(r.query_traces, []);
    return {
      id: String(r.id),
      role: r.role,
      text: r.text,
      isError: Boolean(r.is_error),
      meta: r.meta || undefined,
      created_at: r.created_at,
      ...(drafts.length ? { drafts } : {}),
      ...(proposals.length ? { proposals } : {}),
      ...(Array.isArray(queryTraces) && queryTraces.length ? { queryTraces } : {}),
    };
  });
}

function appendAiMessage(
  db: any,
  opts: {
    sessionId: string;
    role: string;
    text: string;
    isError?: boolean;
    meta?: string;
    proposalIds?: number[];
    queryTraces?: AiQueryTrace[];
  }
): number {
  const safeProposalIds = Array.isArray(opts.proposalIds)
    ? [...new Set(opts.proposalIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  const safeTraces = Array.isArray(opts.queryTraces) ? opts.queryTraces : [];
  const res = db
    .prepare(`
      INSERT INTO ai_messages (session_id, role, text, is_error, meta, draft_task_ids, proposal_ids, query_traces)
      VALUES (?, ?, ?, ?, ?, '[]', ?, ?)
    `)
    .run(
      opts.sessionId,
      opts.role,
      String(opts.text || ''),
      opts.isError ? 1 : 0,
      String(opts.meta || ''),
      JSON.stringify(safeProposalIds),
      JSON.stringify(safeTraces)
    );

  if (opts.role === 'user') {
    const session = db.prepare('SELECT title FROM ai_sessions WHERE id = ?').get(opts.sessionId);
    if (session && session.title === '日程规划对话') {
      const newTitle = truncateText(opts.text, 36) || '日程规划对话';
      db.prepare(`UPDATE ai_sessions SET title = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
        newTitle,
        opts.sessionId
      );
    } else {
      db.prepare(`UPDATE ai_sessions SET updated_at = datetime('now', 'localtime') WHERE id = ?`).run(opts.sessionId);
    }
  } else {
    db.prepare(`UPDATE ai_sessions SET updated_at = datetime('now', 'localtime') WHERE id = ?`).run(opts.sessionId);
  }
  return Number(res.lastInsertRowid);
}

function nativeHttpPost(url: string, headers: Record<string, string>, body: string, timeoutMs: number): Promise<NativeHttpResponse> {
  ensureHttpCallbackInstalled();
  const bridge = getNativeBridge();
  const reqId = makeUuid();
  return new Promise((resolve) => {
    _pendingHttp.set(reqId, resolve);
    bridge.httpPostAsync(reqId, url, JSON.stringify(headers), body, timeoutMs);
  });
}

function formatOfflineQueryResultsBlock(results: any[], roundLabel: string): string {
  return IS_GLOBAL
    ? `[Read-Only Query Results JSON (Round ${roundLabel})]\n${JSON.stringify(results)}\n\nAnswer the user based on the read-only query results above. If another range is needed, emit queries[] (limited rounds remaining); otherwise return the final valid JSON (do not repeat completed queries).`
    : `【只读查询结果 JSON（第 ${roundLabel} 轮）】\n${JSON.stringify(results)}\n\n请基于以上只读查询结果回答用户问题；如仍需补充其他范围可继续输出 queries[]（剩余轮次有限），否则输出最终合法 JSON（不要重复输出已完成的 queries）。`;
}

async function runOfflineHttpChat(
  db: any,
  payload: {
    message: string;
    date: string;
    days?: number;
    model?: string;
    session_id?: string;
    dry_run?: boolean;
    approved_queries?: AiPendingQuery[];
    skip_user_save?: boolean;
  },
  handlers?: StreamEventHandlers
): Promise<AiChatResult> {
  const startedMs = Date.now();
  const msgText = String(payload.message || '').trim();
  if (!msgText) throw new Error('message 不能为空');

  const date = payload.date ? validateDateStr(payload.date, 'date') : getLocalToday();
  const context = buildAiContext(db, date, payload.days || 3);
  const dryRun = Boolean(payload.dry_run);
  const skipUserSave = Boolean(payload.skip_user_save);
  const settings = getAllSettings(db);
  const strictReadApproval = String(settings.ai_strict_read_approval || '0') === '1';
  const bridge = getNativeBridge();
  const apiKey = String(bridge.getSecureApiKey() || '').trim();
  const baseUrl = String(settings.llm_base_url || (IS_GLOBAL ? 'https://api.openai.com/v1' : 'https://api.deepseek.com/v1')).trim().replace(/\/+$/, '');
  const chosenModel = String(payload.model || settings.llm_model || (IS_GLOBAL ? 'gpt-4o-mini' : 'deepseek-chat')).trim() || (IS_GLOBAL ? 'gpt-4o-mini' : 'deepseek-chat');

  const session = dryRun
    ? null
    : getOrCreateAiSession(db, payload.session_id || '', {
        provider: 'http',
        model: chosenModel,
      });
  const history = session ? getRecentHistoryForLlm(db, session.id, 10) : [];

  if (!dryRun && !skipUserSave && session) {
    appendAiMessage(db, { sessionId: session.id, role: 'user', text: msgText });
  }

  try {
    if (!apiKey) {
      throw new Error('尚未填写 HTTP API Key，请在「全局设置 → AI 与审批」中粘贴并保存你的 API Key。');
    }

    const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
    const isReasoner = /(reasoner|deepseek-r1|\br1\b)/i.test(chosenModel);
    const systemPrompt = buildSystemPrompt(db);
    const baseUserPrompt = buildCompactUserPrompt(msgText, context);
    const historyMsgs = history
      .filter((h: any) => h && h.text)
      .slice(-8)
      .map((h: any) => ({ role: h.role === 'user' ? 'user' : 'assistant', content: String(h.text) }));
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    const timeoutMs = isReasoner ? 90000 : 45000;

    const allTraces: AiQueryTrace[] = [];
    const extraMessages: Array<{ role: string; content: string }> = [];
    let round = 0;

    if (Array.isArray(payload.approved_queries) && payload.approved_queries.length > 0) {
      const normalizedApproved = normalizeQueryRequest(payload.approved_queries);
      if (normalizedApproved.length > 0) {
        handlers?.onStatus?.(`已获批准，正在读取 ${normalizedApproved.length} 项历史数据…`, Date.now() - startedMs);
        const { results, traces } = executeReadQueries(db, normalizedApproved);
        allTraces.push(...(traces as AiQueryTrace[]));
        round = 1;
        extraMessages.push({
          role: 'assistant',
          content: JSON.stringify({
            reply: '已请求以下历史数据只读查询，等待系统返回结果。',
            queries: normalizedApproved.map((q) => ({ tool: q.tool, args: q.args })),
            actions: [],
          }),
        });
        extraMessages.push({
          role: 'user',
          content: formatOfflineQueryResultsBlock(results, `${round}/${MAX_QUERY_ROUNDS}`),
        });
      }
    }

    let rawText = '';
    let resolvedModel = chosenModel;
    let parsed: Record<string, any> | null = null;

    while (true) {
      handlers?.onStatus?.(`正在请求 ${chosenModel}…`, Date.now() - startedMs);
      const reqBody: Record<string, any> = {
        model: chosenModel,
        messages: [
          { role: 'system', content: systemPrompt },
          ...historyMsgs,
          { role: 'user', content: baseUserPrompt },
          ...extraMessages,
        ],
      };
      if (!isReasoner) {
        reqBody.temperature = 0.3;
        reqBody.response_format = { type: 'json_object' };
      }

      let resp = await nativeHttpPost(endpoint, headers, JSON.stringify(reqBody), timeoutMs);
      if (!resp.ok && resp.status === 400 && reqBody.response_format) {
        handlers?.onStatus?.('当前接口不支持 response_format，正在自动降级重试…', Date.now() - startedMs);
        const fallback = { ...reqBody };
        delete fallback.response_format;
        resp = await nativeHttpPost(endpoint, headers, JSON.stringify(fallback), timeoutMs);
      }

      if (!resp.ok) {
        if (resp.status === 0 && resp.error) {
          throw new Error(`网络连接失败：${resp.error}`);
        }
        const snippet = String(resp.body || '').slice(0, 200);
        let friendly = `HTTP LLM 返回错误 (${resp.status}): ${snippet}`;
        if (resp.status === 401) {
          friendly = 'API Key 无效或未授权 (401)：请检查「全局设置 → AI 与审批」中的 Key 与平台地址是否匹配。';
        } else if (resp.status === 402) {
          friendly = '账户余额不足或额度已耗尽 (402)：请前往所选 AI 平台充值或切换其他模型。';
        } else if (resp.status === 429) {
          friendly = '请求频率超限或并发受限 (429)：请稍候几秒再重试。';
        }
        throw new Error(friendly);
      }

      const data = JSON.parse(resp.body || '{}') as Record<string, any>;
      const reasoningContent = data?.choices?.[0]?.message?.reasoning_content;
      if (reasoningContent) {
        handlers?.onThinking?.(String(reasoningContent).slice(-600), Date.now() - startedMs);
      }
      rawText = String(data?.choices?.[0]?.message?.content || '').trim();
      if (!rawText) {
        throw new Error('HTTP LLM 未返回 message.content');
      }
      resolvedModel = String(data?.model || chosenModel);
      parsed = extractJsonPayload(rawText);

      const requestedQueries =
        parsed && typeof parsed === 'object' && Array.isArray(parsed.queries)
          ? normalizeQueryRequest(parsed.queries)
          : [];

      if (!requestedQueries.length || round >= MAX_QUERY_ROUNDS) {
        break;
      }

      if (strictReadApproval) {
        const durationSeconds = Number(((Date.now() - startedMs) / 1000).toFixed(2));
        const pendingResult: AiChatResult = {
          ok: true,
          staged: false,
          needs_read_approval: true,
          pending_queries: requestedQueries,
          query_traces: allTraces,
          provider: 'http',
          reply: String(parsed?.reply || '为准确回答你的问题，需要读取以下历史数据，请确认是否允许：'),
          actions: [],
          proposals: [],
          blocked: [],
          results: [],
          model: resolvedModel,
          duration_seconds: durationSeconds,
          parsed_json: true,
          ...(session ? { session_id: session.id } : {}),
        };
        if (!dryRun && session) {
          db.prepare(`UPDATE ai_sessions SET provider = 'http', model = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
            resolvedModel,
            session.id
          );
        }
        handlers?.onResult?.(pendingResult);
        return pendingResult;
      }

      round += 1;
      const toolLabel = requestedQueries.map((q) => q.tool).join('、');
      handlers?.onStatus?.(
        `正在读取历史数据（第 ${round}/${MAX_QUERY_ROUNDS} 轮）：${toolLabel}…`,
        Date.now() - startedMs
      );
      const { results, traces } = executeReadQueries(db, requestedQueries);
      allTraces.push(...(traces as AiQueryTrace[]));
      extraMessages.push({ role: 'assistant', content: rawText });
      extraMessages.push({
        role: 'user',
        content: formatOfflineQueryResultsBlock(results, `${round}/${MAX_QUERY_ROUNDS}`),
      });
    }

    const durationSeconds = Number(((Date.now() - startedMs) / 1000).toFixed(2));
    let result: AiChatResult;
    if (!parsed || typeof parsed !== 'object') {
      result = {
        ok: true,
        provider: 'http',
        reply: rawText,
        actions: [],
        proposals: [],
        query_traces: allTraces,
        results: [],
        model: resolvedModel,
        duration_seconds: durationSeconds,
        parsed_json: false,
      };
    } else {
      const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
      const staged = !dryRun && actions.length
        ? stageAiActions(db, actions, { sessionId: session?.id || '', source: 'ai_chat', edition: EDITION })
        : { proposals: [], blocked: [] };
      result = {
        ok: true,
        staged: true,
        provider: 'http',
        reply: String(parsed.reply || '已生成待审变更提案，请确认后落库'),
        actions,
        proposals: staged.proposals || [],
        blocked: staged.blocked || [],
        query_traces: allTraces,
        results: [],
        model: resolvedModel,
        duration_seconds: durationSeconds,
        parsed_json: true,
      };
    }

    if (!dryRun && session) {
      const proposalIds = (result.proposals || [])
        .map((p) => Number(p.id))
        .filter((n) => Number.isInteger(n) && n > 0);
      const meta = ['HTTP API', result.model, `${durationSeconds}s`].filter(Boolean).join(' · ');
      const msgId = appendAiMessage(db, {
        sessionId: session.id,
        role: 'bot',
        text: result.reply || '已生成待审变更提案。',
        meta,
        proposalIds,
        queryTraces: allTraces,
      });
      linkProposalsToMessage(db, proposalIds, msgId);
      db.prepare(`UPDATE ai_sessions SET provider = 'http', model = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
        resolvedModel,
        session.id
      );
      result.session_id = session.id;
    }

    handlers?.onResult?.(result);
    return result;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'AI 对话调用失败';
    if (!dryRun && session) {
      appendAiMessage(db, {
        sessionId: session.id,
        role: 'bot',
        text: `调用失败：${errMsg}`,
        isError: true,
      });
    }
    handlers?.onError?.(errMsg);
    throw err instanceof Error ? err : new Error(errMsg);
  }
}

export async function offlineStreamAiChat(
  payload: {
    message: string;
    date: string;
    days?: number;
    provider?: AiProvider;
    model?: string;
    session_id?: string;
    approved_queries?: AiPendingQuery[];
    skip_user_save?: boolean;
  },
  handlers: StreamEventHandlers
): Promise<AiChatResult | null> {
  const db = getOfflineDb();
  return runOfflineHttpChat(db, payload, handlers);
}

function buildExportContent(db: any, format: 'md' | 'json', start = '2024-01-01', end = '2099-12-31') {
  const tasks = db
    .prepare(`
      SELECT * FROM tasks WHERE deleted_at IS NULL AND confirm_state != 'draft' AND date >= ? AND date <= ?
      ORDER BY date ASC, (start_min IS NULL) ASC, start_min ASC, sort_order ASC
    `)
    .all(start, end)
    .map(hydrateTaskRow);

  const today = getLocalToday();
  if (format === 'md') {
    const allMemos = listMemos(db, { archived: 'all', limit: 2000 }).memos;
    return {
      filename: `chronocore_${today}.md`,
      mimeType: 'text/markdown',
      content: buildMarkdownExport(tasks, today, { memos: allMemos }),
    };
  }

  const payload = buildJsonExportPayload({
    tasks,
    categories: db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, code ASC').all(),
    settings: maskNativeSettings(getAllSettings(db)),
    routines: getHydratedRoutines(db),
    plans: getHydratedPlans(db),
    memos: listMemos(db, { archived: 'all', limit: 2000 }).memos,
    countdowns: listCountdowns(db).countdowns,
    day_records: db.prepare('SELECT * FROM day_records WHERE date >= ? AND date <= ? ORDER BY date ASC').all(start, end),
    today,
    full: true,
  });
  return {
    filename: `chronocore_${today}.json`,
    mimeType: 'application/json',
    content: JSON.stringify(payload, null, 2),
  };
}

export async function offlineExportData(format: 'md' | 'json'): Promise<void> {
  const db = getOfflineDb();
  const bridge = getNativeBridge();
  const { filename, mimeType, content } = buildExportContent(db, format);
  bridge.shareExportFile(filename, mimeType, content);
}

export async function offlineApiFetch<T = unknown>(rawUrl: string, opts: RequestInit = {}): Promise<T> {
  const db = getOfflineDb();
  const bridge = getNativeBridge();
  const url = new URL(rawUrl, 'https://chrono.local');
  const pathname = url.pathname;
  const method = (opts.method || 'GET').toUpperCase();
  const body: Record<string, any> =
    typeof opts.body === 'string' && opts.body.trim() ? (JSON.parse(opts.body) as Record<string, any>) : {};

  const moduleHandlers = {
    routine_upsert: (database: any, payload: any) => ({ ok: true, routine: upsertRoutine(database, payload) }),
    plan_upsert: (database: any, payload: any) => ({ ok: true, plan: upsertPlan(database, payload) }),
  };
  const executeApprovedDispatch = (actions: any[]) => dispatchAiActions(db, { actions }, moduleHandlers);

  // === HEALTH & SETTINGS ===
  if (pathname === '/api/health' && method === 'GET') {
    const todayStr = getLocalToday();
    const stats = db
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM day_records) AS total_days,
          (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND confirm_state != 'draft') AS total_tasks,
          (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND confirm_state = 'draft') AS draft_tasks,
          (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NOT NULL) AS trash_tasks,
          (SELECT COUNT(*) FROM routines WHERE active = 1) AS active_routines,
          (SELECT COUNT(*) FROM plans WHERE status = 'active') AS active_plans,
          (SELECT COUNT(*) FROM memos WHERE deleted_at IS NULL AND archived = 0) AS active_memos,
          (SELECT COUNT(*) FROM memos WHERE deleted_at IS NOT NULL) AS trash_memos,
          (SELECT COUNT(*) FROM countdowns WHERE deleted_at IS NULL AND status = 'active') AS active_countdowns,
          (SELECT COUNT(*) FROM ai_change_proposals WHERE status = 'pending') AS pending_proposals,
          (SELECT COUNT(*) FROM life_events) AS total_events,
          (SELECT MIN(date) FROM tasks WHERE deleted_at IS NULL) AS earliest_date,
          (SELECT MAX(date) FROM tasks WHERE deleted_at IS NULL) AS latest_date
      `)
      .get();
    const dueCountdowns = listDueCountdowns(db, todayStr).length;
    return {
      ok: true,
      service: 'ChronoCore',
      today: todayStr,
      dbFile: 'chronocore.db',
      ...stats,
      due_countdowns: dueCountdowns,
    } as T;
  }

  if (pathname === '/api/settings' && method === 'GET') {
    return {
      settings: maskNativeSettings(getAllSettings(db)),
      ew_subcategories: EW_SUBCATEGORY_PRESETS,
    } as T;
  }

  if (pathname === '/api/settings' && method === 'PATCH') {
    const patch = { ...body };
    if (patch.clear_llm_api_key) {
      bridge.setSecureApiKey('');
    } else if (typeof patch.llm_api_key === 'string' && patch.llm_api_key.trim()) {
      bridge.setSecureApiKey(patch.llm_api_key.trim());
    }
    delete patch.llm_api_key;
    delete patch.clear_llm_api_key;
    patch.ai_provider = 'http';
    const updated = updateSettings(db, patch);
    return { settings: maskNativeSettings(updated) } as T;
  }

  // === CATEGORIES ===
  if (pathname === '/api/categories' && method === 'GET') {
    const usageMap = getCategoryUsageMap(db);
    const rows = db
      .prepare('SELECT * FROM categories ORDER BY sort_order ASC, code ASC')
      .all()
      .map((r: any) => ({ ...r, usage: usageMap.get(r.code) || 0 }));
    const presets = ACTIVE_CATEGORY_PRESETS.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      count: p.categories.length,
      codes: p.categories.map((c) => c.code),
    }));
    return { categories: rows, ew_subcategories: IS_GLOBAL ? [] : EW_SUBCATEGORY_PRESETS, presets } as T;
  }

  if (pathname === '/api/categories' && method === 'POST') {
    const code = String(body.code || '').trim().replace(/^#+/, '').toUpperCase();
    if (!/^[A-Z0-9_]{1,12}$/.test(code)) {
      throw new Error(L('分类代码须为 1~12 位大写字母、数字或下划线', 'Category code must be 1–12 uppercase letters, digits, or underscores'));
    }
    const name = String(body.name || '').trim();
    if (!name) throw new Error('分类名称不能为空');
    const existing = db.prepare('SELECT code FROM categories WHERE code = ?').get(code);
    if (existing) throw new Error(`分类代码 ${code} 已存在`);
    const slot = ['morning', 'afternoon', 'evening', 'any'].includes(body.energy_slot) ? body.energy_slot : 'any';
    const derived = deriveCategoryColors(body.accent || '#3b82f6');
    const maxSortRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories').get();
    const sortOrder = body.sort_order !== undefined ? Number(body.sort_order) || 99 : Number(maxSortRow?.m || 0) + 1;
    db.prepare(`
      INSERT INTO categories (code, name, color_light, color_dark, accent, sort_order, energy_slot, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      code,
      name,
      body.color_light || derived.color_light,
      body.color_dark || derived.color_dark,
      derived.accent,
      sortOrder,
      slot,
      String(body.description || '').trim()
    );
    const created = db.prepare('SELECT * FROM categories WHERE code = ?').get(code);
    return { ok: true, category: { ...created, usage: 0 } } as T;
  }

  if (pathname === '/api/categories/apply-preset' && method === 'POST') {
    const presetId = String(body.preset_id || '').trim();
    const mode = body.mode === 'replace_unused' ? 'replace_unused' : 'merge';
    const preset = ACTIVE_CATEGORY_PRESETS.find((p) => p.id === presetId);
    if (!preset) throw new Error(`${L('未知预设模板', 'Unknown preset')}: ${presetId}`);

    const presetCodes = new Set(preset.categories.map((c) => c.code));
    const usageMap = getCategoryUsageMap(db);
    const preservedUsedCodes: string[] = [];

    db.exec('BEGIN');
    try {
      if (mode === 'replace_unused') {
        const existingRows = db.prepare('SELECT code FROM categories').all();
        for (const row of existingRows) {
          if (presetCodes.has(row.code)) continue;
          const used = usageMap.get(row.code) || 0;
          if (used > 0) {
            preservedUsedCodes.push(row.code);
          } else {
            db.prepare('DELETE FROM categories WHERE code = ?').run(row.code);
          }
        }
      }
      const selStmt = db.prepare('SELECT code FROM categories WHERE code = ?');
      const insStmt = db.prepare(`
        INSERT INTO categories (code, name, color_light, color_dark, accent, sort_order, energy_slot, description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updStmt = db.prepare(`
        UPDATE categories
        SET name = ?, color_light = ?, color_dark = ?, accent = ?, sort_order = ?, energy_slot = ?, description = ?
        WHERE code = ?
      `);
      for (const c of preset.categories) {
        if (selStmt.get(c.code)) {
          updStmt.run(c.name, c.color_light, c.color_dark, c.accent, c.sort_order, c.energy_slot || 'any', c.description || '', c.code);
        } else {
          insStmt.run(c.code, c.name, c.color_light, c.color_dark, c.accent, c.sort_order, c.energy_slot || 'any', c.description || '');
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const refreshedUsage = getCategoryUsageMap(db);
    const rows = db
      .prepare('SELECT * FROM categories ORDER BY sort_order ASC, code ASC')
      .all()
      .map((r: any) => ({ ...r, usage: refreshedUsage.get(r.code) || 0 }));
    return { ok: true, preset_id: presetId, mode, categories: rows, preserved_used_codes: preservedUsedCodes } as T;
  }

  const catMatch = pathname.match(/^\/api\/categories\/([A-Za-z0-9_]+)$/);
  if (catMatch && method === 'PATCH') {
    const code = catMatch[1];
    const existing = db.prepare('SELECT * FROM categories WHERE code = ?').get(code);
    if (!existing) throw new Error('Category not found');
    const accentChanged = body.accent !== undefined && body.accent !== existing.accent;
    const derived = accentChanged && !body.color_light && !body.color_dark ? deriveCategoryColors(body.accent) : null;
    const slot =
      body.energy_slot !== undefined && ['morning', 'afternoon', 'evening', 'any'].includes(body.energy_slot)
        ? body.energy_slot
        : (existing.energy_slot ?? 'any');
    const nextSort =
      body.sort_order !== undefined && Number.isFinite(Number(body.sort_order))
        ? Number(body.sort_order)
        : (existing.sort_order ?? 99);
    db.prepare(`
      UPDATE categories SET name = ?, color_light = ?, color_dark = ?, accent = ?, sort_order = ?, energy_slot = ?, description = ? WHERE code = ?
    `).run(
      body.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
      body.color_light ?? derived?.color_light ?? existing.color_light,
      body.color_dark ?? derived?.color_dark ?? existing.color_dark,
      derived?.accent ?? body.accent ?? existing.accent,
      nextSort,
      slot,
      body.description !== undefined ? String(body.description).trim() : (existing.description ?? ''),
      code
    );
    const usageMap = getCategoryUsageMap(db);
    const updated = db.prepare('SELECT * FROM categories WHERE code = ?').get(code);
    return { category: { ...updated, usage: usageMap.get(code) || 0 } } as T;
  }

  if (catMatch && method === 'DELETE') {
    const code = catMatch[1];
    const existing = db.prepare('SELECT code FROM categories WHERE code = ?').get(code);
    if (!existing) throw new Error('Category not found');
    const usageMap = getCategoryUsageMap(db);
    const usage = usageMap.get(code) || 0;
    const force = url.searchParams.get('force') === '1';
    if (usage > 0 && !force) {
      throw new Error(`该分类下有关联记录 ${usage} 条，确认删除请传入 force=1`);
    }
    db.prepare('DELETE FROM categories WHERE code = ?').run(code);
    return { ok: true, deleted: code, unlinked: usage } as T;
  }

  // === BACKUPS ===
  if (pathname === '/api/backup' && method === 'POST') {
    return unwrapNativeJson<T>(bridge.createBackup());
  }
  if (pathname === '/api/backups' && method === 'GET') {
    return { backups: unwrapNativeJson<any[]>(bridge.listBackups()) } as T;
  }

  // === DAYS & TIMELINE ===
  if (pathname === '/api/days' && method === 'GET') {
    const start = validateDateStr(url.searchParams.get('start') || getLocalToday(), 'start');
    const end = validateDateStr(url.searchParams.get('end') || start, 'end');
    const days = db.prepare('SELECT * FROM day_records WHERE date >= ? AND date <= ? ORDER BY date ASC').all(start, end);
    const tasks = db
      .prepare(`
        SELECT * FROM tasks WHERE deleted_at IS NULL AND date >= ? AND date <= ?
        ORDER BY date ASC, (start_min IS NULL) ASC, start_min ASC, sort_order ASC, id ASC
      `)
      .all(start, end)
      .map(hydrateTaskRow);
    const events = db
      .prepare(`
        SELECT * FROM life_events WHERE date >= ? AND date <= ?
        ORDER BY date ASC, (time_min IS NULL) ASC, time_min ASC, id ASC
      `)
      .all(start, end)
      .map((e: any) => ({ ...e, time_str: formatMinutes(e.time_min), metadata: safeJsonParse(e.metadata, {}) }));

    const tasksByDate: Record<string, any[]> = {};
    for (const t of tasks) (tasksByDate[t.date] ||= []).push(t);
    const eventsByDate: Record<string, any[]> = {};
    for (const e of events) (eventsByDate[e.date] ||= []).push(e);
    const daysByDate: Record<string, any> = {};
    for (const d of days) daysByDate[d.date] = d;
    const freeSlotsByDate: Record<string, any[]> = {};
    const dayWindowsByDate: Record<string, any> = {};
    let cur = start;
    for (let guard = 0; guard < 45 && cur <= end; guard++) {
      const win = getDayWindow(db, cur);
      dayWindowsByDate[cur] = win;
      freeSlotsByDate[cur] = computeFreeSlots(tasksByDate[cur] || [], {
        dayStartMin: win.day_start_min,
        dayEndMin: win.day_end_min,
        minGapMin: 20,
      });
      cur = addDaysLocal(cur, 1);
    }
    return { start, end, days: daysByDate, tasksByDate, eventsByDate, freeSlotsByDate, dayWindowsByDate } as T;
  }

  const dayMatch = pathname.match(/^\/api\/days\/(\d{4}-\d{2}-\d{2})$/);
  if (dayMatch && method === 'PATCH') {
    const date = validateDateStr(dayMatch[1], 'date');
    db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(date);
    const existing = db.prepare('SELECT * FROM day_records WHERE date = ?').get(date);
    db.prepare(`
      UPDATE day_records
      SET wake_time = ?, sleep_time = ?, location = ?, weather = ?, updated_at = datetime('now', 'localtime')
      WHERE date = ?
    `).run(
      body.wake_time !== undefined ? (body.wake_time || null) : existing.wake_time,
      body.sleep_time !== undefined ? (body.sleep_time || null) : existing.sleep_time,
      body.location !== undefined ? (body.location || null) : existing.location,
      body.weather !== undefined ? (body.weather || null) : existing.weather,
      date
    );
    return {
      day: db.prepare('SELECT * FROM day_records WHERE date = ?').get(date),
      day_window: getDayWindow(db, date),
    } as T;
  }

  // === TASKS ===
  if (pathname === '/api/tasks/trash' && method === 'GET') {
    const rows = db
      .prepare(`SELECT * FROM tasks WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 100`)
      .all()
      .map(hydrateTaskRow);
    return { count: rows.length, tasks: rows } as T;
  }

  if (pathname === '/api/tasks/batch' && method === 'POST') {
    const action = String(body.action || '').trim();
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
    if (!ids.length) throw createValidationError('请提供有效的 ids[]');
    let count = 0;
    db.exec('BEGIN');
    try {
      if (action === 'complete' || action === 'done') {
        const stmt = db.prepare(`UPDATE tasks SET status = 'done', updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        for (const id of ids) count += stmt.run(id).changes;
      } else if (action === 'todo') {
        const stmt = db.prepare(`UPDATE tasks SET status = 'todo', updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        for (const id of ids) count += stmt.run(id).changes;
      } else if (action === 'cancel') {
        const stmt = db.prepare(`UPDATE tasks SET status = 'cancelled', updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        for (const id of ids) count += stmt.run(id).changes;
      } else if (action === 'delete') {
        const stmt = db.prepare(`UPDATE tasks SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        for (const id of ids) count += stmt.run(id).changes;
      } else if (action === 'restore') {
        const stmt = db.prepare(`UPDATE tasks SET deleted_at = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?`);
        for (const id of ids) count += stmt.run(id).changes;
      } else if (action === 'move') {
        const targetDate = validateDateStr(body.target_date || body.date, 'target_date');
        db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(targetDate);
        const stmt = db.prepare(`UPDATE tasks SET date = ?, updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`);
        for (const id of ids) count += stmt.run(targetDate, id).changes;
      } else {
        throw createValidationError(`不支持的批量动作: ${action}`);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { ok: true, action, count } as T;
  }

  if (pathname === '/api/tasks' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    const category = (url.searchParams.get('category') || '').trim();
    const subCategory = (url.searchParams.get('sub_category') || '').trim();
    const status = (url.searchParams.get('status') || '').trim();
    const start = (url.searchParams.get('start') || '').trim();
    const end = (url.searchParams.get('end') || '').trim();
    const includeDeleted = url.searchParams.get('include_deleted') === '1';
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 100), 1), 500);
    const offset = Math.max(Number(url.searchParams.get('offset') || 0), 0);

    const where: string[] = [];
    const params: any[] = [];
    if (!includeDeleted) where.push('deleted_at IS NULL');
    if (q) {
      where.push('(title LIKE ? OR notes LIKE ? OR subtasks LIKE ? OR sub_category LIKE ?)');
      const lk = `%${q}%`;
      params.push(lk, lk, lk, lk);
    }
    if (category === 'UNCATEGORIZED') where.push('category_code IS NULL');
    else if (category) {
      where.push('category_code = ?');
      params.push(category);
    }
    if (subCategory) {
      where.push('sub_category = ?');
      params.push(subCategory);
    }
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (start) {
      where.push('date >= ?');
      params.push(validateDateStr(start, 'start'));
    }
    if (end) {
      where.push('date <= ?');
      params.push(validateDateStr(end, 'end'));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM tasks ${whereSql}`).get(...params)?.c || 0);
    const rows = db
      .prepare(`
        SELECT * FROM tasks ${whereSql}
        ORDER BY date DESC, (start_min IS NULL) ASC, start_min ASC, id DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset)
      .map(hydrateTaskRow);
    return { total, limit, offset, tasks: rows } as T;
  }

  if (pathname === '/api/tasks' && method === 'POST') {
    const date = validateDateStr(body.date, 'date');
    let title: string;
    let start_min: number | null;
    let end_min: number | null;
    let duration_min: number | null;
    let category_code: string | null;
    let sub_category: string | null;
    let extra_tags: string[];
    let wikilinks: string[];

    if (body.quick_text) {
      const parsed = parseQuickTaskText(body.quick_text, { edition: EDITION });
      title = body.title || parsed.title;
      const bounds = validateTimeBounds(
        body.start_min !== undefined ? body.start_min : parsed.start_min,
        body.end_min !== undefined ? body.end_min : parsed.end_min
      );
      ({ start_min, end_min, duration_min } = bounds);
      category_code = validateCategoryCode(db, body.category_code !== undefined ? body.category_code : parsed.category_code);
      sub_category = body.sub_category !== undefined ? body.sub_category : parsed.sub_category;
      extra_tags = parseTagList(
        [...parseTagList(parsed.extra_tags), ...parseTagList(body.extra_tags)],
        { excludeCodes: category_code ? [category_code] : [] }
      );
      wikilinks = parseStringArray([...parseStringArray(parsed.wikilinks), ...parseStringArray(body.wikilinks)]);
    } else {
      title = String(body.title || '').trim();
      if (!title) throw createValidationError('title 不能为空');
      const bounds = validateTimeBounds(body.start_min, body.end_min);
      ({ start_min, end_min, duration_min } = bounds);
      category_code = validateCategoryCode(db, body.category_code);
      extra_tags = parseTagList(body.extra_tags, { excludeCodes: category_code ? [category_code] : [] });
      wikilinks = parseStringArray(body.wikilinks);
      sub_category = body.sub_category || (category_code === 'EW' ? inferEwSubCategory(title, extra_tags) : null);
    }

    const status = ['todo', 'done', 'cancelled'].includes(body.status) ? body.status : 'todo';
    db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(date);
    const maxOrd = Number(db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM tasks WHERE date = ?').get(date)?.m ?? -1);
    const confirmState = body.confirm_state === 'draft' ? 'draft' : 'confirmed';
    const result = db
      .prepare(`
        INSERT INTO tasks (
          date, title, start_min, end_min, duration_min, status, confirm_state,
          category_code, sub_category, extra_tags, wikilinks, notes, subtasks, sort_order, source, routine_id, plan_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'web', ?, ?)
      `)
      .run(
        date,
        title,
        start_min,
        end_min,
        duration_min,
        status,
        confirmState,
        category_code || null,
        sub_category || null,
        serializeTagList(extra_tags, { excludeCodes: category_code ? [category_code] : [] }),
        JSON.stringify(wikilinks),
        String(body.notes || ''),
        JSON.stringify(Array.isArray(body.subtasks) ? body.subtasks : []),
        maxOrd + 1,
        body.routine_id || null,
        body.plan_id || null
      );
    const createdId = Number(result.lastInsertRowid);
    const conflicts = findConflictsForInterval(db, date, start_min, end_min, { excludeTaskId: createdId });
    return {
      task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(createdId)),
      conflicts,
    } as T;
  }

  const taskRestoreMatch = pathname.match(/^\/api\/tasks\/(\d+)\/restore$/);
  if (taskRestoreMatch && method === 'POST') {
    const id = Number(taskRestoreMatch[1]);
    const info = db.prepare(`UPDATE tasks SET deleted_at = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(id);
    if (info.changes === 0) throw new Error('Task not found');
    return { restored: true, task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)) } as T;
  }

  const taskAutoScheduleMatch = pathname.match(/^\/api\/tasks\/(\d+)\/auto-schedule$/);
  if (taskAutoScheduleMatch && method === 'POST') {
    return autoScheduleTask(db, Number(taskAutoScheduleMatch[1]), body) as T;
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
  if (taskMatch && method === 'PATCH') {
    const id = Number(taskMatch[1]);
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!existing) throw new Error('Task not found');

    const date = body.date !== undefined ? validateDateStr(body.date, 'date') : existing.date;
    const title = body.title !== undefined ? String(body.title).trim() || existing.title : existing.title;
    const bounds = validateTimeBounds(
      body.start_min !== undefined ? body.start_min : existing.start_min,
      body.end_min !== undefined ? body.end_min : existing.end_min
    );
    const categoryCode = body.category_code !== undefined ? validateCategoryCode(db, body.category_code) : existing.category_code;
    const subCategory =
      body.sub_category !== undefined ? (body.sub_category ? String(body.sub_category).trim() : null) : existing.sub_category;
    const status = body.status !== undefined && ['todo', 'done', 'cancelled'].includes(body.status) ? body.status : existing.status;
    const nextExtraTags =
      body.extra_tags !== undefined
        ? serializeTagList(body.extra_tags, { excludeCodes: categoryCode ? [categoryCode] : [] })
        : serializeTagList(existing.extra_tags, { excludeCodes: categoryCode ? [categoryCode] : [] });
    const nextWikilinks =
      body.wikilinks !== undefined
        ? JSON.stringify(parseStringArray(body.wikilinks))
        : JSON.stringify(parseStringArray(existing.wikilinks));
    let nextPlanId: number | null = existing.plan_id ?? null;
    if (body.plan_id !== undefined) {
      if (body.plan_id === null || body.plan_id === '') {
        nextPlanId = null;
      } else {
        const pid = Number(body.plan_id);
        if (!Number.isInteger(pid) || pid <= 0) throw createValidationError('plan_id 无效');
        const planExists = db.prepare('SELECT id FROM plans WHERE id = ?').get(pid);
        if (!planExists) throw createValidationError(`关联计划 #${pid} 不存在`);
        nextPlanId = pid;
      }
    }

    db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'web')`).run(date);
    db.prepare(`
      UPDATE tasks
      SET date = ?, title = ?, start_min = ?, end_min = ?, duration_min = ?,
          status = ?, confirm_state = ?, category_code = ?, sub_category = ?, extra_tags = ?, wikilinks = ?, notes = ?, subtasks = ?, sort_order = ?, plan_id = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
      date,
      title,
      bounds.start_min,
      bounds.end_min,
      bounds.duration_min,
      status,
      body.confirm_state === 'draft' || body.confirm_state === 'confirmed' ? body.confirm_state : (existing.confirm_state || 'confirmed'),
      categoryCode,
      subCategory,
      nextExtraTags,
      nextWikilinks,
      body.notes !== undefined ? String(body.notes) : existing.notes,
      body.subtasks !== undefined ? JSON.stringify(body.subtasks) : existing.subtasks,
      body.sort_order !== undefined ? Number(body.sort_order) : existing.sort_order,
      nextPlanId,
      id
    );
    const conflicts = findConflictsForInterval(db, date, bounds.start_min, bounds.end_min, { excludeTaskId: id });
    syncCountdownsFromTask(db, id);
    return {
      task: hydrateTaskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)),
      conflicts,
    } as T;
  }

  if (taskMatch && method === 'DELETE') {
    const id = Number(taskMatch[1]);
    const hard = url.searchParams.get('hard') === '1';
    if (hard) {
      const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
      if (info.changes === 0) throw new Error('Task not found');
      syncCountdownsFromTask(db, id);
      return { deleted: true, hard: true, id } as T;
    }
    const info = db
      .prepare(`UPDATE tasks SET deleted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ? AND deleted_at IS NULL`)
      .run(id);
    if (info.changes === 0) throw new Error('Task not found');
    syncCountdownsFromTask(db, id);
    return { deleted: true, soft_deleted: true, id } as T;
  }

  // === MEMOS ===
  if (pathname === '/api/memos/trash' && method === 'GET') {
    return listMemos(db, { trash: '1', limit: 200 }) as T;
  }
  if (pathname === '/api/memos/trash' && method === 'DELETE') {
    return clearMemoTrash(db) as T;
  }
  if (pathname === '/api/memos/batch' && method === 'POST') {
    return batchMemos(db, body) as T;
  }
  if (pathname === '/api/memos/tags/manage' && method === 'POST') {
    return manageMemoTag(db, body) as T;
  }
  if (pathname === '/api/memos/pending-review' && method === 'GET') {
    const todayStr = url.searchParams.get('date') ? validateDateStr(url.searchParams.get('date'), 'date') : getLocalToday();
    const items = listPendingReviewMemos(db, todayStr);
    return { today: todayStr, count: items.length, memos: items } as T;
  }
  if (pathname === '/api/memos' && method === 'GET') {
    return listMemos(db, {
      q: url.searchParams.get('q') || '',
      date: url.searchParams.get('date') || '',
      start: url.searchParams.get('start') || '',
      end: url.searchParams.get('end') || '',
      category: url.searchParams.get('category') || '',
      tag: url.searchParams.get('tag') || '',
      tags: url.searchParams.get('tags') || '',
      tag_mode: url.searchParams.get('tag_mode') || 'and',
      sort: url.searchParams.get('sort') || 'pinned_updated',
      pinned: url.searchParams.get('pinned') ?? '',
      archived: url.searchParams.get('archived') ?? '0',
      include_deleted: url.searchParams.get('include_deleted') === '1',
      limit: url.searchParams.get('limit') || 100,
      offset: url.searchParams.get('offset') || 0,
    }) as T;
  }
  if (pathname === '/api/memos' && method === 'POST') {
    return { memo: createMemo(db, body, 'web') } as T;
  }
  const memoSnoozeMatch = pathname.match(/^\/api\/memos\/(\d+)\/snooze$/);
  if (memoSnoozeMatch && method === 'POST') {
    const memo = snoozeMemo(db, Number(memoSnoozeMatch[1]), body);
    if (!memo) throw new Error('Memo not found');
    return { ok: true, memo } as T;
  }
  const memoReviewMatch = pathname.match(/^\/api\/memos\/(\d+)\/review$/);
  if (memoReviewMatch && method === 'POST') {
    const out = reviewMemo(db, Number(memoReviewMatch[1]), body);
    if (!out) throw new Error('Memo not found');
    return out as T;
  }
  const memoRestoreMatch = pathname.match(/^\/api\/memos\/(\d+)\/restore$/);
  if (memoRestoreMatch && method === 'POST') {
    const memo = restoreMemo(db, Number(memoRestoreMatch[1]));
    if (!memo) throw new Error('Memo not found');
    return { restored: true, memo } as T;
  }
  const memoToTaskMatch = pathname.match(/^\/api\/memos\/(\d+)\/to-task$/);
  if (memoToTaskMatch && method === 'POST') {
    return convertMemoToTask(db, Number(memoToTaskMatch[1]), body) as T;
  }
  const memoMatch = pathname.match(/^\/api\/memos\/(\d+)$/);
  if (memoMatch && method === 'PATCH') {
    const memo = updateMemo(db, Number(memoMatch[1]), body);
    if (!memo) throw new Error('Memo not found');
    return { memo } as T;
  }
  if (memoMatch && method === 'DELETE') {
    const id = Number(memoMatch[1]);
    const hard = url.searchParams.get('hard') === '1';
    const ok = deleteMemo(db, id, { hard });
    if (!ok) throw new Error('Memo not found');
    return { deleted: true, soft_deleted: !hard, hard, id } as T;
  }

  // === COUNTDOWNS ===
  if (pathname === '/api/countdowns' && method === 'GET') {
    return listCountdowns(db, {
      today: url.searchParams.get('today') || undefined,
      kind: url.searchParams.get('kind') || '',
      group_tag: url.searchParams.get('group_tag') || '',
      status: url.searchParams.get('status') || '',
      include_deleted: url.searchParams.get('include_deleted') === '1',
    }) as T;
  }
  if (pathname === '/api/countdowns' && method === 'POST') {
    return { countdown: createCountdown(db, body) } as T;
  }
  const cdRestoreMatch = pathname.match(/^\/api\/countdowns\/(\d+)\/restore$/);
  if (cdRestoreMatch && method === 'POST') {
    const countdown = restoreCountdown(db, Number(cdRestoreMatch[1]));
    if (!countdown) throw new Error('Countdown not found');
    return { restored: true, countdown } as T;
  }
  const cdCheckinMatch = pathname.match(/^\/api\/countdowns\/(\d+)\/checkin$/);
  if (cdCheckinMatch && method === 'POST') {
    return checkinCountdown(db, Number(cdCheckinMatch[1]), body) as T;
  }
  const cdToTaskMatch = pathname.match(/^\/api\/countdowns\/(\d+)\/to-task$/);
  if (cdToTaskMatch && method === 'POST') {
    return createTaskFromCountdown(db, Number(cdToTaskMatch[1]), body) as T;
  }
  const cdMatch = pathname.match(/^\/api\/countdowns\/(\d+)$/);
  if (cdMatch && method === 'PATCH') {
    const countdown = updateCountdown(db, Number(cdMatch[1]), body);
    if (!countdown) throw new Error('Countdown not found');
    return { countdown } as T;
  }
  if (cdMatch && method === 'DELETE') {
    const id = Number(cdMatch[1]);
    const hard = url.searchParams.get('hard') === '1';
    const ok = deleteCountdown(db, id, { hard });
    if (!ok) throw new Error('Countdown not found');
    return { deleted: true, soft_deleted: !hard, hard, id } as T;
  }

  // === NOTIFICATIONS ===
  if (pathname === '/api/notifications/pending' && method === 'GET') {
    const todayStr = url.searchParams.get('date') ? validateDateStr(url.searchParams.get('date'), 'date') : getLocalToday();
    const settings = getAllSettings(db);
    const enabled = settings.notifications_enabled !== '0';
    const dueCountdowns = enabled ? listDueCountdowns(db, todayStr) : [];
    const pendingMemos = enabled ? listPendingReviewMemos(db, todayStr) : [];
    const items: any[] = [];
    for (const c of dueCountdowns) {
      const daysTxt =
        c.days_remaining < 0
          ? `已超期 ${Math.abs(c.days_remaining)} 天`
          : c.days_remaining === 0
            ? '今天到期'
            : `还剩 ${c.days_remaining} 天`;
      items.push({
        dedupe_key: `countdown:${c.id}:${c.due_date || todayStr}`,
        kind: 'countdown',
        sub_kind: c.kind,
        urgency: c.urgency,
        title: c.title,
        summary: `[${c.group_tag || '倒计时'}] ${daysTxt}（${c.due_date || ''}）`,
        due_date: c.due_date,
        days_remaining: c.days_remaining,
        entity_id: c.id,
        jump_view: 'countdowns',
      });
    }
    for (const m of pendingMemos) {
      const reasonTxt = m.due_reason === 'scheduled_remind' ? `到达复查日 ${m.due_date}` : `已滞留 ${m.stale_days} 天未处理`;
      items.push({
        dedupe_key: `memo:${m.id}:${m.due_date || todayStr}`,
        kind: 'memo',
        sub_kind: m.due_reason,
        urgency: m.due_reason === 'scheduled_remind' ? 'due_today' : 'soon',
        title: m.title || String(m.content || '').slice(0, 28),
        summary: reasonTxt,
        due_date: m.due_date,
        days_remaining: 0,
        entity_id: m.id,
        jump_view: 'memos',
      });
    }
    return {
      ok: true,
      enabled,
      generated_at: new Date().toISOString(),
      today: todayStr,
      count: items.length,
      countdowns_count: dueCountdowns.length,
      memos_count: pendingMemos.length,
      items,
    } as T;
  }

  // === PLANNING ===
  if (pathname === '/api/routines' && method === 'GET') {
    const refDate = url.searchParams.get('date') || getLocalToday();
    return { routines: getHydratedRoutines(db, refDate) } as T;
  }
  if (pathname === '/api/routines' && method === 'POST') {
    return { routine: upsertRoutine(db, { ...body, id: undefined }) } as T;
  }
  const routineMatch = pathname.match(/^\/api\/routines\/(\d+)$/);
  if (routineMatch && method === 'PATCH') {
    return { routine: upsertRoutine(db, { ...body, id: Number(routineMatch[1]) }) } as T;
  }
  if (routineMatch && method === 'DELETE') {
    const id = Number(routineMatch[1]);
    const info = db.prepare('DELETE FROM routines WHERE id = ?').run(id);
    if (info.changes === 0) throw new Error('Routine not found');
    return { deleted: true, id } as T;
  }

  if (pathname === '/api/plans' && method === 'GET') {
    const horizon = (url.searchParams.get('horizon') || '').trim();
    const status = (url.searchParams.get('status') || '').trim();
    return { plans: getHydratedPlans(db, { horizon, status }) } as T;
  }
  if (pathname === '/api/plans' && method === 'POST') {
    return { plan: upsertPlan(db, { ...body, id: undefined }) } as T;
  }
  const planScheduleMatch = pathname.match(/^\/api\/plans\/(\d+)\/schedule$/);
  if (planScheduleMatch && method === 'POST') {
    const date = body.date ? validateDateStr(body.date, 'date') : getLocalToday();
    return scheduleSinglePlanAsDraft(db, Number(planScheduleMatch[1]), date, body) as T;
  }
  const planMatch = pathname.match(/^\/api\/plans\/(\d+)$/);
  if (planMatch && method === 'PATCH') {
    const plan = upsertPlan(db, { ...body, id: Number(planMatch[1]) });
    syncCountdownsFromPlan(db, Number(planMatch[1]));
    return { plan } as T;
  }
  if (planMatch && method === 'DELETE') {
    const id = Number(planMatch[1]);
    const info = db.prepare('DELETE FROM plans WHERE id = ?').run(id);
    if (info.changes === 0) throw new Error('Plan not found');
    return { deleted: true, id } as T;
  }

  if (pathname === '/api/planning/summary' && method === 'GET') {
    const date = url.searchParams.get('date') ? validateDateStr(url.searchParams.get('date'), 'date') : getLocalToday();
    return getPlanningSummary(db, date) as T;
  }
  if (pathname === '/api/planning/generate-draft' && method === 'POST') {
    const date = body.date ? validateDateStr(body.date, 'date') : getLocalToday();
    return generateDayDraft(db, date, body) as T;
  }
  if (pathname === '/api/planning/generate-week' && method === 'POST') {
    const startDate = body.start_date || body.date || getLocalToday();
    return generateRangeDraft(db, startDate, body.days || 7, body) as T;
  }
  if (pathname === '/api/planning/rollover' && method === 'GET') {
    const date = url.searchParams.get('date') ? validateDateStr(url.searchParams.get('date'), 'date') : getLocalToday();
    const lookback = Number(url.searchParams.get('days') || 7);
    return getRolloverCandidates(db, date, lookback) as T;
  }
  if (pathname === '/api/planning/rollover' && method === 'POST') {
    return rolloverTasks(db, body) as T;
  }
  if (pathname === '/api/planning/confirm' && method === 'POST') {
    return confirmDraftTasks(db, body) as T;
  }
  if (pathname === '/api/planning/discard' && method === 'POST') {
    return discardDraftTasks(db, body) as T;
  }

  // === ANALYTICS (INTERVAL UNION) ===
  if (pathname === '/api/analytics' && method === 'GET') {
    const start = url.searchParams.get('start') || '2024-04-01';
    const end = url.searchParams.get('end') || '2099-12-31';
    const rows = db
      .prepare(`
        SELECT date, title, start_min, end_min, duration_min, status, category_code, sub_category, extra_tags, plan_id
        FROM tasks
        WHERE deleted_at IS NULL AND date >= ? AND date <= ? AND confirm_state != 'draft'
      `)
      .all(start, end);
    const cats = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all();
    const plans = db.prepare('SELECT id, title, horizon, category_code, status, start_date, target_date FROM plans').all();
    return computeAnalyticsReport(rows, cats, { start, end, plans }) as T;
  }

  // === AI CONTEXT, SESSIONS, PROPOSALS & CHAT ===
  if (pathname === '/api/ai/context' && method === 'GET') {
    return buildAiContext(db, url.searchParams.get('date'), url.searchParams.get('days')) as T;
  }
  if (pathname === '/api/ai/cli/status' && method === 'GET') {
    return getOfflineCliStatus(db) as T;
  }
  if (pathname === '/api/ai/history' && method === 'GET') {
    const reqSid = (url.searchParams.get('session_id') || '').trim();
    const session = reqSid ? getAiSessionById(db, reqSid) : getLatestAiSession(db);
    const messages = session ? getSessionMessages(db, session.id) : [];
    return { session, messages, sessions: listAiSessions(db) } as T;
  }
  if (pathname === '/api/ai/sessions' && method === 'POST') {
    const status = getOfflineCliStatus(db);
    const session = createAiSession(db, {
      provider: 'http',
      model: body.model !== undefined ? body.model : status.http.model,
      title: body.title || '日程规划对话',
    });
    return { session, messages: [], sessions: listAiSessions(db) } as T;
  }
  const aiSessionMatch = pathname.match(/^\/api\/ai\/sessions\/([a-zA-Z0-9_-]+)$/);
  if (aiSessionMatch && method === 'DELETE') {
    const id = aiSessionMatch[1];
    const info = db.prepare('DELETE FROM ai_sessions WHERE id = ?').run(id);
    if (info.changes === 0) throw new Error('Session not found');
    return { deleted: true, id } as T;
  }

  if (pathname === '/api/ai/proposals' && method === 'GET') {
    const status = url.searchParams.get('status') || 'pending';
    const sessionId = url.searchParams.get('session_id') || '';
    const proposals = listAiProposals(db, { status, sessionId, limit: url.searchParams.get('limit') || 100 });
    return { count: proposals.length, proposals } as T;
  }
  if (pathname === '/api/ai/proposals/batch' && method === 'POST') {
    return batchDecideProposals(db, body, executeApprovedDispatch) as T;
  }
  const propApproveMatch = pathname.match(/^\/api\/ai\/proposals\/(\d+)\/approve$/);
  if (propApproveMatch && method === 'POST') {
    const patch = body && typeof body.payload === 'object' ? body.payload : null;
    return approveAiProposal(db, Number(propApproveMatch[1]), executeApprovedDispatch, { payloadPatch: patch }) as T;
  }
  const propRejectMatch = pathname.match(/^\/api\/ai\/proposals\/(\d+)\/reject$/);
  if (propRejectMatch && method === 'POST') {
    return rejectAiProposal(db, Number(propRejectMatch[1])) as T;
  }
  const propMatch = pathname.match(/^\/api\/ai\/proposals\/(\d+)$/);
  if (propMatch && method === 'PATCH') {
    const patch = body && typeof body.payload === 'object' ? body.payload : body;
    return { proposal: updateAiProposal(db, Number(propMatch[1]), patch) } as T;
  }

  if (pathname === '/api/ai/chat' && method === 'POST') {
    return (await runOfflineHttpChat(db, {
      message: body.message,
      date: body.date || getLocalToday(),
      days: body.days,
      model: body.model,
      session_id: body.session_id,
      dry_run: body.dry_run,
    })) as T;
  }
  if (pathname === '/api/ai/ingest' && method === 'POST') {
    if (body.dry_run) return ingestTasks(db, body, 'ai_chat') as T;
    return stageAiActions(db, [{ target: 'core_schedule', ...body }], { source: 'api_ingest', edition: EDITION }) as T;
  }
  if (pathname === '/api/ai/dispatch' && method === 'POST') {
    const actions = Array.isArray(body.actions) ? body.actions : [];
    const isAllDryRun = Boolean(body.dry_run) || (actions.length > 0 && actions.every((a: any) => Boolean(a && a.dry_run)));
    if (isAllDryRun) return dispatchAiActions(db, body, moduleHandlers) as T;
    const incomingActions = actions.length > 0 ? actions : [{ target: 'core_schedule', ...body }];
    return stageAiActions(db, incomingActions, { source: 'api_dispatch', edition: EDITION }) as T;
  }

  if (pathname === '/api/import' && method === 'POST') {
    return importJsonExportBundle(db, body) as T;
  }

  if (pathname === '/api/export' && method === 'GET') {
    const format = url.searchParams.get('format') === 'md' ? 'md' : 'json';
    const exp = buildExportContent(db, format, url.searchParams.get('start') || '2024-01-01', url.searchParams.get('end') || '2099-12-31');
    return (format === 'md' ? exp.content : JSON.parse(exp.content)) as T;
  }

  throw new Error(`Unsupported offline API route: ${method} ${pathname}`);
}
