/**
 * utils.js —— 日期 / 字符串 / DOM 小工具
 * 所有日期都以「YYYY-MM-DD」字符串表示，比较和排序直接用字符串比较即可（字典序 = 时间序）
 */

export const DAY_MS = 86400000;

export const pad2 = (n) => String(n).padStart(2, '0');

/** Date -> 'YYYY-MM-DD'（按本地时区） */
export function ymd(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> 本地时区的 Date（当天 00:00） */
export function parseYmd(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 'YYYY-MM-DD' -> UTC 毫秒（用来算天数差，不受夏令时影响） */
export function ymdToUTC(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** b 比 a 晚多少天 */
export function daysBetween(a, b) {
  return Math.round((ymdToUTC(b) - ymdToUTC(a)) / DAY_MS);
}

/** 日期加减 n 天 */
export function addDays(s, n) {
  const [y, m, d] = String(s).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return ymd(dt);
}

/** 今天 'YYYY-MM-DD' */
export function todayYmd() {
  return ymd(new Date());
}

/** 当前时刻 ISO 字符串（用来做 updatedAt / doneAt） */
export function nowIso() {
  return new Date().toISOString();
}

/** ISO 时间戳 -> 本地 'YYYY-MM-DD' */
export function isoToYmd(iso) {
  if (!iso) return '';
  return ymd(new Date(iso));
}

/** 这一周的周一（周一算一周的开始） */
export function weekStartOf(dateStr) {
  const wd = (parseYmd(dateStr).getDay() + 6) % 7; // 周一=0 ... 周日=6
  return addDays(dateStr, -wd);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export const weekdayOf = (s) => WEEKDAYS[parseYmd(s).getDay()];

/** '2026-12-31' -> '12月31日' */
export function fmtMD(s) {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 相对日期：今天 / 明天 / 昨天 / 12月31日 周四 */
export function relDateLabel(s) {
  const t = todayYmd();
  const diff = daysBetween(t, s);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === -1) return '昨天';
  return `${fmtMD(s)} ${weekdayOf(s)}`;
}

/** ISO -> '12-31 14:20' */
export function fmtDateTime(iso) {
  const d = new Date(iso);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** ISO -> 刚刚 / n 分钟前 / n 小时前 / 昨天 / 12-30 */
export function relTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day === 1) return '昨天';
  if (day < 7) return `${day} 天前`;
  return fmtDateTime(iso);
}

/** 短随机 id：可在多台设备之间保证不重复 */
export function uid(prefix = 'id') {
  const rnd =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rnd}`;
}

/** HTML 转义，防止用户输入破坏页面结构（XSS） */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 防抖 */
export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** 标签解析：按空格 / 中英文逗号分隔，去掉开头的 #，去重 */
export function parseTags(str) {
  const arr = String(str || '')
    .split(/[\s,，、;；]+/)
    .map((s) => s.replace(/^#+/, '').trim())
    .filter(Boolean);
  return [...new Set(arr)].slice(0, 10);
}
