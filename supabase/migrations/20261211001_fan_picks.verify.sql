-- =============================================================================
-- Stage 2-E · FAN PICKS 远程联调验收查询
-- 使用方式：在 Supabase SQL Editor（目标项目 <YOUR_PROJECT>）中，
--           于执行 20261211001_fan_picks.sql 之后运行，对照每节期望值。
-- 全部只读，不改任何数据。
-- =============================================================================

-- [V1] session_albums 行数 —— 期望 33
select count(*) as session_albums_rows
  from public.session_albums;

-- [V2] 覆盖场次（去重 session_id）—— 期望 26
select count(distinct session_id) as covered_sessions
  from public.session_albums;

-- [V3] RPC / 触发器函数清单 —— 期望恰好 4 行
--      set_eason_night_pick(text) / clear_eason_night_pick()
--      get_eason_album_pick_stats() / set_eason_updated_at()
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       case p.propsec when 'd' then 'definer' else 'invoker' end as security
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname like 'eason%'
 order by p.proname;

-- [V4] 两张表 RLS 已启用 —— 期望两行 relrowsecurity 均为 true
select relname, relrowsecurity
  from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('session_albums', 'eason_night_picks');

-- [V5] eason_night_picks 表级权限 —— 期望：
--      authenticated 仅 SELECT；anon 无任何行（R2 最小权限修复）
select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public'
   and table_name   = 'eason_night_picks'
 order by grantee, privilege_type;

-- [V6] RPC 执行权限 —— 期望：
--      set / clear：仅 authenticated = true
--      get_eason_album_pick_stats：anon 与 authenticated 均为 true
select p.proname,
       r.rolname,
       has_function_privilege(r.rolname, p.oid, 'EXECUTE') as can_execute
  from pg_proc p
  cross join (values ('anon'), ('authenticated')) as r(rolname)
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('set_eason_night_pick',
                     'clear_eason_night_pick',
                     'get_eason_album_pick_stats')
 order by p.proname, r.rolname;

-- [V7] 写 RPC 匿名守卫源码抽查（R3-Fix）—— 期望两行 has_anon_guard 均为 true
select proname,
       position('is_anonymous' in prosrc) > 0 as has_anon_guard
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('set_eason_night_pick', 'clear_eason_night_pick');

-- [V8] 当前选择记录数 —— 期望 0（迁移刚完成，尚无真实用户写入）
select count(*) as picks_rows
  from public.eason_night_picks;
