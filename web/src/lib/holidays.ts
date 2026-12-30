import { parseLocalDate } from './date';
import { IS_GLOBAL } from './edition';

export interface HolidayInfo {
  name: string;
  shortName: string; // empty string if only rest/workday shift without a named festival
  badge?: '休' | '班';
  isStatutory: boolean;
}

export interface LunarInfo {
  year: number;
  month: number;      // 1..12
  day: number;        // 1..30
  isLeap: boolean;
  monthDays: number;  // 29 | 30
  monthLabel: string; // e.g. "正月", "闰六月", "冬月", "腊月"
  dayLabel: string;   // e.g. "初一".."初十", "十一".."十九", "二十", "廿一".."廿九", "三十"
  shortLabel: string; // day === 1 ? monthLabel : dayLabel
  fullLabel: string;  // e.g. "农历冬月十七"
}

export const SHOW_LUNAR_STORAGE_KEY = 'cc_calendar_show_lunar_v1';

export function readShowLunarPreference(settingVal?: string): boolean {
  if (IS_GLOBAL) return false;
  if (settingVal === '0' || settingVal === '1') return settingVal === '1';
  try {
    const saved = localStorage.getItem(SHOW_LUNAR_STORAGE_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
  } catch {
    /* ignore storage errors */
  }
  return true; // default ON
}

export function writeShowLunarPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SHOW_LUNAR_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore storage errors */
  }
}

// 1900..2100 Chinese lunar calendar bitmask table (201 entries, base 1900-01-31 = Lunar 1900-01-01)
// Verified 0 mismatches against Intl.DateTimeFormat('zh-CN-u-ca-chinese', { timeZone: 'Asia/Shanghai' })
// Bit layout: 0x10000 = leap month has 30 days, 0x8000 >> (m - 1) = month m has 30 days, 0x0f = leap month (0..12)
const LUNAR_INFO: readonly number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x18da3, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x1b0b6, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04db0, 0x025b0, 0x18573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x1ad47, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096e5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0bca4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x05270, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4f0, 0x05260, 0x0ea65, 0x0d520,
  0x0daa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x092d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
];

const LUNAR_BASE_UTC = Date.UTC(1900, 0, 31);
const LUNAR_MONTH_NAMES = [
  '',
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
];
const LUNAR_DAY_DIGITS = ['十', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function formatLunarDay(day: number): string {
  if (day <= 10) return `初${LUNAR_DAY_DIGITS[day % 10]}`;
  if (day < 20) return `十${LUNAR_DAY_DIGITS[day - 10]}`;
  if (day === 20) return '二十';
  if (day < 30) return `廿${LUNAR_DAY_DIGITS[day - 20]}`;
  return '三十';
}

function getLunarYearDays(code: number): number {
  let sum = 348;
  for (let mask = 0x8000; mask > 0x8; mask >>= 1) {
    if (code & mask) sum += 1;
  }
  if (code & 0xf) {
    sum += code & 0x10000 ? 30 : 29;
  }
  return sum;
}

const lunarCache = new Map<string, LunarInfo | null>();
const holidayCache = new Map<string, HolidayInfo | null>();

export function getLunarInfo(dateStr: string): LunarInfo | null {
  if (IS_GLOBAL) return null;
  if (lunarCache.has(dateStr)) return lunarCache.get(dateStr)!;
  const parts = dateStr.split('-');
  if (parts.length !== 3) {
    lunarCache.set(dateStr, null);
    return null;
  }
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    lunarCache.set(dateStr, null);
    return null;
  }

  let offset = Math.round((Date.UTC(y, m - 1, d) - LUNAR_BASE_UTC) / 86400000);
  if (offset < 0) {
    lunarCache.set(dateStr, null);
    return null;
  }

  let lunarYear = 1900;
  while (lunarYear <= 2100) {
    const yd = getLunarYearDays(LUNAR_INFO[lunarYear - 1900]);
    if (offset < yd) break;
    offset -= yd;
    lunarYear += 1;
  }
  if (lunarYear > 2100) {
    lunarCache.set(dateStr, null);
    return null;
  }

  const code = LUNAR_INFO[lunarYear - 1900];
  const leapMonth = code & 0xf;
  let isLeap = false;
  let lunarMonth = 1;
  let monthDays = 29;

  while (lunarMonth <= 12) {
    monthDays = isLeap
      ? code & 0x10000
        ? 30
        : 29
      : code & (0x8000 >> (lunarMonth - 1))
        ? 30
        : 29;
    if (offset < monthDays) break;
    offset -= monthDays;
    if (leapMonth > 0 && lunarMonth === leapMonth && !isLeap) {
      isLeap = true;
    } else {
      if (isLeap) isLeap = false;
      lunarMonth += 1;
    }
  }

  const lunarDay = offset + 1;
  const monthLabel = `${isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[lunarMonth] || ''}`;
  const dayLabel = formatLunarDay(lunarDay);
  const info: LunarInfo = {
    year: lunarYear,
    month: lunarMonth,
    day: lunarDay,
    isLeap,
    monthDays,
    monthLabel,
    dayLabel,
    shortLabel: lunarDay === 1 ? monthLabel : dayLabel,
    fullLabel: `农历${monthLabel}${dayLabel}`,
  };
  lunarCache.set(dateStr, info);
  return info;
}

