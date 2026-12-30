import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  Calendar,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  LayoutGrid,
  ListChecks,
  ListTodo,
  Lock,
  LockOpen,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { L } from '../lib/edition';
import { catOptionLabel, catShortLabel } from '../lib/date';
import type { Category, Memo, MemoSortMode } from '../lib/types';

type MemoFilterMode = 'active' | 'pending' | 'pinned' | 'dated' | 'archived';

interface MemosViewProps {
  selectedDate: string;
  memos: Memo[];
  memosTotal?: number;
  pendingReviewMemos?: Memo[];
  categories: Category[];
  catMap: Map<string, Category>;
  presetTags: string[];
  isDark: boolean;
  onCreateMemo: (payload: {
    title?: string;
    content: string;
    date?: string | null;
    category_code?: string | null;
    tags?: string[];
    pinned?: boolean;
  }) => Promise<void>;
  onEditMemo: (memo: Memo) => void;
  onTogglePin: (memo: Memo) => Promise<void>;
  onToggleArchive: (memo: Memo) => Promise<void>;
  onDeleteMemo: (memo: Memo) => Promise<void>;
  onConvertToTask: (memo: Memo) => Promise<void>;
  onConvertToSchedule: (memo: Memo) => void;
  onConvertToRoutine?: (memo: Memo) => void;
  onConvertToPlan?: (memo: Memo) => void;
  onConvertToCountdown?: (memo: Memo) => void;
  onSnoozeMemo: (memo: Memo, days: number) => Promise<void>;
  onReviewMemo?: (memo: Memo) => Promise<void>;
  onUpdateMemoContent?: (memo: Memo, nextContent: string) => Promise<void>;
  onBatchMemos?: (action: string, ids: number[], tag?: string) => Promise<void>;
  onManageTag?: (payload: { action: 'rename' | 'merge' | 'delete'; from_tag: string; to_tag?: string }) => Promise<void>;
  onLoadMoreMemos?: () => Promise<void>;
  onJumpDate: (date: string) => void;
}

const CHECKLIST_LINE_RE = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/;

function getChecklistStats(content: string): { total: number; done: number } {
  let total = 0;
  let done = 0;
  for (const line of String(content || '').split(/\r?\n/)) {
    const m = line.match(CHECKLIST_LINE_RE);
    if (m) {
      total++;
      if (m[2].toLowerCase() === 'x') done++;
    }
  }
  return { total, done };
}

function toggleChecklistLine(content: string, lineIndex: number): string {
  const lines = String(content || '').split(/\r?\n/);
  const line = lines[lineIndex];
  if (line === undefined) return content;
  const m = line.match(CHECKLIST_LINE_RE);
  if (!m) return content;
  const nextMark = m[2].toLowerCase() === 'x' ? ' ' : 'x';
  lines[lineIndex] = `${m[1]}[${nextMark}]${m[3]}`;
  return lines.join('\n');
}

function highlightInline(text: string, tokens: string[]) {
  if (!text || tokens.length === 0) return text;
  const escaped = tokens.filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return text;
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text.split(re).map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-[var(--amber-soft)] text-[var(--fg)] rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function getMatchSnippet(content: string, tokens: string[]): string | null {
  if (!tokens.length) return null;
  const lines = String(content || '').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (!ln) continue;
    const low = ln.toLowerCase();
    if (tokens.some((tok) => low.includes(tok.toLowerCase()))) return ln;
  }
  const firstLine = (lines.find((l) => l.trim()) || '').trim();
  if (firstLine.length > 68) {
    const low = firstLine.toLowerCase();
    const hit = tokens.find((tok) => low.includes(tok.toLowerCase()));
    if (hit) {
      const idx = low.indexOf(hit.toLowerCase());
      if (idx > 48) return `…${firstLine.slice(Math.max(0, idx - 20))}`;
    }
  }
  return null;
}

