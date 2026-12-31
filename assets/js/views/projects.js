/**
 * views/projects.js —— 「项目跟进」页面
 * 每个项目记录：名称 / 现在到哪一步 / 下一步做什么 / 卡在哪儿
 * 项目卡片上自动显示「关联待办的完成进度」；卡点不为空 → 卡片描红
 */
import {
  getState,
  visible,
  projectStats,
  addProject,
  updateProject,
  deleteProject,
  addTask,
  toggleTask,
  urgOf,
} from '../store.js';
import { esc, todayYmd, relDateLabel } from '../utils.js';
import { icon, toast, openModal, CHECK_SVG } from '../ui.js';

function linkedTasks(projectId) {
  return getState()
    .tasks.filter((t) => !t.deleted && t.projectId === projectId)
    .sort((a, b) => Number(a.done) - Number(b.done) || String(a.due || '').localeCompare(String(b.due || '')));
}

function projectCardHtml(p) {
  const blocked = String(p.blocker || '').trim().length > 0;
  const stats = projectStats(p.id);
  const today = todayYmd();
  const tasks = linkedTasks(p.id);

  const taskRows = tasks
    .map((t) => {
      const u = urgOf(t.urgency);
      return `<div class="ptask ${t.done ? 'done' : ''}" data-tid="${t.id}">
        <button class="check ${t.done ? 'on' : ''}" data-act="ptoggle" aria-label="完成">${t.done ? CHECK_SVG : ''}</button>
        <span class="t">${esc(t.title)}</span>
        ${t.due && !t.done ? `<span class="chip ${t.due < today ? 'chip-red' : 'chip-gray'}">${relDateLabel(t.due)}</span>` : ''}
        <span class="chip chip-${u.color}">${u.label}</span>
      </div>`;
    })
    .join('');

  const progressText = stats.total
    ? `关联待办 ${stats.done}/${stats.total} 已完成 · ${stats.pct}%`
    : '还没有挂关联待办';

  const dash = (v) => (v ? esc(v) : '<span style="color:var(--text-3)">—</span>');

  return `<article class="card proj-card ${blocked ? 'is-blocked' : ''}" data-id="${p.id}">
    <div class="proj-top">
      <h3>${esc(p.name)}</h3>
      ${blocked ? '<span class="chip chip-red">卡住了</span>' : '<span class="chip chip-green">正常推进</span>'}
    </div>
    <div class="proj-progress">
      <div class="bar"><i style="width:${stats.pct}%"></i></div>
      <span>${progressText}</span>
    </div>
    <dl class="proj-fields">
      <div><dt>现在到哪一步</dt><dd>${dash(p.stage)}</dd></div>
      <div><dt>下一步做什么</dt><dd>${dash(p.next)}</dd></div>
      <div><dt>卡在哪儿</dt><dd class="${blocked ? 'red' : ''}">${blocked ? esc(p.blocker) : '<span style="color:var(--text-3)">没有卡点</span>'}</dd></div>
    </dl>
    <div class="proj-tasks">
      ${
        taskRows ||
        '<div style="font-size:12.5px;color:var(--text-3);padding:6px 0 2px">还没有关联的待办 —— 在下面加一条，或在「今天待办」里添加时选这个项目</div>'
      }
      <input class="proj-quick-add" data-quick-add placeholder="＋ 给这个项目加一条待办，回车确认" maxlength="200" />
    </div>
    <div class="proj-foot">
      <button data-act="edit">${icon('edit')}编辑</button>
      <button data-act="delete" class="danger">${icon('trash')}删除</button>
    </div>
  </article>`;
}

