declare module '*.md?raw' {
  const content: string;
  export default content;
}

declare module '*/core/schema.mjs' {
  export const DEFAULT_CATEGORIES: Array<Record<string, any>>;
  export const GLOBAL_DEFAULT_CATEGORIES: Array<Record<string, any>>;
  export const CATEGORY_PRESETS: Array<{
    id: string;
    name: string;
    description: string;
    categories: Array<Record<string, any>>;
  }>;
  export const GLOBAL_CATEGORY_PRESETS: Array<{
    id: string;
    name: string;
    description: string;
    categories: Array<Record<string, any>>;
  }>;
  export const EW_SUBCATEGORY_PRESETS: string[];
  export const DEFAULT_SETTINGS: Record<string, string>;
  export function deriveCategoryColors(accentHex?: string): { accent: string; color_light: string; color_dark: string };
  export function getCategoryUsageMap(db: any): Map<string, number>;
  export function initSchema(db: any, opts?: { defaultPreset?: string; edition?: string }): void;
  export function getAllSettings(db: any): Record<string, string>;
  export function updateSettings(db: any, patch?: Record<string, any>): Record<string, string>;
  export function getLocalToday(refDate?: Date): string;
  export function getLocalNowMinutes(refDate?: Date): number;
  export function getLocalTimestamp(refDate?: Date): string;
  export function formatMinutes(min: number | null | undefined): string | null;
  export function parseTimeToMinutes(str: string | null | undefined): number | null;
}

declare module '*/core/parser.mjs' {
  export function parseQuickTaskText(text: string, opts?: { edition?: string }): Record<string, any>;
  export function inferEwSubCategory(title?: string, extraTags?: string[]): string;
}

declare module '*/core/planning.mjs' {
  export function addDaysLocal(dateStr: string, deltaDays: number): string;
  export function autoScheduleTask(db: any, id: number, opts?: Record<string, any>): Record<string, any>;
  export function computeFreeSlots(tasks: any[], opts?: Record<string, any>): any[];
  export function confirmDraftTasks(db: any, body?: Record<string, any>): Record<string, any>;
  export function createValidationError(message: string): Error & { status?: number };
  export function discardDraftTasks(db: any, body?: Record<string, any>): Record<string, any>;
  export function findConflictsForInterval(db: any, date: string, startMin: number | null, endMin: number | null, opts?: Record<string, any>): any[];
  export function generateDayDraft(db: any, date: string, opts?: Record<string, any>): Record<string, any>;
  export function generateRangeDraft(db: any, startDate: string, days?: number, opts?: Record<string, any>): Record<string, any>;
  export function getDayWindow(db: any, date: string): Record<string, any>;
  export function getHydratedPlans(db: any, opts?: Record<string, any>): any[];
  export function getHydratedRoutines(db: any, refDate?: string): any[];
  export function getPlanningSummary(db: any, date: string): Record<string, any>;
  export function getRolloverCandidates(db: any, date: string, lookback?: number): Record<string, any>;
  export function hydrateTaskRow(row: any): any;
  export function rolloverTasks(db: any, body?: Record<string, any>): Record<string, any>;
  export function safeJsonParse<T>(str: string | null | undefined, fallback: T): T;
  export function scheduleSinglePlanAsDraft(db: any, planId: number, date: string, opts?: Record<string, any>): Record<string, any>;
  export function upsertPlan(db: any, payload: Record<string, any>): Record<string, any>;
  export function upsertRoutine(db: any, payload: Record<string, any>): Record<string, any>;
  export function validateCategoryCode(db: any, code: any): string | null;
  export function validateDateStr(str: any, fieldName?: string): string;
  export function validateTimeBounds(startMin: any, endMin: any): { start_min: number | null; end_min: number | null; duration_min: number | null };
}

declare module '*/core/memos.mjs' {
  export function listMemos(db: any, opts?: Record<string, any>): Record<string, any>;
  export function listPendingReviewMemos(db: any, todayStr?: string): any[];
  export function createMemo(db: any, body: Record<string, any>, source?: string): any;
  export function updateMemo(db: any, id: number, body: Record<string, any>): any;
  export function deleteMemo(db: any, id: number, opts?: { hard?: boolean }): boolean;
  export function restoreMemo(db: any, id: number): any;
  export function clearMemoTrash(db: any): { ok: boolean; deleted_count: number };
  export function batchMemos(db: any, body: Record<string, any>): { ok: boolean; action: string; count: number };
  export function manageMemoTag(db: any, body: Record<string, any>): { ok: boolean; action: string; affected_memos: number; preset_tags: string[] };
  export function snoozeMemo(db: any, id: number, body?: Record<string, any>): any;
  export function reviewMemo(db: any, id: number, body?: Record<string, any>): { ok: boolean; memo: any } | null;
  export function convertMemoToTask(db: any, id: number, body?: Record<string, any>): Record<string, any>;
}

