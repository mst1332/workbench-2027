/**
 * views/today.js —— 「今天待办」页面
 * 包含：顶部红色「今天要处理的」（逾期任务 + 工作阻塞 + 卡住的项目）
 *       快捷添加表单（工作线 / 轻重缓急 / 截止日期 / 挂到项目）
 *       今天（按工作线分组）→ 以后（按日期分组）→ 已完成
 * v1.1：每条任务显示有效用工时（工作日 9:00–12:00、13:30–18:00，周末不计）；
 *       支持「工作阻塞」（填原因→停表）和「恢复工作」（继续计时）
 */
import {
  getState,
  LINES,
  URGENCIES,
  lineOf,
  urgOf,
  visible,
  sortTasks,
  isCarried,
  carriedTasks,
  blockedTasks,
  blockedProjects,
  isBlocked,
  openBlock,
  blockTask,
  resumeTask,
  projectName,
  addTask,
  toggleTask,
  postponeTask,
  postponeAllCarried,
  deleteTask,
} from '../store.js';
import { todayYmd, isoToYmd, daysBetween, relDateLabel, fmtMD, weekdayOf, esc } from '../utils.js';
import { taskWorkedMs, fmtDuration } from '../time.js';
import { icon, toast, openModal, CHECK_SVG } from '../ui.js';

// 快捷添加表单的当前选择（页面重渲染后保留，方便连续录入同类任务）
const qa = { line: 'plan', urgency: 'heavy', due: '', projectId: '' };

/* ---------------- 小片段 ---------------- */

function rowHtml(t, opt = {}) {
  const u = urgOf(t.urgency);
  const carried = isCarried(t);
  const pn = projectName(t.projectId);
  const today = todayYmd();
  const showPostponed = carried && (t.postponed || 0) > 0;
  const blocked = isBlocked(t);
  const ob = blocked ? openBlock(t) : null;
  const worked = fmtDuration(taskWorkedMs(t));

  // 工时：阻塞中=已停表；已完成=用时；进行中=已用（class live-timer，由 main.js 每 30 秒刷新）
  let timeHtml;
  if (blocked) timeHtml = `<span class="t-time paused">⏸ 已停表 · 已用 ${worked}</span>`;
  else if (t.done) timeHtml = `<span class="t-time">用时 ${worked}</span>`;
  else timeHtml = `<span class="t-time live-timer" data-tid="${t.id}">已用 ${worked}</span>`;

  let actions;
  if (t.done) {
    actions = `<button class="icon-btn danger" data-act="delete" title="删除">${icon('trash')}</button>`;
  } else if (blocked) {
    actions = `<button class="resume-now" data-act="resume">${icon('play', 13)}恢复工作</button>
       <button class="icon-btn danger" data-act="delete" title="删除">${icon('trash')}</button>`;
  } else {
    const postponeBtn = opt.zone
      ? `<button class="postpone-now" data-act="postpone">顺延到明天 →</button>`
      : `<button class="icon-btn" data-act="postpone" title="顺延到明天">${icon('arrowRight')}</button>`;
    actions = `<button class="icon-btn" data-act="block" title="工作阻塞（暂停计时）">${icon('pause')}</button>
       ${postponeBtn}
       <button class="icon-btn danger" data-act="delete" title="删除">${icon('trash')}</button>`;
  }

  return `<div class="task ${t.done ? 'is-done' : ''} ${carried ? 'is-carried' : ''} ${blocked ? 'is-blocked-task' : ''}" data-id="${t.id}">
    <button class="check ${t.done ? 'on' : ''}" data-act="toggle" aria-label="${t.done ? '标记为未完成' : '标记为完成'}">${t.done ? CHECK_SVG : ''}</button>
    <div class="task-main">
      <div class="task-title">${esc(t.title)}</div>
      <div class="task-meta">
        ${opt.showLine ? `<span class="chip chip-${lineOf(t.line).color}">${lineOf(t.line).short}</span>` : ''}
        <span class="chip chip-${u.color}">${u.label}</span>
        ${blocked ? '<span class="chip chip-orange">工作阻塞</span>' : ''}
        ${showPostponed ? `<span class="chip chip-red">顺延 ${t.postponed} 次</span>` : ''}
        ${pn ? `<span class="proj">${icon('projects', 12)}${esc(pn)}</span>` : ''}
        ${opt.showDue && !carried ? `<span class="${t.due < today ? 'due-red' : ''}">${relDateLabel(t.due)}</span>` : ''}
        ${timeHtml}
      </div>
      ${blocked && ob ? `<div class="task-block-reason">阻塞原因：${esc(ob.reason)}</div>` : ''}
    </div>
    <div class="task-actions">${actions}</div>
  </div>`;
}

