// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import type { AiChatResult, AiPendingQuery, AiProvider } from './types';
import { isNativeOffline, offlineApiFetch, offlineExportData, offlineStreamAiChat } from './offline_engine';

export async function apiFetch<T = unknown>(url: string, opts: RequestInit = {}): Promise<T> {
  if (isNativeOffline()) {
    return offlineApiFetch<T>(url, opts);
  }
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }
  return data as T;
}

import { L } from './edition';

export interface StreamEventHandlers {
  onStatus?: (detail: string, elapsedMs?: number) => void;
  onThinking?: (text: string, elapsedMs?: number) => void;
  onResult?: (result: AiChatResult) => void;
  onError?: (message: string) => void;
}

export async function streamAiChat(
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
  if (isNativeOffline()) {
    return offlineStreamAiChat(payload, handlers);
  }
  const res = await fetch('/api/ai/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalResult: AiChatResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of chunk.split(/\r?\n/)) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (eventName === 'status') {
        handlers.onStatus?.(String(parsed.detail || L('处理中…', 'Working...')), Number(parsed.elapsedMs) || 0);
      } else if (eventName === 'thinking') {
        handlers.onThinking?.(String(parsed.text || ''), Number(parsed.elapsedMs) || 0);
      } else if (eventName === 'result') {
        finalResult = parsed as unknown as AiChatResult;
        handlers.onResult?.(finalResult);
      } else if (eventName === 'error') {
        const msg = String(parsed.error || L('AI 调用失败', 'AI request failed'));
        handlers.onError?.(msg);
        throw new Error(msg);
      }
    }
  }
  return finalResult;
}

export async function triggerChronoExport(format: 'md' | 'json'): Promise<void> {
  if (isNativeOffline()) {
    await offlineExportData(format);
    return;
  }
  const url = format === 'md' ? '/api/export?format=md' : '/api/export?format=json&full=1';
  window.open(url, '_blank');
}