declare module '*/core/countdowns.mjs' {
  export function listCountdowns(db: any, opts?: Record<string, any>): Record<string, any>;
  export function listDueCountdowns(db: any, todayStr?: string): any[];
  export function createCountdown(db: any, body: Record<string, any>): any;
  export function updateCountdown(db: any, id: number, body: Record<string, any>): any;
  export function deleteCountdown(db: any, id: number, opts?: { hard?: boolean }): boolean;
  export function restoreCountdown(db: any, id: number): any;
  export function checkinCountdown(db: any, id: number, body?: Record<string, any>): Record<string, any>;
  export function createTaskFromCountdown(db: any, id: number, body?: Record<string, any>): Record<string, any>;
  export function syncCountdownsFromTask(db: any, taskId: number): void;
  export function syncCountdownsFromPlan(db: any, planId: number): void;
}

declare module '*/ai/proposals.mjs' {
  export function approveAiProposal(db: any, id: number, executeFn: (actions: any[]) => any, opts?: Record<string, any>): Record<string, any>;
  export function batchDecideProposals(db: any, body: Record<string, any>, executeFn: (actions: any[]) => any): Record<string, any>;
  export function linkProposalsToMessage(db: any, proposalIds: number[], messageId: number): void;
  export function listAiProposals(db: any, opts?: Record<string, any>): any[];
  export function rejectAiProposal(db: any, id: number): Record<string, any>;
  export function stageAiActions(db: any, actions: any[], opts?: Record<string, any>): Record<string, any>;
  export function updateAiProposal(db: any, id: number, patch: Record<string, any>): any;
}

declare module '*/ai/router.mjs' {
  export function buildAiContext(db: any, date?: string | null, days?: string | number | null): Record<string, any>;
  export function dispatchAiActions(db: any, body: Record<string, any>, moduleHandlers?: Record<string, any>): Record<string, any>;
  export function ingestTasks(db: any, body: Record<string, any>, defaultSource?: string): Record<string, any>;
}

declare module '*/ai/query_tools.mjs' {
  export const MAX_QUERY_ROUNDS: number;
  export const MAX_QUERIES_PER_ROUND: number;
  export const READ_QUERY_TOOL_NAMES: readonly string[];
  export function normalizeQueryRequest(rawQueries: any): Array<{ tool: string; args: Record<string, any>; summary: string }>;
  export function executeReadQuery(db: any, query: Record<string, any>): Record<string, any>;
  export function executeReadQueries(db: any, queries: any): {
    results: Array<Record<string, any>>;
    traces: Array<{ tool: string; summary: string; hit_count: number; truncated: boolean; ok: boolean; error?: string }>;
  };
  export function formatQueryToolSpecForPrompt(edition?: string): string;
}

declare module '*/core/export_tags.mjs' {
  export function parseTagList(raw: any, opts?: { excludeCodes?: Iterable<string>; maxCount?: number }): string[];
  export function serializeTagList(raw: any, opts?: { excludeCodes?: Iterable<string>; maxCount?: number }): string;
  export function parseStringArray(raw: any): string[];
  export function parseSubtasks(raw: any): Array<{ text: string; done: boolean; category_code?: string | null }>;
  export function normalizeCategoryRecord(raw: any, fallbackSortOrder?: number): Record<string, any> | null;
  export function normalizeExportTask(task: any): any;
  export function normalizeExportMemo(memo: any): any;
  export function buildJsonExportPayload(input?: Record<string, any>): Record<string, any>;
  export function buildMarkdownExport(tasks?: any[], rangeLabel?: string, opts?: { memos?: any[] }): string;
  export function importJsonExportBundle(db: any, rawBundle: any, opts?: { dedupe?: boolean }): {
    ok: boolean;
    imported: Record<string, number>;
    updated: Record<string, number>;
    skipped: Record<string, number>;
  };
}

declare module '*/core/time_stats.mjs' {
  export function mergeTimeIntervals(intervals?: Array<{ start_min: number; end_min: number }>): Array<{ start_min: number; end_min: number }>;
  export function sumMergedMinutes(intervals?: Array<{ start_min: number; end_min: number }>): number;
  export function extractTaskInterval(task: any): {
    hasInterval: boolean;
    start_min?: number;
    end_min?: number;
    raw_minutes: number;
    untimed_minutes: number;
  };
  export function computeTasksDurationStats(tasks?: any[]): {
    total_minutes: number;
    raw_minutes: number;
    overlap_minutes: number;
    byDate: Map<string, {
      date: string;
      task_count: number;
      done_count: number;
      total_minutes: number;
      raw_minutes: number;
      overlap_minutes: number;
    }>;
  };
  export function computeDayOccupancy(tasks?: any[], opts?: { includeDrafts?: boolean }): Record<string, any>;
  export function computeAnalyticsReport(tasks?: any[], categories?: any[], opts?: { start?: string; end?: string; plans?: any[] }): Record<string, any>;
  export function computeQueryStatsFromTasks(tasks?: any[], opts?: { groupBy?: string; limit?: number }): Record<string, any>;
  export function computeTaskSummaryByMonthCategory(tasks?: any[], opts?: { limit?: number }): Record<string, any>;
}
