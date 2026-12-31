-- 024: Multi-role faculty support (authorized_roles), transfer IT006 coordinator data to IT004, remove IT006

-- 1. Add authorized_roles array to profiles so faculty can hold multiple roles (e.g. reviewer + coordinator)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS authorized_roles public.user_role[] NOT NULL DEFAULT ARRAY[]::public.user_role[];

UPDATE public.profiles
SET authorized_roles = ARRAY[role]
WHERE cardinality(authorized_roles) = 0;

-- 2. Update is_coordinator() to recognize either primary role = 'coordinator' OR 'coordinator' in authorized_roles
CREATE OR REPLACE FUNCTION public.is_coordinator()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND (role = 'coordinator' OR 'coordinator' = ANY(authorized_roles))
      AND account_status = 'active'
  );
$$;

-- 3. Transfer all IT006 coordinator data to IT004, grant IT004 both reviewer & coordinator roles, and remove IT006
DO $$
DECLARE
  v_it006_auth uuid;
  v_it006_rev uuid;
  v_it004_auth uuid;
  v_it004_rev uuid;
BEGIN
  SELECT id, auth_user_id INTO v_it006_rev, v_it006_auth
  FROM public.reviewers
  WHERE UPPER(faculty_id) = 'IT006'
  LIMIT 1;

  IF v_it006_auth IS NULL THEN
    SELECT auth_user_id INTO v_it006_auth
    FROM public.profiles
    WHERE LOWER(email) = 'babu.m@rajalakshmi.edu.in'
    LIMIT 1;
  END IF;

  SELECT id, auth_user_id INTO v_it004_rev, v_it004_auth
  FROM public.reviewers
  WHERE UPPER(faculty_id) = 'IT004'
  LIMIT 1;

  IF v_it004_auth IS NOT NULL THEN
    UPDATE public.profiles
    SET authorized_roles = ARRAY['reviewer'::public.user_role, 'coordinator'::public.user_role]
    WHERE auth_user_id = v_it004_auth;
  END IF;

  IF v_it006_auth IS NOT NULL AND v_it004_auth IS NOT NULL AND v_it006_auth <> v_it004_auth THEN
    UPDATE public.review_templates SET uploaded_by = v_it004_auth WHERE uploaded_by = v_it006_auth;
    UPDATE public.notifications SET user_id = v_it004_auth WHERE user_id = v_it006_auth;
    UPDATE public.audit_logs SET actor_id = v_it004_auth WHERE actor_id = v_it006_auth;
    UPDATE public.support_tickets SET created_by = v_it004_auth WHERE created_by = v_it006_auth;
    UPDATE public.support_ticket_messages SET sender_id = v_it004_auth WHERE sender_id = v_it006_auth;
    UPDATE public.instructions SET created_by = v_it004_auth WHERE created_by = v_it006_auth;
    UPDATE public.tasks SET assigned_by = v_it004_auth WHERE assigned_by = v_it006_auth;
    UPDATE public.paper_publications SET verified_by = v_it004_auth WHERE verified_by = v_it006_auth;
    UPDATE public.project_verification_history SET actor_id = v_it004_auth WHERE actor_id = v_it006_auth;
    UPDATE public.other_dept_member_requests SET reviewed_by = v_it004_auth WHERE reviewed_by = v_it006_auth;

    -- Transfer maintenance_allowed_users without duplicate conflict
    DELETE FROM public.maintenance_allowed_users
    WHERE auth_user_id = v_it006_auth
      AND EXISTS (SELECT 1 FROM public.maintenance_allowed_users m2 WHERE m2.auth_user_id = v_it004_auth);
    UPDATE public.maintenance_allowed_users SET auth_user_id = v_it004_auth WHERE auth_user_id = v_it006_auth;
  END IF;

  IF v_it006_rev IS NOT NULL AND v_it004_rev IS NOT NULL AND v_it006_rev <> v_it004_rev THEN
    UPDATE public.students SET reviewer_id = v_it004_rev WHERE reviewer_id = v_it006_rev;
    UPDATE public.teams SET assigned_reviewer_id = v_it004_rev WHERE assigned_reviewer_id = v_it006_rev;
    UPDATE public.instructions SET reviewer_id = v_it004_rev WHERE reviewer_id = v_it006_rev;

    -- Transfer review_schedules avoiding duplicate (reviewer_id, stage_id)
    DELETE FROM public.review_schedules rs1
    WHERE rs1.reviewer_id = v_it006_rev
      AND EXISTS (
        SELECT 1 FROM public.review_schedules rs2
        WHERE rs2.reviewer_id = v_it004_rev AND rs2.stage_id = rs1.stage_id
      );
    UPDATE public.review_schedules SET reviewer_id = v_it004_rev WHERE reviewer_id = v_it006_rev;
  END IF;

  IF v_it006_rev IS NOT NULL THEN
    DELETE FROM public.reviewers WHERE id = v_it006_rev;
  END IF;
  IF v_it006_auth IS NOT NULL THEN
    DELETE FROM public.profiles WHERE auth_user_id = v_it006_auth;
    DELETE FROM auth.users WHERE id = v_it006_auth;
  END IF;
END $$;
