/**
 * views/notes.js —— 「灵感速记」页面
 * 随手记想法 → 保存 → 可以打多个标签 → 点标签筛选 / 关键词搜索
 */
import { getState, visible, addNote, deleteNote, undeleteNote } from '../store.js';
import { esc, relTime, fmtDateTime, parseTags } from '../utils.js';
import { icon, toast } from '../ui.js';

let filterTag = '';
let search = '';

function allNotes() {
  return visible(getState().notes).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function filteredNotes() {
  const kw = search.trim().toLowerCase();
  return allNotes().filter((n) => {
    const tags = n.tags || [];
    if (filterTag && !tags.includes(filterTag)) return false;
    if (!kw) return true;
    return (
      String(n.text).toLowerCase().includes(kw) || tags.some((t) => String(t).toLowerCase().includes(kw))
    );
  });
}

function noteCardHtml(n) {
  const tags = n.tags || [];
  return `<article class="card note-card" data-id="${n.id}">
    <div class="note-text">${esc(n.text)}</div>
    <div class="note-foot">
      <div class="tags">
        ${tags.map((t) => `<button class="tag-chip" data-tag="${esc(t)}" style="height:22px;padding:0 8px;font-size:11.5px">#${esc(t)}</button>`).join('')}
      </div>
      <span class="note-time" title="${fmtDateTime(n.createdAt)}">${relTime(n.createdAt)}</span>
      <button class="icon-btn danger" data-act="del-note" title="删除">${icon('trash')}</button>
    </div>
  </article>`;
}

function listHtml() {
  const list = filteredNotes();
  if (!list.length) {
    const total = allNotes().length;
    return `<div class="card empty"><span class="big">💡</span>${
      total ? '没有符合条件的记录，换个标签或关键词试试' : '还没有记录。想到什么，就在上面写下来'
    }</div>`;
  }
  return `<div class="note-list">${list.map(noteCardHtml).join('')}</div>`;
}

export function renderNotes(root) {
  const notes = allNotes();
  const tagCounts = new Map();
  for (const n of notes) for (const t of n.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  const tags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (filterTag && !tagCounts.has(filterTag)) filterTag = '';

  root.innerHTML = `<div class="view">
    <header class="view-head">
      <h1>灵感速记</h1>
      <p class="sub">随手记，打上标签，回头按标签找得到 · 共 <span id="note-count">${notes.length}</span> 条</p>
    </header>

    <section class="card note-compose">
      <textarea id="note-text" rows="3" placeholder="记下此刻的想法…（Ctrl / ⌘ + Enter 保存）" maxlength="5000"></textarea>
      <div class="compose-foot">
        <input id="note-tags" placeholder="加标签，空格分隔，如：门店 活动 想法" />
        <button class="btn btn-primary btn-sm" data-act="save-note">保存</button>
      </div>
    </section>

    <div class="tag-bar">
      <button class="tag-chip ${filterTag === '' ? 'on' : ''}" data-tag="">全部 <i>${notes.length}</i></button>
      ${tags.map(([t, c]) => `<button class="tag-chip ${filterTag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)} <i>${c}</i></button>`).join('')}
      <input id="note-search" class="note-search" placeholder="搜内容…" value="${esc(search)}" />
    </div>

    <div id="note-list">${listHtml()}</div>
  </div>`;

  bindNotesEvents(root);
}

function saveNote(root) {
  const textEl = root.querySelector('#note-text');
  const tagsEl = root.querySelector('#note-tags');
  const text = (textEl.value || '').trim();
  if (!text) {
    toast('先写点内容吧');
    textEl.focus();
    return;
  }
  window.__wbSkipRestore = true; // 保存后清空输入框，不恢复旧文字
  addNote(text, parseTags(tagsEl.value));
  toast('已记下 ✓');
  requestAnimationFrame(() => {
    const el = document.getElementById('note-text');
    if (el) el.focus();
  });
}

function bindNotesEvents(root) {
  const textEl = root.querySelector('#note-text');
  textEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      saveNote(root);
    }
  });

  const searchEl = root.querySelector('#note-search');
  searchEl.addEventListener('input', () => {
    search = searchEl.value;
    const box = root.querySelector('#note-list');
    if (box) box.innerHTML = listHtml();
    const cnt = root.querySelector('#note-count');
    if (cnt) cnt.textContent = String(allNotes().length);
  });

  root.onclick = (e) => {
    const tagBtn = e.target.closest('[data-tag]');
    if (tagBtn) {
      filterTag = tagBtn.dataset.tag || '';
      renderNotes(root);
      return;
    }
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    if (actEl.dataset.act === 'save-note') return saveNote(root);
    if (actEl.dataset.act === 'del-note') {
      const card = actEl.closest('[data-id]');
      if (!card) return;
      const nid = card.dataset.id;
      deleteNote(nid);
      toast('已删除这条记录', {
        duration: 7000,
        action: '撤销',
        onAction: () => {
          undeleteNote(nid);
          toast('已恢复');
        },
      });
    }
  };
}
