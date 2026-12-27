-- 019: Send notifications to active users when Maintenance Mode is enabled, scheduled, emergency, disabled, or auto-restored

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
  v_ist_restore text;
  v_ist_start text;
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

  v_ist_start := COALESCE(to_char(v_start AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM'), 'Now');
  v_ist_restore := COALESCE(to_char(v_restore AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM'), 'Shortly');

  -- Notify all active portal users about maintenance status change
  INSERT INTO public.notifications (user_id, title, message, type, target_view)
  SELECT
    p.auth_user_id,
    CASE
      WHEN p_is_enabled AND v_mode = 'emergency' THEN 'Emergency Maintenance: ' || v_row.title
      WHEN p_is_enabled AND v_mode = 'scheduled' THEN 'Scheduled Maintenance Notice: ' || v_row.title
      WHEN p_is_enabled THEN 'Maintenance Active: ' || v_row.title
      ELSE 'Portal Access Restored'
    END,
    CASE
      WHEN p_is_enabled AND v_mode = 'scheduled' THEN
        format('%s Scheduled: %s IST to %s IST.', v_row.message, v_ist_start, v_ist_restore)
      WHEN p_is_enabled THEN
        format('%s Expected restoration: %s IST.', v_row.message, v_ist_restore)
      ELSE
        'System maintenance is complete. Normal REC DTI Portal access has been restored.'
    END,
    CASE WHEN p_is_enabled THEN 'maintenance_enabled' ELSE 'maintenance_restored' END,
    'dashboard'
  FROM public.profiles p
  WHERE p.account_status = 'active'
    AND p.role <> 'admin';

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

-- Also notify when auto-restore triggers automatically
CREATE OR REPLACE FUNCTION public.sync_maintenance_auto_restore()
RETURNS public.maintenance_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.maintenance_settings%ROWTYPE;
  v_restored boolean := false;
BEGIN
  UPDATE public.maintenance_settings
     SET is_enabled = false,
         updated_at = now()
   WHERE id = 1
     AND is_enabled = true
     AND auto_restore = true
     AND restoration_at IS NOT NULL
     AND now() >= restoration_at
  RETURNING * INTO v_row;

  v_restored := FOUND;

  IF v_restored THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view)
    SELECT
      p.auth_user_id,
      'Portal Access Restored',
      'Scheduled maintenance window ended. Normal REC DTI Portal access is now restored.',
      'maintenance_restored',
      'dashboard'
    FROM public.profiles p
    WHERE p.account_status = 'active'
      AND p.role <> 'admin';
  END IF;

  DELETE FROM public.maintenance_allowed_users
   WHERE expires_at IS NOT NULL AND expires_at <= now();

  SELECT * INTO v_row FROM public.maintenance_settings WHERE id = 1;
  RETURN v_row;
END;
$$;
