-- =============================================================================
-- Stage 2-E-B1 · FAN PICKS 数据层迁移
-- 目标项目：<YOUR_PROJECT>.supabase.co（复用现有项目，不新建）
-- 执行方式：本文件不自动执行。须在 Supabase SQL Editor / supabase db push 中
--           经人工确认后执行；执行前见交付报告 J 的 Dashboard 操作与回滚方案。
--
-- 设计原则：
-- 1. 身份用 auth.users.id（Anonymous Auth），不用前端 cid。
-- 2. 一人一选：eason_night_picks.user_id UNIQUE。
-- 3. 场次-专辑映射只来自已验证的 SESSIONS[].albumIds（26 场 / 33 组，见下 INSERT）。
-- 4. 统计走受控 RPC，COUNT(DISTINCT user_id)，不暴露原始选择。
-- 5. SECURITY DEFINER 函数固定 search_path，显式授权，防越权。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. session_albums：场次-专辑映射（可信管理表，匿名用户只读、不可写）
-- -----------------------------------------------------------------------------
create table if not exists public.session_albums (
  session_id text        not null,
  album_id   text        not null,
  created_at timestamptz not null default now(),
  primary key (session_id, album_id)
);

comment on table public.session_albums is
  '场次-专辑映射，数据来自 src/data/recordingSessions.js SESSIONS[].albumIds（已验证），匿名用户只读';

alter table public.session_albums enable row level security;

-- 映射表只读策略： authenticated/anon 可读（用于校验与统计展示），无任何写策略 → 匿名用户不可改
drop policy if exists "session_albums_read" on public.session_albums;
create policy "session_albums_read"
  on public.session_albums for select
  to authenticated
  using (true);

-- -----------------------------------------------------------------------------
-- 2. eason_night_picks：用户选择记录（一人一选）
-- -----------------------------------------------------------------------------
create table if not exists public.eason_night_picks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  session_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.eason_night_picks is
  '每位匿名用户至多一条有效场次选择；user_id 唯一约束保证幂等';

create index if not exists eason_night_picks_session_idx
  on public.eason_night_picks (session_id);

alter table public.eason_night_picks enable row level security;

-- RLS：用户只能读写自己那一行（user_id = auth.uid()）
drop policy if exists "picks_select_own" on public.eason_night_picks;
create policy "picks_select_own"
  on public.eason_night_picks for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "picks_insert_own" on public.eason_night_picks;
create policy "picks_insert_own"
  on public.eason_night_picks for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "picks_update_own" on public.eason_night_picks;
create policy "picks_update_own"
  on public.eason_night_picks for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "picks_delete_own" on public.eason_night_picks;
create policy "picks_delete_own"
  on public.eason_night_picks for delete
  to authenticated
  using (auth.uid() = user_id);

-- 不创建任何 anon 角色对 picks 的直接策略：所有写入经 RPC（SECURITY DEFINER）。

-- -----------------------------------------------------------------------------
-- 3. updated_at 自动维护触发器
-- -----------------------------------------------------------------------------
create or replace function public.set_eason_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_eason_night_picks_updated on public.eason_night_picks;
create trigger trg_eason_night_picks_updated
  before update on public.eason_night_picks
  for each row execute function public.set_eason_updated_at();

