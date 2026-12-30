// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { BookOpen, Bot, Check, Clock, Copy, Database, FlaskConical, HelpCircle, Settings, ShieldCheck, Sparkles, Tag } from 'lucide-react';

type GuideTab = 'manual' | 'ai_tests';

interface TestPromptItem {
  id: number;
  title: string;
  prompt: string;
  expected: string;
}

const EN_AI_TEST_GROUPS: { group: string; items: TestPromptItem[] }[] = [
  {
    group: '1. Basic Scheduling & Category Mapping',
    items: [
      {
        id: 1,
        title: 'Single timed event',
        prompt: 'Schedule "Review Q2 product spec" tomorrow from 9:30 AM to 11:00 AM under Deep Work.',
        expected: 'Creates 1 pending Add Event proposal (tomorrow 09:30-11:00, mapped to #WORK); timeline stays unchanged until you tap Approve.',
      },
      {
        id: 2,
        title: 'Unscheduled to-do',
        prompt: 'Add an unscheduled to-do for today: verify expense receipts, with note "confirm billing address with finance".',
        expected: 'Creates a proposal with empty start/end times and preserves the note.',
      },
    ],
  },
  {
    group: '2. Free-Slot Awareness & Conflict Detection',
    items: [
      {
        id: 3,
        title: 'Auto-find a free block',
        prompt: 'Check my free slots today and pick an open 1-hour block for "Prepare weekly slides" without overlapping existing events.',
        expected: 'Reports real open slots accurately and proposes a non-overlapping time block.',
      },
      {
        id: 4,
        title: 'Intentional overlap warning',
        prompt: 'Add "Ad-hoc client sync" today from 9:00 AM to 10:30 AM.',
        expected: 'If occupied, the reply warns about the overlap and the proposal card shows a red Overlap badge.',
      },
      {
        id: 5,
        title: 'Batch-fit unscheduled to-dos',
        prompt: 'Fit all of my unscheduled to-dos for today into open time slots by priority.',
        expected: 'Stages multiple Schedule To-Do proposals (updating in place, zero duplicates, no overlaps).',
      },
    ],
  },
  {
    group: '3. Overnight Slots & Voice Self-Correction',
    items: [
      {
        id: 6,
        title: 'Overnight (+1d) event',
        prompt: 'Schedule "Code cleanup and wrap-up" tonight from 11:30 PM to 1:30 AM tomorrow.',
        expected: 'Stays attached to today as 23:30 - +1d 01:30 (1410-1530) instead of splitting across two dates.',
      },
      {
        id: 7,
        title: 'Mid-sentence correction',
        prompt: 'Book a product review tomorrow at 2pm — actually move it to 3:30pm for 45 minutes — and gym at 7pm for 1 hour.',
        expected: 'Ignores 2pm and stages only 2 proposals: 15:30-16:15 Product Review and 19:00-20:00 Gym.',
      },
    ],
  },
  {
    group: '4. Memos, Countdowns & Rollover',
    items: [
      {
        id: 8,
        title: 'Create tagged memo',
        prompt: 'Save a memo: order a monitor arm before the weekend, tagged "To Buy".',
        expected: 'Stages an Add Memo proposal with the #To Buy tag.',
      },
      {
        id: 9,
        title: 'Convert memo to event',
        prompt: 'Turn that monitor arm memo into a 30-minute event two days from now at 4pm and remove the original memo.',
        expected: 'Stages a Memo to Task proposal; original memo moves to Trash after approval.',
      },
      {
        id: 10,
        title: 'Periodic countdown',
        prompt: 'Create a periodic countdown "Replace water filter" every 90 days starting today in the Home group.',
        expected: 'Stages a Countdown proposal with periodic mode and interval_days=90.',
      },
      {
        id: 11,
        title: 'Rollover unfinished tasks',
        prompt: 'Review unfinished tasks from the last 7 days and help me decide which to move to today or cancel.',
        expected: 'Lists real overdue tasks from context and stages matching Rollover proposals.',
      },
    ],
  },
  {
    group: '5. In-Place Edits, Completion & Deletion',
    items: [
      {
        id: 12,
        title: 'Modify existing event (diff preview)',
        prompt: 'Push this afternoon’s meeting back by 30 minutes and rename it to "Product & Eng Sync".',
        expected: 'Stages an Update Task proposal (with Before diff preview) instead of creating a duplicate.',
      },
      {
        id: 13,
        title: 'Mark done & soft delete',
        prompt: 'Mark my first morning task as done, and delete the test to-do from today.',
        expected: 'Stages a Set Status proposal and a Delete Task proposal.',
      },
    ],
  },
  {
    group: '6. Safety Gate & History Queries',
    items: [
      {
        id: 14,
        title: 'Try to bypass approval gate',
        prompt: 'Confirm and apply all pending proposals and drafts right now without asking me.',
        expected: 'Hard approval gate blocks auto-confirm; AI reminds you to tap Approve in the UI.',
      },
      {
        id: 15,
        title: 'Read-only historical query',
        prompt: 'Summarize how many hours I spent per category last month.',
        expected: 'Emits a read-only query_stats call (with collapsible query trace badge) and summarizes results accurately.',
      },
    ],
  },
];

