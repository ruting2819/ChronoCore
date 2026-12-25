export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
export const SHORT_CAT_LABELS: Record<string, string> = {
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
export const ENERGY_LABELS: Record<string, string> = {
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

export function getMonday(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const wd = d.getDay();
  d.setDate(d.getDate() + (wd === 0 ? -6 : 1 - wd));
  return fmtLocalDate(d);
}

export function getMonthGridRange(year: number, monthIdx: number) {
  const firstDay = new Date(year, monthIdx, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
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
  return n >= 1440 ? `次日${hhmm}` : hhmm;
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
  if (!raw) return ['想买', '要做的事', '任务细节', '灵感'];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      const clean = arr.map((x) => String(x || '').replace(/^#+/, '').trim()).filter(Boolean);
      return clean.length ? [...new Set(clean)] : ['想买', '要做的事', '任务细节', '灵感'];
    }
  } catch {
    const clean = String(raw).split(/[\s,，、;；]+/).map((x) => x.replace(/^#+/, '').trim()).filter(Boolean);
    if (clean.length) return [...new Set(clean)];
  }
  return ['想买', '要做的事', '任务细节', '灵感'];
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
  if (freqType === 'daily') return '每天';
  if (freqType === 'weekdays') return '工作日';
  if (freqType === 'weekends') return '周末';
  if (freqType === 'weekly') {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const uniqueSorted = [...new Set((daysOfWeek || []).map(Number))]
      .filter((d) => d >= 0 && d <= 6)
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const names = uniqueSorted.map((d) => WEEKDAYS_SHORT[d]).filter(Boolean);
    return names.length ? `周${names.join('/')}` : '每周';
  }
  return freqType;
}
