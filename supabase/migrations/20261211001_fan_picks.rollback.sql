-- =============================================================================
-- Stage 2-E-B1 · FAN PICKS 数据层回滚（仅在人工确认后执行）
-- 警告：执行前请确认不再需要选择数据；本脚本会删除表与函数。
-- =============================================================================

-- 1. 触发器与函数
drop trigger if exists trg_eason_night_picks_updated on public.eason_night_picks;
drop function if exists public.set_eason_updated_at();
drop function if exists public.get_eason_album_pick_stats();
drop function if exists public.clear_eason_night_pick();
drop function if exists public.set_eason_night_pick(text);

-- 2. 表（含 RLS 策略随表删除）
drop table if exists public.eason_night_picks;
drop table if exists public.session_albums;

-- 3. 说明：Anonymous Auth 的开关在 Dashboard → Authentication → Providers → Anonymous Sign-Ins，
--    本回滚脚本不自动关闭（避免影响可能已有的其他匿名用法），需人工按需关闭。
