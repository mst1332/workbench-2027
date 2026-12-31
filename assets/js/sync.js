/**
 * sync.js —— 云同步（Supabase + 端到端加密）
 * ------------------------------------------------------------
 * 工作原理：
 *   1. 你在「设置」里设一个同步口令 → 口令在本地派生出两样东西：
 *        · 房间号 room = sha256(口令)  →  决定读写数据库里的哪一行
 *        · 加密钥匙 aesKey = PBKDF2(口令)  →  AES-GCM 加密整份数据
 *   2. 手机、电脑输入同一个口令 → 同一行、同一把钥匙 → 同一份数据
 *   3. 每次本地改动后 0.8 秒，自动拉取 → 合并 → 有差异就上传
 *   4. 上传到数据库的是密文，Supabase 里看不到明文
 *
 * 依赖 config.js 里的 window.WB_CONFIG（Supabase 地址 + anon key，公开信息）
 */
import { getState, applyRemoteDoc, mergeDocs, setDirtyCallback } from './store.js';

const CFG = (typeof window !== 'undefined' && window.WB_CONFIG) || {};
const BASE = String(CFG.supabaseUrl || '').trim().replace(/\/+$/, '');
const KEY = String(CFG.supabaseKey || '').trim();
const TABLE = 'workbench_docs';
const LS_PASS = 'wb2027_sync_pass';

let pass = '';
let room = '';
let aesKey = null;
let status = 'off'; // off | syncing | ok | error
let statusMsg = '';
let inFlight = false;
let pushTimer = null;
const listeners = new Set();

/* ---------------- 状态对外 ---------------- */

export function getSyncInfo() {
  return {
    configured: !!(BASE && KEY),
    enabled: !!pass,
    status,
    msg: statusMsg,
    room,
  };
}

export function onSyncChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  const info = getSyncInfo();
  for (const fn of [...listeners]) {
    try {
      fn(info);
    } catch (e) {
      console.error('[sync] listener error', e);
    }
  }
}

function setStatus(s, msg = '') {
  status = s;
  statusMsg = msg;
  notify();
}

/* ---------------- 启动 ---------------- */

export function initSync() {
  // 本地数据一改，就排队上传（同步模块一直挂着，开不开同步由内部判断）
  setDirtyCallback(() => schedulePush());
  if (!BASE || !KEY) {
    notify();
    return;
  }
  const saved = localStorage.getItem(LS_PASS);
  if (saved) {
    enableSync(saved).catch((e) => setStatus('error', e && e.message ? e.message : String(e)));
  }
  // 页面在前台时，每 25 秒自动拉一次（手机改了，电脑 25 秒内能看到）
  setInterval(() => {
    if (pass && !inFlight && document.visibilityState === 'visible') syncNow();
  }, 25000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && pass && !inFlight) syncNow();
  });
  window.addEventListener('online', () => {
    if (pass) syncNow();
  });
}

/* ---------------- 开启 / 关闭 ---------------- */

export async function enableSync(passphrase) {
  const p = String(passphrase || '').trim();
  if (!BASE || !KEY) throw new Error('云端还没配置：config.js 里缺 Supabase 地址或 anon key');
  if (p.length < 4) throw new Error('同步口令至少 4 位');
  if (!hasCrypto()) throw new Error('当前页面不是 https（也不是 localhost），浏览器禁用了加密能力，请用 https 地址打开');
  aesKey = await deriveKey(p);
  room = await deriveRoom(p);
  pass = p;
  localStorage.setItem(LS_PASS, p);
  notify();
  await syncNow();
}

export function disableSync() {
  pass = '';
  room = '';
  aesKey = null;
  if (pushTimer) clearTimeout(pushTimer);
  localStorage.removeItem(LS_PASS);
  setStatus('off');
}

/* ---------------- 核心：拉取 → 合并 → 上传 ---------------- */

export async function syncNow() {
  if (!pass || !aesKey) return;
  if (inFlight) return;
  inFlight = true;
  setStatus('syncing');
  try {
    const remote = await pullRemote(); // null 或一份 doc
    const local = getState();
    if (!remote) {
      // 云端还没有数据：把本机的传上去
      await pushRemote(local);
    } else {
      const merged = mergeDocs(local, remote);
      const mergedStr = stableString(merged);
      if (mergedStr !== stableString(local)) applyRemoteDoc(merged); // 云端有新东西 → 更新本机
      if (mergedStr !== stableString(remote)) await pushRemote(merged); // 本机有新东西 → 传上去
    }
    setStatus('ok');
  } catch (e) {
    console.error('[sync] 同步失败', e);
    setStatus('error', e && e.message ? e.message : String(e));
  } finally {
    inFlight = false;
  }
}

function schedulePush() {
  if (!pass || !aesKey) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    syncNow();
  }, 800);
}

/* ---------------- Supabase REST ---------------- */

function headers() {
  const h = { apikey: KEY, 'Content-Type': 'application/json' };
  // 老式 anon key 是 JWT（三段式），需要带上 Authorization；新版 sb_publishable_ 开头的只带 apikey 即可
  if (KEY.split('.').length === 3) h.Authorization = `Bearer ${KEY}`;
  return h;
}

async function pullRemote() {
  const url = `${BASE}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(room)}&select=cipher`;
  const res = await fetch(url, { headers: headers(), cache: 'no-store' });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`拉取失败 HTTP ${res.status} ${t.slice(0, 140)}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) return null;
  const json = await decryptText(aesKey, rows[0].cipher);
  return JSON.parse(json);
}

async function pushRemote(doc) {
  const cipher = await encryptText(aesKey, JSON.stringify(doc));
  const url = `${BASE}/rest/v1/${TABLE}?on_conflict=id`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...headers(), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ id: room, cipher, updated_at: new Date().toISOString() }]),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`上传失败 HTTP ${res.status} ${t.slice(0, 140)}`);
  }
}

/* ---------------- 比较两份数据是否一致（与键顺序无关的稳定序列化） ---------------- */

function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = sortDeep(v[k]);
    return o;
  }
  return v;
}

function stableString(doc) {
  const d = doc || {};
  const byId = (a, b) => String(a.id).localeCompare(String(b.id));
  return JSON.stringify(
    sortDeep({
      tasks: [...(d.tasks || [])].sort(byId),
      notes: [...(d.notes || [])].sort(byId),
      projects: [...(d.projects || [])].sort(byId),
      reviews: [...(d.reviews || [])].sort(byId),
    })
  );
}

/* ---------------- 加密工具（WebCrypto） ---------------- */

const te = new TextEncoder();
const td = new TextDecoder();

function hasCrypto() {
  return !!(globalThis.crypto && globalThis.crypto.subtle);
}

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToBuf(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(p) {
  const base = await crypto.subtle.importKey('raw', te.encode(p), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: te.encode('workbench-2027-aes-salt-v1'), iterations: 150000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveRoom(p) {
  const h = await crypto.subtle.digest('SHA-256', te.encode('workbench-2027-room|' + p));
  const hex = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'wb_' + hex.slice(0, 40);
}

async function encryptText(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(text));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ct), 12);
  return bufToB64(out);
}

async function decryptText(key, b64) {
  const bytes = b64ToBuf(b64);
  const iv = bytes.subarray(0, 12);
  const ct = bytes.subarray(12);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return td.decode(pt);
}
