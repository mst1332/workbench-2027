/**
 * store.js —— 数据层（唯一的数据源）
 * ------------------------------------------------------------
 * 一切读写都走这里：
 *   - 数据存在 localStorage（自动保存，刷新 / 关掉再开都在）
 *   - 每次改动 commit() → 存盘 → 通知界面重渲染 → 通知同步模块上传
 *   - 所有记录都带 updatedAt，删除用 deleted:true 墓碑标记，方便多设备合并
 */
import { todayYmd, addDays, daysBetween, nowIso, uid } from './utils.js';

/* ---------------- 三条工作线：优先级 计划 > 战区 > 临时 ---------------- */
export const LINES = [
  { key: 'plan', label: '计划工作', short: '计划', color: 'blue', order: 0, desc: '提前规划好的要事、长期推进的事' },
  { key: 'zone', label: '战区工作', short: '战区', color: 'purple', order: 1, desc: '各战区 / 门店的业务推进' },
  { key: 'temp', label: '临时工作', short: '临时', color: 'teal', order: 2, desc: '临时插进来的事' },
];

/* ---------------- 轻重缓急：急 > 重 > 缓 > 轻 ---------------- */
export const URGENCIES = [
  { key: 'urgent', label: '急', color: 'red', order: 0, desc: '急 · 火烧眉毛，必须最先做' },
  { key: 'heavy', label: '重', color: 'orange', order: 1, desc: '重 · 很重要，值得花整块时间' },
  { key: 'slow', label: '缓', color: 'green', order: 2, desc: '缓 · 不着急，有空再推进' },
  { key: 'light', label: '轻', color: 'gray', order: 3, desc: '轻 · 顺手小事，几分钟搞定' },
];

export const LINE_MAP = Object.fromEntries(LINES.map((l) => [l.key, l]));
export const URG_MAP = Object.fromEntries(URGENCIES.map((u) => [u.key, u]));
export const lineOf = (k) => LINE_MAP[k] || LINES[0];
export const urgOf = (k) => URG_MAP[k] || URGENCIES[1];

const LS_KEY = 'wb2027_data_v1';

let state = emptyState();
const subs = new Set();
let dirtyCb = null;

function emptyState() {
  return {
    tasks: [],
    notes: [],
    projects: [],
    reviews: [],
    meta: { createdAt: nowIso(), updatedAt: nowIso() },
  };
}

function normalize(doc) {
  const d = doc && typeof doc === 'object' ? doc : {};
  const tasks = Array.isArray(d.tasks) ? d.tasks : [];
  return {
    // v1.1 之前的老任务没有 blocks 字段，这里补一个空数组（阻塞记录）
    tasks: tasks.map((t) => (t && !Array.isArray(t.blocks) ? { ...t, blocks: [] } : t)),
    notes: Array.isArray(d.notes) ? d.notes : [],
    projects: Array.isArray(d.projects) ? d.projects : [],
    reviews: Array.isArray(d.reviews) ? d.reviews : [],
    meta: d.meta && typeof d.meta === 'object' ? d.meta : { createdAt: nowIso(), updatedAt: nowIso() },
  };
}

/* ---------------- 订阅 / 读取 ---------------- */

export function getState() {
  return state;
}

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** 同步模块注册：本地数据一变就通知它去上传 */
export function setDirtyCallback(fn) {
  dirtyCb = fn;
}

function emit() {
  for (const fn of [...subs]) {
    try {
      fn();
    } catch (e) {
      console.error('[store] 渲染回调出错', e);
    }
  }
}

function persist() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('[store] 写入 localStorage 失败', e);
  }
}

/** 一次数据改动的统一收尾：更新 meta → 存盘 → 通知界面 → 通知同步 */
function commit() {
  state.meta.updatedAt = nowIso();
  persist();
  emit();
  if (dirtyCb) {
    try {
      dirtyCb();
    } catch (e) {
      console.error('[store] dirty 回调出错', e);
    }
  }
}

/* ---------------- 启动：读取本地数据 + 自动顺延 ---------------- */

export function initStore() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) state = normalize(JSON.parse(raw));
  } catch (e) {
    console.warn('[store] 本地数据读取失败，先用空数据启动', e);
  }
  runRollover();
}

