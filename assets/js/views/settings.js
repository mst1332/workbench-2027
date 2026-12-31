/**
 * views/settings.js —— 「设置」页面
 * 云同步开关（同步口令）、JSON 备份导出/导入、关于
 */
import { exportDoc, importDoc } from '../store.js';
import { getSyncInfo, enableSync, disableSync, syncNow } from '../sync.js';
import { todayYmd } from '../utils.js';
import { toast } from '../ui.js';

export function syncStatusText(info) {
  if (!info.configured) return '云端未配置：config.js 里还没填 Supabase 地址和 key';
  if (!info.enabled) return '未开启 · 数据只保存在这台设备的浏览器里';
  if (info.status === 'syncing') return '同步中…';
  if (info.status === 'ok') return '已开启 · 刚刚已同步';
  if (info.status === 'error') return `同步出错：${info.msg || '未知错误'}`;
  return '已开启';
}

export function renderSettings(root) {
  const info = getSyncInfo();

  root.innerHTML = `<div class="view">
    <header class="view-head">
      <h1>设置</h1>
      <p class="sub">云同步 · 数据备份 · 关于</p>
    </header>

    <div class="settings-stack">
      <section class="card">
        <h2>云同步</h2>
        <p class="hint">在手机和电脑上各输入一次<strong>相同的同步口令</strong>，两台设备就会自动共用同一份数据（改完约 1 秒内自动同步；页面在前台时每 25 秒也会拉一次）。口令只存在你的设备上，数据在本地用口令加密后才上传，数据库里存的是密文。口令请自己记牢 —— 忘了谁也解不开。</p>
        ${!info.configured ? '<p class="warn">还没配置云端服务：请先在 assets/js/config.js 里填好 Supabase 的地址和 anon key（步骤见 README「云端配置」）。</p>' : ''}
        ${
          info.enabled
            ? `<div class="sync-state"><span class="sync-dot ${info.status}"></span>${syncStatusText(info)}</div>
               <div class="btn-row">
                 <button class="btn" data-act="sync-now">立即同步</button>
                 <button class="btn btn-danger-ghost" data-act="sync-off">关闭同步</button>
               </div>`
            : `<div class="field-row">
                 <input id="set-pass" class="input" type="password" placeholder="设置同步口令（至少 4 位，例如：chen2027）" autocomplete="off" />
                 <button class="btn btn-primary" data-act="sync-on">开启同步</button>
               </div>`
        }
      </section>

      <section class="card">
        <h2>数据备份</h2>
        <p class="hint">所有数据同时保存在这台设备的浏览器里（localStorage），改一下存一下，关掉页面再打开还在。换设备或清理浏览器前，可以先导出一份 JSON。</p>
        <div class="btn-row">
          <button class="btn" data-act="export">导出 JSON 备份</button>
          <button class="btn" data-act="import">从 JSON 导入</button>
          <input type="file" id="import-file" accept=".json,application/json" hidden />
        </div>
      </section>

      <section class="card">
        <h2>关于</h2>
        <p class="hint">2027 工作台 v1.1<br>
        三条线优先级：计划工作 › 战区工作 › 临时工作；每条任务再分轻重缓急：急 › 重 › 缓 › 轻。<br>
        有效工时口径：工作日 9:00–12:00、13:30–18:00（12:00–13:30 学习时段、周末、工作阻塞期间不计时）。<br>
        代码在 GitHub 上用 git 管理，以后每次更新 push 上去，线上自动更新。</p>
      </section>
    </div>
  </div>`;

  bindSettingsEvents(root);
}

function exportBackup() {
  const blob = new Blob([exportDoc()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `workbench-2027-backup-${todayYmd().replace(/-/g, '')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出备份文件');
}

function bindSettingsEvents(root) {
  const fileInput = root.querySelector('#import-file');
  if (fileInput) {
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        if (!window.confirm('导入会用备份文件里的内容覆盖当前数据（建议先导出一份当前的）。继续？')) {
          fileInput.value = '';
          return;
        }
        importDoc(text);
        toast('已导入备份');
      } catch (err) {
        toast('导入失败：' + (err && err.message ? err.message : err));
      }
      fileInput.value = '';
    });
  }

  root.onclick = async (e) => {
    const actEl = e.target.closest('[data-act]');
    if (!actEl) return;
    const act = actEl.dataset.act;

    if (act === 'sync-on') {
      const input = root.querySelector('#set-pass');
      const pass = input ? input.value.trim() : '';
      if (pass.length < 4) {
        toast('同步口令至少 4 位');
        if (input) input.focus();
        return;
      }
      actEl.disabled = true;
      actEl.textContent = '连接中…';
      try {
        await enableSync(pass);
        const info = getSyncInfo();
        if (info.status === 'ok') toast('云同步已开启 ✓');
        else if (info.status === 'error') toast('开启成功，但首次同步出错：' + info.msg);
      } catch (err) {
        toast(err && err.message ? err.message : '开启失败');
      } finally {
        renderSettings(root);
      }
      return;
    }

    if (act === 'sync-off') {
      if (window.confirm('关闭后这台设备不再自动同步（本机数据仍保留）。继续？')) {
        disableSync();
        toast('已关闭云同步');
      }
      return;
    }

    if (act === 'sync-now') {
      await syncNow();
      const info = getSyncInfo();
      toast(info.status === 'ok' ? '已同步 ✓' : `同步失败：${info.msg}`);
      renderSettings(root);
      return;
    }

    if (act === 'export') return exportBackup();

    if (act === 'import') {
      if (fileInput) fileInput.click();
    }
  };
}
