import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StickyNote } from 'lucide-react';
import { L } from '../lib/edition';
import { apiFetch } from '../lib/api';
import { catOptionLabel, catShortLabel } from '../lib/date';
import type { Category, Memo, Task } from '../lib/types';

type SearchScope = 'all' | 'tasks' | 'memos';
type MemoArchiveScope = 'all' | '0' | '1';

interface SearchViewProps {
  categories: Category[];
  catMap: Map<string, Category>;
  presetTags?: string[];
  refreshKey?: number;
  isDark: boolean;
  onJumpDate: (date: string) => void;
  onEditMemo: (memo: Memo) => void;
  onOpenMemos: () => void;
}

function highlightText(text: string, tokens: string[]) {
  if (!text || tokens.length === 0) return text;
  const escaped = tokens
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return text;
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-[var(--amber-soft)] text-[var(--fg)] rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function SearchView({
  categories,
  catMap,
  presetTags = [],
  refreshKey = 0,
  isDark,
  onJumpDate,
  onEditMemo,
  onOpenMemos,
}: SearchViewProps) {
  const [scope, setScope] = useState<SearchScope>('all');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState('');
  const [memoTag, setMemoTag] = useState('');
  const [memoArchived, setMemoArchived] = useState<MemoArchiveScope>('all');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [taskTotal, setTaskTotal] = useState<number | null>(null);
  const [memoTotal, setMemoTotal] = useState<number | null>(null);
  const [memoLimit, setMemoLimit] = useState(80);
  const [results, setResults] = useState<Task[]>([]);
  const [memoResults, setMemoResults] = useState<Memo[]>([]);
  const [expandedMemoIds, setExpandedMemoIds] = useState<Set<number>>(new Set());
  const hasSearchedRef = useRef(false);

  const queryTokens = useMemo(
    () => q.trim().split(/\s+/).filter(Boolean).slice(0, 6),
    [q]
  );

  const memoTagOptions = useMemo(() => {
    const merged: string[] = [];
    for (const pt of presetTags) {
      if (pt && !merged.includes(pt)) merged.push(pt);
    }
    for (const m of memoResults) {
      for (const tg of m.tags || []) {
        if (tg && !merged.includes(tg)) merged.push(tg);
      }
    }
    return merged;
  }, [presetTags, memoResults]);

  const executeSearch = useCallback(
    async (nextMemoLimit = 80) => {
      hasSearchedRef.current = true;
      const shouldSearchTasks = scope !== 'memos';
      const shouldSearchMemos = scope === 'memos' || (scope === 'all' && !status);

      const taskParams = new URLSearchParams();
      if (q.trim()) taskParams.set('q', q.trim());
      if (cat) taskParams.set('category', cat);
      if (status) taskParams.set('status', status);
      if (start) taskParams.set('start', start);
      if (end) taskParams.set('end', end);
      taskParams.set('limit', '120');

      const memoParams = new URLSearchParams();
      if (q.trim()) memoParams.set('q', q.trim());
      if (cat) memoParams.set('category', cat);
      if (memoTag) memoParams.set('tag', memoTag);
      if (start) memoParams.set('start', start);
      if (end) memoParams.set('end', end);
      memoParams.set('archived', memoArchived);
      memoParams.set('limit', String(nextMemoLimit));

      const [taskRes, memoRes] = await Promise.all([
        shouldSearchTasks
          ? apiFetch<{ total: number; tasks: Task[] }>(`/api/tasks?${taskParams.toString()}`)
          : Promise.resolve(null),
        shouldSearchMemos
          ? apiFetch<{ total: number; memos: Memo[] }>(`/api/memos?${memoParams.toString()}`)
          : Promise.resolve(null),
      ]);

      if (taskRes) {
        setTaskTotal(taskRes.total);
        setResults(taskRes.tasks);
      } else {
        setTaskTotal(null);
        setResults([]);
      }

      if (memoRes) {
        setMemoTotal(memoRes.total);
        setMemoResults(memoRes.memos);
      } else {
        setMemoTotal(null);
        setMemoResults([]);
      }
    },
    [scope, q, cat, status, memoTag, memoArchived, start, end]
  );

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setMemoLimit(80);
    await executeSearch(80);
  };

  useEffect(() => {
    if (refreshKey > 0 && hasSearchedRef.current) {
      void executeSearch(memoLimit);
    }
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleExpandMemo = (id: number) => {
    setExpandedMemoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div id="view-search" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Scrollable Results Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
        {taskTotal === null && memoTotal === null && (
          <div className="cc-card p-8 text-center flex flex-col items-center gap-1.5 cc-t-ui text-[var(--fg-muted)]">
            <div>{L('在下方输入关键词、分类或日期范围检索历史日程与备忘', 'Enter keywords, category, or date range below to search')}</div>
            <div className="cc-t-meta">{L('支持多词空格 AND 检索、标签筛选与归档备忘联查', 'Supports space-separated AND search, tag filters, and archived memos')}</div>
          </div>
        )}
        {(taskTotal !== null || memoTotal !== null) && results.length === 0 && memoResults.length === 0 && (
          <div className="cc-card p-8 text-center cc-t-ui text-[var(--fg-muted)]">{L('未找到匹配的历史记录', 'No matching records found')}</div>
        )}

        {/* Memo Matches */}
        {memoResults.length > 0 && (
          <div className="mb-4 flex flex-col gap-2">
            <div className="cc-t-h2 flex items-center gap-1.5">
              <StickyNote className="w-4 h-4 text-[var(--primary)]" /> {L('备忘录命中', 'Memos')} ({memoTotal ?? memoResults.length})
            </div>
            {memoResults.map((m) => {
              const catObj = m.category_code ? catMap.get(m.category_code) : undefined;
              const isLong = m.content.split(/\r?\n/).length > 4 || m.content.length > 220;
              const isExpanded = expandedMemoIds.has(m.id);
              return (
                <div key={m.id} className="cc-card p-2.5 flex items-start justify-between gap-2.5">
                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[0.62rem] px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] font-semibold">
                        {L('备忘', 'Memo')}
                      </span>
                      {m.pinned && (
                        <span className="text-[0.62rem] px-1.5 py-0.5 rounded border border-[var(--primary)]/50 text-[var(--primary)]">
                          {L('置顶', 'Pinned')}
                        </span>
                      )}
                      {m.archived && (
                        <span className="text-[0.62rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)]">
                          {L('已归档', 'Archived')}
                        </span>
                      )}
                      {catObj && (
                        <span
                          title={`#${catObj.code} · ${catObj.name}`}
                          style={{
                            backgroundColor: isDark ? catObj.color_dark : catObj.color_light,
                            borderColor: catObj.accent,
                            color: isDark ? '#f8fafc' : '#1e293b',
                          }}
                          className="text-[0.62rem] px-1.5 py-0.5 rounded border font-semibold"
                        >
                          {catShortLabel(catObj.code, catObj.name)}
                        </span>
                      )}
                      {m.date && <span className="cc-t-meta tabular-nums">{m.date}</span>}
                      {m.title && <strong className="cc-t-item">{highlightText(m.title, queryTokens)}</strong>}
                    </div>
                    <div
                      className={`cc-t-ui text-[var(--fg-muted)] whitespace-pre-wrap break-words ${
                        isLong && !isExpanded ? 'line-clamp-4' : ''
                      }`}
                    >
                      {highlightText(m.content, queryTokens)}
                    </div>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() => toggleExpandMemo(m.id)}
                        className="self-start text-[0.64rem] text-[var(--primary)] bg-transparent border-0 p-0 cursor-pointer"
                      >
                        {isExpanded ? L('收起正文', 'Collapse') : L('展开全文', 'Expand')}
                      </button>
                    )}
                    {m.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap cc-t-meta">
                        {m.tags.map((tg) => (
                          <button
                            key={tg}
                            type="button"
                            onClick={() => {
                              setScope('memos');
                              setMemoTag(tg);
                            }}
                            className="bg-transparent border-0 p-0 text-[var(--fg-muted)] hover:text-[var(--primary)] cursor-pointer"
                          >
                            #{tg}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => onEditMemo(m)} className="cc-btn">{L('编辑', 'Edit')}</button>
                    {m.date && (
                      <button type="button" onClick={() => onJumpDate(m.date!)} className="cc-btn">{L('跳转', 'Go')}</button>
                    )}
                  </div>
                </div>
              );
            })}
            {memoTotal !== null && memoResults.length < memoTotal && (
              <button
                type="button"
                onClick={() => {
                  const nextLim = memoLimit + 80;
                  setMemoLimit(nextLim);
                  void executeSearch(nextLim);
                }}
                className="cc-btn self-center"
              >
                {L(`加载更多备忘（${memoResults.length}/${memoTotal}）`, `Load more memos (${memoResults.length}/${memoTotal})`)}
              </button>
            )}
          </div>
        )}

        {/* Task Matches */}
        {results.length > 0 && (
          <div className="flex flex-col gap-2">
            {memoResults.length > 0 && <div className="cc-t-h2">{L('日程命中', 'Tasks')} ({taskTotal ?? results.length})</div>}
            {results.map((t) => {
              const catObj = t.category_code ? catMap.get(t.category_code) : undefined;
              return (
                <div key={t.id} className="cc-card p-2.5 flex items-start justify-between gap-2.5">
                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="cc-t-ui font-bold text-[var(--primary)] tabular-nums">{t.date}</span>
                      <span className="cc-t-meta">
                        {t.start_time ? `${t.start_time}-${t.end_time}` : L('未排期', 'Unscheduled')}
                      </span>
                      {catObj && (
                        <span
                          title={`#${catObj.code} · ${catObj.name}`}
                          style={{
                            backgroundColor: isDark ? catObj.color_dark : catObj.color_light,
                            borderColor: catObj.accent,
                            color: isDark ? '#f8fafc' : '#1e293b',
                          }}
                          className="text-[0.62rem] px-1.5 py-0.5 rounded border font-semibold"
                        >
                          {catShortLabel(catObj.code, catObj.name)}
                        </span>
                      )}
                      {t.sub_category && (
                        <span className="text-[0.62rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)]">
                          #{t.sub_category}
                        </span>
                      )}
                      <span>{t.status === 'done' ? '✅' : t.status === 'cancelled' ? '🚫' : '⬜'}</span>
                      <strong className="cc-t-item">{highlightText(t.title, queryTokens)}</strong>
                    </div>
                    {t.notes && (
                      <div className="cc-t-ui text-[var(--fg-muted)] whitespace-pre-line">
                        {highlightText(t.notes, queryTokens)}
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => onJumpDate(t.date)} className="cc-btn shrink-0">{L('跳转', 'Go')}</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Bottom Docked Toolbar (2 rows) */}
      <form onSubmit={runSearch} className="shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-1.5 flex flex-col gap-1.5">
        {/* Row 1: Search Input + Hit Summary + Submit */}
        <div className="flex items-center gap-1.5 min-w-0">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={L('搜索历史任务、备忘、标签或备注（空格分词 AND）…', 'Search tasks, memos, tags, or notes...')}
            className="cc-input !py-1 !px-2 !text-[0.72rem] flex-1 min-w-0"
          />
          {(taskTotal !== null || memoTotal !== null) && (
            <span className="cc-t-meta shrink-0 tabular-nums">
              {taskTotal !== null ? L(`${taskTotal}日程`, `${taskTotal}t`) : ''}
              {taskTotal !== null && memoTotal !== null ? '·' : ''}
              {memoTotal !== null ? L(`${memoTotal}备忘`, `${memoTotal}m`) : ''}
            </span>
          )}
          <button type="submit" className="cc-btn cc-btn-primary !py-1 !px-3 !text-[0.72rem] shrink-0">{L('搜索', 'Search')}</button>
        </div>

        {/* Row 2: Scope Pills + Filters */}
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto">
          <div className="flex items-center gap-1 shrink-0">
            {([
              { id: 'all', label: L('全部', 'All') },
              { id: 'tasks', label: L('日程', 'Tasks') },
              { id: 'memos', label: L('备忘', 'Memos') },
            ] as const).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setScope(pill.id)}
                className={`cc-btn !py-0.5 !px-2 !text-[0.68rem] ${
                  scope === pill.id
                    ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                    : ''
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0 max-w-[6rem]">
            <option value="">{L('分类', 'Category')}</option>
            <option value="UNCATEGORIZED">{L('未分类', 'Uncategorized')}</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>{catOptionLabel(c.code, c.name)}</option>
            ))}
          </select>
          {scope !== 'memos' && (
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0">
              <option value="">{L('状态', 'Status')}</option>
              <option value="done">{L('已完成', 'Done')}</option>
              <option value="todo">{L('待完成', 'To Do')}</option>
              <option value="cancelled">{L('已取消', 'Cancelled')}</option>
            </select>
          )}
          {scope !== 'tasks' && (
            <>
              <select value={memoTag} onChange={(e) => setMemoTag(e.target.value)} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0 max-w-[6rem]" title={L('按备忘标签筛选', 'Filter by tag')}>
                <option value="">{L('#标签', '#Tag')}</option>
                <option value="UNTAGGED">{L('未打标签', 'Untagged')}</option>
                {memoTagOptions.map((tg) => (
                  <option key={tg} value={tg}>#{tg}</option>
                ))}
              </select>
              <select value={memoArchived} onChange={(e) => setMemoArchived(e.target.value as MemoArchiveScope)} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0" title={L('备忘归档状态', 'Archive status')}>
                <option value="all">{L('含归档', 'All')}</option>
                <option value="0">{L('仅活跃', 'Active')}</option>
                <option value="1">{L('仅归档', 'Archived')}</option>
              </select>
            </>
          )}
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} title={L('开始日期', 'Start date')} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0" />
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} title={L('结束日期', 'End date')} className="cc-input !py-0.5 !px-1.5 !text-[0.68rem] shrink-0" />
          <button
            type="button"
            onClick={onOpenMemos}
            title={L('打开备忘录', 'Open Memos')}
            className="cc-btn cc-btn-ghost !py-0.5 !px-1.5 !text-[0.68rem] text-[var(--primary)] ml-auto shrink-0"
          >
            <StickyNote className="w-3 h-3" /> {L('备忘录', 'Memos')}
          </button>
        </div>
      </form>
    </div>
  );
}