/**
 * 自动顺延：昨天（更早）没做完的任务 → 自动挪到今天，顺延次数 + 跨过的天数
 * 例：任务原定 12-28 截止，12-31 才打开 → 截止日变成 12-31，顺延 3 次
 * 每次打开页面 / 跨过 0 点都会调用；同一天内多次调用不会重复累加（因为 due 已经是今天了）
 */
export function runRollover() {
  const today = todayYmd();
  let changed = false;
  for (const t of state.tasks) {
    if (t.deleted || t.done || isBlocked(t)) continue; // 工作阻塞的任务不参与自动顺延（恢复工作时补算）
    if (!t.due) {
      t.due = today;
      t.updatedAt = nowIso();
      changed = true;
      continue;
    }
    if (t.due < today) {
      const gap = Math.max(1, daysBetween(t.due, today));
      t.postponed = (t.postponed || 0) + gap;
      t.due = today;
      t.updatedAt = nowIso();
      changed = true;
    }
  }
  if (changed) commit();
  return changed;
}

/* ---------------- 待办 ---------------- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function addTask({ title, line = 'plan', urgency = 'heavy', due = '', projectId = '' } = {}) {
  const text = String(title || '').trim();
  if (!text) return null;
  const today = todayYmd();
  const validProject = projectId && state.projects.some((p) => p.id === projectId && !p.deleted);
  const t = {
    id: uid('t'),
    title: text,
    line: LINE_MAP[line] ? line : 'plan',
    urgency: URG_MAP[urgency] ? urgency : 'heavy',
    due: DATE_RE.test(due || '') ? due : today,
    projectId: validProject ? projectId : '',
    done: false,
    doneAt: null,
    postponed: 0,
    blocks: [], // 工作阻塞记录：[{ start, end, reason }]，end 为 null 表示正在阻塞中
    createdAt: nowIso(),
    updatedAt: nowIso(),
    deleted: false,
  };
  state.tasks.push(t);
  commit();
  return t;
}

export function updateTask(id, patch = {}) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t) return;
  for (const k of ['title', 'line', 'urgency', 'due', 'projectId']) {
    if (k in patch) t[k] = patch[k];
  }
  if (!String(t.title || '').trim()) t.title = '未命名任务';
  t.updatedAt = nowIso();
  commit();
}

export function toggleTask(id) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t) return;
  t.done = !t.done;
  if (t.done) {
    // 完成时如果还在「工作阻塞」中，自动结束这段阻塞（阻塞期间本来就不计时）
    const ob = openBlock(t);
    const now = nowIso();
    if (ob) ob.end = now;
    t.doneAt = now;
  } else {
    t.doneAt = null;
  }
  t.updatedAt = nowIso();
  commit();
}

/* ---------------- 工作阻塞（暂停计时） ---------------- */

/** 这条任务是不是正处在「工作阻塞」状态 */
export function isBlocked(t) {
  if (!t || t.deleted || t.done) return false;
  return Array.isArray(t.blocks) && t.blocks.some((b) => b && !b.end);
}

/** 正在阻塞中的那条记录 { start, end:null, reason } */
export function openBlock(t) {
  if (!t || !Array.isArray(t.blocks)) return null;
  for (let i = t.blocks.length - 1; i >= 0; i--) {
    if (t.blocks[i] && !t.blocks[i].end) return t.blocks[i];
  }
  return null;
}

/** 标记为工作阻塞：记下原因，从这一刻起停止计时 */
export function blockTask(id, reason) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t || t.done || isBlocked(t)) return null;
  const text = String(reason || '').trim();
  if (!text) return null;
  if (!Array.isArray(t.blocks)) t.blocks = [];
  t.blocks.push({ start: nowIso(), end: null, reason: text });
  t.updatedAt = nowIso();
  commit();
  return t;
}

/**
 * 恢复工作：结束当前这段阻塞，从这一刻起继续计时
 * 阻塞期间任务不参与自动顺延；如果恢复时已经过了截止日，这里补一次顺延（挪到今天、次数 + 跨过的天数）
 */
export function resumeTask(id) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t) return;
  const b = openBlock(t);
  if (!b) return;
  b.end = nowIso();
  const today = todayYmd();
  if (!t.done && t.due && t.due < today) {
    t.postponed = (t.postponed || 0) + Math.max(1, daysBetween(t.due, today));
    t.due = today;
  }
  t.updatedAt = nowIso();
  commit();
}

