/**
 * main.js —— 入口：搭壳（左侧导航 + 右侧内容 / 手机底部标签栏）、路由、焦点保持、启动
 */
import { initStore, subscribe, runRollover, getState, isBlocked } from './store.js';
import { initSync, getSyncInfo, onSyncChange } from './sync.js';
import { renderToday } from './views/today.js';
import { renderNotes } from './views/notes.js';
import { renderProjects } from './views/projects.js';
import { renderReview } from './views/review.js';
import { renderSettings } from './views/settings.js';
import { icon } from './ui.js';
import { todayYmd } from './utils.js';
import { taskWorkedMs, fmtDuration } from './time.js';

/* ---------------- 导航配置 ---------------- */

const NAV = [
  { key: 'today', label: '今天待办', short: '今天', icon: 'today', view: renderToday },
  { key: 'notes', label: '灵感速记', short: '速记', icon: 'notes', view: renderNotes },
  { key: 'projects', label: '项目跟进', short: '项目', icon: 'projects', view: renderProjects },
  { key: 'review', label: '每周复盘', short: '复盘', icon: 'review', view: renderReview },
];
const SETTINGS = { key: 'settings', label: '设置', short: '设置', icon: 'settings', view: renderSettings };
const ROUTES = Object.fromEntries([...NAV, SETTINGS].map((n) => [n.key, n]));

let current = '';
let viewEl = null;

/* ---------------- 外壳 ---------------- */

function buildShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-logo">27</div>
        <div>
          <div class="brand-name">2027 工作台</div>
          <div class="brand-sub">计划 · 战区 · 临时</div>
        </div>
      </div>
      <nav class="nav">
        ${NAV.map((n) => `<a class="nav-item" data-nav="${n.key}" href="#/${n.key}">${icon(n.icon)}<span>${n.label}</span></a>`).join('')}
      </nav>
      <div class="nav-spacer"></div>
      <div class="nav-foot">
        <a class="nav-item" data-nav="settings" href="#/settings">${icon('settings')}<span>设置</span></a>
        <div class="sync-mini" id="sync-mini"><span class="sync-dot"></span><span id="sync-mini-text">仅本机保存</span></div>
        <div class="save-note" id="save-note">数据自动保存</div>
      </div>
    </aside>

    <div class="main-wrap">
      <header class="mobile-head">
        <div class="mobile-title" id="mobile-title">2027 工作台</div>
        <div class="mobile-sync" id="mobile-sync"><span class="sync-dot"></span><span id="mobile-sync-text">仅本机</span></div>
      </header>
      <main class="main" id="view"></main>
    </div>

    <nav class="tabbar">
      ${[...NAV, SETTINGS].map((n) => `<a class="tab" data-tab="${n.key}" href="#/${n.key}">${icon(n.icon, 22)}<span>${n.short}</span></a>`).join('')}
    </nav>`;
}

/* ---------------- 路由 ---------------- */

function routeFromHash() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTES[h] ? h : 'today';
}

/* ---------------- 重渲染时保住输入框里的字和光标 ---------------- */

function captureFocus(container) {
  const a = document.activeElement;
  if (!a || !a.id || !container.contains(a)) return null;
  if (a.tagName !== 'INPUT' && a.tagName !== 'TEXTAREA') return null;
  const snap = { id: a.id, value: a.value };
  try {
    snap.start = a.selectionStart;
    snap.end = a.selectionEnd;
  } catch (e) {
    /* date 类型输入框不支持光标，忽略 */
  }
  return snap;
}

function restoreFocus(snap) {
  if (!snap) return;
  const el = document.getElementById(snap.id);
  if (!el) return;
  if ('value' in el && snap.value !== undefined) el.value = snap.value;
  el.focus({ preventScroll: true });
  if (snap.start != null) {
    try {
      el.setSelectionRange(snap.start, snap.end);
    } catch (e) {}
  }
}

function renderView() {
  const key = routeFromHash();
  const changed = key !== current;
  current = key;
  const route = ROUTES[key];

  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === key));

  const titleEl = document.getElementById('mobile-title');
  if (titleEl) titleEl.textContent = key === 'today' ? '2027 工作台' : route.label;

  const snap = window.__wbSkipRestore ? null : captureFocus(viewEl);
  window.__wbSkipRestore = false;

  route.view(viewEl);
  restoreFocus(snap);
  if (changed) window.scrollTo(0, 0);
}

/* ---------------- 同步状态小圆点 ---------------- */

function miniText(info) {
  if (!info.configured) return '未配置云端 · 仅本机';
  if (!info.enabled) return '仅本机保存';
  if (info.status === 'syncing') return '同步中…';
  if (info.status === 'error') return '同步出错';
  return '云同步已开启';
}

function updateSyncUi(info) {
  const cls = !info.enabled
    ? 'sync-dot'
    : info.status === 'ok'
      ? 'sync-dot ok'
      : info.status === 'syncing'
        ? 'sync-dot syncing'
        : info.status === 'error'
          ? 'sync-dot error'
          : 'sync-dot';

  const mini = document.getElementById('sync-mini');
  if (mini) {
    mini.querySelector('.sync-dot').className = cls;
    const t = document.getElementById('sync-mini-text');
    if (t) t.textContent = miniText(info);
  }
  const ms = document.getElementById('mobile-sync');
  if (ms) {
    ms.querySelector('.sync-dot').className = cls;
    const t = document.getElementById('mobile-sync-text');
    if (t) t.textContent = miniText(info);
  }
}

function updateSaveNote() {
  const el = document.getElementById('save-note');
  if (!el) return;
  const d = new Date();
  el.textContent = `已自动保存 ${d.toLocaleTimeString('zh-CN', { hour12: false })}`;
}

/* ---------------- 进行中任务的计时文字：每 30 秒原地刷新（不重渲染页面） ---------------- */

function tickTimers() {
  document.querySelectorAll('.live-timer[data-tid]').forEach((el) => {
    const t = getState().tasks.find((x) => x.id === el.dataset.tid);
    if (!t || t.done) return;
    el.textContent = (isBlocked(t) ? '⏸ 已停表 · 已用 ' : '已用 ') + fmtDuration(taskWorkedMs(t));
  });
}

/* ---------------- 启动 ---------------- */

function init() {
  initStore(); // 1. 读本地数据 + 自动顺延（昨天没做完的 → 今天，顺延次数 +1）
  buildShell(); // 2. 搭页面外壳
  viewEl = document.getElementById('view');

  initSync(); // 3. 云同步
  onSyncChange((info) => {
    updateSyncUi(info);
    if (current === 'settings') renderView(); // 设置页里的同步状态文字跟着变
  });
  updateSyncUi(getSyncInfo());

  subscribe(() => {
    renderView();
    updateSaveNote();
  });
  window.addEventListener('hashchange', () => renderView());

  renderView();

  // 4. 页面一直开着跨过 0 点：自动顺延；进行中的任务每 30 秒刷新一次「已用」时间
  let lastDay = todayYmd();
  setInterval(() => {
    const d = todayYmd();
    if (d !== lastDay) {
      lastDay = d;
      runRollover();
    }
    tickTimers();
  }, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      runRollover();
      tickTimers();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
