/**
 * 云端同步配置（Supabase）
 * ------------------------------------------------------------
 * 在 Supabase 控制台 → 左下角 Project Settings → API（或 Data API）里
 * 复制 "Project URL" 和 "anon / publishable key" 填到下面两个空里即可。
 * 这两个值是「公开信息」，写在代码里不怕别人看到 ——
 * 上传的数据会用你在页面「设置」里输入的同步口令做端到端加密，数据库里存的是密文。
 */
window.WB_CONFIG = {
  supabaseUrl: '', // 例：https://abcdefghijklm.supabase.co
  supabaseKey: '', // 例：sb_publishable_xxxxxxxx  或  eyJhbGciOi...（anon key）
};