/** 单条顺延：截止日往后挪一天（今天到期 → 明天），顺延次数 +1 */
export function postponeTask(id) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t || t.done) return '';
  const today = todayYmd();
  const base = t.due && t.due > today ? t.due : today;
  t.due = addDays(base, 1);
  t.postponed = (t.postponed || 0) + 1;
  t.updatedAt = nowIso();
  commit();
  return t.due;
}

/** 一键把「逾期未完成」的任务全部顺延到明天（顺延次数各 +1）；返回 { count, snapshots }，snapshots 用于撤销 */
export function postponeAllCarried() {
  const today = todayYmd();
  const tomorrow = addDays(today, 1);
  const snapshots = [];
  for (const t of state.tasks) {
    if (t.deleted || t.done || isBlocked(t)) continue;
    const carried = (t.due && t.due < today) || ((t.postponed || 0) > 0 && t.due === today);
    if (carried) {
      snapshots.push({ id: t.id, due: t.due, postponed: t.postponed || 0 });
      t.due = tomorrow;
      t.postponed = (t.postponed || 0) + 1;
      t.updatedAt = nowIso();
    }
  }
  if (snapshots.length) commit();
  return { count: snapshots.length, snapshots };
}

/** 撤销单条顺延：把截止日和顺延次数改回顺延之前（prev = { due, postponed }） */
export function undoPostpone(id, prev) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t || !prev) return false;
  t.due = prev.due;
  t.postponed = prev.postponed || 0;
  t.updatedAt = nowIso();
  commit();
  return true;
}

/** 撤销批量顺延（传 postponeAllCarried 返回的 snapshots） */
export function undoPostpones(snapshots = []) {
  let k = 0;
  for (const s of snapshots) {
    const t = state.tasks.find((x) => x.id === s.id && !x.deleted);
    if (!t) continue;
    t.due = s.due;
    t.postponed = s.postponed || 0;
    t.updatedAt = nowIso();
    k++;
  }
  if (k) commit();
  return k;
}

export function deleteTask(id) {
  const t = state.tasks.find((x) => x.id === id && !x.deleted);
  if (!t) return;
  t.deleted = true;
  t.updatedAt = nowIso();
  commit();
}

/** 撤销删除：把墓碑标记去掉，任务原样复活 */
export function undeleteTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t || !t.deleted) return false;
  t.deleted = false;
  t.updatedAt = nowIso();
  commit();
  return true;
}

/* ---------------- 灵感速记 ---------------- */

export function addNote(text, tags = []) {
  const t = String(text || '').trim();
  if (!t) return null;
  const n = {
    id: uid('n'),
    text: t,
    tags: [...new Set((tags || []).map((s) => String(s).trim()).filter(Boolean))].slice(0, 10),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    deleted: false,
  };
  state.notes.push(n);
  commit();
  return n;
}

export function deleteNote(id) {
  const n = state.notes.find((x) => x.id === id && !x.deleted);
  if (!n) return;
  n.deleted = true;
  n.updatedAt = nowIso();
  commit();
}

/** 撤销删除：恢复一条被删的速记 */
export function undeleteNote(id) {
  const n = state.notes.find((x) => x.id === id);
  if (!n || !n.deleted) return false;
  n.deleted = false;
  n.updatedAt = nowIso();
  commit();
  return true;
}

/* ---------------- 项目跟进 ---------------- */

export function addProject({ name, stage = '', next = '', blocker = '' } = {}) {
  const nm = String(name || '').trim();
  if (!nm) return null;
  const p = {
    id: uid('p'),
    name: nm,
    stage: String(stage || '').trim(),
    next: String(next || '').trim(),
    blocker: String(blocker || '').trim(),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    deleted: false,
  };
  state.projects.push(p);
  commit();
  return p;
}

export function updateProject(id, patch = {}) {
  const p = state.projects.find((x) => x.id === id && !x.deleted);
  if (!p) return;
  for (const k of ['name', 'stage', 'next', 'blocker']) {
    if (k in patch) p[k] = String(patch[k] ?? '').trim();
  }
  if (!p.name) p.name = '未命名项目';
  p.updatedAt = nowIso();
  commit();
}

