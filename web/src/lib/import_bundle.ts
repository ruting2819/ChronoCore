import { L } from './edition';
import type { Category, EnergySlot } from './types';

export const AUTO_ACCENT_PALETTE = [
  '#3b82f6',
  '#8b5cf6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#6366f1',
  '#84cc16',
  '#ef4444',
];

const CATEGORY_ALIASES: Record<string, string> = {
  JB: 'JP',
  TR: 'TD',
  TRANS: 'TD',
};

const KNOWN_PRESET_MAP: Record<string, { name: string; accent: string; energy_slot: EnergySlot; description: string }> = {
  WORK: { name: L('深度工作', 'Deep Work'), accent: '#3b82f6', energy_slot: 'morning', description: L('核心业务、方案文档、编程产出', 'Core projects, writing, and coding') },
  MEET: { name: L('会议协作', 'Meetings'), accent: '#8b5cf6', energy_slot: 'afternoon', description: L('站会、评审、沟通对齐', 'Standups, reviews, and calls') },
  GROW: { name: L('学习成长', 'Learning'), accent: '#22c55e', energy_slot: 'any', description: L('阅读、课程、技能复盘', 'Reading, courses, and skill practice') },
  HEALTH: { name: L('运动健康', 'Health & Fitness'), accent: '#14b8a6', energy_slot: 'evening', description: L('健身、跑步、就医体检', 'Workouts, running, and wellness') },
  LIFE: { name: L('生活作息', 'Life & Routines'), accent: '#f59e0b', energy_slot: 'any', description: L('用餐、通勤、采买家务', 'Meals, commuting, and errands') },
  FUN: { name: L('娱乐社交', 'Leisure & Social'), accent: '#ec4899', energy_slot: 'evening', description: L('放松休闲、聚会娱乐', 'Hobbies, entertainment, and social') },
  FOCUS: { name: L('专注产出', 'Deep Focus'), accent: '#3b82f6', energy_slot: 'morning', description: L('核心学习、工作与创作', 'Core work, study, and creative output') },
  EW: { name: L('学业/科研', 'Study & Research'), accent: '#a855f7', energy_slot: 'morning', description: L('论文、实验、课程作业', 'Papers, labs, and coursework') },
  PW: { name: L('个人建设', 'Personal Projects'), accent: '#3b82f6', energy_slot: 'any', description: L('个人项目、工具维护、复盘', 'Side projects, tools, and reviews') },
  JP: { name: L('兼职/项目', 'Work & Projects'), accent: '#f87171', energy_slot: 'evening', description: L('兼职、外包、有计划的工作', 'Planned work and client projects') },
  PE: { name: L('运动健身', 'Fitness'), accent: '#10b981', energy_slot: 'evening', description: L('游泳、瑜伽、跑步等体育活动', 'Sports, workouts, and recovery') },
  EA: { name: L('娱乐休闲', 'Leisure'), accent: '#84cc16', energy_slot: 'evening', description: L('游戏、视频、休闲社交', 'Games, shows, and relaxing') },
  FD: { name: L('基础作息', 'Daily Basics'), accent: '#94a3b8', energy_slot: 'any', description: L('洗漱、饮食、休息等基础需求', 'Meals, hygiene, and rest') },
  PA: { name: L('生活事务', 'Life & Admin'), accent: '#f59e0b', energy_slot: 'afternoon', description: L('就医、报销、日常手续', 'Appointments and errands') },
  TD: { name: L('出行/交通', 'Commute & Travel'), accent: '#eab308', energy_slot: 'any', description: L('通勤、地铁、外出移动', 'Transit and travel') },
  DDL: { name: L('截止提醒', 'Deadline'), accent: '#ef4444', energy_slot: 'morning', description: L('重要截止节点提醒', 'Urgent due dates and reminders') },
};

const VALID_SLOTS = new Set<EnergySlot>(['morning', 'afternoon', 'evening', 'any']);
const VALID_HEX_RE = /^#[0-9a-f]{6}$/i;
const VALID_CAT_CODE_RE = /^[A-Z0-9_]{1,12}$/;

