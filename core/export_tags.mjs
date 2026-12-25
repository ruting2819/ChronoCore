// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import {
  CATEGORY_ALIASES,
  CATEGORY_PRESETS,
  DEFAULT_CATEGORIES,
  KNOWN_CATEGORY_CODES,
  deriveCategoryColors,
  getLocalToday,
  normalizeCategoryCode,
  parseTimeToMinutes,
} from './schema.mjs';
import { inferEwSubCategory } from './parser.mjs';

const VALID_ENERGY_SLOTS = new Set(['morning', 'afternoon', 'evening', 'any']);
const VALID_CAT_CODE_RE = /^[A-Z0-9_]{1,12}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_HEX_RE = /^#[0-9a-f]{6}$/i;
const VALID_TASK_STATUS = new Set(['todo', 'done', 'cancelled']);
const VALID_CONFIRM_STATES = new Set(['draft', 'confirmed']);
const VALID_FREQ_TYPES = new Set(['daily', 'weekdays', 'weekends', 'weekly']);
const VALID_HORIZONS = new Set(['long', 'short']);
const VALID_PLAN_STATUS = new Set(['active', 'paused', 'done', 'archived']);
const VALID_PROGRESS_MODES = new Set(['auto', 'manual']);
const VALID_CD_KINDS = new Set(['once', 'periodic']);
const VALID_CYCLE_MODES = new Set(['from_completion', 'fixed_schedule']);
const VALID_CD_STATUS = new Set(['active', 'done', 'paused']);

