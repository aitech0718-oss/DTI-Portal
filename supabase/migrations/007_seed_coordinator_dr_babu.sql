-- ============================================================================
-- Migration 007: Seed Dr.M.Babu (IT006, Professor, babu.m@rajalakshmi.edu.in) as Coordinator
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
  v_uid UUID;
  v_email TEXT := 'babu.m@rajalakshmi.edu.in';
BEGIN
  SELECT id INTO v_uid FROM auth.users WHERE LOWER(email) = v_email LIMIT 1;

  IF v_uid IS NULL THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_uid,
      'authenticated',
      'authenticated',
      v_email,
      crypt('Rec@2026', gen_salt('bf')),
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"role":"coordinator","full_name":"Dr.M.Babu"}'::jsonb,
      NOW(),
      NOW(),
      '',
      '',
      '',
      ''
    );

    INSERT INTO auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      v_uid,
      jsonb_build_object('sub', v_uid::text, 'email', v_email),
      'email',
      v_uid::text,
      NOW(),
      NOW(),
      NOW()
    );
  END IF;

  INSERT INTO public.profiles (
    auth_user_id, role, full_name, email, department, account_status, must_change_password
  ) VALUES (
    v_uid, 'coordinator', 'Dr.M.Babu', v_email, 'Information Technology', 'active', TRUE
  )
  ON CONFLICT (auth_user_id) DO UPDATE SET
    role = 'coordinator',
    full_name = 'Dr.M.Babu',
    email = v_email,
    account_status = 'active';

  INSERT INTO public.reviewers (
    auth_user_id, faculty_id, faculty_name, email, designation, department, account_status, must_change_password
  ) VALUES (
    v_uid, 'IT006', 'Dr.M.Babu', v_email, 'Professor', 'Information Technology', 'active', TRUE
  )
  ON CONFLICT (faculty_id) DO UPDATE SET
    auth_user_id = COALESCE(public.reviewers.auth_user_id, EXCLUDED.auth_user_id),
    faculty_name = 'Dr.M.Babu',
    email = v_email,
    designation = 'Professor',
    account_status = 'active';
END $$;
