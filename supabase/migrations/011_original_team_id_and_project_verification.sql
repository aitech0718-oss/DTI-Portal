-- ============================================================================
-- Migration 011: Original Team ID on finalization & Reviewer Project Verification
-- ============================================================================

-- 1. Add final_team_id (Original Team ID generated on team finalization)
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS final_team_id TEXT UNIQUE;

CREATE SEQUENCE IF NOT EXISTS public.final_team_code_seq START 1;

-- Backfill existing finalized teams that don't have final_team_id yet
DO $$
DECLARE
  v_tm RECORD;
BEGIN
  FOR v_tm IN
    SELECT id FROM public.teams
    WHERE is_finalized = TRUE AND final_team_id IS NULL
    ORDER BY COALESCE(finalized_at, created_at) ASC
  LOOP
    UPDATE public.teams
    SET final_team_id = 'IT-2026-' || lpad(nextval('public.final_team_code_seq')::text, 3, '0')
    WHERE id = v_tm.id;
  END LOOP;
END $$;

-- 2. Add project verification columns (pending_verification -> verified / rejected)
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (verification_status IN ('pending_verification', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewer_remarks TEXT DEFAULT '';

-- Existing projects before this migration are treated as verified so current records remain active
UPDATE public.projects
SET verification_status = 'verified',
    verified_at = COALESCE(verified_at, created_at)
WHERE verification_status = 'pending_verification'
  AND created_at < NOW() - INTERVAL '5 seconds';

-- 3. Update finalize_team to generate Original Team ID (final_team_id)
CREATE OR REPLACE FUNCTION public.finalize_team(p_team_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_leader public.students%ROWTYPE;
  v_count INT;
  v_member RECORD;
  v_final_team_id TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found.'; END IF;

  SELECT s.* INTO v_leader
  FROM public.team_members tm
  JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND tm.is_leader = TRUE AND s.auth_user_id = auth.uid();

  IF v_leader.id IS NULL THEN
    RAISE EXCEPTION 'Only the Team Leader can finalize this team.';
  END IF;

  IF v_team.is_finalized THEN
    RAISE EXCEPTION 'This team is already finalized.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = p_team_id AND is_active = TRUE;
  IF v_count < 2 THEN
    RAISE EXCEPTION 'At least 2 total team members are required before finalizing the team.';
  END IF;

  v_final_team_id := COALESCE(
    v_team.final_team_id,
    'IT-2026-' || lpad(nextval('public.final_team_code_seq')::text, 3, '0')
  );

  UPDATE public.teams
  SET
    is_finalized = TRUE,
    is_locked = TRUE,
    finalized_at = NOW(),
    finalized_by = auth.uid(),
    final_team_id = v_final_team_id
  WHERE id = p_team_id;

  FOR v_member IN
    SELECT s.auth_user_id, s.student_name
    FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND s.auth_user_id IS NOT NULL
  LOOP
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (
      v_member.auth_user_id,
      'Team Finalized: ' || v_final_team_id,
      'Original Team ID ' || v_final_team_id || ' generated for "' || v_team.team_name || '". The Team Leader can now submit the project for reviewer verification.',
      'team_finalized',
      'my-project',
      p_team_id::text
    );
  END LOOP;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), 'student', v_leader.student_name, v_leader.roll_number,
    'team.finalize', 'Team Management',
    v_leader.student_name || ' finalized team "' || v_team.team_name || '" (Original Team ID: ' || v_final_team_id || ').',
    'team', p_team_id::text, 'success',
    jsonb_build_object('final_team_id', v_final_team_id, 'team_name', v_team.team_name, 'member_count', v_count)
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'is_finalized', TRUE,
    'final_team_id', v_final_team_id,
    'member_count', v_count
  );
END;
$$;

-- 4. Update create_project_for_team so new projects start as pending_verification & notify assigned reviewer
CREATE OR REPLACE FUNCTION public.create_project_for_team(
  p_team_id UUID, p_title TEXT, p_description TEXT, p_abstract TEXT, p_domain TEXT DEFAULT 'General Innovation'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_project_code TEXT;
  v_project_id UUID;
  v_rev_auth UUID;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found.'; END IF;

  IF NOT public.is_admin() THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
      WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND tm.is_leader = TRUE AND s.auth_user_id = auth.uid()
    ) THEN RAISE EXCEPTION 'Only the Team Leader or Admin can create the project.'; END IF;

    IF NOT v_team.is_finalized THEN
      RAISE EXCEPTION 'Team must be finalized with at least 2 members before creating a project.';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.projects WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION 'A project already exists for this team.';
  END IF;

  IF length(trim(COALESCE(p_title, ''))) = 0 OR length(trim(COALESCE(p_description, ''))) = 0 THEN
    RAISE EXCEPTION 'Project title and description are required.';
  END IF;

  v_project_code := 'DTI-2027-' || lpad(nextval('public.project_code_seq')::text, 3, '0');
  INSERT INTO public.projects (
    team_id, project_code, title, description, abstract, domain, current_stage, progress_percent,
    verification_status, verified_by, verified_at
  ) VALUES (
    p_team_id, v_project_code, trim(p_title), trim(p_description), trim(COALESCE(p_abstract, '')),
    COALESCE(NULLIF(trim(p_domain), ''), 'General Innovation'), 0, 10,
    CASE WHEN public.is_admin() THEN 'verified' ELSE 'pending_verification' END,
    CASE WHEN public.is_admin() THEN auth.uid() ELSE NULL END,
    CASE WHEN public.is_admin() THEN NOW() ELSE NULL END
  )
  RETURNING id INTO v_project_id;

  -- Notify assigned reviewer to verify project request
  SELECT r.auth_user_id INTO v_rev_auth
  FROM public.reviewers r
  WHERE r.id = COALESCE(
    v_team.assigned_reviewer_id,
    (SELECT s.reviewer_id FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id WHERE tm.team_id = p_team_id AND tm.is_active = TRUE LIMIT 1)
  );
  IF v_rev_auth IS NOT NULL AND NOT public.is_admin() THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (
      v_rev_auth,
      'Project Verification Request: ' || COALESCE(v_team.final_team_id, v_team.team_name),
      'Team "' || v_team.team_name || '" submitted project "' || trim(p_title) || '" (' || v_project_code || ') for verification.',
      'project_request',
      'assigned-teams',
      p_team_id::text
    );
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE auth_user_id = auth.uid();
  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), v_prof.role, COALESCE(v_prof.full_name, 'User'), COALESCE(v_prof.email, ''),
    'project.create', 'Project Management',
    'Created project "' || trim(p_title) || '" (' || v_project_code || ') for team "' || v_team.team_name || '".',
    'project', v_project_id::text, 'success',
    jsonb_build_object('project_code', v_project_code, 'team_id', p_team_id, 'team_name', v_team.team_name)
  );

  RETURN jsonb_build_object('project_id', v_project_id, 'project_code', v_project_code);
