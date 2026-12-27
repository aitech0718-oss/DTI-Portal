-- 014: Maintenance Control Centre (Asia/Kolkata), Allowed Users, Backend Enforcement & Auto-Restore

CREATE TABLE IF NOT EXISTS public.maintenance_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_enabled boolean NOT NULL DEFAULT false,
  activation_mode text NOT NULL DEFAULT 'immediate' CHECK (activation_mode IN ('immediate', 'scheduled', 'emergency')),
  title text NOT NULL DEFAULT 'Scheduled System Maintenance',
  message text NOT NULL DEFAULT 'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.',
  start_at timestamptz NULL,
  restoration_at timestamptz NULL,
  auto_restore boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.maintenance_settings (id, is_enabled, activation_mode, title, message, auto_restore)
VALUES (
  1,
  false,
  'immediate',
  'Scheduled System Maintenance',
  'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.',
  true
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.maintenance_allowed_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(auth_user_id) ON DELETE CASCADE,
  expires_at timestamptz NULL,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maint_allowed_uid ON public.maintenance_allowed_users(auth_user_id);

ALTER TABLE public.maintenance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_allowed_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "maint_settings_select" ON public.maintenance_settings;
CREATE POLICY "maint_settings_select"
  ON public.maintenance_settings FOR SELECT
  TO authenticated, anon
  USING (true);

DROP POLICY IF EXISTS "maint_settings_admin_all" ON public.maintenance_settings;
CREATE POLICY "maint_settings_admin_all"
  ON public.maintenance_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "maint_allowed_select" ON public.maintenance_allowed_users;
CREATE POLICY "maint_allowed_select"
  ON public.maintenance_allowed_users FOR SELECT
  TO authenticated
  USING (auth.uid() = auth_user_id OR public.is_admin());

DROP POLICY IF EXISTS "maint_allowed_admin_all" ON public.maintenance_allowed_users;
CREATE POLICY "maint_allowed_admin_all"
  ON public.maintenance_allowed_users FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Helper: returns TRUE if maintenance is currently active at this exact instant (respecting scheduled start & auto_restore)
CREATE OR REPLACE FUNCTION public.is_maintenance_currently_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT
      m.is_enabled
      AND (m.activation_mode <> 'scheduled' OR m.start_at IS NULL OR now() >= m.start_at)
      AND (NOT m.auto_restore OR m.restoration_at IS NULL OR now() < m.restoration_at)
    FROM public.maintenance_settings m
    WHERE m.id = 1
  ), false);
$$;

-- Helper: returns TRUE if user is permitted to use the portal right now
CREATE OR REPLACE FUNCTION public.is_user_allowed_during_maintenance(p_uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    NOT public.is_maintenance_currently_active()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.maintenance_allowed_users a
      WHERE a.auth_user_id = p_uid
        AND (a.expires_at IS NULL OR a.expires_at > now())
    );
$$;

-- Auto-restore helper (also callable by pg_cron or any client sync)
CREATE OR REPLACE FUNCTION public.sync_maintenance_auto_restore()
RETURNS public.maintenance_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.maintenance_settings%ROWTYPE;
BEGIN
  UPDATE public.maintenance_settings
     SET is_enabled = false,
         updated_at = now()
   WHERE id = 1
     AND is_enabled = true
     AND auto_restore = true
     AND restoration_at IS NOT NULL
     AND now() >= restoration_at;

  DELETE FROM public.maintenance_allowed_users
   WHERE expires_at IS NOT NULL AND expires_at <= now();

  SELECT * INTO v_row FROM public.maintenance_settings WHERE id = 1;
  RETURN v_row;
END;
$$;

