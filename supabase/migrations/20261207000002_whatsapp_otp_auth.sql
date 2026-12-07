-- Migration: Support WhatsApp / Phone Auth OTP users in public.profiles & lookup RPC
-- Safe to re-run (CREATE OR REPLACE).

-- 1. Update handle_new_user() to populate profiles.phone from auth.users.phone
--    (Supabase Phone Auth stores phone in auth.users.phone rather than raw_user_meta_data->>'phone')
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
DECLARE
  v_name text;
  v_raw_phone text;
  v_phone text;
  v_digits text;
  v_email text;
BEGIN
  v_name := trim(coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data->>'name', '')), ''),
    coalesce(new.raw_user_meta_data->>'full_name', '')
  ));

  v_raw_phone := coalesce(
    nullif(trim(coalesce(new.phone, '')), ''),
    trim(coalesce(new.raw_user_meta_data->>'phone', ''))
  );

  IF public.is_blank(v_name) THEN
    v_name := NULL;
  END IF;

  IF public.is_blank(v_raw_phone) THEN
    v_phone := NULL;
  ELSE
    v_digits := regexp_replace(v_raw_phone, '\D', '', 'g');
    IF length(v_digits) = 10 THEN
      v_phone := '+91' || v_digits;
    ELSIF length(v_digits) = 12 AND left(v_digits, 2) = '91' THEN
      v_phone := '+' || v_digits;
    ELSIF left(v_raw_phone, 1) = '+' AND length(v_digits) >= 10 THEN
      v_phone := '+' || v_digits;
    ELSE
      v_phone := v_raw_phone;
    END IF;
  END IF;

  v_email := nullif(trim(coalesce(new.email, '')), '');

  INSERT INTO public.profiles (id, name, phone, email, created_at)
  VALUES (
    new.id,
    v_name,
    v_phone,
    v_email,
    coalesce(new.created_at, timezone('utc'::text, now()))
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = COALESCE(nullif(trim(EXCLUDED.email), ''), public.profiles.email),
    phone = CASE
      WHEN public.is_blank(public.profiles.phone) AND EXCLUDED.phone IS NOT NULL
        THEN EXCLUDED.phone
      ELSE public.profiles.phone
    END,
    name = CASE
      WHEN public.is_blank(public.profiles.name) AND EXCLUDED.name IS NOT NULL
        THEN EXCLUDED.name
      ELSE public.profiles.name
    END,
    created_at = COALESCE(public.profiles.created_at, EXCLUDED.created_at);

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Helper RPC: check if a phone number already exists in auth.users
--    Normalizes Indian 10-digit & +91 numbers to match Supabase's stored auth.users.phone format
CREATE OR REPLACE FUNCTION public.check_phone_exists(phone_to_check text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_digits text;
  v_last10 text;
BEGIN
  v_digits := regexp_replace(coalesce(phone_to_check, ''), '\D', '', 'g');
  IF length(v_digits) < 10 THEN
    RETURN false;
  END IF;

  IF length(v_digits) = 10 THEN
    v_digits := '91' || v_digits;
  ELSIF length(v_digits) = 11 AND left(v_digits, 1) = '0' THEN
    v_digits := '91' || substr(v_digits, 2);
  END IF;

  v_last10 := right(v_digits, 10);

  RETURN EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = v_digits
       OR (
         v_digits = '91' || v_last10
         AND regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = v_last10
       )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_phone_exists(text) TO anon, authenticated;
