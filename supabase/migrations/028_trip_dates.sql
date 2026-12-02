-- 028: общие даты поездки (Useaway)
--
-- Раньше даты поездки жили только в «Календаре» на одном телефоне. Теперь они хранятся в trips:
--   * start_date / end_date — необязательные, конец не раньше начала, не длиннее 366 дней;
--   * set_trip_dates(...) — меняет только организатор (admin-токен или ключ участника-админа);
--   * get_trip_dates(...) — читает любой участник по своему ключу (на случай, если load_member_trip_data
--     отдаёт поля поездки списком, а не целой строкой).
-- Изменение дат пишет в trips → срабатывает сигнал поездки, остальные участники подтягивают даты.
--
-- Безопасно запускать повторно. Откат — в конце файла (закомментирован).

begin;

alter table public.trips add column if not exists start_date date;
alter table public.trips add column if not exists end_date date;

do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'trips_dates_valid') then
    alter table public.trips add constraint trips_dates_valid check (
      (start_date is null and end_date is null)
      or (start_date is not null and end_date is not null and end_date >= start_date and end_date - start_date <= 366));
  end if;
end
$do$;

create or replace function public.set_trip_dates(
  p_invite_token text, p_admin_token text, p_member_key text, p_start date, p_end date)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_trip_id text; v_auth jsonb;
begin
  if (p_start is null) <> (p_end is null) then return jsonb_build_object('error','both_dates'); end if;
  if p_start is not null and (p_end < p_start or p_end - p_start > 366) then return jsonb_build_object('error','invalid_dates'); end if;
  v_trip_id := _sa_validate_invite(p_invite_token);
  v_auth := _sa_auth(v_trip_id, p_admin_token, p_member_key);
  if not coalesce((v_auth->>'admin')::boolean, false) then return jsonb_build_object('error','admin_only'); end if;
  update trips set start_date = p_start, end_date = p_end, updated_at = now() where id = v_trip_id;
  return jsonb_build_object('ok', true, 'start_date', p_start, 'end_date', p_end);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;
revoke all on function public.set_trip_dates(text,text,text,date,date) from public;
grant execute on function public.set_trip_dates(text,text,text,date,date) to anon, authenticated;

create or replace function public.get_trip_dates(p_trip_id text, p_member_name text, p_member_key text)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if p_member_key is null or not exists (select 1 from members where trip_id = p_trip_id and name = p_member_name
      and key_hash = encode(extensions.digest(p_member_key, 'sha256'), 'hex')) then
    return jsonb_build_object('error','member_key_invalid');
  end if;
  return (select jsonb_build_object('ok', true, 'start_date', start_date, 'end_date', end_date) from trips where id = p_trip_id);
end
$function$;
revoke all on function public.get_trip_dates(text,text,text) from public;
grant execute on function public.get_trip_dates(text,text,text) to anon, authenticated;

commit;

-- Проверка: отдаёт ли load_member_trip_data поездку целой строкой (тогда даты придут сами)
do $do$
begin
  if to_regprocedure('public.load_member_trip_data(text,text,text)') is null then
    raise notice '028: load_member_trip_data не найдена — приложение возьмёт даты через get_trip_dates';
  elsif position('to_jsonb(t)' in pg_get_functiondef('public.load_member_trip_data(text,text,text)'::regprocedure)) > 0 then
    raise notice '028: OK — load_member_trip_data отдаёт start_date/end_date вместе с поездкой';
  else
    raise notice '028: load_member_trip_data отдаёт поля списком — приложение возьмёт даты через get_trip_dates';
  end if;
end
$do$;

-- Откат:
-- drop function if exists public.set_trip_dates(text,text,text,date,date);
-- drop function if exists public.get_trip_dates(text,text,text);
-- alter table public.trips drop constraint if exists trips_dates_valid;
-- alter table public.trips drop column if exists start_date, drop column if exists end_date;
