// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { KNOWN_CATEGORY_CODES, CATEGORY_ALIASES } from './schema.mjs';

const ALIAS_KEYS = Object.keys(CATEGORY_ALIASES);
const CAT_CODE_LIST = [...new Set([...KNOWN_CATEGORY_CODES, ...ALIAS_KEYS])].sort((a, b) => b.length - a.length);
const KNOWN_TAG_RE = new RegExp(`#(${CAT_CODE_LIST.join('|')})(?![A-Za-z0-9_])`, 'gi');
const GENERAL_TAG_RE = /#([A-Za-z0-9_\u4e00-\u9fa5/-]+)/g;
const WIKILINK_RE = /\[\[([^\]]+)\]\]/g;

export function inferEwSubCategory(title = '', extraTags = []) {
  const tags = Array.isArray(extraTags) ? extraTags : [];
  const t = `${title} ${tags.join(' ')}`;
  if (/论文|初稿|修改稿|摘要|投稿|审稿|写作|paper|manuscript/i.test(t)) return '论文写作';
  if (/实验|复现|数据|代码|模型|sensor|传感器|外调|测试|脚本/i.test(t)) return '科研实验';
  if (/作业|课程|考试|ppt|汇报|答辩|复习|查分|选课|教学|学/i.test(t)) return '课程作业';
  if (/文献|阅读|综述|精读|paper_review|读书|笔记/i.test(t)) return '文献阅读';
  if (/ob整理|obsidian|工具|配置|整理|归档|复盘/i.test(t)) return '工具整理';
  return '其他学业';
}

function parseHM(hStr, mStr) {
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m) || h > 29 || m > 59) return null;
  return h * 60 + m;
}

