// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { inferEwSubCategory } from './parser.mjs';
import { parseTagList } from './export_tags.mjs';

export function mergeTimeIntervals(intervals = []) {
  const sorted = [];
  for (const iv of Array.isArray(intervals) ? intervals : []) {
    if (!iv) continue;
    const s = Number(iv.start_min);
    const e = Number(iv.end_min);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
    sorted.push({ start_min: s, end_min: e });
  }
  sorted.sort((a, b) => a.start_min - b.start_min || a.end_min - b.end_min);

  const merged = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (!last || iv.start_min > last.end_min) {
      merged.push({ start_min: iv.start_min, end_min: iv.end_min });
    } else if (iv.end_min > last.end_min) {
      last.end_min = iv.end_min;
    }
  }
  return merged;
}

export function sumMergedMinutes(intervals = []) {
  let total = 0;
  for (const iv of mergeTimeIntervals(intervals)) {
    total += iv.end_min - iv.start_min;
  }
  return total;
}

export function extractTaskInterval(task) {
  if (!task || typeof task !== 'object') {
    return { hasInterval: false, raw_minutes: 0, untimed_minutes: 0 };
  }
  const hasStart = task.start_min !== null && task.start_min !== undefined && task.start_min !== '';
  const hasEnd = task.end_min !== null && task.end_min !== undefined && task.end_min !== '';
  if (hasStart && hasEnd) {
    const s = Number(task.start_min);
    const e = Number(task.end_min);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
      return {
        hasInterval: true,
        start_min: s,
        end_min: e,
        raw_minutes: e - s,
        untimed_minutes: 0,
      };
    }
  }
  const dur = Number(task.duration_min);
  if (Number.isFinite(dur) && dur > 0) {
    return {
      hasInterval: false,
      raw_minutes: dur,
      untimed_minutes: dur,
    };
  }
  return { hasInterval: false, raw_minutes: 0, untimed_minutes: 0 };
}

function createDayBucket(date) {
  return {
    date,
    task_count: 0,
    done_count: 0,
    intervals: [],
    untimed_minutes: 0,
    raw_minutes: 0,
  };
}

function finalizeDayBucket(bucket) {
  const totalMinutes = sumMergedMinutes(bucket.intervals) + bucket.untimed_minutes;
  return {
    date: bucket.date,
    task_count: bucket.task_count,
    done_count: bucket.done_count,
    total_minutes: totalMinutes,
    raw_minutes: bucket.raw_minutes,
    overlap_minutes: Math.max(0, bucket.raw_minutes - totalMinutes),
  };
}

export function computeTasksDurationStats(tasks = []) {
  const bucketMap = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!t) continue;
    const date = t.date ? String(t.date) : '__single__';
    let b = bucketMap.get(date);
    if (!b) {
      b = createDayBucket(date);
      bucketMap.set(date, b);
    }
    b.task_count++;
    if (t.status === 'done') b.done_count++;
    const iv = extractTaskInterval(t);
    b.raw_minutes += iv.raw_minutes;
    if (iv.hasInterval) {
      b.intervals.push({ start_min: iv.start_min, end_min: iv.end_min });
    } else {
      b.untimed_minutes += iv.untimed_minutes;
    }
  }

  const byDate = new Map();
  let totalMinutes = 0;
  let rawMinutes = 0;
  const sortedDates = [...bucketMap.keys()].sort((a, b) => a.localeCompare(b));
  for (const d of sortedDates) {
    const fin = finalizeDayBucket(bucketMap.get(d));
    byDate.set(d, fin);
    totalMinutes += fin.total_minutes;
    rawMinutes += fin.raw_minutes;
  }

  return {
    total_minutes: totalMinutes,
    raw_minutes: rawMinutes,
    overlap_minutes: Math.max(0, rawMinutes - totalMinutes),
    byDate,
  };
}