export interface ImportedCategoryDef {
  code: string;
  name: string;
  accent?: string;
  color_light?: string;
  color_dark?: string;
  sort_order?: number;
  energy_slot?: EnergySlot;
  description?: string;
}

export interface ParsedImportBundle {
  rawBundle: Record<string, unknown>;
  categories: ImportedCategoryDef[];
  tasks: Record<string, unknown>[];
  memos: Record<string, unknown>[];
  routines: Record<string, unknown>[];
  plans: Record<string, unknown>[];
  countdowns: Record<string, unknown>[];
  dayRecords: Record<string, unknown>[];
  counts: {
    categories: number;
    tasks: number;
    memos: number;
    routines: number;
    plans: number;
    countdowns: number;
    dayRecords: number;
  };
}

export interface CalibratedCategoryRow {
  sourceCode: string;
  targetCode: string;
  name: string;
  accent: string;
  energy_slot: EnergySlot;
  description: string;
  status: 'existing' | 'new';
  itemCount: number;
}

export function normalizeImportCatCode(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const upper = String(raw).trim().replace(/^#+/, '').toUpperCase();
  if (!upper) return null;
  const mapped = CATEGORY_ALIASES[upper] || upper;
  return VALID_CAT_CODE_RE.test(mapped) ? mapped : null;
}

function parseIcsDateTime(rawVal: string): { date: string; min: number | null } | null {
  const clean = rawVal.trim();
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`, min: null };
  }
  const dt = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (!dt) return null;
  if (dt[7]?.toUpperCase() === 'Z') {
    const utc = new Date(
      Date.UTC(Number(dt[1]), Number(dt[2]) - 1, Number(dt[3]), Number(dt[4]), Number(dt[5]), Number(dt[6] || '0'))
    );
    const y = utc.getFullYear();
    const m = String(utc.getMonth() + 1).padStart(2, '0');
    const d = String(utc.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, min: utc.getHours() * 60 + utc.getMinutes() };
  }
  return {
    date: `${dt[1]}-${dt[2]}-${dt[3]}`,
    min: Number(dt[4]) * 60 + Number(dt[5]),
  };
}

function asObjArray(val: unknown): Record<string, unknown>[] {
  if (!Array.isArray(val)) return [];
  return val.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)));
}

export function parseLocalImportText(ext: string, text: string): ParsedImportBundle {
  if (ext === 'ics') {
    const unfolded = text.replace(/\r?\n[ \t]/g, '');
    const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
    const tasks: Record<string, unknown>[] = [];
    for (const blk of blocks) {
      const body = blk.split(/END:VEVENT/i)[0] || '';
      let summary = '';
      let desc = '';
      let categoriesRaw = '';
      let startInfo: { date: string; min: number | null } | null = null;
      let endInfo: { date: string; min: number | null } | null = null;
      for (const line of body.split(/\r?\n/)) {
        const idx = line.indexOf(':');
        if (idx <= 0) continue;
        const key = line.slice(0, idx).split(';')[0].trim().toUpperCase();
        const val = line.slice(idx + 1).trim();
        if (key === 'SUMMARY') summary = val.replace(/\\([,;nN\\])/g, (_, ch) => (ch.toLowerCase() === 'n' ? ' ' : ch));
        else if (key === 'DESCRIPTION') desc = val.replace(/\\[nN]/g, '\n').replace(/\\([,;\\])/g, '$1');
        else if (key === 'CATEGORIES') categoriesRaw = val;
        else if (key === 'DTSTART') startInfo = parseIcsDateTime(val);
        else if (key === 'DTEND') endInfo = parseIcsDateTime(val);
      }
      if (!startInfo || !summary.trim()) continue;
      let endMin: number | null = null;
      if (startInfo.min !== null) {
        if (endInfo && endInfo.min !== null) {
          endMin = endInfo.date > startInfo.date && endInfo.min < startInfo.min ? endInfo.min + 1440 : endInfo.min;
          if (endMin <= startInfo.min) endMin = startInfo.min + 30;
        } else {
          endMin = startInfo.min + 60;
        }
      }
      const firstCat = categoriesRaw ? normalizeImportCatCode(categoriesRaw.split(',')[0]) : null;
      tasks.push({
        date: startInfo.date,
        title: summary.trim(),
        start_min: startInfo.min,
        end_min: endMin,
        status: 'todo',
        category_code: firstCat,
        notes: desc,
        source: 'ics_import',
      });
    }
    const rawBundle: Record<string, unknown> = { tasks };
    return {
      rawBundle,
      categories: [],
      tasks,
      memos: [],
      routines: [],
      plans: [],
      countdowns: [],
      dayRecords: [],
      counts: {
        categories: 0,
        tasks: tasks.length,
        memos: 0,
        routines: 0,
        plans: 0,
        countdowns: 0,
        dayRecords: 0,
      },
    };
  }

  const raw = JSON.parse(text) as unknown;
  if (!raw || typeof raw !== 'object') {
    throw new Error(L('JSON 根节点必须是对象或任务数组', 'JSON root must be an object or an array of tasks'));
  }
  const rawBundle: Record<string, unknown> = Array.isArray(raw) ? { tasks: raw } : { ...(raw as Record<string, unknown>) };

  const categories = asObjArray(rawBundle.categories)
    .map((c): ImportedCategoryDef | null => {
      const code = normalizeImportCatCode(c.code);
      const name = String(c.name || '').trim();
      if (!code || !name) return null;
      const slotRaw = String(c.energy_slot || 'any') as EnergySlot;
      return {
        code,
        name,
        accent: typeof c.accent === 'string' && VALID_HEX_RE.test(c.accent.trim()) ? c.accent.trim().toLowerCase() : undefined,
        color_light: typeof c.color_light === 'string' ? c.color_light.trim() : undefined,
        color_dark: typeof c.color_dark === 'string' ? c.color_dark.trim() : undefined,
        sort_order: typeof c.sort_order === 'number' && Number.isFinite(c.sort_order) ? c.sort_order : undefined,
        energy_slot: VALID_SLOTS.has(slotRaw) ? slotRaw : 'any',
        description: typeof c.description === 'string' ? c.description : '',
      };
    })
    .filter((x): x is ImportedCategoryDef => x !== null);

  const tasks = asObjArray(rawBundle.tasks);
  const memos = asObjArray(rawBundle.memos);
  const routines = asObjArray(rawBundle.routines);
  const plans = asObjArray(rawBundle.plans);
  const countdowns = asObjArray(rawBundle.countdowns);
  const dayRecords = asObjArray(rawBundle.day_records);

  return {
    rawBundle,
    categories,
    tasks,
    memos,
    routines,
    plans,
    countdowns,
    dayRecords,
    counts: {
      categories: categories.length,
      tasks: tasks.length,
      memos: memos.length,
      routines: routines.length,
      plans: plans.length,
      countdowns: countdowns.length,
      dayRecords: dayRecords.length,
    },
  };
}

export function extractImportCategories(
  bundle: ParsedImportBundle,
  existingCategories: Category[]
): CalibratedCategoryRow[] {
  const existingMap = new Map<string, Category>();
  for (const c of existingCategories) {
    const norm = normalizeImportCatCode(c.code);
    if (norm) existingMap.set(norm, c);
  }

  const fileDefMap = new Map<string, ImportedCategoryDef>();
  for (const c of bundle.categories) {
    fileDefMap.set(c.code, c);
  }

  const countMap = new Map<string, number>();
  const bump = (arr: Record<string, unknown>[]) => {
    for (const item of arr) {
      const code = normalizeImportCatCode(item.category_code);
      if (!code) continue;
      countMap.set(code, (countMap.get(code) || 0) + 1);
    }
  };
  bump(bundle.tasks);
  bump(bundle.memos);
  bump(bundle.routines);
  bump(bundle.plans);
  bump(bundle.countdowns);

  const orderedCodes = new Set<string>([...fileDefMap.keys(), ...countMap.keys()]);
  const rows: CalibratedCategoryRow[] = [];
  let paletteIdx = 0;

  for (const code of orderedCodes) {
    const fileDef = fileDefMap.get(code);
    const existing = existingMap.get(code);
    const preset = KNOWN_PRESET_MAP[code];
    const fallbackAccent = AUTO_ACCENT_PALETTE[paletteIdx % AUTO_ACCENT_PALETTE.length];
    paletteIdx += 1;

    const resolvedAccent =
      (fileDef?.accent && VALID_HEX_RE.test(fileDef.accent) ? fileDef.accent : null) ||
      (existing?.accent && VALID_HEX_RE.test(existing.accent) ? existing.accent.toLowerCase() : null) ||
      preset?.accent ||
      fallbackAccent;

    const slotCandidate = fileDef?.energy_slot || existing?.energy_slot || preset?.energy_slot || 'any';
    rows.push({
      sourceCode: code,
      targetCode: code,
      name: fileDef?.name || existing?.name || preset?.name || code,
      accent: resolvedAccent,
      energy_slot: VALID_SLOTS.has(slotCandidate) ? slotCandidate : 'any',
      description: fileDef?.description ?? existing?.description ?? preset?.description ?? '',
      status: existing ? 'existing' : 'new',
      itemCount: countMap.get(code) || 0,
    });
  }

  return rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'new' ? -1 : 1;
    return b.itemCount - a.itemCount || a.sourceCode.localeCompare(b.sourceCode);
  });
}

export function applyCategoryCalibrationToBundle(
  bundle: ParsedImportBundle,
  rows: CalibratedCategoryRow[]
): Record<string, unknown> {
  const remap = new Map<string, string>();
  const fileDefMap = new Map(bundle.categories.map((c) => [c.code, c]));
  const catOutMap = new Map<string, Record<string, unknown>>();

  rows.forEach((row, idx) => {
    const src = normalizeImportCatCode(row.sourceCode);
    const tgt = normalizeImportCatCode(row.targetCode) || src;
    if (!src || !tgt) return;
    remap.set(src, tgt);

    // Only emit a category definition for the target code if not already emitted
    // or if this row owns the target code directly (src === tgt).
    if (!catOutMap.has(tgt) || src === tgt) {
      const orig = fileDefMap.get(tgt) || fileDefMap.get(src);
      const accentChanged = orig?.accent && orig.accent.toLowerCase() !== row.accent.toLowerCase();
      catOutMap.set(tgt, {
        code: tgt,
        name: row.name.trim() || tgt,
        accent: VALID_HEX_RE.test(row.accent) ? row.accent.toLowerCase() : '#3b82f6',
        // Omit old light/dark overrides when accent changed so server derives matched tints
        ...(accentChanged
          ? {}
          : {
              ...(orig?.color_light ? { color_light: orig.color_light } : {}),
              ...(orig?.color_dark ? { color_dark: orig.color_dark } : {}),
            }),
        sort_order: orig?.sort_order ?? idx + 1,
        energy_slot: row.energy_slot,
        description: row.description || '',
      });
    }
  });

  const rewriteCategory = (arr: Record<string, unknown>[]) =>
    arr.map((item) => {
      const src = normalizeImportCatCode(item.category_code);
      if (!src) return item;
      const mapped = remap.get(src) || src;
      return { ...item, category_code: mapped };
    });

  return {
    ...bundle.rawBundle,
    categories: [...catOutMap.values()],
    tasks: rewriteCategory(bundle.tasks),
    memos: rewriteCategory(bundle.memos),
    routines: rewriteCategory(bundle.routines),
    plans: rewriteCategory(bundle.plans),
    countdowns: rewriteCategory(bundle.countdowns),
    ...(bundle.dayRecords.length > 0 ? { day_records: bundle.dayRecords } : {}),
  };
}
