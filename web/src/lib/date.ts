import { IS_GLOBAL, L } from './edition';

export type WeekStart = 'monday' | 'sunday';

export const WEEK_START_STORAGE_KEY = 'cc_calendar_week_start_v1';

export function readWeekStartPreference(settingVal?: string): WeekStart {
  if (settingVal === 'sunday' || settingVal === 'monday') return settingVal;
  try {
    const saved = localStorage.getItem(WEEK_START_STORAGE_KEY);
    if (saved === 'sunday' || saved === 'monday') return saved;
  } catch {
    /* ignore storage errors */
  }
  return IS_GLOBAL ? 'sunday' : 'monday';
}

export function writeWeekStartPreference(weekStart: WeekStart): void {
  try {
    localStorage.setItem(WEEK_START_STORAGE_KEY, weekStart);
  } catch {
    /* ignore storage errors */
  }
}

export const WEEKDAYS = IS_GLOBAL
  ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  : ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const WEEKDAYS_SHORT = IS_GLOBAL
  ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  : ['日', '一', '二', '三', '四', '五', '六'];

export function getOrderedWeekdayShorts(weekStart: WeekStart = IS_GLOBAL ? 'sunday' : 'monday'): string[] {
  if (weekStart === 'sunday') return [...WEEKDAYS_SHORT];
  return [...WEEKDAYS_SHORT.slice(1), WEEKDAYS_SHORT[0]];
}

export const SHORT_CAT_LABELS: Record<string, string> = IS_GLOBAL
  ? {
      WORK: 'Work',
      MEET: 'Meet',
      STUDY: 'Study',
      PROJ: 'Proj',
      HEALTH: 'Health',
      LIFE: 'Life',
      ADMIN: 'Admin',
      FUN: 'Fun',
      FOCUS: 'Focus',
      DDL: 'Due',
      EW: 'Study',
      PW: 'Build',
      JP: 'Work',
      PE: 'Health',
      EA: 'Fun',
      FD: 'Basic',
      PA: 'Life',
      TD: 'Travel',
    }
  : {
      EW: '学业',
      PW: '建设',
      JP: '工作',
      PE: '运动',
      EA: '娱乐',
      FD: '基础',
      PA: '事务',
      TD: '出行',
      DDL: '截止',
    };

export const ENERGY_LABELS: Record<string, string> = IS_GLOBAL
  ? {
      morning: 'Morning',
      afternoon: 'Afternoon',
      evening: 'Evening',
      any: 'Flexible',
    }
  : {
      morning: '上午',
      afternoon: '下午',
      evening: '晚间',
      any: '弹性',
    };

export function fmtLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseLocalDate(str: string): Date {
  const [y, m, d] = String(str).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return fmtLocalDate(d);
}

export function addMonths(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  const totalMonths = d.getFullYear() * 12 + d.getMonth() + delta;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(d.getDate(), maxDay);
  return fmtLocalDate(new Date(targetYear, targetMonth, targetDay));
}

export function diffDays(fromStr: string, toStr: string): number {
  const a = parseLocalDate(fromStr);
  const b = parseLocalDate(toStr);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function getWeekStart(dateStr: string, weekStart: WeekStart = IS_GLOBAL ? 'sunday' : 'monday'): string {
  const d = parseLocalDate(dateStr);
  const wd = d.getDay();
  if (weekStart === 'sunday') {
    d.setDate(d.getDate() - wd);
  } else {
    d.setDate(d.getDate() + (wd === 0 ? -6 : 1 - wd));
  }
  return fmtLocalDate(d);
}

export function getMonday(dateStr: string): string {
  return getWeekStart(dateStr, 'monday');
}

export function getMonthGridRange(year: number, monthIdx: number, weekStart: WeekStart = IS_GLOBAL ? 'sunday' : 'monday') {
  const firstDay = new Date(year, monthIdx, 1);
  const startOffset = weekStart === 'sunday' ? firstDay.getDay() : (firstDay.getDay() + 6) % 7;
  const start = new Date(year, monthIdx, 1 - startOffset);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 41);
  return { start, end, startStr: fmtLocalDate(start), endStr: fmtLocalDate(end) };
}