export function computeDayOccupancy(tasks = [], opts = {}) {
  const includeDrafts = Boolean(opts.includeDrafts);
  const filtered = (Array.isArray(tasks) ? tasks : []).filter((t) => {
    if (!t || t.deleted_at) return false;
    if (!includeDrafts && (t.confirm_state || 'confirmed') === 'draft') return false;
    return true;
  });

  const overall = computeTasksDurationStats(filtered);
  const catGroups = new Map();
  for (const t of filtered) {
    const code = t.category_code || 'UNCATEGORIZED';
    let list = catGroups.get(code);
    if (!list) {
      list = [];
      catGroups.set(code, list);
    }
    list.push(t);
  }

  let categorySumMinutes = 0;
  const byCategory = [];
  for (const [code, list] of catGroups.entries()) {
    const stats = computeTasksDurationStats(list);
    categorySumMinutes += stats.total_minutes;
    let doneCount = 0;
    for (const t of list) {
      if (t.status === 'done') doneCount++;
    }
    byCategory.push({
      code,
      count: list.length,
      done_count: doneCount,
      minutes: stats.total_minutes,
      raw_minutes: stats.raw_minutes,
      overlap_minutes: stats.overlap_minutes,
    });
  }
  byCategory.sort((a, b) => b.minutes - a.minutes || b.count - a.count);

  return {
    total_minutes: overall.total_minutes,
    raw_minutes: overall.raw_minutes,
    overlap_minutes: overall.overlap_minutes,
    category_sum_minutes: categorySumMinutes,
    cross_category_overlap_minutes: Math.max(0, categorySumMinutes - overall.total_minutes),
    byCategory,
  };
}