/** 删除项目：项目打墓碑，挂在它下面的待办自动解绑（不会跟着丢） */
export function deleteProject(id) {
  const p = state.projects.find((x) => x.id === id && !x.deleted);
  if (!p) return;
  p.deleted = true;
  p.updatedAt = nowIso();
  for (const t of state.tasks) {
    if (!t.deleted && t.projectId === id) {
      t.projectId = '';
      t.updatedAt = nowIso();
    }
  }
  commit();
}

/* ---------------- 每周复盘 ---------------- */

export function getReview(weekStart) {
  return state.reviews.find((r) => r.id === weekStart) || null;
}

export function setReviewSummary(weekStart, summary) {
  const text = String(summary ?? '');
  let r = state.reviews.find((x) => x.id === weekStart);
  if (!r) {
    r = { id: weekStart, summary: text, updatedAt: nowIso() };
    state.reviews.push(r);
  } else {
    if (r.summary === text) return;
    r.summary = text;
    r.updatedAt = nowIso();
  }
  commit();
}

/* ---------------- 查询辅助 ---------------- */

export const visible = (arr) => (arr || []).filter((x) => x && !x.deleted);

export function projectName(projectId) {
  if (!projectId) return '';
  const p = state.projects.find((x) => x.id === projectId && !x.deleted);
  return p ? p.name : '';
}

/** 排序：先按工作线（计划 > 战区 > 临时），再按轻重缓急（急 > 重 > 缓 > 轻），再按截止日期 */
export function sortTasks(list) {
  return [...list].sort((a, b) => {
    const la = lineOf(a.line).order - lineOf(b.line).order;
    if (la) return la;
    const ua = urgOf(a.urgency).order - urgOf(b.urgency).order;
    if (ua) return ua;
    if (a.due !== b.due) return (a.due || '') < (b.due || '') ? -1 : 1;
    return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
  });
}

/** 是不是「逾期 / 顺延过来的」：没做完、没被阻塞，且（已过截止日 或 顺延过且截止日就是今天） */
export function isCarried(t) {
  if (!t || t.deleted || t.done || isBlocked(t)) return false;
  const today = todayYmd();
  if (t.due && t.due < today) return true;
  return (t.postponed || 0) > 0 && t.due === today;
}

/** 「今天要处理的」里的逾期未完成任务 */
export function carriedTasks() {
  return sortTasks(visible(state.tasks).filter(isCarried));
}

/** 正在「工作阻塞」中的任务 */
export function blockedTasks() {
  return sortTasks(visible(state.tasks).filter(isBlocked));
}

/** 「今天要处理的」里卡住的项目（卡点不为空） */
export function blockedProjects() {
  return visible(state.projects).filter((p) => String(p.blocker || '').trim());
}

/** 项目关联待办进度 */
export function projectStats(projectId) {
  const list = visible(state.tasks).filter((t) => t.projectId === projectId);
  const done = list.filter((t) => t.done).length;
  return { total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 0 };
}

/* ---------------- 多设备合并 ---------------- */

/** 同一 id 取 updatedAt 更新的那条（删除是墓碑 deleted:true，同样参与比较） */
function mergeList(a = [], b = []) {
  const map = new Map();
  for (const r of [...a, ...b]) {
    if (!r || !r.id) continue;
    const cur = map.get(r.id);
    if (!cur || String(r.updatedAt || '') > String(cur.updatedAt || '')) map.set(r.id, r);
  }
  return [...map.values()];
}

export function mergeDocs(a, b) {
  const A = normalize(a);
  const B = normalize(b);
  return {
    tasks: mergeList(A.tasks, B.tasks),
    notes: mergeList(A.notes, B.notes),
    projects: mergeList(A.projects, B.projects),
    reviews: mergeList(A.reviews, B.reviews),
    meta: { createdAt: A.meta.createdAt || B.meta.createdAt, updatedAt: nowIso() },
  };
}

/** 云端拉下来的 / 合并后的数据，直接应用到本机（不触发上传） */
export function applyRemoteDoc(doc) {
  state = normalize(doc);
  persist();
  emit();
}

/* ---------------- 备份导出 / 导入 ---------------- */

export function exportDoc() {
  return JSON.stringify(state, null, 2);
}

export function importDoc(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks)) {
    throw new Error('文件格式不对：不像是本工作台导出的备份');
  }
  state = normalize(parsed);
  state.meta.updatedAt = nowIso();
  persist();
  emit();
  if (dirtyCb) dirtyCb();
}
