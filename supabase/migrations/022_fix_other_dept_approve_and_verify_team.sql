-- 022: Fix other-dept approval RPC, clear phone values, enforce same-reviewer on verify_team_by_code & fix reviewer notification target_view

-- 1. Remove previously entered phone numbers from other_dept_member_requests
UPDATE public.other_dept_member_requests SET phone = '' WHERE phone IS DISTINCT FROM '';

-- 2. Fix existing reviewer notifications that pointed to 'teams' instead of 'assigned-teams'
UPDATE public.notifications
SET target_view = 'assigned-teams'
WHERE target_view = 'teams'
  AND type IN ('project_request', 'other_dept_request', 'paper_publish');

-- 3. Fix review_other_dept_member_request to match exact students schema & allow optional empty remarks if rejected only when strictly provided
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
  v_email text;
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
    v_email := COALESCE(NULLIF(trim(v_req.email), ''), lower(trim(v_req.roll_number)) || '@rajalakshmi.edu.in');

    SELECT id INTO v_student_id FROM public.students WHERE upper(roll_number) = upper(v_req.roll_number) LIMIT 1;
    IF v_student_id IS NULL THEN
      INSERT INTO public.students (
        roll_number, student_name, email, department, semester, section,
        reviewer_id, bucket, account_status, must_change_password, is_external_dept
      ) VALUES (
        upper(v_req.roll_number),
        v_req.student_name,
        v_email,
        v_req.department,
        COALESCE(v_req.semester, 6),
        COALESCE(v_req.section, ''),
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

    IF NOT EXISTS (
      SELECT 1 FROM public.team_members WHERE team_id = v_team.id AND student_id = v_student_id AND is_active = true
    ) THEN
      INSERT INTO public.team_members (team_id, student_id, is_leader, is_active)
      VALUES (v_team.id, v_student_id, false, true);
    END IF;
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

-- 4. Enforce same-reviewer error during verify_team_by_code preview too
CREATE OR REPLACE FUNCTION public.verify_team_by_code(p_team_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_count int;
  v_leader_name text;
  v_rev_name text;
BEGIN
  SELECT * INTO v_student FROM public.students WHERE auth_user_id = auth.uid() AND account_status = 'active';
  SELECT * INTO v_team FROM public.teams WHERE upper(team_code) = upper(trim(p_team_code));
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team ID "%" not found. Please check the code shared by your Team Leader.', trim(p_team_code);
  END IF;
  IF v_team.is_finalized THEN
    RAISE EXCEPTION 'This team has already been finalized and locked.';
  END IF;
  IF v_student.id IS NOT NULL AND (v_student.reviewer_id IS NULL OR v_team.assigned_reviewer_id IS DISTINCT FROM v_student.reviewer_id) THEN
    RAISE EXCEPTION 'Strict Rule: You cannot join a team from another faculty/reviewer class.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = v_team.id AND is_active = true;
  SELECT s.student_name INTO v_leader_name
  FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = v_team.id AND tm.is_leader = true AND tm.is_active = true LIMIT 1;
  SELECT faculty_name INTO v_rev_name FROM public.reviewers WHERE id = v_team.assigned_reviewer_id;

  RETURN jsonb_build_object(
    'team_id', v_team.id,
    'team_code', v_team.team_code,
    'team_name', v_team.team_name,
    'leader_name', COALESCE(v_leader_name, 'Team Leader'),
    'reviewer_name', COALESCE(v_rev_name, 'Assigned Reviewer'),
    'member_count', v_count,
    'max_capacity', v_team.max_capacity,
    'is_full', v_count >= v_team.max_capacity
  );
END;
$$;
