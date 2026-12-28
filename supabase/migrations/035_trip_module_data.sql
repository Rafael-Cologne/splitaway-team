-- 035: данные плиток поездки на сервере (Useaway)
--
-- Раньше календарь, дневник, чек-лист, «Мои места» и маршрут хранились только на телефоне.
-- После смены телефона или повторного входа в поездку они пропадали, а другие участники их не видели.
-- Теперь они в базе:
--   * trip_module_data  — записи плиток (jsonb). Одна строка = один элемент списка (событие, запись дневника,
--     раздел чек-листа, место) или одно значение (id = '_'). Удалённые остаются меткой deleted,
--     чтобы удаление дошло до всех устройств.
--   * trip_module_files — фото и голосовые заметки дневника (до 8 МБ файл, до 100 МБ на участника в поездке).
--
-- Что общее, а что личное, решает сервер (_sa_module_scope), а не телефон:
--   общее для всех участников: calendar/events (события поездки);
--   личное (видит только сам участник, на любом своём устройстве): diary/entries, checklist/sections,
--   guide/saved, route/orderIds, route/mode, route/useMyLoc.
-- Личные данные привязаны к id участника (members.id), поэтому переименование их не теряет.
--
-- Прямого доступа к таблицам нет (RLS без политик) — только через функции ниже,
-- которые проверяют приглашение и ключ участника, как остальные функции поездки.
--
-- Безопасно запускать повторно. Откат — в конце файла (закомментирован).

begin;

create table if not exists public.trip_module_data (
  trip_id    text not null references public.trips(id) on delete cascade,
  module     text not null,
  key        text not null,
  owner      text not null default '',          -- '' — общее для поездки, иначе members.id
  id         text not null check (length(id) between 1 and 64),
  pos        integer not null default 0,         -- порядок в списке
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (trip_id, module, key, owner, id)
);
create table if not exists public.trip_module_files (
  trip_id    text not null references public.trips(id) on delete cascade,
  owner      text not null,                      -- members.id
  module     text not null,
  id         text not null check (length(id) between 1 and 80),
  mime       text not null default 'application/octet-stream',
  size       integer not null,
  data       bytea not null,
  created_at timestamptz not null default now(),
  primary key (trip_id, owner, id)
);
alter table public.trip_module_data enable row level security;
alter table public.trip_module_files enable row level security;
revoke all on public.trip_module_data, public.trip_module_files from anon, authenticated;

-- какие данные можно хранить и чьи они: 'shared' | 'personal' | null (нельзя)
create or replace function public._sa_module_scope(p_module text, p_key text)
returns text language sql immutable set search_path to 'public' as $function$
  select case p_module || '/' || p_key
    when 'calendar/events'   then 'shared'
    when 'diary/entries'     then 'personal'
    when 'checklist/sections' then 'personal'
    when 'guide/saved'       then 'personal'
    when 'route/orderIds'    then 'personal'
    when 'route/mode'        then 'personal'
    when 'route/useMyLoc'    then 'personal'
  end
$function$;

-- участник поездки по ключу → поездка, имя и id участника; организатор без ключа → только общие данные
create or replace function public._sa_module_actor(p_invite_token text, p_admin_token text, p_member_key text,
  out trip_id text, out actor text, out member_id text)
language plpgsql security definer set search_path to 'public' as $function$
declare v_auth jsonb;
begin
  trip_id := _sa_validate_invite(p_invite_token);
  v_auth := _sa_auth(trip_id, p_admin_token, p_member_key);
  if not (coalesce((v_auth->>'keyed')::boolean, false) or coalesce((v_auth->>'admin')::boolean, false)) then
    raise exception 'member_key_invalid' using errcode = 'P0001';
  end if;
  actor := coalesce(v_auth->>'actor', '#admin');
  if coalesce((v_auth->>'keyed')::boolean, false) then
    select m.id::text into member_id from members m
     where m.trip_id = _sa_module_actor.trip_id
       and m.key_hash = encode(extensions.digest(p_member_key, 'sha256'), 'hex');
  end if;
end
$function$;
revoke execute on function public._sa_module_actor(text,text,text) from public, anon, authenticated;

-- Все общие данные поездки и личные данные этого участника по списку плиток
create or replace function public.list_trip_module_data(p_invite_token text, p_admin_token text, p_member_key text, p_modules text[])
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_module_actor(p_invite_token, p_admin_token, p_member_key);
  return jsonb_build_object('ok', true,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('module', d.module, 'key', d.key, 'id', d.id, 'pos', d.pos,
                                'data', d.data, 'deleted', d.deleted, 'updated_at', d.updated_at) order by d.module, d.key, d.pos, d.id)
                        from trip_module_data d
                       where d.trip_id = v.trip_id
                         and (p_modules is null or d.module = any(p_modules))
                         and (d.owner = '' or d.owner = v.member_id)), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('module', f.module, 'id', f.id, 'size', f.size))
                         from trip_module_files f
                        where f.trip_id = v.trip_id and f.owner = v.member_id
                          and (p_modules is null or f.module = any(p_modules))), '[]'::jsonb));
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