END;
$$;

-- 5. RPC: review_project_request (Reviewer or Admin verifies or rejects a team's submitted project)
CREATE OR REPLACE FUNCTION public.review_project_request(
  p_project_id UUID,
  p_status TEXT,
  p_remarks TEXT DEFAULT ''
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role user_role := public.get_my_role();
  v_proj public.projects%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_member RECORD;
BEGIN
  IF v_role NOT IN ('admin', 'reviewer') THEN RAISE EXCEPTION 'Unauthorized.'; END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN RAISE EXCEPTION 'Invalid verification status.'; END IF;

  SELECT * INTO v_proj FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF v_proj.id IS NULL THEN RAISE EXCEPTION 'Project not found.'; END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = v_proj.team_id;
  IF v_role = 'reviewer' AND NOT public.reviewer_can_access_team(v_proj.team_id) THEN
    RAISE EXCEPTION 'You are not authorized for this team.';
  END IF;

  UPDATE public.projects
  SET
    verification_status = p_status,
    verified_by = auth.uid(),
    verified_at = CASE WHEN p_status = 'verified' THEN NOW() ELSE NULL END,
    reviewer_remarks = COALESCE(trim(p_remarks), '')
  WHERE id = p_project_id;

  FOR v_member IN
    SELECT s.auth_user_id
    FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = v_proj.team_id AND tm.is_active = TRUE AND s.auth_user_id IS NOT NULL
  LOOP
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (
      v_member.auth_user_id,
      CASE WHEN p_status = 'verified' THEN 'Project Confirmed: ' || v_proj.project_code ELSE 'Project Revision Requested' END,
      CASE WHEN p_status = 'verified'
        THEN 'Your project "' || v_proj.title || '" has been verified and confirmed by your reviewer.'
        ELSE 'Your reviewer requested changes on "' || v_proj.title || '": ' || COALESCE(NULLIF(trim(p_remarks), ''), 'Please review and update.')
      END,
      'project_verification',
      'my-project',
      v_proj.team_id::text
    );
  END LOOP;

  RETURN jsonb_build_object('project_id', p_project_id, 'verification_status', p_status);
END;
$$;
