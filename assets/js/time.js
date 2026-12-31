/**
 * time.js —— 有效工时计算（v1.1 新增）
 * ------------------------------------------------------------
 * 计时规则（全部按本地时间）：
 *   1. 只在工作日（周一 ~ 周五）计时，周六、周日不计
 *   2. 每天只算两段：上午 9:00–12:00、下午 13:30–18:00
 *      （12:00–13:30 是学习时间，不计入）
 *   3. 任务被标记「工作阻塞」期间暂停计时，点「恢复工作」后继续
 *
 * 所以一条任务的「有效用时」=
 *      (创建时间 → 完成时间，未完成就到现在) 里落在上班时段内的时长
 *    − 每段阻塞时间里落在上班时段内的时长
 * 每次展示都是实时算出来的，不存中间结果，不会算错也不会重复累加。
 */

/** 上班时段（分钟）：9:00–12:00、13:30–18:00 */
export const WORK_WINDOWS = [
  [9 * 60, 12 * 60],
  [13 * 60 + 30, 18 * 60],
];

const MIN = 60000;

/** [startMs, endMs) 这段真实时间里，有多少毫秒落在「工作日上班时段」内 */
export function workMsBetween(startMs, endMs) {
  if (!(endMs > startMs)) return 0;
  let total = 0;
  const day = new Date(startMs);
  day.setHours(0, 0, 0, 0);
  // 最多循环到 endMs 所在的那天（防御：异常时间戳不至于死循环）
  let guard = 0;
  while (day.getTime() <= endMs && guard < 4000) {
    guard++;
    const wd = day.getDay(); // 0=周日 6=周六
    if (wd !== 0 && wd !== 6) {
      const base = day.getTime();
      for (const [ws, we] of WORK_WINDOWS) {
        const s = base + ws * MIN;
        const e = base + we * MIN;
        const a = Math.max(s, startMs);
        const b = Math.min(e, endMs);
        if (b > a) total += b - a;
      }
    }
    day.setDate(day.getDate() + 1);
  }
  return total;
}

/** 一条任务截至此刻（或完成时）的累计有效工时（毫秒） */
export function taskWorkedMs(t, now = Date.now()) {
  if (!t) return 0;
  const start = Date.parse(t.createdAt) || now;
  const end = t.doneAt ? Date.parse(t.doneAt) : now;
  if (!(end > start)) return 0;
  let ms = workMsBetween(start, end);
  for (const b of t.blocks || []) {
    const bs = Date.parse(b.start);
    const be = b.end ? Date.parse(b.end) : end;
    const a = Math.max(bs, start);
    const z = Math.min(be, end);
    if (z > a) ms -= workMsBetween(a, z);
  }
  return Math.max(0, ms);
}

/** 一条任务在 [fromMs, toMs) 这段时间里的有效工时（周复盘按周统计用） */
export function taskWorkedMsInRange(t, fromMs, toMs, now = Date.now()) {
  if (!t) return 0;
  const start = Math.max(Date.parse(t.createdAt) || now, fromMs);
  const end = Math.min(t.doneAt ? Date.parse(t.doneAt) : now, toMs);
  if (!(end > start)) return 0;
  let ms = workMsBetween(start, end);
  for (const b of t.blocks || []) {
    const bs = Date.parse(b.start);
    const be = b.end ? Date.parse(b.end) : now;
    const a = Math.max(bs, start);
    const z = Math.min(be, end);
    if (z > a) ms -= workMsBetween(a, z);
  }
  return Math.max(0, ms);
}

/** 2910000 -> "48 分钟" / "2 小时 5 分钟" */
export function fmtDuration(ms) {
  if (!ms || ms <= 0) return '0 分钟';
  const mins = Math.floor(ms / MIN);
  if (mins < 1) return '不足 1 分钟';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h} 小时 ${m} 分钟`;
  if (h) return `${h} 小时`;
  return `${m} 分钟`;
}

/** 紧凑版（周复盘柱条用）："48 分钟" / "2.1 小时" */
export function fmtDurationShort(ms) {
  if (!ms || ms <= 0) return '0 分钟';
  const mins = Math.floor(ms / MIN);
  if (mins < 1) return '<1 分钟';
  if (mins < 60) return `${mins} 分钟`;
  return `${Math.round((mins / 60) * 10) / 10} 小时`;
}
