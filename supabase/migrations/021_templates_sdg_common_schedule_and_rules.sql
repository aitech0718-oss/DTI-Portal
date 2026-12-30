-- 021: Templates, SDG Submissions, Common Review Schedule, Stage Add/Delete, & Finalize Pending Other-Dept Guard

-- 1. Review Templates table (uploaded by Coordinator or Reviewer)
CREATE TABLE IF NOT EXISTS public.review_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id uuid REFERENCES public.review_stages(id) ON DELETE CASCADE,
  document_label text NOT NULL DEFAULT 'Review PDF',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_size_bytes bigint NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.review_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "templates_select_auth" ON public.review_templates;
CREATE POLICY "templates_select_auth" ON public.review_templates
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "templates_manage_coord_rev_admin" ON public.review_templates;
CREATE POLICY "templates_manage_coord_rev_admin" ON public.review_templates
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_coordinator() OR public.get_my_role() = 'reviewer')
  WITH CHECK (public.is_admin() OR public.is_coordinator() OR public.get_my_role() = 'reviewer');

-- 2. Stage-level document template mapping (maps stage_id + document_label -> template_id)
ALTER TABLE public.review_stages
  ADD COLUMN IF NOT EXISTS file_templates jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Allow Coordinator to manage review_stages (add/edit/delete number of reviews)
DROP POLICY IF EXISTS "stages_coord_admin_all" ON public.review_stages;
CREATE POLICY "stages_coord_admin_all" ON public.review_stages
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_coordinator())
  WITH CHECK (public.is_admin() OR public.is_coordinator());

-- 3. SDG Submissions table (separate upload for students, attachable to reviews)
CREATE TABLE IF NOT EXISTS public.sdg_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  sdg_goals text[] NOT NULL DEFAULT '{}',
  title text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_size_bytes bigint NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  attached_stage_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sdg_sub_team ON public.sdg_submissions(team_id, created_at DESC);

ALTER TABLE public.sdg_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sdg_select_auth" ON public.sdg_submissions;
CREATE POLICY "sdg_select_auth" ON public.sdg_submissions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "sdg_insert_team" ON public.sdg_submissions;
CREATE POLICY "sdg_insert_team" ON public.sdg_submissions
  FOR INSERT TO authenticated
  WITH CHECK (public.student_in_team(team_id) OR public.is_admin());

DROP POLICY IF EXISTS "sdg_update_team" ON public.sdg_submissions;
CREATE POLICY "sdg_update_team" ON public.sdg_submissions
  FOR UPDATE TO authenticated
  USING (public.student_in_team(team_id) OR public.is_admin());

DROP POLICY IF EXISTS "sdg_delete_team" ON public.sdg_submissions;
CREATE POLICY "sdg_delete_team" ON public.sdg_submissions
  FOR DELETE TO authenticated
  USING (public.student_in_team(team_id) OR public.is_admin());

-- 4. Restrict request_other_dept_member to BEFORE team finalization & block finalize_team if pending requests exist
CREATE OR REPLACE FUNCTION public.request_other_dept_member(
  p_team_id uuid,
  p_student_name text,
  p_roll_number text,
  p_department text,
  p_email text DEFAULT '',
  p_phone text DEFAULT '',
  p_semester int DEFAULT 6,
  p_section text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_team public.teams%ROWTYPE;
  v_is_leader boolean := false;
  v_ext_count int := 0;
  v_req_id uuid;
  v_rev_auth uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found.'; END IF;

  IF v_team.is_finalized THEN
    RAISE EXCEPTION 'Other-department member requests can only be made before finalizing the team.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id AND tm.is_active = true AND tm.is_leader = true AND s.auth_user_id = v_uid
  ) INTO v_is_leader;

  IF NOT v_is_leader AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the Team Leader or Admin can request an other-department member.';
  END IF;

  SELECT COUNT(*) INTO v_ext_count
  FROM public.team_members tm
  JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = p_team_id AND tm.is_active = true AND s.is_external_dept = true;

  IF v_ext_count >= 2 THEN
    RAISE EXCEPTION 'A maximum of 2 other-department students is allowed per team.';
  END IF;

  IF length(trim(COALESCE(p_student_name, ''))) < 2 OR length(trim(COALESCE(p_roll_number, ''))) < 3 OR length(trim(COALESCE(p_department, ''))) < 2 THEN
    RAISE EXCEPTION 'Student Name, Roll Number, and Department are required.';
  END IF;

  INSERT INTO public.other_dept_member_requests (
    team_id, requested_by, student_name, roll_number, department, email, phone, semester, section, status
  ) VALUES (
    p_team_id, v_uid, trim(p_student_name), upper(trim(p_roll_number)), trim(p_department),
    trim(COALESCE(p_email, '')), trim(COALESCE(p_phone, '')), COALESCE(p_semester, 6), trim(COALESCE(p_section, '')), 'pending'
  )
  RETURNING id INTO v_req_id;

  SELECT auth_user_id INTO v_rev_auth FROM public.reviewers WHERE id = v_team.assigned_reviewer_id;
  IF v_rev_auth IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (
      v_rev_auth,
      'Other-Dept Member Request',
      format('Team %s requested to add %s (%s • %s).', v_team.team_name, trim(p_student_name), upper(trim(p_roll_number)), trim(p_department)),
      'other_dept_request',
      'teams',
      p_team_id::text
    );
  END IF;

  RETURN v_req_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_team(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_team public.teams%ROWTYPE;
  v_is_leader boolean := false;
  v_it_count int := 0;
  v_pending_ext int := 0;
  v_final_id text;
  v_max_num int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found.'; END IF;

  IF v_team.is_finalized THEN
    RETURN jsonb_build_object('team_id', v_team.id, 'final_team_id', v_team.final_team_id);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id AND tm.is_active = true AND tm.is_leader = true AND s.auth_user_id = v_uid
  ) INTO v_is_leader;

  IF NOT v_is_leader AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the Team Leader can finalize this team.';
  END IF;

  SELECT COUNT(*) INTO v_pending_ext
  FROM public.other_dept_member_requests
  WHERE team_id = p_team_id AND status = 'pending';

  IF v_pending_ext > 0 THEN
    RAISE EXCEPTION 'Cannot finalize team while an other-department member request is still pending reviewer approval.';
  END IF;

  SELECT COUNT(*) INTO v_it_count
  FROM public.team_members tm
  JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = p_team_id
    AND tm.is_active = true
    AND COALESCE(s.is_external_dept, false) = false;

  IF v_it_count < 2 THEN
    RAISE EXCEPTION 'Two IT department students (1 Leader and 1 Member) are mandatory before finalizing the team.';
  END IF;

  SELECT COALESCE(MAX(NULLIF(regexp_replace(final_team_id, '^IT-2026-', ''), '')::int), 0)
    INTO v_max_num
    FROM public.teams
   WHERE final_team_id LIKE 'IT-2026-%';

  v_final_id := COALESCE(v_team.final_team_id, 'IT-2026-' || lpad((v_max_num + 1)::text, 3, '0'));

  UPDATE public.teams
     SET is_finalized = true,
         is_locked = true,
         finalized_at = COALESCE(finalized_at, now()),
         final_team_id = v_final_id
   WHERE id = p_team_id;

  RETURN jsonb_build_object('team_id', p_team_id, 'final_team_id', v_final_id);
END;
$$;
