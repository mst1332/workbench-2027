/**
 * ui.js —— 通用界面小组件：图标、轻提示（toast）、弹窗（modal）
 */
import { esc } from './utils.js';

const SVG_OPEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';

/** 所有图标都是内联 SVG，风格接近苹果 SF Symbols：细线条、圆角端点 */
export const ICON = {
  today: `${SVG_OPEN}<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.2 12.2l2.6 2.6 5-5.4"/></svg>`,
  notes: `${SVG_OPEN}<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.7 10.7c.5.4.8 1 .8 1.6v.7h5.8v-.7c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3z"/></svg>`,
  projects: `${SVG_OPEN}<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5z"/></svg>`,
  review: `${SVG_OPEN}<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/></svg>`,
  settings: `${SVG_OPEN}<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`,
  plus: `${SVG_OPEN}<path d="M12 5v14M5 12h14"/></svg>`,
  trash: `${SVG_OPEN}<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.8 12a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12M10 11v5M14 11v5"/></svg>`,
  edit: `${SVG_OPEN}<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 6.5l3 3"/></svg>`,
  x: `${SVG_OPEN}<path d="M6 6l12 12M18 6L6 18"/></svg>`,
  chevronL: `${SVG_OPEN}<path d="M14.5 6l-6 6 6 6"/></svg>`,
  chevronR: `${SVG_OPEN}<path d="M9.5 6l6 6-6 6"/></svg>`,
  arrowRight: `${SVG_OPEN}<path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  check: `${SVG_OPEN}<path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  checkCircle: `${SVG_OPEN}<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8 5.2-5.6"/></svg>`,
  alert: `${SVG_OPEN}<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17.2v.1"/></svg>`,
  pause: `${SVG_OPEN}<rect x="7" y="5" width="3.6" height="14" rx="1.4"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.4"/></svg>`,
  play: `${SVG_OPEN}<path d="M8 5.5v13l10-6.5-10-6.5z"/></svg>`,
};

/** 打勾图标（直接放进 .check 圆形按钮里用） */
export const CHECK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** 取一个图标（size 单位 px） */
export function icon(name, size = 20) {
  return `<span class="ic" style="width:${size}px;height:${size}px">${ICON[name] || ''}</span>`;
}

/** 轻提示：屏幕下方浮出一条，自动淡出；opts 传 { duration, action, onAction } 可带一个「撤销」按钮 */
export function toast(msg, opts = {}) {
  const { duration = 2200, action = '', onAction = null } = typeof opts === 'number' ? { duration: opts } : opts;
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast' + (action && onAction ? ' toast-action' : '');

  const text = document.createElement('span');
  text.textContent = msg;
  el.appendChild(text);

  let timer = null;
  const dismiss = () => {
    clearTimeout(timer);
    el.style.transition = 'opacity .25s ease, transform .25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  };

  if (action && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-btn';
    btn.textContent = action;
    btn.addEventListener('click', () => {
      dismiss();
      try {
        onAction();
      } catch (e) {
        console.error('[toast] 撤销操作出错', e);
      }
    });
    el.appendChild(btn);
  }

  root.appendChild(el);
  timer = setTimeout(dismiss, duration);
}

/**
 * 弹窗
 * @param {{title:string, html:string, onMount?:(root:HTMLElement, close:()=>void)=>void, width?:number}} opts
 */
export function openModal({ title, html, onMount, width = 520 }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true" style="max-width:${width}px">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <h3>${esc(title)}</h3>
          <button class="icon-btn" data-modal-close aria-label="关闭">${icon('x', 18)}</button>
        </div>
        ${html}
      </div>
    </div>`;

  const backdrop = root.firstElementChild;
  const modal = backdrop.querySelector('.modal');
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    document.removeEventListener('keydown', onKey);
    root.innerHTML = '';
  }
  backdrop.addEventListener('mousedown', (e) => {
    if (e.target === backdrop) close();
  });
  root.querySelector('[data-modal-close]').addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  if (onMount) onMount(modal, close);
  // 自动聚焦第一个输入框
  const first = modal.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 30);
  return { close, modal };
}
