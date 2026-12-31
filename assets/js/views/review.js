/**
 * views/review.js —— 「每周复盘」页面
 * 自动统计：这周做完几件事 / 按轻重缓急分布 / 按工作线分布 /
 *           精力花在哪些项目上（按有效工时）/ 卡点汇总 / 工作阻塞中的任务；
 *           还能写一段周小结（自动保存）
 * v1.1：新增有效工时统计（工作日 9:00–12:00、13:30–18:00，周末与阻塞时间不计）
 */
import {
  getState,
  visible,
  LINES,
  URGENCIES,
  urgOf,
  lineOf,
  projectName,
  blockedProjects,
  blockedTasks,
  openBlock,
  getReview,
  setReviewSummary,
} from '../store.js';
import { todayYmd, weekStartOf, addDays, isoToYmd, fmtMD, fmtDateTime, esc, debounce, parseYmd } from '../utils.js';
import { taskWorkedMs, taskWorkedMsInRange, fmtDuration, fmtDurationShort } from '../time.js';
import { icon } from '../ui.js';

let anchor = null; // 任意一天，决定当前查看哪一周（null = 本周）

const URG_COLOR = { urgent: 'var(--red)', heavy: 'var(--orange)', slow: 'var(--green)', light: '#8e8e93' };
const LINE_COLOR = { plan: 'var(--blue)', zone: 'var(--purple)', temp: 'var(--teal)' };

const inRange = (d, a, b) => d >= a && d <= b;

/**
 * 横向柱条
 * rows: [{ label, count, color }]
 * total: 用来算百分比的分母
 * opts.fmt: 数值文案（默认 "n 件"）；opts.time: 是否按工时排布（用紧凑时长文案、列宽更宽）
 */
function barsHtml(rows, total, opts = {}) {
  const fmt = opts.fmt || ((r) => `${r.count} 件`);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return `<div class="bars${opts.time ? ' time' : ''}">${rows
    .map(
      (r) => `<div class="bar-row">
        <span class="lbl">${esc(r.label)}</span>
        <div class="track"><div class="fill" style="width:${Math.round((r.count / max) * 100)}%;background:${r.color}"></div></div>
        <span class="num">${fmt(r)}${total ? ` · ${Math.round((r.count / total) * 100)}%` : ''}</span>
      </div>`
    )
    .join('')}</div>`;
}