-- -----------------------------------------------------------------------------
-- 4. set_eason_night_pick(session_id)：原子新增/更新
--    - 身份取自 auth.uid()，不接受前端传 user_id
--    - 校验 session_id 存在于 session_albums（只认已验证映射）
--    - 重复选择同一场：更新 updated_at，不新增行，统计不重复累加
-- -----------------------------------------------------------------------------
create or replace function public.set_eason_night_pick(p_session_id text)
returns table (session_id text, created_at timestamptz, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  -- 匿名身份守卫（Stage 2-E-B1-R3-Fix）：FAN PICKS 仅限 Supabase Anonymous Auth 用户参与。
  -- claim 缺失时默认拒绝（防 auth.jwt() 异常放行）；正常匿名 token 签发即含 is_anonymous=true，
  -- 刷新后保持，选场/换场/取消不受影响。邮箱登录等永久身份即使持有 EXECUTE 权限也在此被拒。
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'anonymous session required' using errcode = '42501';
  end if;
  if p_session_id is null or length(p_session_id) = 0 then
    raise exception 'invalid session_id' using errcode = '22023';
  end if;
  if not exists (select 1 from public.session_albums sa where sa.session_id = p_session_id) then
    raise exception 'unknown session_id: %', p_session_id using errcode = '22023';
  end if;

  insert into public.eason_night_picks (user_id, session_id)
  values (v_user, p_session_id)
  on conflict (user_id) do update
    set session_id = excluded.session_id
  where public.eason_night_picks.session_id is distinct from excluded.session_id;
  -- 说明：同一 session_id 重复提交时 where 条件为 false，不触发 update，
  --       created_at/updated_at 均不变 → 幂等，统计天然不重复。

  return query
    select p.session_id, p.created_at, p.updated_at
    from public.eason_night_picks p
    where p.user_id = v_user;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. clear_eason_night_pick()：只删自己的选择，幂等
-- -----------------------------------------------------------------------------
create or replace function public.clear_eason_night_pick()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  -- 匿名身份守卫（Stage 2-E-B1-R3-Fix）：与 set_eason_night_pick 相同检查（claim 缺失默认拒绝）。
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'anonymous session required' using errcode = '42501';
  end if;
  delete from public.eason_night_picks where user_id = v_user;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. get_eason_album_pick_stats()：只读聚合，COUNT(DISTINCT user_id)
--    - 只返回 album_id + 人数，不返回 user_id / 明细
--    - 一场多专辑 → 一人计入多个 album（人数之和可大于总选择人数，符合业务规则）
--    - 不接纳前端指定的映射关系
-- -----------------------------------------------------------------------------
create or replace function public.get_eason_album_pick_stats()
returns table (album_id text, pick_count bigint)
language sql
security definer
set search_path = public, pg_temp
as $$
  select sa.album_id, count(distinct p.user_id) as pick_count
  from public.eason_night_picks p
  join public.session_albums sa on sa.session_id = p.session_id
  group by sa.album_id
  order by sa.album_id;
$$;

-- -----------------------------------------------------------------------------
-- 7. 权限收口：匿名/认证用户只能通过 RPC 调用，不直接读原始选择
-- -----------------------------------------------------------------------------
revoke all on function public.set_eason_night_pick(text) from public;
revoke all on function public.clear_eason_night_pick() from public;
revoke all on function public.get_eason_album_pick_stats() from public;
revoke all on function public.set_eason_updated_at() from public;

grant execute on function public.set_eason_night_pick(text) to authenticated;
grant execute on function public.clear_eason_night_pick() to authenticated;
-- 统计函数允许 anon 读取聚合结果（供未登录访客浏览人气；不含任何用户明细）
grant execute on function public.get_eason_album_pick_stats() to anon, authenticated;

-- 显式收回表级 anon 权限（RLS 之上再收一层）
revoke all on public.eason_night_picks from anon;
-- 最小权限修复（Stage 2-E-B1-R2）：表级只保留 SELECT。
-- getMyPick 读本人选择走 SELECT（RLS 限 auth.uid()=user_id）；
-- 所有写入一律经 SECURITY DEFINER RPC（以表 owner 身份执行，不依赖调用者的表写权限），
-- 因此撤销 authenticated 的表级 INSERT/UPDATE/DELETE，堵住绕过 RPC 直写任意 session_id 的路径。
revoke insert, update, delete on table public.eason_night_picks from authenticated;
grant select on table public.eason_night_picks to authenticated;

-- -----------------------------------------------------------------------------
-- 8. session_albums 初始映射数据（26 场 / 33 组，来自已验证 SESSIONS[].albumIds）
--    on conflict do nothing → 重复执行不报错、不产生重复映射
-- -----------------------------------------------------------------------------
insert into public.session_albums (session_id, album_id) values
    ('rs-20261212', '陈奕迅'),
    ('rs-20261213', '与我常在'),
    ('rs-20261216', 'Great_5000_Secs'),
    ('rs-20261216', 'Great_5000_Secs_Vol.2'),
    ('rs-20261216', 'Sound_&_Sight'),
    ('rs-20261217', 'The Easy Ride'),
    ('rs-20261219', 'H³M'),
    ('rs-20261220', 'Taste the Atmosphere'),
    ('rs-20261220', 'Stranger Under My Skin'),
    ('rs-20261223', '不想放手'),
    ('rs-20261224', '4 A Change & Hits'),
    ('rs-20261224', '幸福'),
    ('rs-20261224', '新生活'),
    ('rs-20261226', '黑白灰'),
    ('rs-20261227', 'Special Thanks To'),
    ('rs-20270106', 'What''s Going On'),
    ('rs-20270107', '认了吧'),
    ('rs-20270109', 'Life Continues'),
    ('rs-20270109', 'Time Flies'),
    ('rs-20270110', 'Solidays'),
    ('rs-20270110', '？'),
    ('rs-20270123', '天佑爱人'),
    ('rs-20270124', 'Listen To Eason Chan'),
    ('rs-20270127', 'Nothing_Really_Matters'),
    ('rs-20270128', '怎么样'),
    ('rs-20270130', 'The_Line-up'),
    ('rs-20270131', 'Live for Today'),
    ('rs-20270212', '打得火热'),
    ('rs-20270213', '反正是我'),
    ('rs-20270216', '上五楼的快活'),
    ('rs-20270217', '我的快樂時代'),
    ('rs-20270219', 'Shall We Dance？Shall We Talk!'),
    ('rs-20270220', 'U 87')
on conflict (session_id, album_id) do nothing;

-- =============================================================================
-- 迁移结束。执行后验收：
-- select count(*) from public.session_albums;              -- 期望 33
-- select count(distinct session_id) from public.session_albums; -- 期望 26
-- select proname from pg_proc where proname like 'eason%';  -- 4 个函数
-- =============================================================================