-- Admin RPC: set / schedule / emergency / disable maintenance mode
CREATE OR REPLACE FUNCTION public.set_maintenance_mode(
  p_is_enabled boolean,
  p_activation_mode text DEFAULT 'immediate',
  p_title text DEFAULT 'Scheduled System Maintenance',
  p_message text DEFAULT 'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.',
  p_start_at timestamptz DEFAULT NULL,
  p_restoration_at timestamptz DEFAULT NULL,
  p_auto_restore boolean DEFAULT true
)
RETURNS public.maintenance_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := COALESCE(NULLIF(trim(p_activation_mode), ''), 'immediate');
  v_title text := trim(COALESCE(p_title, ''));
  v_msg text := trim(COALESCE(p_message, ''));
  v_start timestamptz := p_start_at;
  v_restore timestamptz := p_restoration_at;
  v_row public.maintenance_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only Administrators can modify Maintenance Mode settings.';
  END IF;

  IF p_is_enabled THEN
    IF v_mode NOT IN ('immediate', 'scheduled', 'emergency') THEN
      RAISE EXCEPTION 'Invalid activation mode "%". Must be immediate, scheduled, or emergency.', v_mode;
    END IF;

    IF length(v_title) < 3 THEN
      RAISE EXCEPTION 'Maintenance Title must be at least 3 characters.';
    END IF;

    IF length(v_msg) < 5 THEN
      RAISE EXCEPTION 'Maintenance Message / Reason must be at least 5 characters.';
    END IF;

    IF v_mode IN ('immediate', 'emergency') THEN
      v_start := COALESCE(v_start, now());
    ELSIF v_mode = 'scheduled' AND v_start IS NULL THEN
      RAISE EXCEPTION 'Start Date & Time (IST) is required for Scheduled Maintenance.';
    END IF;

    IF p_auto_restore AND v_restore IS NULL THEN
      IF v_mode = 'emergency' THEN
        v_restore := now() + interval '30 minutes';
      ELSE
        RAISE EXCEPTION 'Expected Restoration Date & Time (IST) is required when Auto-Restore is enabled.';
      END IF;
    END IF;

    IF v_restore IS NOT NULL AND v_start IS NOT NULL AND v_restore <= v_start THEN
      RAISE EXCEPTION 'Expected Restoration Date & Time must be after Start Date & Time (Asia/Kolkata).';
    END IF;
  END IF;

  UPDATE public.maintenance_settings
     SET is_enabled = p_is_enabled,
         activation_mode = v_mode,
         title = CASE WHEN length(v_title) > 0 THEN v_title ELSE title END,
         message = CASE WHEN length(v_msg) > 0 THEN v_msg ELSE message END,
         start_at = CASE WHEN p_is_enabled THEN v_start ELSE start_at END,
         restoration_at = CASE WHEN p_is_enabled THEN v_restore ELSE restoration_at END,
         auto_restore = COALESCE(p_auto_restore, true),
         updated_by = v_uid,
         updated_at = now()
   WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  )
  SELECT
    v_uid,
    'admin',
    COALESCE(p.full_name, 'DTI Administrator'),
    COALESCE(p.email, 'admin'),
    CASE WHEN p_is_enabled THEN 'maintenance.enable' ELSE 'maintenance.disable' END,
    'System Settings',
    CASE
      WHEN p_is_enabled THEN format('Enabled %s maintenance: %s', v_mode, v_title)
      ELSE 'Disabled maintenance mode and restored normal portal access.'
    END,
    'maintenance_settings',
    '1',
    'success',
    jsonb_build_object('mode', v_mode, 'start_at', v_start, 'restoration_at', v_restore, 'auto_restore', p_auto_restore)
  FROM public.profiles p
  WHERE p.auth_user_id = v_uid;

  RETURN v_row;
END;
$$;

-- Backend enforcement: RESTRICTIVE RLS policies block mutations during active maintenance for non-permitted users
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'teams', 'team_members', 'team_invitations', 'projects',
    'submissions', 'evaluation_marks', 'attendance',
    'instructions', 'tasks', 'support_tickets'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "maintenance_write_gate" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "maintenance_write_gate" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (true) WITH CHECK (public.is_user_allowed_during_maintenance(auth.uid()));',
      tbl
    );
  END LOOP;
END $$;

-- Enable Realtime for instant maintenance sync across all open dashboards & PWAs
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.maintenance_settings;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.maintenance_allowed_users;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- Schedule pg_cron auto-restore every minute if pg_cron extension is available
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('dti-auto-restore-maintenance')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'dti-auto-restore-maintenance');

    PERFORM cron.schedule(
      'dti-auto-restore-maintenance',
      '* * * * *',
      'SELECT public.sync_maintenance_auto_restore();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- pg_cron not enabled on this tier; DB-level timestamp evaluation in is_maintenance_currently_active() still guarantees instant auto-restore
  NULL;
END $$;