const INLINE_TAG_RE = /(?:^|[\s([（{])#([\p{L}\p{N}_-]{1,24})/gu;

const ALL_PRESET_CATEGORIES = new Map();
for (const c of DEFAULT_CATEGORIES) {
  ALL_PRESET_CATEGORIES.set(c.code, c);
}
for (const preset of CATEGORY_PRESETS) {
  for (const c of preset.categories) {
    if (!ALL_PRESET_CATEGORIES.has(c.code)) {
      ALL_PRESET_CATEGORIES.set(c.code, c);
    }
  }
}

function makeBadRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function isValidDateStr(str) {
  if (typeof str !== 'string') return false;
  const s = str.trim();
  if (!VALID_DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function unwrapJsonToStrings(val, { splitPlain = true, depth = 0 } = {}) {
  if (val === null || val === undefined || depth > 4) return [];
  if (Array.isArray(val)) {
    const out = [];
    for (const item of val) {
      out.push(...unwrapJsonToStrings(item, { splitPlain, depth: depth + 1 }));
    }
    return out;
  }
  if (typeof val !== 'string') {
    const s = String(val).trim();
    return s ? [s] : [];
  }

  const trimmed = val.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) || typeof parsed === 'string') {
        return unwrapJsonToStrings(parsed, { splitPlain, depth: depth + 1 });
      }
      return [];
    } catch {
      if (!splitPlain) return [];
      const cleaned = trimmed.replace(/^\[+|\]+$/g, '').replace(/^"+|"+$/g, '');
      return cleaned
        .split(/[\s,，、;；]+/)
        .map((p) => p.trim().replace(/^["'\[\]]+|["'\[\]]+$/g, '').trim())
        .filter(Boolean);
    }
  }

  if (!splitPlain) return [trimmed];
  return trimmed
    .split(/[\s,，、;；]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function toExcludeSet(excludeCodes) {
  const set = new Set();
  if (!excludeCodes) return set;
  for (const code of excludeCodes) {
    if (!code) continue;
    const raw = String(code).trim().replace(/^#+/, '').toUpperCase();
    if (!raw) continue;
    set.add(raw);
    const normalized = normalizeCategoryCode(raw);
    if (normalized) set.add(normalized);
  }
  return set;
}

export function parseTagList(raw, opts = {}) {
  const maxCount = Number.isFinite(Number(opts.maxCount)) && Number(opts.maxCount) > 0
    ? Math.trunc(Number(opts.maxCount))
    : 24;
  const excludeSet = toExcludeSet(opts.excludeCodes);
  const tokens = unwrapJsonToStrings(raw, { splitPlain: true, depth: 0 });
  const result = [];
  const seen = new Set();

  for (const tok of tokens) {
    const clean = String(tok ?? '').trim().replace(/^#+/, '').trim();
    if (!clean) continue;
    const upper = clean.toUpperCase();
    const mapped = CATEGORY_ALIASES[upper] || upper;
    if (excludeSet.has(upper) || excludeSet.has(mapped)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= maxCount) break;
  }
  return result;
}

export function serializeTagList(raw, opts = {}) {
  return JSON.stringify(parseTagList(raw, opts));
}

export function parseStringArray(raw) {
  const tokens = unwrapJsonToStrings(raw, { splitPlain: false, depth: 0 });
  const result = [];
  const seen = new Set();
  for (const tok of tokens) {
    const clean = String(tok ?? '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

function unwrapJsonToArray(val, depth = 0) {
  if (val === null || val === undefined || depth > 4) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed);
        return unwrapJsonToArray(parsed, depth + 1);
      } catch {
        return [];
      }
    }
  }
  return [];
}

export function parseSubtasks(raw) {
  const items = unwrapJsonToArray(raw);
  const result = [];
  for (const item of items) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) result.push({ text, done: false });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text ?? item.title ?? '').trim();
    if (!text) continue;
    const normalized = {
      text,
      done: Boolean(item.done),
    };
    if (item.category_code) {
      const cat = normalizeCategoryCode(item.category_code);
      if (cat && VALID_CAT_CODE_RE.test(cat)) normalized.category_code = cat;
    }
    result.push(normalized);
  }
  return result;
}

export function normalizeCategoryRecord(raw, fallbackSortOrder = 99) {
  if (!raw || typeof raw !== 'object') return null;
  const code = normalizeCategoryCode(raw.code);
  if (!code || !VALID_CAT_CODE_RE.test(code)) return null;

  const preset = ALL_PRESET_CATEGORIES.get(code);
  const rawAccent = typeof raw.accent === 'string' && VALID_HEX_RE.test(raw.accent.trim())
    ? raw.accent.trim().toLowerCase()
    : (preset?.accent || '#3b82f6');
  const derived = deriveCategoryColors(rawAccent);
  const colorLight = typeof raw.color_light === 'string' && VALID_HEX_RE.test(raw.color_light.trim())
    ? raw.color_light.trim().toLowerCase()
    : (preset?.color_light || derived.color_light);
  const colorDark = typeof raw.color_dark === 'string' && VALID_HEX_RE.test(raw.color_dark.trim())
    ? raw.color_dark.trim().toLowerCase()
    : (preset?.color_dark || derived.color_dark);
  const name = String(raw.name || '').trim() || preset?.name || code;
  const energySlot = VALID_ENERGY_SLOTS.has(raw.energy_slot)
    ? raw.energy_slot
    : (preset?.energy_slot || 'any');
  const sortNum = Number(raw.sort_order);
  const sortOrder = Number.isFinite(sortNum) ? Math.trunc(sortNum) : (preset?.sort_order ?? fallbackSortOrder);
  const description = typeof raw.description === 'string'
    ? raw.description.trim()
    : (preset?.description || '');

  return {
    code,
    name,
    color_light: colorLight,
    color_dark: colorDark,
    accent: derived.accent,
    sort_order: sortOrder,
    energy_slot: energySlot,
    description,
  };
}

export function normalizeExportTask(task) {
  if (!task || typeof task !== 'object') return task;
  const cat = task.category_code ? normalizeCategoryCode(task.category_code) : null;
  const cleanCat = cat && VALID_CAT_CODE_RE.test(cat) ? cat : null;
  return {
    ...task,
    category_code: cleanCat,
    extra_tags: parseTagList(task.extra_tags, { excludeCodes: cleanCat ? [cleanCat] : [] }),
    wikilinks: parseStringArray(task.wikilinks),
    subtasks: parseSubtasks(task.subtasks),
  };
}

export function normalizeExportMemo(memo) {
  if (!memo || typeof memo !== 'object') return memo;
  const cat = memo.category_code ? normalizeCategoryCode(memo.category_code) : null;
  const cleanCat = cat && VALID_CAT_CODE_RE.test(cat) ? cat : null;
  return {
    ...memo,
    category_code: cleanCat,
    tags: parseTagList(memo.tags, { excludeCodes: cleanCat ? [cleanCat] : [], maxCount: 24 }),
    pinned: Boolean(memo.pinned),
    archived: Boolean(memo.archived),
  };
}

export function buildJsonExportPayload({
  tasks = [],
  categories = [],
  settings = null,
  routines = [],
  plans = [],
  memos = [],
  countdowns = [],
  day_records = [],
  today = getLocalToday(),
  full = true,
  exported_at = new Date().toISOString(),
} = {}) {
  const normalizedTasks = (Array.isArray(tasks) ? tasks : []).map(normalizeExportTask);
  const payload = {
    generator: 'ChronoCore by Ruting',
    schema_version: 1,
    exported_at,
    today,
    count: normalizedTasks.length,
    tasks: normalizedTasks,
  };

  if (full) {
    const normalizedCategories = (Array.isArray(categories) ? categories : [])
      .map((c, idx) => normalizeCategoryRecord(c, idx + 1))
      .filter(Boolean);
    payload.categories = normalizedCategories;

    if (settings && typeof settings === 'object') {
      payload.settings = {
        ...settings,
        llm_api_key: '',
        llm_api_key_set: Boolean(settings.llm_api_key_set || settings.llm_api_key),
      };
    }

    payload.routines = Array.isArray(routines) ? routines : [];
    payload.plans = Array.isArray(plans) ? plans : [];
    payload.memos = (Array.isArray(memos) ? memos : []).map(normalizeExportMemo);
    payload.countdowns = Array.isArray(countdowns) ? countdowns : [];
    payload.day_records = Array.isArray(day_records) ? day_records : [];
  }

  return payload;
}

export function buildMarkdownExport(tasks = [], rangeLabel = getLocalToday(), opts = {}) {
  const grouped = new Map();
  for (const rawTask of Array.isArray(tasks) ? tasks : []) {
    const t = normalizeExportTask(rawTask);
    if (!t || !t.date) continue;
    const list = grouped.get(t.date) || [];
    list.push(t);
    grouped.set(t.date, list);
  }

  const out = [`# ChronoCore Export (${rangeLabel})\n`];
  for (const [date, list] of grouped.entries()) {
    out.push(`## ${date}`);
    for (const t of list) {
      const box = t.status === 'done' ? 'x' : t.status === 'cancelled' ? '-' : ' ';
      const timePart = t.start_time && t.end_time ? `${t.start_time} - ${t.end_time} ` : '';
      const tagPart = t.category_code ? ` #${t.category_code}` : '';
      const subPart = t.sub_category ? ` #${t.sub_category}` : '';
      const exclude = [];
      if (t.category_code) exclude.push(t.category_code);
      if (t.sub_category) exclude.push(t.sub_category);
      const extraTags = parseTagList(t.extra_tags, { excludeCodes: exclude });
      const extraPart = extraTags.map((tg) => ` #${tg}`).join('');
      out.push(`- [${box}] ${timePart}${t.title}${tagPart}${subPart}${extraPart}`);
      if (t.notes) {
        for (const nl of String(t.notes).split(/\r?\n/)) out.push(`    ${nl}`);
      }
      for (const st of t.subtasks || []) {
        out.push(`    - [${st.done ? 'x' : ' '}] ${st.text}`);
      }
    }
    out.push('');
  }

  const memos = Array.isArray(opts.memos) ? opts.memos : [];
  if (memos.length > 0) {
    out.push('## Memos');
    for (const rawMemo of memos) {
      const m = normalizeExportMemo(rawMemo);
      if (!m) continue;
      const flags = [];
      if (m.pinned) flags.push('置顶');
      if (m.archived) flags.push('已归档');
      if (m.date) flags.push(m.date);
      if (m.next_remind_at) flags.push(`复查:${m.next_remind_at}`);
      // Use [CODE] instead of #CODE so category codes remain distinct from memo #tags
      const catPart = m.category_code ? ` [${m.category_code}]` : '';
      const flagPart = flags.length ? ` (${flags.join(' · ')})` : '';
      const tagPart = (m.tags || []).map((tg) => ` #${tg}`).join('');
      const heading = m.title ? `**${m.title}**` : (String(m.content || '').split(/\r?\n/)[0] || '(空备忘)');
      out.push(`- ${heading}${catPart}${flagPart}${tagPart}`);
      const contentLines = String(m.content || '').split(/\r?\n/);
      const bodyLines = m.title ? contentLines : contentLines.slice(1);
      for (const bl of bodyLines) {
        if (bl !== '') out.push(`    ${bl}`);
      }
    }
    out.push('');
  }

  return out.join('\n');
}

function parseTaskTimeBounds(raw) {
  let sm = raw.start_min !== undefined && raw.start_min !== null && raw.start_min !== ''
    ? Number(raw.start_min)
    : null;
  let em = raw.end_min !== undefined && raw.end_min !== null && raw.end_min !== ''
    ? Number(raw.end_min)
    : null;
  if (sm === null && raw.start_time) sm = parseTimeToMinutes(raw.start_time);
  if (em === null && raw.end_time) em = parseTimeToMinutes(raw.end_time);

  if (sm !== null && (!Number.isFinite(sm) || sm < 0 || sm > 1799)) sm = null;
  if (em !== null && (!Number.isFinite(em) || em < 0 || em > 1800)) em = null;

  if (sm !== null && em !== null) {
    if (em < sm && em < 720 && sm >= 1080) {
      em += 1440;
    } else if (em <= sm) {
      em = sm + (Number(raw.duration_min) > 0 ? Math.min(1440, Math.round(Number(raw.duration_min))) : 30);
    }
    if (em - sm > 1440) em = sm + 1440;
  } else if (sm !== null) {
    em = sm + (Number(raw.duration_min) > 0 ? Math.min(1440, Math.round(Number(raw.duration_min))) : 30);
  } else {
    em = null;
  }

  let durationMin = null;
  if (sm !== null && em !== null) {
    durationMin = em - sm;
  } else if (Number.isFinite(Number(raw.duration_min)) && Number(raw.duration_min) > 0) {
    durationMin = Math.min(1440, Math.round(Number(raw.duration_min)));
  }

  return { start_min: sm, end_min: em, duration_min: durationMin };
}

function parseDaysOfWeek(raw) {
  const arr = unwrapJsonToArray(raw);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const n = Number(item);
    if (!Number.isInteger(n) || n < 0 || n > 6 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

function extractInlineMemoTags(content, excludeTokens) {
  if (!content) return [];
  const found = [];
  const matches = String(content).matchAll(INLINE_TAG_RE);
  for (const m of matches) {
    const candidate = m[1];
    if (!candidate) continue;
    if (excludeTokens.has(candidate.toUpperCase())) continue;
    found.push(candidate);
  }
  return found;
}

export function importJsonExportBundle(db, rawBundle, opts = {}) {
  if (rawBundle === null || rawBundle === undefined || typeof rawBundle !== 'object') {
    throw makeBadRequest('导入数据必须是合法 JSON 对象或任务数组');
  }
  const bundle = Array.isArray(rawBundle) ? { tasks: rawBundle } : rawBundle;
  if (Array.isArray(rawBundle) === false && Array.isArray(bundle.tasks) === false
    && Array.isArray(bundle.categories) === false
    && Array.isArray(bundle.memos) === false
    && Array.isArray(bundle.routines) === false
    && Array.isArray(bundle.plans) === false
    && Array.isArray(bundle.countdowns) === false
    && Array.isArray(bundle.day_records) === false) {
    throw makeBadRequest('未识别到可导入的字段（categories / tasks / memos / routines / plans / countdowns / day_records）');
  }

  const dedupe = opts.dedupe !== false;
  const imported = {
    categories: 0,
    day_records: 0,
    tasks: 0,
    memos: 0,
    routines: 0,
    plans: 0,
    countdowns: 0,
  };
  const updated = {
    categories: 0,
    tasks: 0,
    memos: 0,
  };
  const skipped = {
    tasks: 0,
    memos: 0,
  };

  db.exec('BEGIN');
  try {
    const existingCats = db.prepare('SELECT code FROM categories').all();
    const validCodes = new Set(existingCats.map((r) => String(r.code).toUpperCase()));

    const selCatStmt = db.prepare('SELECT code FROM categories WHERE code = ?');
    const insCatStmt = db.prepare(`
      INSERT INTO categories (code, name, color_light, color_dark, accent, sort_order, energy_slot, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updCatStmt = db.prepare(`
      UPDATE categories
      SET name = ?, color_light = ?, color_dark = ?, accent = ?, sort_order = ?, energy_slot = ?, description = ?
      WHERE code = ?
    `);

    const upsertCategory = (cat) => {
      const exists = selCatStmt.get(cat.code);
      if (exists) {
        updCatStmt.run(cat.name, cat.color_light, cat.color_dark, cat.accent, cat.sort_order, cat.energy_slot, cat.description, cat.code);
        updated.categories++;
      } else {
        insCatStmt.run(cat.code, cat.name, cat.color_light, cat.color_dark, cat.accent, cat.sort_order, cat.energy_slot, cat.description);
        imported.categories++;
      }
      validCodes.add(cat.code);
    };

    const ensureCategoryExists = (rawCode) => {
      if (rawCode === null || rawCode === undefined || rawCode === '') return null;
      const code = normalizeCategoryCode(rawCode);
      if (!code || !VALID_CAT_CODE_RE.test(code)) return null;
      if (validCodes.has(code)) return code;
      const preset = ALL_PRESET_CATEGORIES.get(code);
      const fallback = preset
        ? normalizeCategoryRecord(preset, preset.sort_order ?? 99)
        : normalizeCategoryRecord({ code, name: code, accent: '#64748b', energy_slot: 'any', description: '' }, 99);
      if (!fallback) return null;
      insCatStmt.run(
        fallback.code,
        fallback.name,
        fallback.color_light,
        fallback.color_dark,
        fallback.accent,
        fallback.sort_order,
        fallback.energy_slot,
        fallback.description
      );
      validCodes.add(fallback.code);
      imported.categories++;
      return fallback.code;
    };

    // 1. Categories
    if (Array.isArray(bundle.categories)) {
      for (let i = 0; i < bundle.categories.length; i++) {
        const norm = normalizeCategoryRecord(bundle.categories[i], i + 1);
        if (!norm) continue;
        upsertCategory(norm);
      }
    }

    // 2. Day Records
    const ensureDayStmt = db.prepare(`INSERT OR IGNORE INTO day_records (date, source) VALUES (?, 'import')`);
    const selDayStmt = db.prepare('SELECT * FROM day_records WHERE date = ?');
    const updDayStmt = db.prepare(`
      UPDATE day_records
      SET wake_time = ?, sleep_time = ?, location = ?, weather = ?, updated_at = datetime('now', 'localtime')
      WHERE date = ?
    `);
    if (Array.isArray(bundle.day_records)) {
      for (const dr of bundle.day_records) {
        if (!dr || typeof dr !== 'object' || !isValidDateStr(dr.date)) continue;
        const date = dr.date.trim();
        const insInfo = ensureDayStmt.run(date);
        if (insInfo.changes > 0) imported.day_records++;
        const cur = selDayStmt.get(date);
        if (cur) {
          const nextWake = cur.wake_time || (dr.wake_time ? String(dr.wake_time).trim() : null);
          const nextSleep = cur.sleep_time || (dr.sleep_time ? String(dr.sleep_time).trim() : null);
          const nextLoc = cur.location || (dr.location ? String(dr.location).trim() : null);
          const nextWeather = cur.weather || (dr.weather ? String(dr.weather).trim() : null);
          if (nextWake !== cur.wake_time || nextSleep !== cur.sleep_time || nextLoc !== cur.location || nextWeather !== cur.weather) {
            updDayStmt.run(nextWake, nextSleep, nextLoc, nextWeather, date);
          }
        }
      }
    }

    // 3. Routines
    const selRoutineStmt = db.prepare(`
      SELECT id FROM routines
      WHERE title = ? AND freq_type = ? AND preferred_start_min IS ? AND duration_min = ?
      LIMIT 1
    `);
    const insRoutineStmt = db.prepare(`
      INSERT INTO routines (
        title, category_code, freq_type, days_of_week, preferred_start_min,
        duration_min, priority, energy_slot, active, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    if (Array.isArray(bundle.routines)) {
      for (const r of bundle.routines) {
        if (!r || typeof r !== 'object') continue;
        const title = String(r.title || '').trim();
        if (!title) continue;
        const freqType = VALID_FREQ_TYPES.has(r.freq_type) ? r.freq_type : 'daily';
        let prefMin = r.preferred_start_min !== undefined && r.preferred_start_min !== null && r.preferred_start_min !== ''
          ? Number(r.preferred_start_min)
          : null;
        if (prefMin === null && r.preferred_start_time) prefMin = parseTimeToMinutes(r.preferred_start_time);
        if (prefMin !== null && !Number.isFinite(prefMin)) prefMin = null;
        const durationMin = Math.max(5, Math.min(1440, Math.round(Number(r.duration_min) || 60)));
        if (dedupe && selRoutineStmt.get(title, freqType, prefMin, durationMin)) continue;
        const cat = ensureCategoryExists(r.category_code);
        const days = parseDaysOfWeek(r.days_of_week);
        const priority = Math.max(1, Math.min(5, Math.round(Number(r.priority) || 2)));
        const energySlot = VALID_ENERGY_SLOTS.has(r.energy_slot) ? r.energy_slot : 'any';
        const active = r.active === undefined ? 1 : (r.active ? 1 : 0);
        const notes = String(r.notes || '');
        insRoutineStmt.run(title, cat, freqType, JSON.stringify(days), prefMin, durationMin, priority, energySlot, active, notes);
        imported.routines++;
      }
    }

    // 4. Plans (with oldId -> newId parent_id repair)
    const planIdMap = new Map();
    const selPlanStmt = db.prepare(`
      SELECT id FROM plans
      WHERE title = ? AND horizon = ? AND target_date IS ?
      LIMIT 1
    `);
    const insPlanStmt = db.prepare(`
      INSERT INTO plans (
        title, horizon, parent_id, category_code, priority, energy_slot,
        start_date, target_date, est_hours, chunk_min, progress, progress_mode, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updPlanParentStmt = db.prepare('UPDATE plans SET parent_id = ? WHERE id = ?');
    if (Array.isArray(bundle.plans)) {
      const pendingParents = [];
      for (const p of bundle.plans) {
        if (!p || typeof p !== 'object') continue;
        const title = String(p.title || '').trim();
        if (!title) continue;
        const horizon = VALID_HORIZONS.has(p.horizon) ? p.horizon : 'short';
        const targetDate = isValidDateStr(p.target_date) ? p.target_date.trim() : null;
        const startDate = isValidDateStr(p.start_date) ? p.start_date.trim() : null;
        const oldId = p.id !== undefined && p.id !== null ? Number(p.id) : null;
        const existing = dedupe ? selPlanStmt.get(title, horizon, targetDate) : null;
        if (existing) {
          if (oldId !== null && Number.isFinite(oldId)) planIdMap.set(oldId, existing.id);
          continue;
        }
        const cat = ensureCategoryExists(p.category_code);
        const priority = Math.max(1, Math.min(5, Math.round(Number(p.priority) || 2)));
        const energySlot = VALID_ENERGY_SLOTS.has(p.energy_slot) ? p.energy_slot : 'any';
        const estHours = p.est_hours !== undefined && p.est_hours !== null && p.est_hours !== '' && Number.isFinite(Number(p.est_hours))
          ? Number(p.est_hours)
          : null;
        const chunkMin = Math.max(10, Math.min(480, Math.round(Number(p.chunk_min) || 60)));
        const progress = Math.max(0, Math.min(100, Math.round(Number(p.progress) || 0)));
        const progressMode = VALID_PROGRESS_MODES.has(p.progress_mode) ? p.progress_mode : 'manual';
        const status = VALID_PLAN_STATUS.has(p.status) ? p.status : 'active';
        const notes = String(p.notes || '');
        const info = insPlanStmt.run(
          title, horizon, null, cat, priority, energySlot,
          startDate, targetDate, estHours, chunkMin, progress, progressMode, status, notes
        );
        const newId = Number(info.lastInsertRowid);
        if (oldId !== null && Number.isFinite(oldId)) planIdMap.set(oldId, newId);
        if (p.parent_id !== undefined && p.parent_id !== null && Number.isFinite(Number(p.parent_id))) {
          pendingParents.push({ newId, oldParentId: Number(p.parent_id) });
        }
        imported.plans++;
      }
      for (const item of pendingParents) {
        const mappedParent = planIdMap.get(item.oldParentId);
        if (mappedParent && mappedParent !== item.newId) {
          updPlanParentStmt.run(mappedParent, item.newId);
        }
      }
    }

    // 5. Tasks
    const selTaskByExtStmt = db.prepare('SELECT * FROM tasks WHERE external_id = ? AND deleted_at IS NULL LIMIT 1');
    const selTaskNaturalStmt = db.prepare(`
      SELECT * FROM tasks
      WHERE date = ? AND title = ? AND start_min IS ? AND end_min IS ? AND deleted_at IS NULL
      LIMIT 1
    `);
    const insTaskStmt = db.prepare(`
      INSERT INTO tasks (
        date, title, start_min, end_min, duration_min, status, confirm_state,
        category_code, sub_category, extra_tags, wikilinks, notes, subtasks,
        sort_order, source, external_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updTaskStmt = db.prepare(`
      UPDATE tasks
      SET status = ?, confirm_state = ?, category_code = ?, sub_category = ?,
          extra_tags = ?, wikilinks = ?, notes = ?, subtasks = ?, duration_min = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);
    const maxOrdStmt = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM tasks WHERE date = ?');

    if (Array.isArray(bundle.tasks)) {
      for (const t of bundle.tasks) {
        if (!t || typeof t !== 'object') { skipped.tasks++; continue; }
        const date = typeof t.date === 'string' ? t.date.trim() : '';
        const title = String(t.title || '').trim();
        if (!isValidDateStr(date) || !title) { skipped.tasks++; continue; }

        const bounds = parseTaskTimeBounds(t);
        const cat = ensureCategoryExists(t.category_code);
        const status = VALID_TASK_STATUS.has(t.status) ? t.status : 'todo';
        const confirmState = VALID_CONFIRM_STATES.has(t.confirm_state) ? t.confirm_state : 'confirmed';
        const extraTags = parseTagList(t.extra_tags, { excludeCodes: cat ? [cat] : [] });
        const wikilinks = parseStringArray(t.wikilinks);
        const subtasks = parseSubtasks(t.subtasks);
        const subCategory = t.sub_category && String(t.sub_category).trim()
          ? String(t.sub_category).trim()
          : (cat === 'EW' ? inferEwSubCategory(title, extraTags) : null);
        const notes = String(t.notes || '');
        const externalId = typeof t.external_id === 'string' && t.external_id.trim() ? t.external_id.trim() : null;
        const source = String(t.source || 'import').trim() || 'import';

        ensureDayStmt.run(date);

        let existing = null;
        if (externalId) {
          existing = selTaskByExtStmt.get(externalId);
        }
        if (!existing && dedupe) {
          existing = selTaskNaturalStmt.get(date, title, bounds.start_min, bounds.end_min);
        }

        if (existing) {
          const nextCat = cat || existing.category_code || null;
          const mergedTags = parseTagList(
            [...parseTagList(existing.extra_tags), ...extraTags],
            { excludeCodes: nextCat ? [nextCat] : [] }
          );
          const mergedLinks = parseStringArray([...parseStringArray(existing.wikilinks), ...wikilinks]);
          const nextSubtasks = subtasks.length > 0 ? subtasks : parseSubtasks(existing.subtasks);
          const nextSubCat = subCategory || existing.sub_category || (nextCat === 'EW' ? inferEwSubCategory(title, mergedTags) : null);
          const nextNotes = notes || existing.notes || '';
          const nextDur = bounds.duration_min ?? existing.duration_min ?? null;
          updTaskStmt.run(
            status,
            confirmState,
            nextCat,
            nextSubCat,
            JSON.stringify(mergedTags),
            JSON.stringify(mergedLinks),
            nextNotes,
            JSON.stringify(nextSubtasks),
            nextDur,
            existing.id
          );
          updated.tasks++;
        } else {
          const maxOrd = Number(maxOrdStmt.get(date)?.m ?? -1);
          const sortOrder = Number.isFinite(Number(t.sort_order)) ? Math.trunc(Number(t.sort_order)) : maxOrd + 1;
          insTaskStmt.run(
            date,
            title,
            bounds.start_min,
            bounds.end_min,
            bounds.duration_min,
            status,
            confirmState,
            cat,
            subCategory,
            JSON.stringify(extraTags),
            JSON.stringify(wikilinks),
            notes,
            JSON.stringify(subtasks),
            sortOrder,
            source,
            externalId
          );
          imported.tasks++;
        }
      }
    }

    // 6. Memos
    const selMemoNaturalStmt = db.prepare(`
      SELECT * FROM memos
      WHERE title = ? AND content = ? AND date IS ? AND deleted_at IS NULL
      LIMIT 1
    `);
    const insMemoStmt = db.prepare(`
      INSERT INTO memos (
        title, content, date, category_code, tags, pinned, archived,
        next_remind_at, remind_interval_days, snooze_until, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updMemoStmt = db.prepare(`
      UPDATE memos
      SET category_code = ?, tags = ?, pinned = ?, archived = ?,
          next_remind_at = ?, remind_interval_days = ?, snooze_until = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);
    const categoryTokenSet = new Set([
      ...KNOWN_CATEGORY_CODES,
      ...Object.keys(CATEGORY_ALIASES),
    ]);

    if (Array.isArray(bundle.memos)) {
      for (const m of bundle.memos) {
        if (!m || typeof m !== 'object') { skipped.memos++; continue; }
        const title = String(m.title || '').trim();
        const content = String(m.content ?? '').trim() || title;
        if (!content) { skipped.memos++; continue; }
        const date = isValidDateStr(m.date) ? m.date.trim() : null;
        const cat = ensureCategoryExists(m.category_code);
        const allCatTokens = new Set([...categoryTokenSet, ...validCodes]);
        const inlineTags = extractInlineMemoTags(content, allCatTokens);
        const tags = parseTagList(
          [...parseTagList(m.tags, { excludeCodes: cat ? [cat] : [], maxCount: 24 }), ...inlineTags],
          { excludeCodes: cat ? [cat] : [], maxCount: 24 }
        );
        const pinned = m.pinned ? 1 : 0;
        const archived = m.archived ? 1 : 0;
        const nextRemindAt = isValidDateStr(m.next_remind_at) ? m.next_remind_at.trim() : null;
        const remindIntervalDays = m.remind_interval_days !== undefined && m.remind_interval_days !== null && m.remind_interval_days !== '' && Number.isFinite(Number(m.remind_interval_days))
          ? Math.max(1, Math.min(365, Math.round(Number(m.remind_interval_days))))
          : null;
        const snoozeUntil = isValidDateStr(m.snooze_until) ? m.snooze_until.trim() : null;
        const source = String(m.source || 'import').trim() || 'import';

        const existing = dedupe ? selMemoNaturalStmt.get(title, content, date) : null;
        if (existing) {
          const nextCat = cat || existing.category_code || null;
          const mergedTags = parseTagList(
            [...parseTagList(existing.tags), ...tags],
            { excludeCodes: nextCat ? [nextCat] : [], maxCount: 24 }
          );
          updMemoStmt.run(
            nextCat,
            JSON.stringify(mergedTags),
            pinned || existing.pinned ? 1 : 0,
            archived || existing.archived ? 1 : 0,
            nextRemindAt || existing.next_remind_at || null,
            remindIntervalDays ?? existing.remind_interval_days ?? null,
            snoozeUntil || existing.snooze_until || null,
            existing.id
          );
          updated.memos++;
        } else {
          insMemoStmt.run(
            title,
            content,
            date,
            cat,
            JSON.stringify(tags),
            pinned,
            archived,
            nextRemindAt,
            remindIntervalDays,
            snoozeUntil,
            source
          );
          imported.memos++;
        }
      }
    }

    // 7. Countdowns
    const selCdNaturalStmt = db.prepare(`
      SELECT id FROM countdowns
      WHERE kind = ? AND title = ? AND target_date IS ? AND next_due_date IS ? AND deleted_at IS NULL
      LIMIT 1
    `);
    const insCdStmt = db.prepare(`
      INSERT INTO countdowns (
        kind, title, group_tag, category_code, target_date, target_time_min,
        cycle_mode, interval_days, monthly_day, anchor_date, last_done_at, next_due_date,
        remind_before_days, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    if (Array.isArray(bundle.countdowns)) {
      for (const c of bundle.countdowns) {
        if (!c || typeof c !== 'object') continue;
        const title = String(c.title || '').trim();
        if (!title) continue;
        const kind = VALID_CD_KINDS.has(c.kind) ? c.kind : 'once';
        const targetDate = isValidDateStr(c.target_date) ? c.target_date.trim() : null;
        const nextDueDate = isValidDateStr(c.next_due_date) ? c.next_due_date.trim() : null;
        if (dedupe && selCdNaturalStmt.get(kind, title, targetDate, nextDueDate)) continue;
        const cat = ensureCategoryExists(c.category_code);
        const groupTag = String(c.group_tag || '生活').trim() || '生活';
        const targetTimeMin = c.target_time_min !== undefined && c.target_time_min !== null && Number.isFinite(Number(c.target_time_min))
          ? Math.trunc(Number(c.target_time_min))
          : (c.target_time ? parseTimeToMinutes(c.target_time) : null);
        const cycleMode = VALID_CYCLE_MODES.has(c.cycle_mode) ? c.cycle_mode : 'from_completion';
        const intervalDays = c.interval_days !== undefined && c.interval_days !== null && Number.isFinite(Number(c.interval_days))
          ? Math.max(1, Math.round(Number(c.interval_days)))
          : null;
        const monthlyDay = c.monthly_day !== undefined && c.monthly_day !== null && Number.isFinite(Number(c.monthly_day))
          ? Math.max(1, Math.min(31, Math.round(Number(c.monthly_day))))
          : null;
        const anchorDate = isValidDateStr(c.anchor_date) ? c.anchor_date.trim() : null;
        const lastDoneAt = isValidDateStr(c.last_done_at) ? c.last_done_at.trim() : null;
        const remindBeforeDays = c.remind_before_days !== undefined && c.remind_before_days !== null && Number.isFinite(Number(c.remind_before_days))
          ? Math.max(0, Math.min(365, Math.round(Number(c.remind_before_days))))
          : null;
        const status = VALID_CD_STATUS.has(c.status) ? c.status : 'active';
        const notes = String(c.notes || '');
        insCdStmt.run(
          kind, title, groupTag, cat, targetDate, targetTimeMin,
          cycleMode, intervalDays, monthlyDay, anchorDate, lastDoneAt, nextDueDate,
          remindBeforeDays, status, notes
        );
        imported.countdowns++;
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { ok: true, imported, updated, skipped };
}