function normalizeWakeSleep(line) {
  const m = line.match(/^>\s*(\d{1,2})[.::：](\d{2})\s*(am|pm)?\s*(起|睡)/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ampm = (m[3] || '').toLowerCase();
  const kind = m[4];
  if (h === 0 && min === 0) return null;
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  return { kind, time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` };
}

export function extractTagsAndCleanTitle(rawText) {
  let categoryCode = null;
  const extraTags = [];
  const wikilinks = [];

  let text = rawText.replace(WIKILINK_RE, (_, inner) => {
    wikilinks.push(inner);
    const parts = inner.split('|');
    return (parts[1] || parts[0]).trim();
  });

  text = text.replace(KNOWN_TAG_RE, (_, rawCode) => {
    const upper = rawCode.toUpperCase();
    const code = CATEGORY_ALIASES[upper] || upper;
    if (!categoryCode) categoryCode = code;
    else if (code === 'DDL' && !extraTags.includes('DDL')) extraTags.push('DDL');
    else if (!extraTags.includes(code)) extraTags.push(code);
    return ' ';
  });

  text = text.replace(GENERAL_TAG_RE, (full, tag) => {
    const upper = tag.toUpperCase();
    const mapped = CATEGORY_ALIASES[upper] || (KNOWN_CATEGORY_CODES.has(upper) ? upper : null);
    if (mapped) {
      if (!categoryCode) categoryCode = mapped;
      else if (!extraTags.includes(mapped)) extraTags.push(mapped);
      return ' ';
    }
    if (!extraTags.includes(tag)) extraTags.push(tag);
    return ' ';
  });

  const cleanTitle = text.replace(/\s+/g, ' ').trim();
  const subCategory = categoryCode === 'EW' ? inferEwSubCategory(cleanTitle, extraTags) : null;
  return { title: cleanTitle, category_code: categoryCode, sub_category: subCategory, extra_tags: extraTags, wikilinks };
}

function parseClockToken(hStr, mStr, ampmStr) {
  let h = Number(hStr);
  const m = mStr !== undefined && mStr !== '' ? Number(mStr) : 0;
  if (Number.isNaN(h) || Number.isNaN(m) || m > 59) return null;
  const ap = (ampmStr || '').toLowerCase();
  if (ap === 'pm' && h >= 1 && h < 12) h += 12;
  else if (ap === 'am' && h === 12) h = 0;
  if (h < 0 || h > 29) return null;
  return h * 60 + m;
}

function parseDurationToken(numStr, unitStr) {
  const val = Number(numStr);
  if (!Number.isFinite(val) || val <= 0) return null;
  const unit = String(unitStr || '').toLowerCase();
  if (unit.startsWith('h')) return Math.round(val * 60);
  return Math.round(val);
}

export function parseQuickTaskText(rawText, options = {}) {
  const isGlobal = options && options.edition === 'global';
  let text = String(rawText || '').trim();
  let start_min = null;
  let end_min = null;
  let duration_min = null;

  // 1. 24h or 12h AM/PM time range, e.g. "14:00-15:30 Task", "9am-10:30am Deep work", "2:30pm - 4pm Call"
  const rangeMatch = text.match(
    /^(\d{1,2})(?:[:：](\d{2}))?\s*(am|pm)?\s*[-–—~至]\s*(\d{1,2})(?:[:：](\d{2}))?\s*(am|pm)?\s+(.*)$/i
  );
  const hasRangeColonOrAp = rangeMatch && (rangeMatch[2] || rangeMatch[3] || rangeMatch[5] || rangeMatch[6]);
  if (rangeMatch && hasRangeColonOrAp) {
    const startAp = rangeMatch[3] || '';
    const endAp = rangeMatch[6] || '';
    const s = parseClockToken(rangeMatch[1], rangeMatch[2], startAp);
    const e = parseClockToken(rangeMatch[4], rangeMatch[5], endAp);
    if (s !== null && e !== null) {
      start_min = s;
      end_min = e < s ? e + 1440 : e;
      duration_min = end_min - start_min;
      text = rangeMatch[7].trim();
    }
  } else {
    // 2. Single start time + optional duration token, e.g. "3pm 1.5h Gym", "14:00 45m Sync", "9:30am Review"
    const singleMatch = text.match(/^(\d{1,2})(?:[:：](\d{2}))?\s*(am|pm)?\s+(.*)$/i);
    const hasSingleColonOrAp = singleMatch && (singleMatch[2] || singleMatch[3]);
    if (singleMatch && hasSingleColonOrAp) {
      const s = parseClockToken(singleMatch[1], singleMatch[2], singleMatch[3]);
      if (s !== null) {
        start_min = s;
        let rest = singleMatch[4].trim();
        const durMatch = rest.match(/^(\d+(?:\.\d+)?)\s*(hr|hrs|hour|hours|h|min|mins|minute|minutes|m)\b\s*(.*)$/i);
        if (durMatch) {
          const parsedDur = parseDurationToken(durMatch[1], durMatch[2]);
          if (parsedDur && parsedDur <= 1440) {
            duration_min = parsedDur;
            rest = durMatch[3].trim();
          }
        }
        if (duration_min === null) duration_min = 30;
        end_min = start_min + duration_min;
        text = rest;
      }
    }
  }

  const parsed = extractTagsAndCleanTitle(text);
  return {
    title: parsed.title || (isGlobal ? '(Untitled)' : '(未命名日程)'),
    start_min,
    end_min,
    duration_min,
    category_code: parsed.category_code,
    sub_category: parsed.sub_category,
    extra_tags: parsed.extra_tags,
    wikilinks: parsed.wikilinks,
  };
}

export function parseDailyNote(content, dateStr, source = 'old_ob', sourceFile = '') {
  const lines = content.split(/\r?\n/);

  const dayMeta = {
    date: dateStr,
    source,
    source_file: sourceFile,
    wake_time: null,
    sleep_time: null,
    location: null,
    weather: null,
  };

  let inBasic = false;
  const basicLines = [];
  for (const raw of lines) {
    const h = raw.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (h) {
      if (/基本信息/.test(h[2])) {
        inBasic = true;
        continue;
      } else if (inBasic) {
        inBasic = false;
        break;
      }
    }
    if (inBasic && raw.trim()) basicLines.push(raw.trim());
  }

  for (const bl of basicLines) {
    const ws = normalizeWakeSleep(bl);
    if (ws) {
      if (ws.kind === '起') dayMeta.wake_time = ws.time;
      if (ws.kind === '睡') dayMeta.sleep_time = ws.time;
    } else if (/℃|°C|晴|阴|雨|雪|多云/.test(bl) && !dayMeta.weather) {
      dayMeta.weather = bl;
    } else if (!bl.startsWith('>') && !dayMeta.location && bl.length <= 20) {
      dayMeta.location = bl;
    }
  }

  let inTasks = false;
  let taskHeadingLevel = 0;
  const sectionLines = [];

  for (const raw of lines) {
    const h = raw.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (h) {
      const level = h[1].length;
      const title = h[2];
      if (!inTasks && /今日任务|Day\s*Planner/i.test(title)) {
        inTasks = true;
        taskHeadingLevel = level;
        continue;
      } else if (inTasks) {
        if (level <= taskHeadingLevel || /^1\.\s*去过的地/.test(title)) {
          inTasks = false;
          break;
        }
      }
    }
    if (inTasks) sectionLines.push(raw);
  }

  const tasks = [];
  let currentTask = null;
  let sortOrder = 0;
  let inCodeFence = false;

  for (const raw of sectionLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    if (/^-{3,}$/.test(trimmed)) continue;

    const isIndented = /^(\t| {2,})/.test(raw);

    if (isIndented && currentTask) {
      const subMatch = trimmed.match(/^[-*+]\s+\[([ xX\-])\]\s*(.*)$/);
      if (subMatch) {
        const subStatus = subMatch[1].toLowerCase() === 'x';
        const subParsed = extractTagsAndCleanTitle(subMatch[2]);
        if (subParsed.title) {
          currentTask.subtasks.push({
            text: subParsed.title,
            done: subStatus,
            category_code: subParsed.category_code,
          });
          if (!currentTask.category_code && subParsed.category_code) {
            currentTask.category_code = subParsed.category_code;
          }
        }
      } else {
        const noteText = trimmed.replace(/^[-*+]\s+/, '');
        if (noteText) {
          currentTask.notes = currentTask.notes
            ? `${currentTask.notes}\n${noteText}`
            : noteText;
        }
      }
      continue;
    }

    const cbMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+\[([ xX\-])\]\s*(.*)$/);
    if (cbMatch) {
      const mark = cbMatch[1].toLowerCase();
      const status = mark === 'x' ? 'done' : mark === '-' ? 'cancelled' : 'todo';
      const rest = cbMatch[2].trim();
      if (!rest) {
        currentTask = null;
        continue;
      }

      let startMin = null;
      let endMin = null;
      let durationMin = null;
      let body = rest;

      const rangeMatch = rest.match(/^(\d{1,2})[:：](\d{2})\s*[-–—~至]\s*(\d{1,2})[:：](\d{2})\s*(.*)$/);
      if (rangeMatch) {
        startMin = parseHM(rangeMatch[1], rangeMatch[2]);
        endMin = parseHM(rangeMatch[3], rangeMatch[4]);
        body = rangeMatch[5].trim();
        if (startMin !== null && endMin !== null) {
          if (endMin < startMin) endMin += 1440;
          durationMin = endMin - startMin;
        }
      } else {
        const singleMatch = rest.match(/^(\d{1,2})[:：](\d{2})\s+(.*)$/);
        if (singleMatch) {
          startMin = parseHM(singleMatch[1], singleMatch[2]);
          if (startMin !== null) {
            endMin = startMin + 30;
            durationMin = 30;
          }
          body = singleMatch[3].trim();
        }
      }

      const { title, category_code, extra_tags, wikilinks } = extractTagsAndCleanTitle(body);
      if (!title && startMin === null) {
        currentTask = null;
        continue;
      }

      currentTask = {
        date: dateStr,
        title: title || '(未命名日程)',
        start_min: startMin,
        end_min: endMin,
        duration_min: durationMin,
        status,
        category_code,
        extra_tags,
        wikilinks,
        notes: '',
        subtasks: [],
        sort_order: sortOrder++,
        source,
        raw_line: trimmed,
      };
      tasks.push(currentTask);
      continue;
    }

    if (trimmed.startsWith('>>') && currentTask) {
      const noteText = trimmed.replace(/^>+\s*/, '');
      currentTask.notes = currentTask.notes ? `${currentTask.notes}\n${noteText}` : noteText;
      continue;
    }

    const plain = extractTagsAndCleanTitle(trimmed.replace(/^[-*+]\s+/, ''));
    if (plain.title) {
      currentTask = {
        date: dateStr,
        title: plain.title,
        start_min: null,
        end_min: null,
        duration_min: null,
        status: 'todo',
        category_code: plain.category_code,
        extra_tags: plain.extra_tags,
        wikilinks: plain.wikilinks,
        notes: '',
        subtasks: [],
        sort_order: sortOrder++,
        source,
        raw_line: trimmed,
      };
      tasks.push(currentTask);
    }
  }

  return { dayMeta, tasks };
}
