-- 020: Other-Dept Team Member Requests, Paper Publications, Coordinator Scheduling & Split Add/Delete

-- 1. Mark external / other-department students
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS is_external_dept boolean NOT NULL DEFAULT false;

UPDATE public.students
SET is_external_dept = true
WHERE lower(COALESCE(department, '')) NOT LIKE '%information technology%'
  AND lower(COALESCE(department, '')) <> 'it';

-- 2. Other-department member requests table
CREATE TABLE IF NOT EXISTS public.other_dept_member_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  roll_number text NOT NULL,
  department text NOT NULL,
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  semester int NOT NULL DEFAULT 6,
  section text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_remarks text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_other_dept_req_team ON public.other_dept_member_requests(team_id, created_at DESC);

ALTER TABLE public.other_dept_member_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "other_dept_req_select" ON public.other_dept_member_requests;
CREATE POLICY "other_dept_req_select" ON public.other_dept_member_requests
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "other_dept_req_insert" ON public.other_dept_member_requests;
CREATE POLICY "other_dept_req_insert" ON public.other_dept_member_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = requested_by OR public.is_admin());

DROP POLICY IF EXISTS "other_dept_req_update" ON public.other_dept_member_requests;
CREATE POLICY "other_dept_req_update" ON public.other_dept_member_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin() OR public.get_my_role() = 'reviewer');

-- Enforce 2 mandatory IT students (1 leader + 1 member) on finalize_team; up to 2 external depts optional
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

-- RPC: Team Leader requests an other-department student for their team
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

-- RPC: Reviewer / Admin approves or rejects other-department student request
CREATE OR REPLACE FUNCTION public.review_other_dept_member_request(
  p_request_id uuid,
  p_status text,
  p_remarks text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := public.current_app_role();
  v_req public.other_dept_member_requests%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_student_id uuid;
  v_active_count int := 0;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('reviewer', 'admin') THEN
    RAISE EXCEPTION 'Only Reviewer or Admin can process other-department member requests.';
  END IF;
  IF p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Status must be approved or rejected.';
  END IF;

  SELECT * INTO v_req FROM public.other_dept_member_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found.'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = v_req.team_id FOR UPDATE;

  IF p_status = 'rejected' AND length(trim(COALESCE(p_remarks, ''))) = 0 THEN
    RAISE EXCEPTION 'Please enter remarks when rejecting an other-department member request.';
  END IF;

  IF p_status = 'approved' THEN
    SELECT id INTO v_student_id FROM public.students WHERE upper(roll_number) = upper(v_req.roll_number) LIMIT 1;
    IF v_student_id IS NULL THEN
      INSERT INTO public.students (
        roll_number, student_name, email, phone, department, semester, section,
        reviewer_id, bucket, account_status, must_change_password, is_external_dept
      ) VALUES (
        upper(v_req.roll_number),
        v_req.student_name,
        COALESCE(NULLIF(v_req.email, ''), lower(v_req.roll_number) || '@rajalakshmi.edu.in'),
        v_req.phone,
        v_req.department,
        COALESCE(v_req.semester, 6),
        v_req.section,
        v_team.assigned_reviewer_id,
        'Other Dept (' || v_req.department || ')',
        'active',
        false,
        true
      )
      RETURNING id INTO v_student_id;
    ELSE
      UPDATE public.students
         SET is_external_dept = true,
             department = v_req.department,
             reviewer_id = COALESCE(reviewer_id, v_team.assigned_reviewer_id)
       WHERE id = v_student_id;
    END IF;

    SELECT COUNT(*) INTO v_active_count FROM public.team_members WHERE team_id = v_team.id AND is_active = true;
    IF v_team.max_capacity < v_active_count + 1 THEN
      UPDATE public.teams SET max_capacity = LEAST(4, v_active_count + 1) WHERE id = v_team.id;
    END IF;

    INSERT INTO public.team_members (team_id, student_id, is_leader, is_active)
    VALUES (v_team.id, v_student_id, false, true)
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE public.other_dept_member_requests
     SET status = p_status,
         reviewer_remarks = trim(COALESCE(p_remarks, '')),
         reviewed_by = v_uid,
         reviewed_at = now(),
         created_student_id = COALESCE(v_student_id, created_student_id)
   WHERE id = p_request_id;

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (
    v_req.requested_by,
    CASE WHEN p_status = 'approved' THEN 'Other-Dept Member Approved' ELSE 'Other-Dept Member Rejected' END,
    CASE
      WHEN p_status = 'approved' THEN format('%s (%s • %s) was approved and added to %s.', v_req.student_name, v_req.roll_number, v_req.department, v_team.team_name)
      ELSE format('Request for %s (%s) was rejected. Remarks: %s', v_req.student_name, v_req.roll_number, trim(p_remarks))
    END,
    'other_dept_review',
    'team-formation',
    v_team.id::text
  );
END;
$$;

-- 3. Paper Publications table
CREATE TABLE IF NOT EXISTS public.paper_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  paper_title text NOT NULL,
  journal_or_conference text NOT NULL,
  publication_type text NOT NULL DEFAULT 'Conference' CHECK (publication_type IN ('Journal', 'Conference', 'Book Chapter', 'Patent', 'Preprint')),
  publication_status text NOT NULL DEFAULT 'Submitted' CHECK (publication_status IN ('Submitted', 'Under Review', 'Accepted', 'Published')),
  doi_or_link text NOT NULL DEFAULT '',
  published_date date,
  verification_status text NOT NULL DEFAULT 'pending_verification' CHECK (verification_status IN ('pending_verification', 'verified', 'rejected')),
  reviewer_remarks text NOT NULL DEFAULT '',
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paper_pub_team ON public.paper_publications(team_id, created_at DESC);

ALTER TABLE public.paper_publications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paper_pub_select" ON public.paper_publications;
CREATE POLICY "paper_pub_select" ON public.paper_publications
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "paper_pub_insert" ON public.paper_publications;
CREATE POLICY "paper_pub_insert" ON public.paper_publications
  FOR INSERT TO authenticated
  WITH CHECK (public.student_in_team(team_id) OR public.is_admin());

DROP POLICY IF EXISTS "paper_pub_update" ON public.paper_publications;
CREATE POLICY "paper_pub_update" ON public.paper_publications
  FOR UPDATE TO authenticated
  USING (public.student_in_team(team_id) OR public.is_admin() OR public.get_my_role() = 'reviewer');

-- 4. Allow Coordinator to schedule reviews & Admin/Coordinator to add/delete evaluation_criteria splits
DROP POLICY IF EXISTS "schedules_coordinator_all" ON public.review_schedules;
CREATE POLICY "schedules_coordinator_all" ON public.review_schedules
  FOR ALL TO authenticated
  USING (public.is_coordinator() OR public.is_admin())
  WITH CHECK (public.is_coordinator() OR public.is_admin());

DROP POLICY IF EXISTS "criteria_admin_coord_all" ON public.evaluation_criteria;
CREATE POLICY "criteria_admin_coord_all" ON public.evaluation_criteria
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_coordinator())
  WITH CHECK (public.is_admin() OR public.is_coordinator());