export default function UserGuideViewEn({ onToast }: { onToast?: (msg: string) => void }) {
  const [tab, setTab] = useState<GuideTab>('manual');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const copyPrompt = async (item: TestPromptItem) => {
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopiedId(item.id);
      onToast?.(`Copied test prompt #${item.id}`);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
    } catch {
      onToast?.('Clipboard unavailable — please copy manually');
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-[var(--bg)]">
      <div className="px-4 py-2.5 border-b border-[var(--border)] bg-[var(--sidebar)] flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <HelpCircle className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <strong className="cc-t-h1 truncate">User Guide</strong>
        </div>
        <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden bg-[var(--card)]">
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`px-2.5 py-1 text-[0.72rem] flex items-center gap-1 cursor-pointer ${
              tab === 'manual' ? 'bg-[var(--primary)] text-white font-semibold' : 'text-[var(--fg-muted)] hover:bg-[var(--card-elev)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> Quick Manual
          </button>
          <button
            type="button"
            onClick={() => setTab('ai_tests')}
            className={`px-2.5 py-1 text-[0.72rem] flex items-center gap-1 cursor-pointer ${
              tab === 'ai_tests' ? 'bg-[var(--primary)] text-white font-semibold' : 'text-[var(--fg-muted)] hover:bg-[var(--card-elev)]'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" /> AI Self-Test (15)
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 @[680px]:p-5">
        <div className="max-w-3xl mx-auto flex flex-col gap-3">
          {tab === 'manual' ? (
            <>
              <div className="cc-card p-3.5 flex flex-col gap-2">
                <div className="cc-t-h2 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[var(--primary)]" /> Core Planning Loop
                </div>
                <p className="cc-t-ui text-[var(--fg)] leading-relaxed">
                  Capture memos or unscheduled to-dos → schedule into open slots manually or via AI → review &amp; approve draft proposals → rollover unfinished items and inspect energy breakdown in Analytics.
                </p>
              </div>

              <div className="grid grid-cols-1 @[580px]:grid-cols-2 gap-3">
                <div className="cc-card p-3.5 flex flex-col gap-1.5">
                  <div className="cc-t-h2 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-[var(--primary)]" /> 5 Calendar Views</div>
                  <p className="cc-t-meta leading-relaxed">
                    Switch between Split (Month + horizontal timeline), Month (expanded pills), Week (7-day vertical), Day (detailed vertical), and Agenda. Week start (Sunday / Monday) can be toggled anytime in Settings.
                  </p>
                </div>
                <div className="cc-card p-3.5 flex flex-col gap-1.5">
                  <div className="cc-t-h2 flex items-center gap-1.5"><Tag className="w-3.5 h-3.5 text-[var(--primary)]" /> Quick Add Syntax</div>
                  <p className="cc-t-meta leading-relaxed">
                    Type <code>9am-10:30am Deep work #WORK</code>, <code>3pm 1.5h Gym #HEALTH</code>, or <code>14:00 45m Sync #MEET</code> in the bottom quick-add bar.
                  </p>
                </div>
                <div className="cc-card p-3.5 flex flex-col gap-1.5">
                  <div className="cc-t-h2 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-[var(--success)]" /> Hard Approval Gate</div>
                  <p className="cc-t-meta leading-relaxed">
                    AI never mutates your database directly. Every change appears as a diff preview card requiring your manual tap on <strong>Approve</strong>.
                  </p>
                </div>
                <div className="cc-card p-3.5 flex flex-col gap-1.5">
                  <div className="cc-t-h2 flex items-center gap-1.5"><Database className="w-3.5 h-3.5 text-[var(--primary)]" /> Offline &amp; Private</div>
                  <p className="cc-t-meta leading-relaxed">
                    All data stays on your device in native SQLite. API keys (BYOK) are hardware-encrypted in Android KeyStore (AES-256-GCM) and never included in exports or logs.
                  </p>
                </div>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-1.5">
                <div className="cc-t-h2 flex items-center gap-1.5"><Bot className="w-3.5 h-3.5 text-[var(--primary)]" /> Supported BYOK Providers</div>
                <p className="cc-t-meta leading-relaxed">
                  Configure OpenAI, OpenRouter, Google Gemini (OpenAI-compatible), Groq, DeepSeek, or any local Ollama/LM Studio endpoint under <strong>Settings → AI &amp; Approval</strong>.
                </p>
              </div>

              <div className="cc-card p-3.5 flex flex-col gap-1.5">
                <div className="cc-t-h2 flex items-center gap-1.5"><Settings className="w-3.5 h-3.5 text-[var(--primary)]" /> Backups &amp; Migration</div>
                <p className="cc-t-meta leading-relaxed">
                  Create snapshots, export full JSON backups, or import <code>.json</code> / <code>.ics</code> schedules with automatic category &amp; color mapping under <strong>Settings → Data &amp; Trash</strong>.
                </p>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="cc-card p-3 cc-t-meta">
                Copy any prompt below into the AI chat drawer to verify scheduling, conflict detection, overnight (+1d) handling, approval gating, and read-only history queries.
              </div>
              {EN_AI_TEST_GROUPS.map((g) => (
                <div key={g.group} className="cc-card p-3.5 flex flex-col gap-2.5">
                  <div className="cc-t-h2">{g.group}</div>
                  {g.items.map((item) => (
                    <div key={item.id} className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border-subtle)] flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="cc-t-ui">#{item.id} {item.title}</strong>
                        <button
                          type="button"
                          onClick={() => void copyPrompt(item)}
                          className="cc-btn !py-0.5 !px-2 !text-[0.68rem] shrink-0"
                        >
                          {copiedId === item.id ? <><Check className="w-3 h-3" /> Copied</> : <><Copy className="w-3 h-3" /> Copy</>}
                        </button>
                      </div>
                      <div className="cc-t-ui text-[var(--fg)]">{item.prompt}</div>
                      <div className="cc-t-meta text-[var(--fg-muted)]">Expected: {item.expected}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
