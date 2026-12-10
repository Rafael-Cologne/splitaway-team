-- 030: организатор снова видит, кто из участников уже вошёл под своим именем (Useaway)
--
-- В 022 load_member_trip_data перестала отдавать claimed_device (id устройства — секрет).
-- Из-за этого в «Настройках» пропали отметка «вошёл» и кнопка «освободить имя».
-- Теперь вместо id устройства отдаётся только флаг claimed (true/false) — id по-прежнему не уходит.
-- Безопасно запускать повторно.

CREATE OR REPLACE FUNCTION public.load_member_trip_data(p_trip_id text, p_member_name text, p_member_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_valid boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.trip_id = p_trip_id AND m.name = p_member_name
      AND m.key_hash = encode(extensions.digest(p_member_key, 'sha256'), 'hex')
  ) INTO v_valid;
  IF NOT v_valid OR p_member_key IS NULL OR p_member_key = '' THEN
    RETURN jsonb_build_object('error', 'member_key_invalid');
  END IF;
  RETURN jsonb_build_object(
    'trip', (SELECT to_jsonb(t) - 'admin_token_hash' - 'require_member_key' FROM public.trips t WHERE t.id = p_trip_id),
    'members', COALESCE((SELECT jsonb_agg(((to_jsonb(m) - 'key_hash' - 'claimed_device') || jsonb_build_object('claimed', m.claimed_device IS NOT NULL)) ORDER BY m.created_at)
                           FROM public.members m WHERE m.trip_id = p_trip_id), '[]'::jsonb),
    'groups', COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.created_at) FROM public.groups g WHERE g.trip_id = p_trip_id), '[]'::jsonb),
    'expenses', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at) FROM public.expenses e WHERE e.trip_id = p_trip_id), '[]'::jsonb),
    'treasury', (SELECT to_jsonb(r) FROM public.treasury r WHERE r.trip_id = p_trip_id)
  );
END $function$;