function roundTo(val, digits) {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

export function computeAnalyticsReport(tasks = [], categories = [], opts = {}) {
  const start = opts.start || '2024-04-01';
  const end = opts.end || '2099-12-31';
  const rows = Array.isArray(tasks) ? tasks : [];
  const catMap = new Map((Array.isArray(categories) ? categories : []).map((c) => [c.code, c]));
  const planMap = new Map((Array.isArray(opts.plans) ? opts.plans : []).filter((p) => p && p.id != null).map((p) => [Number(p.id), p]));

  const overall = computeTasksDurationStats(rows);
  let totalTasks = 0;
  let doneTasks = 0;
  let timedTasks = 0;

  const catGroups = new Map();
  const planGroups = new Map();
  const ewAllRows = [];
  const ewSubGroups = new Map();

  for (const row of rows) {
    if (!row) continue;
    totalTasks++;
    if (row.status === 'done') doneTasks++;
    if (row.start_min !== null && row.start_min !== undefined) timedTasks++;

    const code = row.category_code || 'UNCATEGORIZED';
    let catList = catGroups.get(code);
    if (!catList) {
      catList = [];
      catGroups.set(code, catList);
    }
    catList.push(row);

    const pid = row.plan_id !== null && row.plan_id !== undefined && row.plan_id !== '' ? Number(row.plan_id) : null;
    if (pid !== null && planMap.has(pid)) {
      let pList = planGroups.get(pid);
      if (!pList) {
        pList = [];
        planGroups.set(pid, pList);
      }
      pList.push(row);
    }

    if (row.category_code === 'EW') {
      ewAllRows.push(row);
      const sub = row.sub_category || inferEwSubCategory(row.title, parseTagList(row.extra_tags));
      let subList = ewSubGroups.get(sub);
      if (!subList) {
        subList = [];
        ewSubGroups.set(sub, subList);
      }
      subList.push(row);
    }
  }

  const activeDays = overall.byDate.size;
  const totalMinutes = overall.total_minutes;
  const pctDenom = totalMinutes || 1;

  let categorySumMinutes = 0;
  const byCategory = [];
  for (const [code, list] of catGroups.entries()) {
    const stats = computeTasksDurationStats(list);
    categorySumMinutes += stats.total_minutes;
    let doneCount = 0;
    for (const t of list) {
      if (t.status === 'done') doneCount++;
    }
    const meta = catMap.get(code);
    const catDenom = stats.total_minutes || 1;
    const projBuckets = new Map();
    const unlinkedList = [];
    for (const t of list) {
      const pid = t.plan_id !== null && t.plan_id !== undefined && t.plan_id !== '' ? Number(t.plan_id) : null;
      if (pid !== null && planMap.has(pid)) {
        let pArr = projBuckets.get(pid);
        if (!pArr) {
          pArr = [];
          projBuckets.set(pid, pArr);
        }
        pArr.push(t);
      } else {
        unlinkedList.push(t);
      }
    }
    const projects = [];
    if (projBuckets.size > 0) {
      for (const [pid, pList] of projBuckets.entries()) {
        const plan = planMap.get(pid);
        const pStats = computeTasksDurationStats(pList);
        let pDone = 0;
        for (const t of pList) {
          if (t.status === 'done') pDone++;
        }
        projects.push({
          plan_id: pid,
          title: plan ? plan.title : `项目 #${pid}`,
          horizon: plan ? plan.horizon : 'short',
          status: plan ? plan.status : 'active',
          start_date: plan?.start_date || null,
          target_date: plan?.target_date || null,
          count: pList.length,
          done_count: pDone,
          minutes: pStats.total_minutes,
          raw_minutes: pStats.raw_minutes,
          overlap_minutes: pStats.overlap_minutes,
          hours: Number((pStats.total_minutes / 60).toFixed(1)),
          pct: Number(((pStats.total_minutes / catDenom) * 100).toFixed(1)),
        });
      }
      projects.sort((a, b) => b.minutes - a.minutes || b.count - a.count);
      if (unlinkedList.length > 0) {
        const uStats = computeTasksDurationStats(unlinkedList);
        let uDone = 0;
        for (const t of unlinkedList) {
          if (t.status === 'done') uDone++;
        }
        projects.push({
          plan_id: null,
          title: '未关联项目/事件',
          horizon: null,
          status: null,
          start_date: null,
          target_date: null,
          count: unlinkedList.length,
          done_count: uDone,
          minutes: uStats.total_minutes,
          raw_minutes: uStats.raw_minutes,
          overlap_minutes: uStats.overlap_minutes,
          hours: Number((uStats.total_minutes / 60).toFixed(1)),
          pct: Number(((uStats.total_minutes / catDenom) * 100).toFixed(1)),
        });
      }
    }

    byCategory.push({
      code,
      name: meta ? meta.name : '未分类',
      accent: meta ? meta.accent : '#64748b',
      color_dark: meta ? meta.color_dark : '#334155',
      color_light: meta ? meta.color_light : '#cbd5e1',
      count: list.length,
      done_count: doneCount,
      minutes: stats.total_minutes,
      raw_minutes: stats.raw_minutes,
      overlap_minutes: stats.overlap_minutes,
      hours: Number((stats.total_minutes / 60).toFixed(1)),
      pct: Number(((stats.total_minutes / pctDenom) * 100).toFixed(1)),
      ...(projects.length > 0 ? { projects } : {}),
    });
  }
  byCategory.sort((a, b) => b.minutes - a.minutes || b.count - a.count);

  const byPlan = [];
  for (const [pid, pList] of planGroups.entries()) {
    const plan = planMap.get(pid);
    const pStats = computeTasksDurationStats(pList);
    let pDone = 0;
    for (const t of pList) {
      if (t.status === 'done') pDone++;
    }
    const catMeta = plan?.category_code ? catMap.get(plan.category_code) : null;
    byPlan.push({
      plan_id: pid,
      title: plan ? plan.title : `项目 #${pid}`,
      horizon: plan ? plan.horizon : 'short',
      status: plan ? plan.status : 'active',
      category_code: plan?.category_code || null,
      accent: catMeta ? catMeta.accent : '#64748b',
      start_date: plan?.start_date || null,
      target_date: plan?.target_date || null,
      count: pList.length,
      done_count: pDone,
      minutes: pStats.total_minutes,
      raw_minutes: pStats.raw_minutes,
      overlap_minutes: pStats.overlap_minutes,
      hours: Number((pStats.total_minutes / 60).toFixed(1)),
      pct: Number(((pStats.total_minutes / pctDenom) * 100).toFixed(1)),
    });
  }
  byPlan.sort((a, b) => b.minutes - a.minutes || b.count - a.count);

  const ewUnionMinutes = computeTasksDurationStats(ewAllRows).total_minutes;
  const ewDenom = ewUnionMinutes || 1;
  const ewSubcategories = [];
  for (const [sub, list] of ewSubGroups.entries()) {
    const stats = computeTasksDurationStats(list);
    let doneCount = 0;
    for (const t of list) {
      if (t.status === 'done') doneCount++;
    }
    ewSubcategories.push({
      sub_category: sub,
      count: list.length,
      done_count: doneCount,
      minutes: stats.total_minutes,
      raw_minutes: stats.raw_minutes,
      overlap_minutes: stats.overlap_minutes,
      hours: Number((stats.total_minutes / 60).toFixed(1)),
      pct: Number(((stats.total_minutes / ewDenom) * 100).toFixed(1)),
    });
  }
  ewSubcategories.sort((a, b) => b.minutes - a.minutes || b.count - a.count);

  const dailyHeatmap = [];
  const monthMap = new Map();
  for (const d of overall.byDate.values()) {
    dailyHeatmap.push({
      date: d.date,
      task_count: d.task_count,
      done_count: d.done_count,
      total_minutes: d.total_minutes,
      raw_minutes: d.raw_minutes,
      overlap_minutes: d.overlap_minutes,
    });
    const month = String(d.date).slice(0, 7);
    let m = monthMap.get(month);
    if (!m) {
      m = {
        month,
        active_days: 0,
        task_count: 0,
        done_count: 0,
        total_minutes: 0,
        raw_minutes: 0,
        overlap_minutes: 0,
      };
      monthMap.set(month, m);
    }
    m.active_days++;
    m.task_count += d.task_count;
    m.done_count += d.done_count;
    m.total_minutes += d.total_minutes;
    m.raw_minutes += d.raw_minutes;
    m.overlap_minutes += d.overlap_minutes;
  }

  const monthlyTrend = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month));
  const crossCategoryOverlapMinutes = Math.max(0, categorySumMinutes - totalMinutes);

  return {
    start,
    end,
    summary: {
      active_days: activeDays,
      total_tasks: totalTasks,
      done_tasks: doneTasks,
      timed_tasks: timedTasks,
      total_minutes: totalMinutes,
      raw_minutes: overall.raw_minutes,
      overlap_minutes: overall.overlap_minutes,
      category_sum_minutes: categorySumMinutes,
      cross_category_overlap_minutes: crossCategoryOverlapMinutes,
      total_hours: Number((totalMinutes / 60).toFixed(1)),
      completion_rate: totalTasks ? Number(((doneTasks / totalTasks) * 100).toFixed(1)) : 0,
      avg_daily_hours: activeDays ? Number((totalMinutes / 60 / activeDays).toFixed(1)) : 0,
    },
    byCategory,
    byPlan,
    ewSubcategories,
    monthlyTrend,
    dailyHeatmap,
  };
}