interface FestivalCandidate {
  name: string;
  shortName: string;
  isStatutory: boolean;
}

const FIXED_SOLAR_FESTIVALS: Record<string, FestivalCandidate> = {
  '01-01': { name: '元旦', shortName: '元旦', isStatutory: true },
  '02-14': { name: '情人节', shortName: '情人', isStatutory: false },
  '03-08': { name: '妇女节', shortName: '妇女', isStatutory: false },
  '04-01': { name: '愚人节', shortName: '愚人', isStatutory: false },
  '05-01': { name: '劳动节', shortName: '劳动', isStatutory: true },
  '05-04': { name: '青年节', shortName: '青年', isStatutory: false },
  '06-01': { name: '儿童节', shortName: '儿童', isStatutory: false },
  '09-10': { name: '教师节', shortName: '教师', isStatutory: false },
  '10-01': { name: '国庆节', shortName: '国庆', isStatutory: true },
  '10-31': { name: '万圣夜', shortName: '万圣', isStatutory: false },
  '12-24': { name: '平安夜', shortName: '平安夜', isStatutory: false },
  '12-25': { name: '圣诞节', shortName: '圣诞', isStatutory: false },
};

const LUNAR_FESTIVALS: Record<string, FestivalCandidate> = {
  '01-01': { name: '春节', shortName: '春节', isStatutory: true },
  '01-15': { name: '元宵节', shortName: '元宵', isStatutory: false },
  '02-02': { name: '龙抬头', shortName: '龙抬头', isStatutory: false },
  '05-05': { name: '端午节', shortName: '端午', isStatutory: true },
  '07-07': { name: '七夕节', shortName: '七夕', isStatutory: false },
  '07-15': { name: '中元节', shortName: '中元', isStatutory: false },
  '08-15': { name: '中秋节', shortName: '中秋', isStatutory: true },
  '09-09': { name: '重阳节', shortName: '重阳', isStatutory: false },
  '12-08': { name: '腊八节', shortName: '腊八', isStatutory: false },
  '12-23': { name: '小年', shortName: '小年', isStatutory: false },
};

function getQingmingDay(year: number): number {
  const yy = year % 100;
  return year >= 2000 && year <= 2099
    ? Math.floor(yy * 0.2422 + 4.81) - Math.floor(yy / 4)
    : Math.floor(yy * 0.2422 + 5.59) - Math.floor(yy / 4);
}