/** 顶部「今天要处理的」 */
function zoneHtml(carried, blockedProj, blockedTaskList) {
  const total = carried.length + blockedProj.length + blockedTaskList.length;
  if (!total) {
    return `<section class="zone-clear">${icon('checkCircle', 18)}<span>今天要处理的：没有逾期任务、没有工作阻塞，也没有卡住的项目。</span></section>`;
  }
  return `<section class="zone">
    <div class="zone-head"><span class="zone-dot"></span><h2>今天要处理的</h2><span class="zone-count">${total}</span></div>
    ${
      carried.length
        ? `<div class="zone-group">
            <div class="zone-sub"><span>逾期未完成 · ${carried.length} 件</span>${carried.length > 1 ? `<button class="link-btn" data-act="postpone-all">全部顺延到明天</button>` : ''}</div>
            ${carried.map((t) => rowHtml(t, { zone: true })).join('')}
          </div>`
        : ''
    }
    ${
      blockedTaskList.length
        ? `<div class="zone-group">
            <div class="zone-sub"><span>工作阻塞 · ${blockedTaskList.length} 件</span><span style="font-weight:400;color:var(--text-3)">计时已暂停</span></div>
            ${blockedTaskList.map((t) => rowHtml(t)).join('')}
          </div>`
        : ''
    }
    ${
      blockedProj.length
        ? `<div class="zone-group">
            <div class="zone-sub"><span>卡住的项目 · ${blockedProj.length} 个</span></div>
            ${blockedProj
              .map(
                (p) => `<div class="zone-proj">
                  <span class="chip chip-red">卡住</span>
                  <b>${esc(p.name)}</b>
                  <span class="zone-proj-text">${esc(p.blocker)}</span>
                  <button class="link-btn" data-act="go-project">去处理 →</button>
                </div>`
              )
              .join('')}
          </div>`
        : ''
    }
  </section>`;
}