export function computeQueryStatsFromTasks(tasks = [], opts = {}) {
  const groupBy = ['category', 'month', 'day', 'subcategory'].includes(opts.groupBy)
    ? opts.groupBy
    : 'category';
  const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0
    ? Math.trunc(Number(opts.limit))
    : 60;
  const rows = Array.isArray(tasks) ? tasks : [];

  const overall = computeTasksDurationStats(rows);
  let doneTasks = 0;
  let timedTasks = 0;
  const catGroups = new Map();

  for (const r of rows) {
    if (!r) continue;
    if (r.status === 'done') doneTasks++;
    if (r.start_min !== null && r.start_min !== undefined && r.end_min !== null && r.end_min !== undefined) {
      timedTasks++;
    }
    const catKey = r.category_code || '未分类';
    let list = catGroups.get(catKey);
    if (!list) {
      list = [];
      catGroups.set(catKey, list);
    }
    list.push(r);
  }

  let categorySumMinutes = 0;
  for (const list of catGroups.values()) {
    categorySumMinutes += computeTasksDurationStats(list).total_minutes;
  }

  const activeDays = overall.byDate.size;
  const totalTasks = rows.length;
  const totalMin = overall.total_minutes;
  const totalHours = roundTo(totalMin / 60, 2);
  const completionRate = totalTasks > 0 ? roundTo((doneTasks / totalTasks) * 100, 1) : 0;
  const avgDailyHours = activeDays > 0 ? roundTo(totalHours / activeDays, 2) : 0;
  const crossCategoryOverlapMinutes = Math.max(0, categorySumMinutes - totalMin);

  let groups = [];
  let truncated = false;

  if (groupBy === 'month') {
    const monthMap = new Map();
    for (const d of overall.byDate.values()) {
      const mKey = String(d.date).slice(0, 7);
      let m = monthMap.get(mKey);
      if (!m) {
        m = { month: mKey, active_days: 0, task_count: 0, done_count: 0, total_minutes: 0 };
        monthMap.set(mKey, m);
      }
      m.active_days++;
      m.task_count += d.task_count;
      m.done_count += d.done_count;
      m.total_minutes += d.total_minutes;
    }
    const sorted = [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month));
    truncated = sorted.length > limit;
    groups = sorted.slice(0, limit).map((m) => ({
      month: m.month,
      active_days: m.active_days,
      task_count: m.task_count,
      done_count: m.done_count,
      total_hours: roundTo(m.total_minutes / 60, 2),
    }));
  } else if (groupBy === 'day') {
    const sorted = [...overall.byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
    truncated = sorted.length > limit;
    groups = sorted.slice(0, limit).map((d) => ({
      date: d.date,
      task_count: d.task_count,
      done_count: d.done_count,
      total_hours: roundTo(d.total_minutes / 60, 2),
    }));
  } else if (groupBy === 'subcategory') {
    const subMap = new Map();
    for (const r of rows) {
      if (!r) continue;
      const catKey = r.category_code || '未分类';
      const subKey = r.sub_category && String(r.sub_category).trim() ? String(r.sub_category).trim() : '未细分';
      const composite = `${catKey}\u0000${subKey}`;
      let entry = subMap.get(composite);
      if (!entry) {
        entry = { category_code: catKey, sub_category: subKey, tasks: [] };
        subMap.set(composite, entry);
      }
      entry.tasks.push(r);
    }
    const computed = [...subMap.values()].map((e) => {
      const stats = computeTasksDurationStats(e.tasks);
      return {
        category_code: e.category_code,
        sub_category: e.sub_category,
        task_count: e.tasks.length,
        total_minutes: stats.total_minutes,
        total_hours: roundTo(stats.total_minutes / 60, 2),
        pct: totalMin > 0 ? roundTo((stats.total_minutes / totalMin) * 100, 1) : 0,
      };
    });
    computed.sort((a, b) => b.total_minutes - a.total_minutes || b.task_count - a.task_count);
    truncated = computed.length > limit;
    groups = computed.slice(0, limit).map(({ total_minutes: _tm, ...rest }) => rest);
  } else {
    const computed = [...catGroups.entries()].map(([catKey, list]) => {
      const stats = computeTasksDurationStats(list);
      let doneCount = 0;
      for (const t of list) {
        if (t.status === 'done') doneCount++;
      }
      return {
        category_code: catKey,
        task_count: list.length,
        done_count: doneCount,
        total_minutes: stats.total_minutes,
        total_hours: roundTo(stats.total_minutes / 60, 2),
        pct: totalMin > 0 ? roundTo((stats.total_minutes / totalMin) * 100, 1) : 0,
      };
    });
    computed.sort((a, b) => b.total_minutes - a.total_minutes || b.task_count - a.task_count);
    truncated = computed.length > limit;
    groups = computed.slice(0, limit).map(({ total_minutes: _tm, ...rest }) => rest);
  }

  return {
    summary: {
      active_days: activeDays,
      total_tasks: totalTasks,
      done_tasks: doneTasks,
      timed_tasks: timedTasks,
      total_hours: totalHours,
      overlap_minutes: overall.overlap_minutes,
      cross_category_overlap_minutes: crossCategoryOverlapMinutes,
      completion_rate_pct: completionRate,
      avg_daily_hours: avgDailyHours,
    },
    groups,
    truncated,
  };
}