export function renderReview(root) {
  const state = getState();
  const today = todayYmd();
  const curWeek = weekStartOf(today);
  const ws = weekStartOf(anchor || today);
  const we = addDays(ws, 6);
  const isCur = ws === curWeek;

  const allVisible = visible(state.tasks);
  const done = allVisible
    .filter((t) => t.done && t.doneAt && inRange(isoToYmd(t.doneAt), ws, we))
    .sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)));
  const added = allVisible.filter((t) => t.createdAt && inRange(isoToYmd(t.createdAt), ws, we)).length;

  const total = done.length;
  const carriedDone = done.filter((t) => (t.postponed || 0) > 0);
  const avgPostponed = carriedDone.length
    ? (carriedDone.reduce((s, t) => s + (t.postponed || 0), 0) / carriedDone.length).toFixed(1)
    : '0';

  /* ---------- 本周有效工时（周一 00:00 → 下周一 00:00，只算上班时段） ---------- */
  const wsMs = parseYmd(ws).getTime();
  const weMs = parseYmd(addDays(ws, 7)).getTime();
  let weekMs = 0;
  const projMs = new Map();
  for (const t of allVisible) {
    const ms = taskWorkedMsInRange(t, wsMs, weMs);
    if (ms <= 0) continue;
    weekMs += ms;
    const key = t.projectId && projectName(t.projectId) ? t.projectId : '__none__';
    projMs.set(key, (projMs.get(key) || 0) + ms);
  }
  const projRows = [...projMs.entries()]
    .map(([key, ms]) => ({
      label: key === '__none__' ? '未挂项目' : projectName(key),
      count: ms,
      color: key === '__none__' ? '#8e8e93' : 'var(--blue)',
    }))
    .sort((a, b) => b.count - a.count);

  const urgRows = URGENCIES.map((u) => ({
    label: u.label,
    count: done.filter((t) => t.urgency === u.key).length,
    color: URG_COLOR[u.key],
  }));

  const lineRows = LINES.map((l) => ({
    label: l.label,
    count: done.filter((t) => t.line === l.key).length,
    color: LINE_COLOR[l.key],
  }));

  const blockedProj = blockedProjects();
  const blockedTaskList = blockedTasks();
  const review = getReview(ws);
  const summary = review ? review.summary : '';

  root.innerHTML = `<div class="view">
    <header class="view-head row">
      <div>
        <h1>每周复盘</h1>
        <p class="sub">${ws.replace(/-/g, '/')} – ${we.replace(/-/g, '/')}（周一到周日）· 根据待办完成情况自动统计</p>
      </div>
      <div class="week-nav">
        <button class="icon-btn" data-act="week-prev" title="上一周">${icon('chevronL')}</button>
        <span class="week-label">${fmtMD(ws)} – ${fmtMD(we)}</span>
        <button class="icon-btn" data-act="week-next" title="下一周">${icon('chevronR')}</button>
        ${isCur ? '' : '<button class="btn btn-sm" data-act="week-now">回到本周</button>'}
      </div>
    </header>

    <div class="review-stack">
      <section class="card">
        <div class="stat-hero">
          <div class="stat-big">${total}<small>件完成</small></div>
          <div class="stat-side">
            <span>本周投入有效工时 <b>${fmtDuration(weekMs)}</b></span>
            <span>其中 <b>${carriedDone.length}</b> 件曾被顺延过${carriedDone.length ? `（平均顺延 ${avgPostponed} 次）` : ''}</span>
            <span>本周新增待办 <b>${added}</b> 件</span>
          </div>
        </div>
        <p class="hint" style="margin-top:10px">工时口径：周一至周五 9:00–12:00、13:30–18:00（12:00–13:30 学习时段、周末、工作阻塞期间都不计时）</p>
      </section>

      <section class="card">
        <h2>按轻重缓急分布</h2>
        ${total ? barsHtml(urgRows, total) : '<p class="hint" style="margin-top:8px">本周还没有完成的任务</p>'}
      </section>

      <section class="card">
        <h2>按工作线分布</h2>
        ${total ? barsHtml(lineRows, total) : '<p class="hint" style="margin-top:8px">本周还没有完成的任务</p>'}
      </section>

      <section class="card">
        <h2>精力花在哪些项目上</h2>
        <p class="hint">按本周的<b>有效工时</b>统计（含未完成但正在做的任务）</p>
        ${projRows.length ? barsHtml(projRows, weekMs, { time: true, fmt: (r) => fmtDurationShort(r.count) }) : '<p class="hint" style="margin-top:8px">本周还没有产生工时</p>'}
      </section>

      <section class="card">
        <h2>卡点汇总</h2>
        <p class="hint">当前仍卡着的项目（卡点填了内容）</p>
        ${
          blockedProj.length
            ? `<div class="blocker-list">${blockedProj
                .map((p) => `<div class="blocker-item"><b>${esc(p.name)}</b><span>${esc(p.blocker)}</span></div>`)
                .join('')}</div>`
            : '<p class="hint" style="margin-top:8px">目前没有卡住的项目</p>'
        }
        ${
          blockedTaskList.length
            ? `<p class="hint" style="margin-top:14px">工作阻塞中的任务 · ${blockedTaskList.length} 件（计时已暂停）</p>
               <div class="blocker-list">${blockedTaskList
                 .map((t) => `<div class="blocker-item"><b>${esc(t.title)}</b><span>${esc((openBlock(t) || {}).reason || '')}</span></div>`)
                 .join('')}</div>`
            : ''
        }
      </section>

      ${
        done.length
          ? `<section class="card">
              <h2>本周完成明细</h2>
              <ul class="done-mini">
                ${done
                  .slice()
                  .reverse()
                  .map(
                    (t) => `<li>
                      <span class="t">${esc(t.title)}</span>
                      ${t.postponed ? `<span class="chip chip-red" style="height:18px">顺延${t.postponed}次</span>` : ''}
                      <span class="chip chip-${lineOf(t.line).color}" style="height:18px">${lineOf(t.line).short}</span>
                      <span class="chip chip-${urgOf(t.urgency).color}" style="height:18px">${urgOf(t.urgency).label}</span>
                      ${t.projectId && projectName(t.projectId) ? `<span class="chip chip-gray" style="height:18px">${esc(projectName(t.projectId))}</span>` : ''}
                      <span class="chip chip-blue" style="height:18px">用时 ${fmtDuration(taskWorkedMs(t))}</span>
                      <time>${fmtDateTime(t.doneAt)}</time>
                    </li>`
                  )
                  .join('')}
              </ul>
            </section>`
          : ''
      }

      <section class="card">
        <h2>本周小结</h2>
        <p class="hint">写给自己：这周做得好的、下周要改的（输入自动保存）</p>
        <textarea id="review-summary" class="input review-summary" rows="4" placeholder="例如：本周计划线推进得不错，战区线的卡点拖了 3 天…">${esc(summary)}</textarea>
      </section>
    </div>
  </div>`;

  bindReviewEvents(root, ws);
}

const saveSummaryDebounced = debounce((ws, text) => setReviewSummary(ws, text), 500);

function bindReviewEvents(root, ws) {
  const ta = root.querySelector('#review-summary');
  if (ta) {
    ta.addEventListener('input', () => {
      saveSummaryDebounced(ws, ta.value);
    });
  }

  root.onclick = (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;
    if (act === 'week-prev') anchor = addDays(ws, -7);
    else if (act === 'week-next') anchor = addDays(ws, 7);
    else if (act === 'week-now') anchor = null;
    else return;
    renderReview(root);
  };
}