function quickAddHtml(projects, today) {
  const dueVal = qa.due && qa.due >= today ? qa.due : today;
  return `<section class="card quick-add">
    <div class="qa-row">
      <input id="qa-title" class="input input-lg" placeholder="今天要做什么？" autocomplete="off" maxlength="200" />
      <button class="btn btn-primary" data-act="add-task" style="height:44px;padding:0 22px;font-size:15px">添加</button>
    </div>
    <div class="qa-options">
      <div class="seg" data-seg="line" title="工作线：计划 > 战区 > 临时">
        ${LINES.map((l) => `<button type="button" data-line="${l.key}" class="${qa.line === l.key ? 'on' : ''}" title="${esc(l.desc)}">${l.label}</button>`).join('')}
      </div>
      <div class="seg" data-seg="urgency" title="轻重缓急：急 > 重 > 缓 > 轻">
        ${URGENCIES.map((u) => `<button type="button" data-urgency="${u.key}" class="${qa.urgency === u.key ? 'on' : ''}" title="${esc(u.desc)}">${u.label}</button>`).join('')}
      </div>
      <label class="qa-field">截止 <input type="date" id="qa-due" value="${dueVal}" min="${today}" /></label>
      <label class="qa-field">项目
        <select id="qa-project">
          <option value="">不挂项目</option>
          ${projects.map((p) => `<option value="${p.id}" ${qa.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
      </label>
    </div>
  </section>`;
}

/* ---------------- 页面渲染 ---------------- */

export function renderToday(root) {
  const state = getState();
  const today = todayYmd();
  const projects = visible(state.projects);

  const active = visible(state.tasks).filter((t) => !t.done);
  const carried = carriedTasks();
  const blockedList = blockedTasks();
  const blockedProj = blockedProjects();

  const todayList = active.filter((t) => t.due <= today);
  const futureList = active.filter((t) => t.due > today);
  const doneToday = visible(state.tasks)
    .filter((t) => t.done && t.doneAt && isoToYmd(t.doneAt) === today)
    .sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));

  // 今天：按工作线分组（计划 > 战区 > 临时），组内按轻重缓急排序
  const lineSections = LINES.map((line) => {
    const list = sortTasks(todayList.filter((t) => t.line === line.key));
    if (!list.length) return '';
    return `<section class="group">
      <div class="group-title"><span class="dot" style="background:var(--${line.color})"></span>${line.label}<span class="group-count">${list.length}</span></div>
      <div class="card">${list.map((t) => rowHtml(t, { showProject: true })).join('')}</div>
    </section>`;
  }).join('');

  // 以后：按日期分组
  const byDate = new Map();
  for (const t of sortTasks(futureList)) {
    if (!byDate.has(t.due)) byDate.set(t.due, []);
    byDate.get(t.due).push(t);
  }
  const futureSections = [...byDate.keys()]
    .sort()
    .map((d) => {
      const diff = daysBetween(today, d);
      const title = diff === 1 ? `明天 · ${fmtMD(d)} ${weekdayOf(d)}` : `${fmtMD(d)} ${weekdayOf(d)}`;
      const list = byDate.get(d);
      return `<section class="date-group">
        <div class="date-title">${title}<small>${list.length} 件</small></div>
        <div class="card">${list.map((t) => rowHtml(t, { showProject: true, showLine: true })).join('')}</div>
      </section>`;
    })
    .join('');

  const emptyToday =
    !lineSections && !futureSections
      ? `<div class="card empty"><span class="big">☀️</span>今天还没有待办，在上面加一条开始吧</div>`
      : '';

  root.innerHTML = `<div class="view">
    ${zoneHtml(carried, blockedProj, blockedList)}

    <header class="view-head">
      <h1>今天待办</h1>
      <p class="sub">${fmtMD(today)} ${weekdayOf(today)} · 待办 ${active.length} 件 · 今日已完成 ${doneToday.length} 件</p>
    </header>

    ${quickAddHtml(projects, today)}

    ${emptyToday}
    ${lineSections ? `<div class="today-block">${lineSections}</div>` : ''}

    ${
      futureSections
        ? `<section class="future-block">
            <div class="group-title" style="font-size:14px;margin-top:6px">以后<span class="group-count">按日期 · ${futureList.length} 件</span></div>
            ${futureSections}
          </section>`
        : ''
    }

    ${
      doneToday.length
        ? `<details class="done-details">
            <summary>已完成 ${doneToday.length} 件</summary>
            <div class="card">${doneToday.map((t) => rowHtml(t, { showProject: true })).join('')}</div>
          </details>`
        : ''
    }
  </div>`;

  bindTodayEvents(root);
}

/* ---------------- 工作阻塞弹窗 ---------------- */

function openBlockModal(taskId) {
  const t = getState().tasks.find((x) => x.id === taskId && !x.deleted);
  if (!t) return;
  openModal({
    title: '工作阻塞 · 暂停计时',
    html: `
      <p class="hint" style="margin-bottom:12px">「${esc(t.title)}」<br>从此刻起停止计时，直到你点「恢复工作」。写清楚卡在哪儿，回头复盘用得上。</p>
      <label class="field"><span>阻塞原因（必填）</span><textarea id="block-reason" class="input" rows="3" placeholder="例如：等总部审批预算 / 等门店回传数据…" maxlength="300"></textarea></label>
      <div class="modal-actions">
        <button class="btn" data-mact="cancel">取消</button>
        <button class="btn btn-primary" data-mact="block-ok">开始阻塞</button>
      </div>
    `,
    onMount(modal, close) {
      const ta = modal.querySelector('#block-reason');
      modal.querySelector('[data-mact="cancel"]').onclick = close;
      modal.querySelector('[data-mact="block-ok"]').onclick = () => {
        const reason = ta.value.trim();
        if (!reason) {
          toast('先写一下卡在哪儿');
          ta.focus();
          return;
        }
        blockTask(taskId, reason);
        toast('已标记工作阻塞，计时已暂停');
        close();
      };
    },
  });
}

/* ---------------- 事件 ---------------- */

function submitAdd(root) {
  const input = root.querySelector('#qa-title');
  if (!input) return;
  const title = input.value.trim();
  if (!title) {
    input.focus();
    return;
  }
  const today = todayYmd();
  const dueEl = root.querySelector('#qa-due');
  const due = (dueEl && dueEl.value) || today;

  // 告诉 main.js：这次重渲染不要恢复输入框里的旧文字（提交后要清空）
  window.__wbSkipRestore = true;
  addTask({ title, line: qa.line, urgency: qa.urgency, due, projectId: qa.projectId });
  // 重新聚焦输入框，方便连续录入
  requestAnimationFrame(() => {
    const el = document.getElementById('qa-title');
    if (el) el.focus();
  });
}

function bindTodayEvents(root) {
  const titleEl = root.querySelector('#qa-title');
  if (titleEl) {
    titleEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submitAdd(root);
      }
    });
  }
  const dueEl = root.querySelector('#qa-due');
  if (dueEl) dueEl.addEventListener('change', () => (qa.due = dueEl.value));
  const projEl = root.querySelector('#qa-project');
  if (projEl) projEl.addEventListener('change', () => (qa.projectId = projEl.value));

  root.onclick = (e) => {
    // 分段控件（工作线 / 轻重缓急）
    const segBtn = e.target.closest('.seg button');
    if (segBtn) {
      if (segBtn.dataset.line) qa.line = segBtn.dataset.line;
      if (segBtn.dataset.urgency) qa.urgency = segBtn.dataset.urgency;
      segBtn.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === segBtn));
      return;
    }
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'add-task') return submitAdd(root);
    if (act === 'postpone-all') {
      const n = postponeAllCarried();
      if (n) toast(`已把 ${n} 件顺延到明天`);
      return;
    }
    if (act === 'go-project') {
      location.hash = '#/projects';
      return;
    }
    const row = actEl.closest('[data-id]');
    if (!row) return;
    const id = row.dataset.id;

    if (act === 'toggle') {
      toggleTask(id);
    } else if (act === 'postpone') {
      const d = postponeTask(id);
      if (d) toast(`已顺延到 ${relDateLabel(d)}`);
    } else if (act === 'block') {
      openBlockModal(id);
    } else if (act === 'resume') {
      resumeTask(id);
      toast('已恢复工作，继续计时');
    } else if (act === 'delete') {
      if (window.confirm('删除这条待办？')) deleteTask(id);
    }
  };
}