export function renderProjects(root) {
  const projects = visible(getState().projects).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
  const blockedCount = projects.filter((p) => String(p.blocker || '').trim()).length;

  root.innerHTML = `<div class="view">
    <header class="view-head row">
      <div>
        <h1>项目跟进</h1>
        <p class="sub">记清「现在到哪一步 · 下一步做什么 · 卡在哪儿」 · ${projects.length} 个项目${blockedCount ? ` · <span style="color:var(--red-deep);font-weight:600">${blockedCount} 个卡住了</span>` : ''}</p>
      </div>
      <button class="btn btn-primary" data-act="new-project">${icon('plus', 16)} 新建项目</button>
    </header>

    ${
      projects.length
        ? `<div class="proj-list">${projects.map(projectCardHtml).join('')}</div>`
        : `<div class="card empty"><span class="big">📁</span>还没有项目。点右上角「新建项目」把正在推进的事记下来<br>写清楚：现在到哪一步 · 下一步做什么 · 卡在哪儿</div>`
    }
  </div>`;

  bindProjectsEvents(root);
}

function openProjectModal(existing) {
  const isEdit = !!existing;
  const p = existing || { name: '', stage: '', next: '', blocker: '' };
  openModal({
    title: isEdit ? '编辑项目' : '新建项目',
    html: `
      <label class="field"><span>项目名称</span><input id="pf-name" class="input" placeholder="例如：618 大促门店激励方案" value="${esc(p.name)}" maxlength="80"></label>
      <label class="field"><span>现在到哪一步</span><textarea id="pf-stage" class="input" rows="2" placeholder="例如：方案已出，等总部审批">${esc(p.stage)}</textarea></label>
      <label class="field"><span>下一步做什么</span><textarea id="pf-next" class="input" rows="2" placeholder="例如：周二前拉 5 个战区对齐目标">${esc(p.next)}</textarea></label>
      <label class="field"><span>卡在哪儿（留空 = 没卡住）</span><textarea id="pf-blocker" class="input" rows="2" placeholder="例如：预算还没批">${esc(p.blocker)}</textarea></label>
      <div class="modal-actions">
        <button class="btn" data-mact="cancel">取消</button>
        <button class="btn btn-primary" data-mact="save">${isEdit ? '保存修改' : '创建项目'}</button>
      </div>
    `,
    onMount(modal, close) {
      modal.querySelector('[data-mact="cancel"]').onclick = close;
      modal.querySelector('[data-mact="save"]').onclick = () => {
        const data = {
          name: modal.querySelector('#pf-name').value,
          stage: modal.querySelector('#pf-stage').value,
          next: modal.querySelector('#pf-next').value,
          blocker: modal.querySelector('#pf-blocker').value,
        };
        if (!data.name.trim()) {
          toast('先起个项目名');
          modal.querySelector('#pf-name').focus();
          return;
        }
        if (isEdit) {
          updateProject(existing.id, data);
          toast('已保存');
        } else {
          addProject(data);
          toast('项目已创建');
        }
        close();
      };
    },
  });
}

function bindProjectsEvents(root) {
  // 项目卡片里的「快速加一条待办」输入框
  root.querySelectorAll('[data-quick-add]').forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const title = inp.value.trim();
        if (!title) return;
        const card = inp.closest('.proj-card');
        window.__wbSkipRestore = true;
        addTask({ title, line: 'plan', urgency: 'heavy', due: todayYmd(), projectId: card.dataset.id });
        toast('已加到关联待办');
      }
    });
  });

  root.onclick = (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'new-project') return openProjectModal(null);

    const card = actEl.closest('.proj-card');
    const id = card ? card.dataset.id : '';

    if (act === 'ptoggle') {
      const row = actEl.closest('[data-tid]');
      if (row) toggleTask(row.dataset.tid);
      return;
    }
    if (act === 'edit') {
      const p = visible(getState().projects).find((x) => x.id === id);
      if (p) openProjectModal(p);
      return;
    }
    if (act === 'delete') {
      const p = visible(getState().projects).find((x) => x.id === id);
      if (p && window.confirm(`删除项目「${p.name}」？\n挂在它下面的待办会保留，只是不再关联这个项目。`)) {
        deleteProject(id);
        toast('已删除');
      }
    }
  };
}