-- Сохранить пачку строк: [{module, key, id, pos, data, deleted}], до 200 за вызов
create or replace function public.save_trip_module_data(p_invite_token text, p_admin_token text, p_member_key text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record; r jsonb; v_scope text; v_owner text; v_id text; v_saved int := 0; v_deleted boolean;
begin
  select * into v from _sa_module_actor(p_invite_token, p_admin_token, p_member_key);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then return jsonb_build_object('error', 'invalid_rows'); end if;
  if jsonb_array_length(p_rows) > 200 then return jsonb_build_object('error', 'too_many_rows'); end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_scope := _sa_module_scope(r->>'module', r->>'key');
    if v_scope is null then return jsonb_build_object('error', 'module_not_allowed', 'module', r->>'module', 'key', r->>'key'); end if;
    if v_scope = 'personal' then
      if v.member_id is null then return jsonb_build_object('error', 'member_key_required'); end if;
      v_owner := v.member_id;
    else
      v_owner := '';
    end if;
    v_id := r->>'id';
    if v_id is null or length(v_id) not between 1 and 64 then return jsonb_build_object('error', 'invalid_id'); end if;
    v_deleted := coalesce((r->>'deleted')::boolean, false);
    if not v_deleted and (r->'data' is null or length((r->'data')::text) > 200000) then
      return jsonb_build_object('error', 'invalid_data', 'id', v_id);
    end if;
    if not v_deleted
       and not exists (select 1 from trip_module_data where trip_id = v.trip_id and module = r->>'module' and key = r->>'key' and owner = v_owner and id = v_id)
       and (select count(*) from trip_module_data where trip_id = v.trip_id and module = r->>'module' and key = r->>'key' and owner = v_owner) >= 2000 then
      return jsonb_build_object('error', 'too_many', 'saved', v_saved);
    end if;
    insert into trip_module_data (trip_id, module, key, owner, id, pos, data, deleted, updated_by, updated_at)
         values (v.trip_id, r->>'module', r->>'key', v_owner, v_id, coalesce((r->>'pos')::int, 0),
                 case when v_deleted then '{}'::jsonb else r->'data' end, v_deleted, v.actor, now())
    on conflict (trip_id, module, key, owner, id) do update
       set pos = excluded.pos, data = excluded.data, deleted = excluded.deleted, updated_by = excluded.updated_by, updated_at = now();
    v_saved := v_saved + 1;
  end loop;
  return jsonb_build_object('ok', true, 'saved', v_saved);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

-- Файлы дневника (личные): загрузить, получить, удалить
create or replace function public.put_trip_module_file(p_invite_token text, p_admin_token text, p_member_key text,
  p_module text, p_id text, p_mime text, p_data_b64 text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record; v_bytes bytea;
begin
  select * into v from _sa_module_actor(p_invite_token, p_admin_token, p_member_key);
  if v.member_id is null then return jsonb_build_object('error', 'member_key_required'); end if;
  if p_module is distinct from 'diary' then return jsonb_build_object('error', 'module_not_allowed'); end if;
  if p_id is null or length(p_id) not between 1 and 80 then return jsonb_build_object('error', 'invalid_id'); end if;
  v_bytes := decode(p_data_b64, 'base64');
  if length(v_bytes) > 8 * 1024 * 1024 then return jsonb_build_object('error', 'too_large'); end if;
  if coalesce((select sum(size) from trip_module_files where trip_id = v.trip_id and owner = v.member_id), 0) + length(v_bytes) > 100 * 1024 * 1024 then
    return jsonb_build_object('error', 'quota');
  end if;
  insert into trip_module_files (trip_id, owner, module, id, mime, size, data)
       values (v.trip_id, v.member_id, p_module, p_id,
               -- только картинки, видео и звук; остальное — нейтральный тип
               case when lower(coalesce(p_mime, '')) ~ '^(image/(jpeg|png|webp|gif|heic|heif)|video/(mp4|webm|quicktime)|audio/(webm|ogg|mp4|mpeg|aac|wav))$'
                    then lower(p_mime) else 'application/octet-stream' end,
               length(v_bytes), v_bytes)
  on conflict (trip_id, owner, id) do nothing;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.get_trip_module_file(p_invite_token text, p_admin_token text, p_member_key text, p_module text, p_id text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record; f record;
begin
  select * into v from _sa_module_actor(p_invite_token, p_admin_token, p_member_key);
  if v.member_id is null then return jsonb_build_object('error', 'member_key_required'); end if;
  select * into f from trip_module_files where trip_id = v.trip_id and owner = v.member_id and module = p_module and id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'mime', f.mime, 'data', encode(f.data, 'base64'));
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

create or replace function public.delete_trip_module_file(p_invite_token text, p_admin_token text, p_member_key text, p_module text, p_id text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v record;
begin
  select * into v from _sa_module_actor(p_invite_token, p_admin_token, p_member_key);
  if v.member_id is null then return jsonb_build_object('error', 'member_key_required'); end if;
  delete from trip_module_files where trip_id = v.trip_id and owner = v.member_id and module = p_module and id = p_id;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$function$;

do $do$
declare f text;
begin
  foreach f in array array[
    'list_trip_module_data(text,text,text,text[])', 'save_trip_module_data(text,text,text,jsonb)',
    'put_trip_module_file(text,text,text,text,text,text,text)', 'get_trip_module_file(text,text,text,text,text)',
    'delete_trip_module_file(text,text,text,text,text)'] loop
    execute 'revoke all on function public.' || f || ' from public';
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end
$do$;

notify pgrst, 'reload schema';
commit;

-- Проверка
select 'OK — данные плиток поездки хранятся в базе' as result
 where to_regclass('public.trip_module_data') is not null
   and to_regprocedure('public.list_trip_module_data(text,text,text,text[])') is not null;

-- Откат:
-- drop function if exists public.list_trip_module_data(text,text,text,text[]), public.save_trip_module_data(text,text,text,jsonb),
--   public.put_trip_module_file(text,text,text,text,text,text,text), public.get_trip_module_file(text,text,text,text,text),
--   public.delete_trip_module_file(text,text,text,text,text), public._sa_module_actor(text,text,text), public._sa_module_scope(text,text);
-- drop table if exists public.trip_module_files, public.trip_module_data;
