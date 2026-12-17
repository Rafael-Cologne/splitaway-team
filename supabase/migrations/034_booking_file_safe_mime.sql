-- 034: документы броней — только безопасные типы файлов.
-- Тип файла (p_mime) присылает приложение участника. Раньше сохранялся любой текст, и файл с типом
-- text/html или image/svg+xml открывался в приложении как страница на его адресе (мог прочитать ключи на устройстве).
-- Теперь всё, кроме PDF и картинок, сохраняется как application/octet-stream (только скачивание).
-- Приложение (bookings.js) дополнительно проверяет тип при открытии — для уже загруженных файлов.

create or replace function public.put_booking_file(p_invite_token text, p_admin_token text, p_member_key text,
  p_id text, p_booking_id text, p_name text, p_mime text, p_data_b64 text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v record; v_bytes bytea; v_mime text;
begin
  select * into v from _sa_booking_actor(p_invite_token, p_admin_token, p_member_key);
  if p_id is null or length(p_id) not between 1 and 64 or p_booking_id is null then return jsonb_build_object('error', 'invalid_id'); end if;
  v_bytes := decode(p_data_b64, 'base64');
  if length(v_bytes) > 8 * 1024 * 1024 then return jsonb_build_object('error', 'too_large'); end if;
  if coalesce((select sum(size) from trip_booking_files where trip_id = v.trip_id), 0) + length(v_bytes) > 200 * 1024 * 1024 then
    return jsonb_build_object('error', 'trip_quota');
  end if;
  v_mime := lower(split_part(coalesce(p_mime, ''), ';', 1));
  if v_mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif') then
    v_mime := 'application/octet-stream';
  end if;
  insert into trip_booking_files (trip_id, id, booking_id, name, mime, size, data, created_by)
       values (v.trip_id, p_id, p_booking_id, left(coalesce(p_name, ''), 200), v_mime, length(v_bytes), v_bytes, v.actor)
  on conflict (trip_id, id) do nothing;
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('error', sqlerrm, 'code', sqlstate);
end
$$;

-- уже загруженные файлы с опасным типом — только скачивание
update public.trip_booking_files set mime = 'application/octet-stream'
 where lower(split_part(coalesce(mime, ''), ';', 1)) not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif');
