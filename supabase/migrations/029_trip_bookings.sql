-- 029: общие брони поездки и их документы (Useaway)
--
-- Раньше брони («Бронирования») хранились только на телефоне, где их добавили.
-- Теперь они общие для поездки: любой участник видит их на любом устройстве.
--   * trip_bookings      — данные брони (jsonb), «удалённые» остаются меткой deleted, чтобы удаление дошло до всех;
--   * trip_booking_files — файлы документов (PDF, фото подтверждений, посадочные), до 8 МБ каждый.
-- Прямого доступа к таблицам нет (RLS без политик) — только через функции ниже,
-- которые проверяют приглашение и ключ участника (или admin-токен), как остальные функции поездки.
--
-- Безопасно запускать повторно. Откат — в конце файла (закомментирован).

begin;

create table if not exists public.trip_bookings (
  trip_id    text not null references public.trips(id) on delete cascade,
  id         text not null check (length(id) between 1 and 64),
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (trip_id, id)
);
create table if not exists public.trip_booking_files (
  trip_id    text not null references public.trips(id) on delete cascade,
  id         text not null check (length(id) between 1 and 64),
  booking_id text not null,
  name       text not null default '',
  mime       text not null default 'application/octet-stream',
  size       integer not null,
  data       bytea not null,
  created_by text,
  created_at timestamptz not null default now(),
  primary key (trip_id, id)
);
alter table public.trip_bookings enable row level security;
alter table public.trip_booking_files enable row level security;
revoke all on public.trip_bookings, public.trip_booking_files from anon, authenticated;

-- участник поездки (по ключу) или организатор → имя; иначе ошибка
create or replace function public._sa_booking_actor(p_invite_token text, p_admin_token text, p_member_key text, out trip_id text, out actor text)
language plpgsql security definer set search_path to 'public' as $function$
declare v_auth jsonb;
begin
  trip_id := _sa_validate_invite(p_invite_token);
  v_auth := _sa_auth(trip_id, p_admin_token, p_member_key);
  if not (coalesce((v_auth->>'keyed')::boolean, false) or coalesce((v_auth->>'admin')::boolean, false)) then
    raise exception 'member_key_invalid' using errcode = 'P0001';
  end if;
  actor := coalesce(v_auth->>'actor', '#admin');
end
$function$;
revoke execute on function public._sa_booking_actor(text,text,text) from public, anon, authenticated;

create or replace function public.list_trip_bookings(p_invite_token text, p_admin_token text, p_member_key text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  return jsonb_build_object('ok', true,
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'data', b.data, 'deleted', b.deleted, 'updated_at', b.updated_at) order by b.updated_at)
                            from trip_bookings b where b.trip_id = v.trip_id), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'booking_id', f.booking_id, 'size', f.size))
                         from trip_booking_files f where f.trip_id = v.trip_id), '[]'::jsonb));
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.save_trip_booking(p_invite_token text, p_admin_token text, p_member_key text, p_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  if p_id is null or length(p_id) not between 1 and 64 then return jsonb_build_object('error', 'invalid_id'); end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 600000 then return jsonb_build_object('error', 'invalid_data'); end if;
  if (select count(*) from trip_bookings where trip_id = v.trip_id and not deleted) >= 300
     and not exists (select 1 from trip_bookings where trip_id = v.trip_id and id = p_id) then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into trip_bookings (trip_id, id, data, deleted, updated_by, updated_at)
       values (v.trip_id, p_id, p_data, false, v.actor, now())
  on conflict (trip_id, id) do update set data = excluded.data, deleted = false, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.delete_trip_booking(p_invite_token text, p_admin_token text, p_member_key text, p_id text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  update trip_bookings set deleted = true, data = jsonb_build_object('id', p_id), updated_by = v.actor, updated_at = now()
   where trip_id = v.trip_id and id = p_id;
  delete from trip_booking_files where trip_id = v.trip_id and booking_id = p_id;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.put_booking_file(p_invite_token text, p_admin_token text, p_member_key text,
  p_id text, p_booking_id text, p_name text, p_mime text, p_data_b64 text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record; v_bytes bytea;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  if p_id is null or length(p_id) not between 1 and 64 or p_booking_id is null then return jsonb_build_object('error', 'invalid_id'); end if;
  v_bytes := decode(p_data_b64, 'base64');
  if length(v_bytes) > 8 * 1024 * 1024 then return jsonb_build_object('error', 'too_large'); end if;
  if coalesce((select sum(size) from trip_booking_files where trip_id = v.trip_id), 0) + length(v_bytes) > 200 * 1024 * 1024 then
    return jsonb_build_object('error', 'trip_quota');
  end if;
  insert into trip_booking_files (trip_id, id, booking_id, name, mime, size, data, created_by)
       values (v.trip_id, p_id, p_booking_id, left(coalesce(p_name, ''), 200), left(coalesce(p_mime, 'application/octet-stream'), 100), length(v_bytes), v_bytes, v.actor)
  on conflict (trip_id, id) do nothing;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.get_booking_file(p_invite_token text, p_admin_token text, p_member_key text, p_id text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record; f record;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  select * into f from trip_booking_files where trip_id = v.trip_id and id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'name', f.name, 'mime', f.mime, 'data', encode(f.data, 'base64'));
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.delete_booking_file(p_invite_token text, p_admin_token text, p_member_key text, p_id text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  delete from trip_booking_files where trip_id = v.trip_id and id = p_id;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

do $do$
declare f text;
begin
  foreach f in array array[
    'list_trip_bookings(text,text,text)', 'save_trip_booking(text,text,text,text,jsonb)', 'delete_trip_booking(text,text,text,text)',
    'put_booking_file(text,text,text,text,text,text,text,text)', 'get_booking_file(text,text,text,text)', 'delete_booking_file(text,text,text,text)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end
$do$;

notify pgrst, 'reload schema';
commit;

-- Проверка
select 'OK — брони поездки хранятся в базе' as result
 where to_regclass('public.trip_bookings') is not null and to_regprocedure('public.list_trip_bookings(text,text,text)') is not null;

-- Откат:
-- drop function if exists public.list_trip_bookings(text,text,text), public.save_trip_booking(text,text,text,text,jsonb),
--   public.delete_trip_booking(text,text,text,text), public.put_booking_file(text,text,text,text,text,text,text,text),
--   public.get_booking_file(text,text,text,text), public.delete_booking_file(text,text,text,text), public._sa_booking_actor(text,text,text);
-- drop table if exists public.trip_booking_files, public.trip_bookings;