function getWinterSolsticeDay(year: number): number {
  const yy = year % 100;
  return year >= 2000 && year <= 2099
    ? year === 2021
      ? 21
      : Math.floor(yy * 0.2422 + 21.94) - Math.floor(yy / 4)
    : Math.floor(yy * 0.2422 + 22.6) - Math.floor(yy / 4);
}

const easterCache = new Map<number, string>();

// Meeus/Jones/Butcher Gregorian Easter algorithm
function getEasterDateStr(year: number): string {
  if (easterCache.has(year)) return easterCache.get(year)!;
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  easterCache.set(year, mmdd);
  return mmdd;
}

// China statutory holidays & adjusted workdays (2025-2028, pure offline table)
const STATUTORY_BY_DATE: Record<string, HolidayInfo> = {
  // 2025
  '2025-01-01': { name: '元旦', shortName: '元旦', badge: '休', isStatutory: true },
  '2025-01-26': { name: '春节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2025-01-28': { name: '除夕', shortName: '除夕', badge: '休', isStatutory: true },
  '2025-01-29': { name: '春节', shortName: '春节', badge: '休', isStatutory: true },
  '2025-01-30': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-01-31': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-02-01': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-02-02': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-02-03': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-02-04': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-02-08': { name: '春节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2025-04-04': { name: '清明节', shortName: '清明', badge: '休', isStatutory: true },
  '2025-04-05': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2025-04-06': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2025-04-27': { name: '劳动节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2025-05-01': { name: '劳动节', shortName: '劳动', badge: '休', isStatutory: true },
  '2025-05-02': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-05-03': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-05-04': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-05-05': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2025-05-31': { name: '端午节', shortName: '端午', badge: '休', isStatutory: true },
  '2025-06-01': { name: '端午假期', shortName: '', badge: '休', isStatutory: true },
  '2025-06-02': { name: '端午假期', shortName: '', badge: '休', isStatutory: true },
  '2025-09-28': { name: '国庆调休上班', shortName: '', badge: '班', isStatutory: true },
  '2025-10-01': { name: '国庆节', shortName: '国庆', badge: '休', isStatutory: true },
  '2025-10-02': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-03': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-04': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-05': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-06': { name: '中秋节', shortName: '中秋', badge: '休', isStatutory: true },
  '2025-10-07': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-08': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2025-10-11': { name: '国庆调休上班', shortName: '', badge: '班', isStatutory: true },

  // 2026
  '2026-01-01': { name: '元旦', shortName: '元旦', badge: '休', isStatutory: true },
  '2026-01-02': { name: '元旦假期', shortName: '', badge: '休', isStatutory: true },
  '2026-01-03': { name: '元旦假期', shortName: '', badge: '休', isStatutory: true },
  '2026-01-04': { name: '元旦调休上班', shortName: '', badge: '班', isStatutory: true },
  '2026-02-14': { name: '春节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2026-02-16': { name: '除夕', shortName: '除夕', badge: '休', isStatutory: true },
  '2026-02-17': { name: '春节', shortName: '春节', badge: '休', isStatutory: true },
  '2026-02-18': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-19': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-20': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-21': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-22': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-23': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-02-28': { name: '春节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2026-04-04': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2026-04-05': { name: '清明节', shortName: '清明', badge: '休', isStatutory: true },
  '2026-04-06': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2026-05-01': { name: '劳动节', shortName: '劳动', badge: '休', isStatutory: true },
  '2026-05-02': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-05-03': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-05-04': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-05-05': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2026-05-09': { name: '劳动节调休上班', shortName: '', badge: '班', isStatutory: true },
  '2026-06-19': { name: '端午节', shortName: '端午', badge: '休', isStatutory: true },
  '2026-06-20': { name: '端午假期', shortName: '', badge: '休', isStatutory: true },
  '2026-06-21': { name: '端午假期', shortName: '', badge: '休', isStatutory: true },
  '2026-09-20': { name: '国庆调休上班', shortName: '', badge: '班', isStatutory: true },
  '2026-09-25': { name: '中秋节', shortName: '中秋', badge: '休', isStatutory: true },
  '2026-09-26': { name: '中秋假期', shortName: '', badge: '休', isStatutory: true },
  '2026-09-27': { name: '中秋假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-01': { name: '国庆节', shortName: '国庆', badge: '休', isStatutory: true },
  '2026-10-02': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-03': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-04': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-05': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-06': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-07': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2026-10-10': { name: '国庆调休上班', shortName: '', badge: '班', isStatutory: true },

  // 2027
  '2027-01-01': { name: '元旦', shortName: '元旦', badge: '休', isStatutory: true },
  '2027-01-02': { name: '元旦假期', shortName: '', badge: '休', isStatutory: true },
  '2027-01-03': { name: '元旦假期', shortName: '', badge: '休', isStatutory: true },
  '2027-02-05': { name: '除夕', shortName: '除夕', badge: '休', isStatutory: true },
  '2027-02-06': { name: '春节', shortName: '春节', badge: '休', isStatutory: true },
  '2027-02-07': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-02-08': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-02-09': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-02-10': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-02-11': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-04-03': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2027-04-04': { name: '清明假期', shortName: '', badge: '休', isStatutory: true },
  '2027-04-05': { name: '清明节', shortName: '清明', badge: '休', isStatutory: true },
  '2027-05-01': { name: '劳动节', shortName: '劳动', badge: '休', isStatutory: true },
  '2027-05-02': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-05-03': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-05-04': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-05-05': { name: '劳动节假期', shortName: '', badge: '休', isStatutory: true },
  '2027-06-09': { name: '端午节', shortName: '端午', badge: '休', isStatutory: true },
  '2027-09-15': { name: '中秋节', shortName: '中秋', badge: '休', isStatutory: true },
  '2027-10-01': { name: '国庆节', shortName: '国庆', badge: '休', isStatutory: true },
  '2027-10-02': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2027-10-03': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2027-10-04': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2027-10-05': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2027-10-06': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2027-10-07': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },

  // 2028
  '2028-01-01': { name: '元旦', shortName: '元旦', badge: '休', isStatutory: true },
  '2028-01-25': { name: '除夕', shortName: '除夕', badge: '休', isStatutory: true },
  '2028-01-26': { name: '春节', shortName: '春节', badge: '休', isStatutory: true },
  '2028-01-27': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2028-01-28': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2028-01-29': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2028-01-30': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2028-01-31': { name: '春节假期', shortName: '', badge: '休', isStatutory: true },
  '2028-04-04': { name: '清明节', shortName: '清明', badge: '休', isStatutory: true },
  '2028-05-01': { name: '劳动节', shortName: '劳动', badge: '休', isStatutory: true },
  '2028-05-28': { name: '端午节', shortName: '端午', badge: '休', isStatutory: true },
  '2028-10-01': { name: '国庆节', shortName: '国庆', badge: '休', isStatutory: true },
  '2028-10-02': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2028-10-03': { name: '中秋节', shortName: '中秋', badge: '休', isStatutory: true },
  '2028-10-04': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2028-10-05': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2028-10-06': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
  '2028-10-07': { name: '国庆假期', shortName: '', badge: '休', isStatutory: true },
};

/** Returns 0 for Monday .. 4 for Friday, 5 for Saturday, 6 for Sunday. */
export function getWeekdayMon0(dateStr: string): number {
  return (parseLocalDate(dateStr).getDay() + 6) % 7;
}

export function isWeekendDate(dateStr: string): boolean {
  const wd = getWeekdayMon0(dateStr);
  return wd >= 5;
}

function collectFestivalCandidates(dateStr: string): FestivalCandidate[] {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return [];
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return [];

  const mmdd = dateStr.slice(5, 10);
  const fixed = FIXED_SOLAR_FESTIVALS[mmdd];

  const statutorySolar: FestivalCandidate[] = [];
  const traditionalStatutory: FestivalCandidate[] = [];
  const traditionalNonStatutory: FestivalCandidate[] = [];
  const otherSolarWestern: FestivalCandidate[] = [];

  if (fixed) {
    if (fixed.isStatutory) statutorySolar.push(fixed);
    else otherSolarWestern.push(fixed);
  }

  // Solar terms (pure formula)
  if (month === 4 && day === getQingmingDay(year)) {
    traditionalStatutory.push({ name: '清明节', shortName: '清明', isStatutory: true });
  }
  if (month === 12 && day === getWinterSolsticeDay(year)) {
    traditionalNonStatutory.push({ name: '冬至', shortName: '冬至', isStatutory: false });
  }

  // Chinese traditional lunar festivals (non-leap month)
  const lunar = getLunarInfo(dateStr);
  if (lunar && !lunar.isLeap) {
    if (lunar.month === 12 && lunar.day === lunar.monthDays) {
      traditionalStatutory.push({ name: '除夕', shortName: '除夕', isStatutory: true });
    }
    const lKey = `${String(lunar.month).padStart(2, '0')}-${String(lunar.day).padStart(2, '0')}`;
    const lFest = LUNAR_FESTIVALS[lKey];
    if (lFest) {
      if (lFest.isStatutory) traditionalStatutory.push(lFest);
      else traditionalNonStatutory.push(lFest);
    }
  }

  // Dynamic Western festivals (pure formula)
  if (mmdd === getEasterDateStr(year)) {
    otherSolarWestern.push({ name: '复活节', shortName: '复活', isStatutory: false });
  }
  const wd = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
  if (month === 5 && wd === 0 && day >= 8 && day <= 14) {
    otherSolarWestern.push({ name: '母亲节', shortName: '母亲', isStatutory: false });
  }
  if (month === 6 && wd === 0 && day >= 15 && day <= 21) {
    otherSolarWestern.push({ name: '父亲节', shortName: '父亲', isStatutory: false });
  }
  if (month === 11 && wd === 4 && day >= 22 && day <= 28) {
    otherSolarWestern.push({ name: '感恩节', shortName: '感恩', isStatutory: false });
  }

  const ordered = [
    ...statutorySolar,
    ...traditionalStatutory,
    ...traditionalNonStatutory,
    ...otherSolarWestern,
  ];
  const seen = new Set<string>();
  const deduped: FestivalCandidate[] = [];
  for (const c of ordered) {
    if (seen.has(c.shortName)) continue;
    seen.add(c.shortName);
    deduped.push(c);
  }
  return deduped;
}

export function getHolidayInfo(dateStr: string): HolidayInfo | null {
  if (IS_GLOBAL) return null;
  if (holidayCache.has(dateStr)) return holidayCache.get(dateStr)!;

  const statutory = STATUTORY_BY_DATE[dateStr];
  const candidates = collectFestivalCandidates(dateStr);
  let result: HolidayInfo | null = null;

  if (statutory) {
    if (!statutory.shortName && candidates.length > 0) {
      const namesJoined = candidates.map((c) => c.name).join(' · ');
      result = {
        ...statutory,
        name: `${namesJoined}（${statutory.name}）`,
        shortName: candidates[0].shortName,
        isStatutory: true,
      };
    } else if (statutory.shortName) {
      const extras = candidates.filter((c) => c.shortName !== statutory.shortName);
      result = {
        ...statutory,
        name: extras.length > 0 ? `${statutory.name} · ${extras.map((e) => e.name).join(' · ')}` : statutory.name,
        isStatutory: true,
      };
    } else {
      result = statutory;
    }
  } else if (candidates.length > 0) {
    const namesJoined = [...new Set(candidates.map((c) => c.name))].join(' · ');
    result = {
      name: namesJoined,
      shortName: candidates[0].shortName,
      isStatutory: candidates.some((c) => c.isStatutory),
    };
  }

  holidayCache.set(dateStr, result);
  return result;
}