export function MemosView({
  selectedDate,
  memos,
  memosTotal,
  pendingReviewMemos = [],
  categories,
  catMap,
  presetTags,
  isDark,
  onCreateMemo,
  onEditMemo,
  onTogglePin,
  onToggleArchive,
  onDeleteMemo,
  onConvertToTask,
  onConvertToSchedule,
  onConvertToRoutine,
  onConvertToPlan,
  onConvertToCountdown,
  onSnoozeMemo,
  onReviewMemo,
  onUpdateMemoContent,
  onBatchMemos,
  onManageTag,
  onLoadMoreMemos,
  onJumpDate,
}: MemosViewProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [categoryCode, setCategoryCode] = useState('');
  const [selectedComposeTags, setSelectedComposeTags] = useState<string[]>([]);
  const [bindDate, setBindDate] = useState(false);
  const [dateVal, setDateVal] = useState(selectedDate);
  const [pinned, setPinned] = useState(false);
  const [showTitleInput, setShowTitleInput] = useState(false);
  const [checklistMode, setChecklistMode] = useState(false);
  const [keepComposeMeta, setKeepComposeMeta] = useState(false);
  const [saving, setSaving] = useState(false);
  const composeTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [filterMode, setFilterMode] = useState<MemoFilterMode>('active');
  const [searchQ, setSearchQ] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<MemoSortMode>('pinned_updated');
  const [layoutMode, setLayoutMode] = useState<'grouped' | 'grid'>('grouped');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [expandedCardIds, setExpandedCardIds] = useState<Set<number>>(new Set());
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchTagInput, setBatchTagInput] = useState('');
  const [showBatchTagBox, setShowBatchTagBox] = useState(false);

  const [showFilters, setShowFilters] = useState(false);
  const [showComposeOptions, setShowComposeOptions] = useState(false);
  const [showTagManager, setShowTagManager] = useState(false);
  const [tagManagerTarget, setTagManagerTarget] = useState('');
  const [tagManagerNewName, setTagManagerNewName] = useState('');
  const [tagManagerBusy, setTagManagerBusy] = useState(false);

  const [archivedMemos, setArchivedMemos] = useState<Memo[]>([]);
  const [archivedTotal, setArchivedTotal] = useState<number | null>(null);
  const [archivedLimit, setArchivedLimit] = useState(200);
  const [loadingArchived, setLoadingArchived] = useState(false);

  useEffect(() => {
    if (!bindDate) setDateVal(selectedDate);
  }, [selectedDate, bindDate]);

  useEffect(() => {
    const el = composeTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [content]);

  useEffect(() => {
    if (openMenuId === null) return;
    const onDocClick = () => setOpenMenuId(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [openMenuId]);

  const loadArchived = useCallback(async (lim = archivedLimit) => {
    setLoadingArchived(true);
    try {
      const res = await apiFetch<{ total?: number; memos: Memo[] }>(`/api/memos?archived=1&limit=${lim}`);
      setArchivedMemos(res.memos || []);
      setArchivedTotal(typeof res.total === 'number' ? res.total : (res.memos || []).length);
    } finally {
      setLoadingArchived(false);
    }
  }, [archivedLimit]);

  useEffect(() => {
    if (filterMode === 'archived') {
      void loadArchived(archivedLimit);
    }
  }, [filterMode, archivedLimit, loadArchived]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    let cleanContent = content.trim();
    const cleanTitle = title.trim();
    if ((!cleanContent && !cleanTitle) || saving) return;
    if (checklistMode && cleanContent) {
      cleanContent = cleanContent
        .split(/\r?\n/)
        .map((ln) => ln.trim())
        .filter(Boolean)
        .map((ln) => (CHECKLIST_LINE_RE.test(ln) ? ln : `- [ ] ${ln}`))
        .join('\n');
    }
    setSaving(true);
    try {
      await onCreateMemo({
        title: cleanTitle,
        content: cleanContent || cleanTitle,
        date: bindDate ? (dateVal || selectedDate) : null,
        category_code: categoryCode || null,
        tags: selectedComposeTags,
        pinned,
      });
      setTitle('');
      setContent('');
      setPinned(false);
      setShowTitleInput(false);
      if (!keepComposeMeta) {
        setSelectedComposeTags([]);
        setCategoryCode('');
        setBindDate(false);
      }
      if (filterMode === 'archived') setFilterMode('active');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (memo: Memo) => {
    await onToggleArchive(memo);
    if (filterMode === 'archived') await loadArchived();
  };

  const handleDelete = async (memo: Memo) => {
    await onDeleteMemo(memo);
    if (filterMode === 'archived') await loadArchived();
  };

  const sourceList = filterMode === 'archived'
    ? archivedMemos
    : filterMode === 'pending'
      ? pendingReviewMemos
      : memos;

  const { allTagOptions, tagCounts, untaggedCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let untagged = 0;
    for (const m of sourceList) {
      if (!m.tags.length) untagged++;
      for (const t of m.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    const merged: string[] = [];
    for (const pt of presetTags) {
      if (!merged.includes(pt)) merged.push(pt);
    }
    for (const t of counts.keys()) {
      if (!merged.includes(t)) merged.push(t);
    }
    return { allTagOptions: merged, tagCounts: counts, untaggedCount: untagged };
  }, [sourceList, presetTags]);

  const queryTokens = useMemo(
    () => searchQ.trim().split(/\s+/).filter(Boolean).slice(0, 6).map((t) => t.toLowerCase()),
    [searchQ]
  );

  const visibleMemos = useMemo(() => {
    const filtered = sourceList.filter((m) => {
      if (filterMode === 'pinned' && !m.pinned) return false;
      if (filterMode === 'dated' && !m.date) return false;
      if (filterCat === 'UNCATEGORIZED' && m.category_code !== null) return false;
      if (filterCat && filterCat !== 'UNCATEGORIZED' && m.category_code !== filterCat) return false;
      if (filterTags.length > 0) {
        for (const ft of filterTags) {
          if (ft === 'UNTAGGED') {
            if (m.tags.length > 0) return false;
          } else if (!m.tags.some((t) => t.toLowerCase() === ft.toLowerCase())) {
            return false;
          }
        }
      }
      if (queryTokens.length > 0) {
        const catObj = m.category_code ? catMap.get(m.category_code) : undefined;
        const hay = `${m.title}\n${m.content}\n${m.tags.join(' ')}\n${m.date || ''}\n${m.category_code || ''}\n${catObj?.name || ''}`.toLowerCase();
        if (!queryTokens.every((tok) => hay.includes(tok))) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortMode !== 'updated_desc' && sortMode !== 'created_desc') {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      }
      if (sortMode === 'created_desc') {
        return (b.created_at || '').localeCompare(a.created_at || '') || b.id - a.id;
      }
      if (sortMode === 'remind_asc') {
        const ar = a.next_remind_at || '9999-12-31';
        const br = b.next_remind_at || '9999-12-31';
        if (ar !== br) return ar.localeCompare(br);
      } else if (sortMode === 'date_asc') {
        const ad = a.date || '9999-12-31';
        const bd = b.date || '9999-12-31';
        if (ad !== bd) return ad.localeCompare(bd);
      } else if (sortMode === 'date_desc') {
        const ad = a.date || '0000-00-00';
        const bd = b.date || '0000-00-00';
        if (ad !== bd) return bd.localeCompare(ad);
      } else if (sortMode === 'title_asc') {
        const at = (a.title || a.content || '').trim();
        const bt = (b.title || b.content || '').trim();
        return at.localeCompare(bt, 'zh-CN');
      }
      return (b.updated_at || '').localeCompare(a.updated_at || '') || b.id - a.id;
    });
    return sorted;
  }, [filterMode, sourceList, queryTokens, filterCat, filterTags, catMap, sortMode]);

  const groupedMemos = useMemo(() => {
    const groups = new Map<string, Memo[]>();
    const activeNamedTag = filterTags.find((t) => t !== 'UNTAGGED');
    for (const m of visibleMemos) {
      let key: string;
      if (filterTags.includes('UNTAGGED')) {
        key = L('未打标签', 'Untagged');
      } else if (activeNamedTag && filterTags.length === 1) {
        key = activeNamedTag;
      } else if (activeNamedTag) {
        key = filterTags.join(' + ');
      } else {
        key = m.tags.length > 0 ? m.tags[0] : L('未打标签', 'Untagged');
      }
      const arr = groups.get(key) || [];
      arr.push(m);
      groups.set(key, arr);
    }
    const entries = [...groups.entries()];
    entries.sort(([a], [b]) => {
      if (a === L('未打标签', 'Untagged')) return 1;
      if (b === L('未打标签', 'Untagged')) return -1;
      const ai = presetTags.indexOf(a);
      const bi = presetTags.indexOf(b);
      if (ai >= 0 && bi >= 0) return ai - bi;
      if (ai >= 0) return -1;
      if (bi >= 0) return 1;
      return a.localeCompare(b, 'zh-CN');
    });
    return entries;
  }, [visibleMemos, presetTags, filterTags]);

  const toggleFilterTag = (tg: string) => {
    setFilterTags((prev) => {
      if (tg === 'UNTAGGED') {
        return prev.includes('UNTAGGED') ? [] : ['UNTAGGED'];
      }
      const cleaned = prev.filter((x) => x !== 'UNTAGGED');
      return cleaned.includes(tg) ? cleaned.filter((x) => x !== tg) : [...cleaned, tg];
    });
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCardExpand = (id: number) => {
    setExpandedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseAll = () => {
    setCollapsedGroups(new Set(groupedMemos.map(([k]) => k)));
    setExpandedCardIds(new Set());
  };
  const expandAll = () => {
    setCollapsedGroups(new Set());
    setExpandedCardIds(new Set(visibleMemos.map((m) => m.id)));
  };

  const execBatch = async (action: string, tag?: string) => {
    if (!onBatchMemos || selectedIds.size === 0) return;
    await onBatchMemos(action, [...selectedIds], tag);
    setSelectedIds(new Set());
    setShowBatchTagBox(false);
    setBatchTagInput('');
    if (filterMode === 'archived') await loadArchived();
  };

  const execTagManage = async (action: 'rename' | 'merge' | 'delete') => {
    if (!onManageTag || !tagManagerTarget || tagManagerBusy) return;
    const toTag = tagManagerNewName.trim().replace(/^#+/, '');
    if ((action === 'rename' || action === 'merge') && !toTag) return;
    if (action === 'delete' && !window.confirm(L(`确定从所有备忘与预设中移除标签 #${tagManagerTarget}？`, `Remove tag #${tagManagerTarget} from all memos and presets?`))) return;
    setTagManagerBusy(true);
    try {
      await onManageTag({ action, from_tag: tagManagerTarget, to_tag: action === 'delete' ? undefined : toTag });
      setFilterTags((prev) => prev.filter((t) => t.toLowerCase() !== tagManagerTarget.toLowerCase()));
      setTagManagerNewName('');
      if (action === 'delete') setTagManagerTarget('');
      else setTagManagerTarget(toTag);
      if (filterMode === 'archived') await loadArchived();
    } finally {
      setTagManagerBusy(false);
    }
  };

  const pinnedCount = memos.filter((m) => m.pinned).length;
  const datedCount = memos.filter((m) => Boolean(m.date)).length;
  const hasMoreActive = typeof memosTotal === 'number' && memos.length < memosTotal;
  const hasMoreArchived = archivedTotal !== null && archivedMemos.length < archivedTotal;
  const activeFilterCount =
    (filterCat ? 1 : 0) +
    filterTags.length +
    (filterMode === 'dated' ? 1 : 0) +
    (sortMode !== 'pinned_updated' ? 1 : 0) +
    (selectMode ? 1 : 0);
  const hasActiveComposeMeta =
    selectedComposeTags.length > 0 ||
    Boolean(categoryCode) ||
    bindDate ||
    pinned ||
    checklistMode ||
    showTitleInput ||
    title.length > 0 ||
    keepComposeMeta;

  const renderMemoCard = (memo: Memo) => {
    const catObj = memo.category_code ? catMap.get(memo.category_code) : undefined;
    const isExpanded = expandedCardIds.has(memo.id);
    const lines = String(memo.content || '').split(/\r?\n/);
    const firstLine = (lines.find((l) => l.trim()) || memo.content).trim();
    const hasMore = memo.content.includes('\n') || memo.content.length > 68;
    const clStats = getChecklistStats(memo.content);
    const snippet = !isExpanded ? getMatchSnippet(memo.content, queryTokens) : null;
    const isSelected = selectedIds.has(memo.id);
    const canReview = Boolean(onReviewMemo && (filterMode === 'pending' || memo.next_remind_at || memo.due_reason));

    return (
      <article
        key={memo.id}
        className={`cc-card px-2.5 py-2 flex flex-col gap-1.5 transition relative ${
          memo.pinned ? 'border-[var(--primary)]/55' : ''
        } ${isSelected ? 'ring-1 ring-[var(--primary)] bg-[var(--primary-soft)]/30 border-[var(--primary)]/60' : ''}`}
      >
        {/* Compact Summary Header (click to expand/collapse, or toggle selection in batch mode) */}
        <div className="flex items-start justify-between gap-2">
          {selectMode && (
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => toggleSelectId(memo.id)}
              aria-label={L(`选择备忘 ${memo.title || firstLine}`, `Select memo ${memo.title || firstLine}`)}
              className="mt-1 w-3.5 h-3.5 accent-[var(--primary)] cursor-pointer shrink-0"
            />
          )}
          <button
            type="button"
            onClick={() => (selectMode ? toggleSelectId(memo.id) : toggleCardExpand(memo.id))}
            className="flex-1 min-w-0 text-left flex items-start gap-1.5 cursor-pointer bg-transparent border-0 p-0"
            title={selectMode ? (isSelected ? L('点击取消选中', 'Deselect') : L('点击选中此条备忘', 'Select memo')) : isExpanded ? L('点击折叠', 'Collapse') : L('点击展开全文', 'Expand')}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-[var(--fg-muted)] shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-[var(--fg-muted)] shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {memo.pinned && (
                  <span className="inline-flex items-center gap-0.5 text-[0.58rem] px-1 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] font-semibold shrink-0">
                    <Pin className="w-2.5 h-2.5" /> {L('置顶', 'Pinned')}
                  </span>
                )}
                {memo.title ? (
                  <span className="cc-t-item break-words">{highlightInline(memo.title, queryTokens)}</span>
                ) : (
                  <span className={`cc-t-body ${isExpanded ? '' : 'truncate block'}`}>
                    {highlightInline(firstLine, queryTokens)}
                  </span>
                )}
              </div>
              {!isExpanded && memo.title && (
                <div className="cc-t-meta truncate mt-0.5">{highlightInline(firstLine, queryTokens)}</div>
              )}
              {snippet && (
                <div className="cc-t-meta truncate mt-0.5 text-[var(--fg)]/85">
                  {L('命中：', 'Match: ')}{highlightInline(snippet, queryTokens)}
                </div>
              )}
            </div>
          </button>
          <button
            type="button"
            onClick={() => void onTogglePin(memo)}
            className={`cc-btn cc-btn-ghost !p-0.5 shrink-0 ${memo.pinned ? '!text-[var(--primary)]' : 'text-[var(--fg-muted)]'}`}
            title={memo.pinned ? L('取消置顶', 'Unpin') : L('置顶备忘', 'Pin')}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Expanded Full Body (with clickable checklist items) */}
        {isExpanded && (
          <div className="pl-5 cc-t-body whitespace-pre-wrap break-words border-l-2 border-[var(--border-subtle)] ml-1.5 flex flex-col gap-0.5">
            {clStats.total > 0 && onUpdateMemoContent ? (
              lines.map((line, idx) => {
                const m = line.match(CHECKLIST_LINE_RE);
                if (m) {
                  const checked = m[2].toLowerCase() === 'x';
                  return (
                    <label
                      key={idx}
                      className="flex items-start gap-1.5 cursor-pointer py-0.5 select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => void onUpdateMemoContent(memo, toggleChecklistLine(memo.content, idx))}
                        className="mt-0.5 w-3.5 h-3.5 accent-[var(--primary)] cursor-pointer shrink-0"
                      />
                      <span className={checked ? 'line-through text-[var(--fg-muted)]' : ''}>
                        {highlightInline(m[3].trimStart(), queryTokens)}
                      </span>
                    </label>
                  );
                }
                return (
                  <div
                    key={idx}
                    onClick={() => onEditMemo(memo)}
                    className="cursor-pointer min-h-[0.8rem]"
                  >
                    {highlightInline(line, queryTokens)}
                  </div>
                );
              })
            ) : (
              <div onClick={() => onEditMemo(memo)} className="cursor-pointer">
                {highlightInline(memo.content, queryTokens)}
              </div>
            )}
          </div>
        )}

        {/* Tags & Meta Chips */}
        <div className="flex items-center justify-between gap-2 flex-wrap pl-5">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {catObj && (
              <span
                title={`#${catObj.code} · ${catObj.name}`}
                style={{
                  backgroundColor: isDark ? catObj.color_dark : catObj.color_light,
                  borderColor: catObj.accent,
                  color: isDark ? '#f8fafc' : '#1e293b',
                }}
                className="text-[0.6rem] px-1.5 py-0.5 rounded border font-semibold"
              >
                {catShortLabel(catObj.code, catObj.name)}
              </span>
            )}
            {clStats.total > 0 && (
              <span className={`inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded tabular-nums ${
                clStats.done === clStats.total
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--fg-muted)]'
              }`}>
                <CheckSquare className="w-2.5 h-2.5" /> {clStats.done}/{clStats.total}
              </span>
            )}
            {memo.date && (
              <button
                type="button"
                onClick={() => onJumpDate(memo.date!)}
                className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--primary)] cursor-pointer tabular-nums"
              >
                <Calendar className="w-2.5 h-2.5" /> {memo.date}
              </button>
            )}
            {memo.next_remind_at && (
              <span className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-fg)] tabular-nums">
                <Bell className="w-2.5 h-2.5" /> {L('复查', 'Review')} {memo.next_remind_at.slice(5)}
                {memo.remind_interval_days ? L(` (每${memo.remind_interval_days}d)`, ` (every ${memo.remind_interval_days}d)`) : ''}
              </span>
            )}
            {memo.due_reason === 'stale' && !memo.next_remind_at && (
              <span className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-fg)] tabular-nums">
                <Bell className="w-2.5 h-2.5" /> {L('滞留', 'Stale')} {memo.stale_days ?? 0}d
              </span>
            )}
            {memo.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggleFilterTag(tag)}
                className={`text-[0.6rem] px-1.5 py-0.5 rounded border cursor-pointer ${
                  filterTags.includes(tag)
                    ? 'bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary)] font-semibold'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--fg-muted)] hover:border-[var(--primary)]'
                }`}
              >
                #{tag}
              </button>
            ))}
            {!isExpanded && hasMore && (
              <button
                type="button"
                onClick={() => toggleCardExpand(memo.id)}
                className="text-[0.6rem] text-[var(--primary)] bg-transparent border-0 cursor-pointer"
              >
                {L('展开', 'Expand')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            {!memo.archived && (
              <>
                <button
                  type="button"
                  onClick={() => void onConvertToTask(memo)}
                  className="cc-btn !py-0.5 !px-1.5 !text-[0.62rem]"
                  title={L('转为未定时待办（默认清理原备忘，5秒可撤销）', 'Convert to unscheduled to-do (memo removed, undoable)')}
                >
                  <ListTodo className="w-3 h-3" /> {L('待办', 'To-Do')}
                </button>
                <button
                  type="button"
                  onClick={() => onConvertToSchedule(memo)}
                  className="cc-btn cc-btn-primary !py-0.5 !px-1.5 !text-[0.62rem]"
                  title={L('选择时段转为定时日程', 'Schedule as timed event')}
                >
                  <CalendarClock className="w-3 h-3" /> {L('日程', 'Event')}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId((prev) => (prev === memo.id ? null : memo.id));
                  }}
                  className="cc-btn cc-btn-ghost !p-1"
                  title={L('更多转化 / 复查操作', 'More actions')}
                  aria-label={L('更多操作', 'More actions')}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
                {openMenuId === memo.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 bottom-full mb-1 z-30 min-w-[7.8rem] bg-[var(--card)] border border-[var(--border)] rounded-lg shadow-[var(--shadow)] p-1 flex flex-col gap-0.5"
                  >
                    {canReview && (
                      <button
                        type="button"
                        onClick={() => { setOpenMenuId(null); void onReviewMemo?.(memo); }}
                        className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem] text-[var(--success)]"
                      >
                        <Check className="w-3 h-3" /> {L('已复查', 'Reviewed')}{memo.remind_interval_days ? ` (+${memo.remind_interval_days}d)` : ''}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setOpenMenuId(null); void onSnoozeMemo(memo, 3); }}
                      className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem]"
                    >
                      {L('延后 +3 天', 'Snooze +3d')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOpenMenuId(null); void onSnoozeMemo(memo, 7); }}
                      className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem]"
                    >
                      {L('延后 +7 天', 'Snooze +7d')}
                    </button>
                    {(onConvertToRoutine || onConvertToPlan || onConvertToCountdown) && (
                      <div className="border-t border-[var(--border-subtle)] my-0.5" />
                    )}
                    {onConvertToRoutine && (
                      <button
                        type="button"
                        onClick={() => { setOpenMenuId(null); onConvertToRoutine(memo); }}
                        className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem]"
                      >
                        {L('转 Routine', 'To Routine')}
                      </button>
                    )}
                    {onConvertToPlan && (
                      <button
                        type="button"
                        onClick={() => { setOpenMenuId(null); onConvertToPlan(memo); }}
                        className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem]"
                      >
                        {L('转短期计划', 'To Plan')}
                      </button>
                    )}
                    {onConvertToCountdown && (
                      <button
                        type="button"
                        onClick={() => { setOpenMenuId(null); onConvertToCountdown(memo); }}
                        className="cc-btn cc-btn-ghost justify-start !py-1 !px-2 !text-[0.68rem]"
                      >
                        {L('转倒计时', 'To Countdown')}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            <button type="button" onClick={() => onEditMemo(memo)} className="cc-btn cc-btn-ghost !p-1" title={L('编辑备忘', 'Edit memo')}>
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => void handleArchiveToggle(memo)}
              className="cc-btn cc-btn-ghost !p-1"
              title={memo.archived ? L('还原', 'Restore') : L('归档', 'Archive')}
            >
              {memo.archived ? <ArchiveRestore className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => void handleDelete(memo)}
              className="cc-btn cc-btn-ghost !p-1 text-[var(--danger)]"
              title={L('删除备忘', 'Delete memo')}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div id="view-memos" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Streamlined Top Controls (2 slim default rows + collapsible filter drawer) */}
      <div className="shrink-0 border-b border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-1.5 flex flex-col gap-1.5">
        {/* Row 1: Search + Filter Drawer Toggle + Layout Toggle */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3 h-3 text-[var(--fg-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={L('搜索备忘或 #标签…', 'Search memos or #tags...')}
              className="cc-input w-full !pl-6 !pr-6 !py-1 !text-[0.7rem]"
            />
            {searchQ && (
              <button
                type="button"
                onClick={() => setSearchQ('')}
                aria-label={L('清空搜索', 'Clear search')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer bg-transparent border-0"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`cc-btn !py-1 !px-2 !text-[0.66rem] shrink-0 gap-1 ${
              showFilters || activeFilterCount > 0
                ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                : ''
            }`}
            title={L('展开或收起筛选、排序、标签与批量操作', 'Toggle filters, sort, tags & batch')}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>{L('筛选', 'Filter')}</span>
            {activeFilterCount > 0 && (
              <span className="min-w-[0.95rem] h-3.5 px-1 inline-flex items-center justify-center rounded-full bg-[var(--primary)] text-[var(--primary-fg)] text-[0.56rem] font-bold tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode((m) => (m === 'grouped' ? 'grid' : 'grouped'))}
            className="cc-btn cc-btn-ghost !p-1 shrink-0"
            title={layoutMode === 'grouped' ? L('当前：按标签分组（点击切平铺）', 'Grouped by tag (click for grid)') : L('当前：平铺网格（点击切分组）', 'Grid view (click to group)')}
          >
            {layoutMode === 'grouped' ? <Tags className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Row 2: 4 Core Status Pills */}
        <div className="flex items-center gap-1 flex-wrap min-w-0">
          {([
            { id: 'active', label: L(`活跃 ${memos.length}`, `Active ${memos.length}`) },
            { id: 'pending', label: L(`待复查 ${pendingReviewMemos.length}`, `Review ${pendingReviewMemos.length}`), warn: pendingReviewMemos.length > 0 },
            { id: 'pinned', label: L(`置顶 ${pinnedCount}`, `Pinned ${pinnedCount}`) },
            { id: 'archived', label: archivedTotal !== null ? L(`归档 ${archivedTotal}`, `Archived ${archivedTotal}`) : L('归档', 'Archived') },
          ] as const).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilterMode(pill.id)}
              className={`cc-btn !py-0.5 !px-2 !text-[0.66rem] ${
                filterMode === pill.id
                  ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                  : ('warn' in pill && pill.warn ? 'border-[var(--amber)]/55 text-[var(--amber-fg)]' : '')
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Active-filter dismissible summary (when drawer collapsed) */}
        {!showFilters && (filterCat || filterTags.length > 0 || filterMode === 'dated') && (
          <div className="flex items-center gap-1 flex-wrap pt-0.5">
            {filterMode === 'dated' && (
              <button
                type="button"
                onClick={() => setFilterMode('active')}
                className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary)]/35 cursor-pointer"
              >
                {L('有日期', 'Dated')} <X className="w-2.5 h-2.5" />
              </button>
            )}
            {filterCat && (
              <button
                type="button"
                onClick={() => setFilterCat('')}
                className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary)]/35 cursor-pointer"
              >
                {filterCat === 'UNCATEGORIZED' ? L('未分类', 'Uncategorized') : (catMap.get(filterCat)?.name || filterCat)} <X className="w-2.5 h-2.5" />
              </button>
            )}
            {filterTags.map((tg) => (
              <button
                key={tg}
                type="button"
                onClick={() => toggleFilterTag(tg)}
                className="inline-flex items-center gap-0.5 text-[0.6rem] px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)] border border-[var(--primary)]/35 cursor-pointer"
              >
                {tg === 'UNTAGGED' ? L('未打标签', 'Untagged') : `#${tg}`} <X className="w-2.5 h-2.5" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (filterMode === 'dated') setFilterMode('active');
                setFilterCat('');
                setFilterTags([]);
              }}
              className="text-[0.6rem] text-[var(--fg-muted)] hover:text-[var(--fg)] bg-transparent border-0 cursor-pointer ml-0.5"
            >
              {L('清空', 'Clear')}
            </button>
          </div>
        )}

        {/* Collapsible Filter, Sort, Tags & Tools Drawer */}
        {showFilters && (
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as MemoSortMode)}
                className="cc-input !py-0.5 !px-1.5 !text-[0.64rem] shrink-0"
                title={L('备忘排序方式', 'Sort memos')}
              >
                <option value="pinned_updated">{L('默认排序', 'Default')}</option>
                <option value="updated_desc">{L('最近修改', 'Recently updated')}</option>
                <option value="created_desc">{L('最新创建', 'Newest created')}</option>
                <option value="remind_asc">{L('复查日优先', 'Review date')}</option>
                <option value="date_asc">{L('关联日升序', 'Date asc')}</option>
                <option value="date_desc">{L('关联日降序', 'Date desc')}</option>
                <option value="title_asc">{L('标题排序', 'Title A–Z')}</option>
              </select>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="cc-input !py-0.5 !px-1.5 !text-[0.64rem] shrink-0 max-w-[6.8rem]"
                title={L('按分类筛选', 'Filter by category')}
              >
                <option value="">{L('全部分类', 'All categories')}</option>
                <option value="UNCATEGORIZED">{L('未分类', 'Uncategorized')}</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>{catOptionLabel(c.code, c.name)}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setFilterMode((m) => (m === 'dated' ? 'active' : 'dated'))}
                className={`cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0 ${
                  filterMode === 'dated'
                    ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                    : ''
                }`}
              >
                {L('有日期', 'Dated')} {datedCount}
              </button>
              {onBatchMemos && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((v) => !v);
                    setSelectedIds(new Set());
                    setShowBatchTagBox(false);
                  }}
                  className={`cc-btn !py-0.5 !px-2 !text-[0.64rem] inline-flex items-center gap-1 ${
                    selectMode
                      ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold'
                      : ''
                  }`}
                  title={selectMode ? L('退出批量多选模式', 'Exit batch select') : L('进入批量多选模式', 'Batch select')}
                >
                  <CheckSquare className="w-3 h-3 shrink-0" />
                  {selectMode ? L('退出批量', 'Done') : L('批量', 'Select')}
                </button>
              )}
              <div className="flex items-center gap-0.5 ml-auto">
                <button type="button" onClick={collapseAll} className="cc-btn cc-btn-ghost !p-1" title={L('全部折叠', 'Collapse all')}>
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={expandAll} className="cc-btn cc-btn-ghost !p-1" title={L('全部展开', 'Expand all')}>
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                </button>
                {onManageTag && (
                  <button
                    type="button"
                    onClick={() => {
                      setTagManagerTarget(allTagOptions[0] || '');
                      setTagManagerNewName('');
                      setShowTagManager(true);
                    }}
                    className="cc-btn cc-btn-ghost !py-0.5 !px-1.5 !text-[0.64rem] text-[var(--primary)] shrink-0"
                    title={L('重命名 / 合并 / 删除标签', 'Manage tags')}
                  >
                    <Tags className="w-3 h-3" /> {L('管理', 'Tags')}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 flex-wrap pt-1 border-t border-[var(--border-subtle)]/70">
              <button
                type="button"
                onClick={() => setFilterTags([])}
                className={`cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0 ${
                  filterTags.length === 0 ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''
                }`}
              >
                {L('全部', 'All')} ({sourceList.length})
              </button>
              {allTagOptions.map((tg) => {
                const cnt = tagCounts.get(tg) || 0;
                const active = filterTags.includes(tg);
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => toggleFilterTag(tg)}
                    className={`cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0 ${
                      active ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : cnt === 0 ? 'opacity-65' : ''
                    }`}
                  >
                    #{tg} {cnt > 0 ? cnt : ''}
                  </button>
                );
              })}
              {untaggedCount > 0 && (
                <button
                  type="button"
                  onClick={() => toggleFilterTag('UNTAGGED')}
                  className={`cc-btn !py-0.5 !px-2 !text-[0.64rem] shrink-0 ${
                    filterTags.includes('UNTAGGED') ? '!bg-[var(--primary-soft)] !border-[var(--primary)] !text-[var(--primary)] font-semibold' : ''
                  }`}
                >
                  {L('未打标签', 'Untagged')} {untaggedCount}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Multi-select Batch Action Bar */}
        {selectMode && onBatchMemos && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--primary)]/35 bg-[var(--primary-soft)]/50 px-2 py-1.5">
            <span className="inline-flex items-center gap-1 text-[0.66rem] font-semibold text-[var(--primary)] shrink-0">
              <CheckSquare className="w-3 h-3" />
              {L('批量多选模式', 'Batch Select')}
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectedIds.size === visibleMemos.length && visibleMemos.length > 0
                    ? new Set()
                    : new Set(visibleMemos.map((m) => m.id))
                )
              }
              className="cc-btn !py-0.5 !px-2 !text-[0.64rem]"
            >
              {selectedIds.size === visibleMemos.length && visibleMemos.length > 0 ? L('取消全选', 'Deselect all') : L('全选当前', 'Select all')}
            </button>
            <span className="cc-t-meta tabular-nums">{L(`已选 ${selectedIds.size} 条`, `${selectedIds.size} selected`)}</span>
            <div className="flex items-center gap-1 ml-auto flex-wrap">
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setShowBatchTagBox((v) => !v)}
                className="cc-btn !py-0.5 !px-2 !text-[0.64rem]"
              >
                {L('+标签', '+Tag')}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => void execBatch(filterMode === 'archived' ? 'unarchive' : 'archive')}
                className="cc-btn !py-0.5 !px-2 !text-[0.64rem]"
              >
                {filterMode === 'archived' ? L('还原', 'Restore') : L('归档', 'Archive')}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => void execBatch('delete')}
                className="cc-btn cc-btn-danger !py-0.5 !px-2 !text-[0.64rem]"
              >
                {L('删除', 'Delete')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedIds(new Set());
                  setShowBatchTagBox(false);
                }}
                className="cc-btn cc-btn-ghost !py-0.5 !px-1.5 !text-[0.64rem]"
              >
                {L('退出', 'Done')}
              </button>
            </div>
            {showBatchTagBox && (
              <div className="w-full flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={batchTagInput}
                  onChange={(e) => setBatchTagInput(e.target.value)}
                  placeholder={L('输入要批量添加的标签名…', 'Tag name to add...')}
                  className="cc-input !py-0.5 !px-2 !text-[0.68rem] flex-1 min-w-0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && batchTagInput.trim()) {
                      e.preventDefault();
                      void execBatch('add_tag', batchTagInput.trim());
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={!batchTagInput.trim()}
                  onClick={() => void execBatch('add_tag', batchTagInput.trim())}
                  className="cc-btn cc-btn-primary !py-0.5 !px-2 !text-[0.66rem]"
                >
                  {L('应用', 'Apply')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Grouped or Grid List (@container adaptive columns) */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5 [container-type:inline-size]">
        {loadingArchived && filterMode === 'archived' ? (
          <div className="cc-card p-6 text-center cc-t-ui text-[var(--fg-muted)]">{L('正在加载已归档备忘…', 'Loading archived memos...')}</div>
        ) : visibleMemos.length === 0 ? (
          <div className="cc-card p-8 text-center flex flex-col items-center gap-1.5 cc-t-ui text-[var(--fg-muted)]">
            <div>
              {filterMode === 'archived'
                ? L('暂无已归档备忘', 'No archived memos')
                : filterMode === 'pending'
                  ? L('暂无待复查或滞留备忘', 'No memos due for review')
                  : L('当前筛选下暂无备忘', 'No memos match filters')}
            </div>
            <div className="cc-t-meta">{L('可在下方快速输入保存（支持多行、清单模式与行内 #标签）。', 'Add a quick memo below (supports multiline, checklists, and #tags).')}</div>
          </div>
        ) : layoutMode === 'grid' ? (
          <div className="grid grid-cols-1 @[520px]:grid-cols-2 @[880px]:grid-cols-3 gap-2">
            {visibleMemos.map(renderMemoCard)}
          </div>
        ) : (
          groupedMemos.map(([groupKey, items]) => {
            const isCollapsed = collapsedGroups.has(groupKey);
            return (
              <section key={groupKey} className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(groupKey)}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--sidebar)] border border-[var(--border)] cursor-pointer hover:border-[var(--primary)]/50 transition"
                >
                  <div className="flex items-center gap-1.5 cc-t-h2">
                    {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-[var(--fg-muted)]" /> : <ChevronDown className="w-3.5 h-3.5 text-[var(--fg-muted)]" />}
                    <span>{groupKey === L('未打标签', 'Untagged') ? L('未打标签', 'Untagged') : `#${groupKey}`}</span>
                  </div>
                  <span className="cc-t-meta px-1.5 py-0.5 rounded-full bg-[var(--card)] border border-[var(--border-subtle)]">
                    {items.length} {L('条', '')}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="grid grid-cols-1 @[560px]:grid-cols-2 gap-1.5 pl-1">
                    {items.map(renderMemoCard)}
                  </div>
                )}
              </section>
            );
          })
        )}

        {filterMode !== 'archived' && filterMode !== 'pending' && hasMoreActive && onLoadMoreMemos && (
          <button type="button" onClick={() => void onLoadMoreMemos()} className="cc-btn self-center">
            {L(`加载更多备忘（当前 ${memos.length}/${memosTotal}）`, `Load more memos (${memos.length}/${memosTotal})`)}
          </button>
        )}
        {filterMode === 'archived' && hasMoreArchived && (
          <button type="button" onClick={() => setArchivedLimit((l) => l + 200)} className="cc-btn self-center">
            {L(`加载更多归档（当前 ${archivedMemos.length}/${archivedTotal}）`, `Load more archived (${archivedMemos.length}/${archivedTotal})`)}
          </button>
        )}
      </div>

      {/* Slim Quick-Compose Bottom Dock (single row by default; options expand upward) */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-1.5 flex flex-col gap-1.5"
      >
        {/* Expandable Compose Options Tray */}
        {showComposeOptions && (
          <div className="pb-1.5 border-b border-[var(--border-subtle)] flex flex-col gap-1.5">
            {(showTitleInput || title.length > 0) && (
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={L('可选标题（留空则自动取首行作为摘要）', 'Optional title')}
                className="cc-input w-full !py-1 !px-2.5 !text-[0.74rem]"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1 flex-wrap min-w-0">
                <span className="cc-t-meta mr-0.5 shrink-0">{L('附带:', 'Tags:')}</span>
                {presetTags.map((tg) => {
                  const active = selectedComposeTags.includes(tg);
                  return (
                    <button
                      key={tg}
                      type="button"
                      onClick={() =>
                        setSelectedComposeTags((prev) =>
                          prev.includes(tg) ? prev.filter((x) => x !== tg) : [...prev, tg]
                        )
                      }
                      title={L('保存新备忘时自动附带该标签', 'Auto-attach tag to new memos')}
                      className={`px-1.5 py-0.5 rounded-full text-[0.64rem] border cursor-pointer transition ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)] font-semibold'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:border-[var(--primary)]/50'
                      }`}
                    >
                      +{tg}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 flex-wrap justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setChecklistMode((v) => !v)}
                  className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] ${checklistMode ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)] font-semibold' : ''}`}
                  title={L('切换勾选清单录入模式', 'Checklist mode')}
                >
                  <ListChecks className="w-3 h-3" /> {L('清单', 'List')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowTitleInput((v) => !v)}
                  className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] ${showTitleInput || title.length > 0 ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)]' : ''}`}
                  title={L('展开/收起标题输入框', 'Toggle title input')}
                >
                  {L('标题', 'Title')}
                </button>
                <select
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  className="cc-input !py-0.5 !px-1.5 !text-[0.64rem] max-w-[5.6rem]"
                  title={L('选择备忘分类', 'Select category')}
                >
                  <option value="">{L('分类', 'Cat')}</option>
                  {categories.map((c) => (
                    <option key={c.code} value={c.code}>{catOptionLabel(c.code, c.name)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setBindDate((v) => !v)}
                  title={bindDate ? L(`已绑定 ${dateVal}`, `Linked to ${dateVal}`) : L('绑定到当前选中日期', 'Link to selected date')}
                  className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] ${bindDate ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)]' : ''}`}
                >
                  <Calendar className="w-3 h-3" />
                  {bindDate ? dateVal.slice(5) : L('日期', 'Date')}
                </button>
                <button
                  type="button"
                  onClick={() => setPinned((v) => !v)}
                  title={L('保存后置顶该备忘', 'Pin on save')}
                  className={`cc-btn !py-0.5 !px-1.5 !text-[0.64rem] ${pinned ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)]' : ''}`}
                >
                  <Pin className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setKeepComposeMeta((v) => !v)}
                  title={keepComposeMeta ? L('已锁定：保存后保留当前标签/分类/日期', 'Locked: keep metadata after save') : L('默认：保存后自动清空临时标签/分类/日期', 'Auto-reset metadata after save')}
                  className={`cc-btn cc-btn-ghost !p-1 ${keepComposeMeta ? '!text-[var(--primary)]' : 'text-[var(--fg-muted)]'}`}
                >
                  {keepComposeMeta ? <Lock className="w-3 h-3" /> : <LockOpen className="w-3 h-3" />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Meta Micro-Summary (when options collapsed) */}
        {!showComposeOptions && hasActiveComposeMeta && (
          <div className="flex items-center gap-1 flex-wrap text-[0.6rem] text-[var(--fg-muted)]">
            {checklistMode && <span className="px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)]">{L('清单', 'List')}</span>}
            {categoryCode && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)]">
                {catShortLabel(categoryCode, catMap.get(categoryCode)?.name || categoryCode)}
              </span>
            )}
            {bindDate && <span className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] tabular-nums">{dateVal.slice(5)}</span>}
            {pinned && <span className="px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)]">{L('置顶', 'Pinned')}</span>}
            {selectedComposeTags.map((tg) => (
              <span key={tg} className="px-1.5 py-0.5 rounded bg-[var(--primary-soft)] text-[var(--primary)]">#{tg}</span>
            ))}
            {keepComposeMeta && <span className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)]">{L('已锁定', 'Locked')}</span>}
          </div>
        )}

        {/* Always-Visible Single Input Row */}
        <div className="flex items-end gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setShowComposeOptions((v) => !v)}
            title={L('展开/收起标签与属性', 'Toggle memo options')}
            aria-label={L('展开或收起备忘属性', 'Toggle memo options')}
            className={`cc-btn !p-1.5 shrink-0 ${
              showComposeOptions || hasActiveComposeMeta
                ? '!border-[var(--primary)] !bg-[var(--primary-soft)] !text-[var(--primary)]'
                : 'cc-btn-ghost'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <textarea
            ref={composeTextareaRef}
            rows={1}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                if (!checklistMode) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }
            }}
            placeholder={
              checklistMode
                ? L('清单模式：每行自动转为 - [ ] 项…', 'Checklist mode: each line becomes a checkbox...')
                : L('快速记一条备忘（支持 #标签，Enter 保存）…', 'Quick memo (#tags supported, Enter to save)...')
            }
            className="cc-input flex-1 min-w-0 !py-1.5 !px-2.5 !text-[0.74rem] resize-none leading-snug max-h-28 overflow-y-auto"
          />
          <button
            type="submit"
            disabled={saving || (!content.trim() && !title.trim())}
            className="cc-btn cc-btn-primary !py-1.5 !px-3 !text-[0.74rem] shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {saving ? L('保存中', 'Saving') : L('保存', 'Save')}
          </button>
        </div>
      </form>

      {/* Lightweight Tag Manager Modal */}
      {showTagManager && onManageTag && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setShowTagManager(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[26rem] bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-[var(--shadow)] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <strong className="cc-t-h2">{L('备忘标签管理', 'Manage Memo Tags')}</strong>
              <button type="button" onClick={() => setShowTagManager(false)} className="cc-btn cc-btn-ghost !p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="cc-t-meta">{L('同步更新所有活跃/归档备忘以及预设常用标签。', 'Updates all active/archived memos and preset tags.')}</p>
            <label className="flex flex-col gap-1">
              <span className="cc-t-meta">{L('选择要管理的标签', 'Select tag')}</span>
              <select
                className="cc-input"
                value={tagManagerTarget}
                onChange={(e) => setTagManagerTarget(e.target.value)}
              >
                {allTagOptions.length === 0 && <option value="">{L('（暂无标签）', '(No tags)')}</option>}
                {allTagOptions.map((tg) => (
                  <option key={tg} value={tg}>#{tg}（{tagCounts.get(tg) || 0}{L(' 条', '')}）</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="cc-t-meta">{L('重命名 / 合并目标名（输入已有标签即自动合并去重）', 'New name (existing tag merges automatically)')}</span>
              <input
                type="text"
                className="cc-input"
                placeholder={L('新标签名', 'New tag name')}
                value={tagManagerNewName}
                onChange={(e) => setTagManagerNewName(e.target.value)}
              />
            </label>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={!tagManagerTarget || tagManagerBusy}
                onClick={() => void execTagManage('delete')}
                className="cc-btn cc-btn-danger"
              >
                {L('删除标签', 'Delete Tag')}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!tagManagerTarget || !tagManagerNewName.trim() || tagManagerBusy}
                  onClick={() => void execTagManage('merge')}
                  className="cc-btn"
                >
                  {L('合并', 'Merge')}
                </button>
                <button
                  type="button"
                  disabled={!tagManagerTarget || !tagManagerNewName.trim() || tagManagerBusy}
                  onClick={() => void execTagManage('rename')}
                  className="cc-btn cc-btn-primary"
                >
                  {L('重命名', 'Rename')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
