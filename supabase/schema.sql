-- ============================================================
-- 2027 工作台 · Supabase 数据库脚本
-- 用法：Supabase 控制台 → 左侧 SQL Editor → New query → 粘贴本文件全部内容 → Run
--
-- 说明：
--   · 只有一张表 workbench_docs，每一行就是一份加密后的整份数据
--   · cipher 里存的是浏览器用「同步口令」AES-GCM 加密后的密文，数据库里看不到明文
--   · 前端用的是公开的 anon / publishable key，所以放开了 anon 的读写权限；
--     安全性靠「同步口令」派生出来的房间号 + 加密钥匙（口令只有你自己知道）
-- ============================================================

create table if not exists public.workbench_docs (
  id text primary key,
  cipher text not null,
  updated_at timestamptz not null default now()
);

-- 允许通过 Data API（anon / authenticated 角色）访问这张表
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.workbench_docs to anon, authenticated;

-- 开启行级安全（RLS）
alter table public.workbench_docs enable row level security;

-- 允许 anon（浏览器里的公开 key）读写
drop policy if exists "workbench_docs_anon_all" on public.workbench_docs;
create policy "workbench_docs_anon_all" on public.workbench_docs
  for all
  to anon
  using (true)
  with check (true);

-- 如果以后接了 Supabase Auth，也允许 authenticated 角色
drop policy if exists "workbench_docs_auth_all" on public.workbench_docs;
create policy "workbench_docs_auth_all" on public.workbench_docs
  for all
  to authenticated
  using (true)
  with check (true);