export function minToTime(min: number | null | undefined): string {
  if (min === null || min === undefined || Number.isNaN(Number(min))) return '';
  const w = ((Number(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(w / 60)).padStart(2, '0')}:${String(w % 60).padStart(2, '0')}`;
}

export function minToDisplayTime(min: number | null | undefined): string {
  if (min === null || min === undefined || Number.isNaN(Number(min))) return '';
  const n = Number(min);
  const w = ((n % 1440) + 1440) % 1440;
  const hhmm = `${String(Math.floor(w / 60)).padStart(2, '0')}:${String(w % 60).padStart(2, '0')}`;
  return n >= 1440 ? L(`次日${hhmm}`, `+1d ${hhmm}`) : hhmm;
}

export function minToClockAndNextDay(min: number | null | undefined): { time: string; nextDay: boolean } {
  if (min === null || min === undefined || Number.isNaN(Number(min))) return { time: '', nextDay: false };
  const n = Number(min);
  return { time: minToTime(n), nextDay: n >= 1440 };
}

export function combineTimeWithNextDay(hhmm: string, nextDay: boolean): number | null {
  const base = timeToMin(hhmm);
  if (base === null) return null;
  return nextDay ? base + 1440 : base;
}

export function timeToMin(str: string): number | null {
  if (!str) return null;
  const clean = String(str).trim();
  const plusMatch = clean.match(/^(\d{1,2}):(\d{2})\+1$/);
  if (plusMatch) {
    const h = Number(plusMatch[1]);
    const m = Number(plusMatch[2]);
    return Number.isNaN(h) || Number.isNaN(m) ? null : (h < 12 ? h + 24 : h) * 60 + m;
  }
  const [h, m] = clean.split(':').map(Number);
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}

export function parsePresetTags(raw: string | undefined | null): string[] {
  const defaults = IS_GLOBAL ? ['To Buy', 'To Do', 'Task Notes', 'Ideas'] : ['想买', '要做的事', '任务细节', '灵感'];
  if (!raw) return defaults;
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      const clean = arr.map((x) => String(x || '').replace(/^#+/, '').trim()).filter(Boolean);
      return clean.length ? [...new Set(clean)] : defaults;
    }
  } catch {
    const clean = String(raw).split(/[\s,，、;；]+/).map((x) => x.replace(/^#+/, '').trim()).filter(Boolean);
    if (clean.length) return [...new Set(clean)];
  }
  return defaults;
}

export function catShortLabel(code: string, name = ''): string {
  return SHORT_CAT_LABELS[code] || name.split(/[（( ]/)[0].slice(0, 4) || code;
}

export function catOptionLabel(code: string, name = ''): string {
  const short = catShortLabel(code, name);
  if (/[\u4e00-\u9fa5]/.test(short)) return short;
  const cleanName = String(name || '').split(/[（(]/)[0].trim();
  return cleanName || code;
}

export function formatRoutineFreq(freqType: string, daysOfWeek: number[]): string {
  if (freqType === 'daily') return L('每天', 'Daily');
  if (freqType === 'weekdays') return L('工作日', 'Weekdays');
  if (freqType === 'weekends') return L('周末', 'Weekends');
  if (freqType === 'weekly') {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const uniqueSorted = [...new Set((daysOfWeek || []).map(Number))]
      .filter((d) => d >= 0 && d <= 6)
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const names = uniqueSorted.map((d) => WEEKDAYS_SHORT[d]).filter(Boolean);
    return names.length ? (IS_GLOBAL ? names.join('/') : `周${names.join('/')}`) : L('每周', 'Weekly');
  }
  return freqType;
}
