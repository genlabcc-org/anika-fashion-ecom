-- Migration: Support matching & linking existing Email+Phone users during WhatsApp OTP login

-- 1. Rate-limit table for WhatsApp OTP link flow (exclusively service_role via RLS)
CREATE TABLE IF NOT EXISTS public.whatsapp_otp_rate_limits (
  phone text PRIMARY KEY,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 1
);

ALTER TABLE public.whatsapp_otp_rate_limits ENABLE ROW LEVEL SECURITY;

-- 2. Service-role-only RPC: resolves whether a phone number already exists in auth.users.phone
--    or belongs to an existing Email account via public.profiles.phone / auth metadata.
CREATE OR REPLACE FUNCTION public.resolve_whatsapp_login_target(phone_to_check text)
RETURNS TABLE (
  match_status text,
  user_id uuid,
  email text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_digits text;
  v_last10 text;
  v_phone_user_id uuid;
  v_phone_user_email text;
BEGIN
  v_digits := regexp_replace(coalesce(phone_to_check, ''), '\D', '', 'g');
  IF length(v_digits) < 10 THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF length(v_digits) = 10 THEN
    v_digits := '91' || v_digits;
  ELSIF length(v_digits) = 11 AND left(v_digits, 1) = '0' THEN
    v_digits := '91' || substr(v_digits, 2);
  END IF;

  v_last10 := right(v_digits, 10);

  -- Check if phone is already linked in auth.users.phone
  SELECT u.id, nullif(trim(coalesce(u.email, '')), '')
  INTO v_phone_user_id, v_phone_user_email
  FROM auth.users u
  WHERE regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = v_digits
     OR (
       v_digits = '91' || v_last10
       AND regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = v_last10
     )
  ORDER BY (nullif(trim(coalesce(u.email, '')), '') IS NOT NULL) DESC, u.created_at ASC
  LIMIT 1;

  IF v_phone_user_id IS NOT NULL THEN
    RETURN QUERY SELECT 'phone_exists'::text, v_phone_user_id, v_phone_user_email;
    RETURN;
  END IF;

  -- Otherwise check existing email accounts whose profile or metadata phone matches
  RETURN QUERY
  SELECT
    'email_profile_match'::text,
    u.id,
    u.email::text
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  WHERE nullif(trim(coalesce(u.email, '')), '') IS NOT NULL
    AND (
      regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = v_digits
      OR (
        v_digits = '91' || v_last10
        AND regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') = v_last10
      )
      OR regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g') = v_digits
      OR (
        v_digits = '91' || v_last10
        AND regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g') = v_last10
      )
    )
  ORDER BY
    (SELECT count(*) FROM public.orders o WHERE o.user_id = u.id) DESC,
    (p.phone IS NOT NULL) DESC,
    u.created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::text;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_whatsapp_login_target(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_whatsapp_login_target(text) TO service_role;