export function computeTaskSummaryByMonthCategory(tasks = [], opts = {}) {
  const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0
    ? Math.trunc(Number(opts.limit))
    : 60;
  const rows = Array.isArray(tasks) ? tasks : [];
  const overall = computeTasksDurationStats(rows);
  let doneCount = 0;
  const groupMap = new Map();

  for (const r of rows) {
    if (!r) continue;
    if (r.status === 'done') doneCount++;
    const month = String(r.date || '').slice(0, 7);
    const catKey = r.category_code || '未分类';
    const key = `${month}\u0000${catKey}`;
    let entry = groupMap.get(key);
    if (!entry) {
      entry = { month, category_code: catKey, tasks: [], done_count: 0 };
      groupMap.set(key, entry);
    }
    entry.tasks.push(r);
    if (r.status === 'done') entry.done_count++;
  }

  const computed = [...groupMap.values()].map((entry) => {
    const stats = computeTasksDurationStats(entry.tasks);
    return {
      month: entry.month,
      category_code: entry.category_code,
      task_count: entry.tasks.length,
      done_count: entry.done_count,
      total_min: stats.total_minutes,
      total_hours: roundTo(stats.total_minutes / 60, 2),
    };
  });
  computed.sort((a, b) => b.month.localeCompare(a.month) || b.total_min - a.total_min);

  return {
    total_count: rows.length,
    active_days: overall.byDate.size,
    done_count: doneCount,
    total_hours: roundTo(overall.total_minutes / 60, 2),
    overlap_minutes: overall.overlap_minutes,
    by_month_category: computed.slice(0, limit),
    truncated: computed.length > limit,
  };
}
