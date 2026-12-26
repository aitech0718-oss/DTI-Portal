-- ============================================================================
-- REC Design Thinking and Innovation Project Portal (GE23627, 2026-2027)
-- Migration 002: Student Source Ordering, Team Finalization Workflow,
--                Enhanced Audit Control Centre, Server-Side Login Logging
-- NOTE: Does NOT modify 001_initial_schema.sql. Zero plaintext passwords.
-- ============================================================================

-- 1. Preserve original Excel import order on public.students
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS source_order INTEGER;
CREATE INDEX IF NOT EXISTS idx_students_source_order
  ON public.students(source_order ASC NULLS LAST, roll_number ASC);

-- 2. Team Finalization columns on public.teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS finalized_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finalized_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_teams_finalized ON public.teams(is_finalized);

-- 3. Enhanced Audit Logs columns & indexes for Audit Control Centre
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS login_id TEXT,
  ADD COLUMN IF NOT EXISTS module TEXT NOT NULL DEFAULT 'System',
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'success';

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_id
  ON public.audit_logs(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module
  ON public.audit_logs(module);
CREATE INDEX IF NOT EXISTS idx_audit_logs_role
  ON public.audit_logs(actor_role);
CREATE INDEX IF NOT EXISTS idx_audit_logs_status
  ON public.audit_logs(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action
  ON public.audit_logs(action);

-- Backfill human-readable fields on any pre-existing audit logs
UPDATE public.audit_logs al
SET
  user_name = COALESCE(al.user_name, p.full_name, 'System'),
  login_id = COALESCE(al.login_id, p.email, ''),
  module = CASE
    WHEN al.action LIKE 'auth.%' THEN 'Authentication'
    WHEN al.action LIKE 'team.%' THEN 'Team Management'
    WHEN al.action LIKE 'project.%' THEN 'Project Management'
    WHEN al.action LIKE 'evaluation.%' THEN 'Evaluations & Marks'
    WHEN al.action LIKE 'stage.%' OR al.action LIKE 'settings.%' THEN 'Admin Configuration'
    ELSE COALESCE(NULLIF(al.module, ''), 'System')
  END,
  description = COALESCE(al.description, al.action || COALESCE(' (' || al.entity_type || ')', '')),
  status = COALESCE(NULLIF(al.status, ''), 'success')
FROM public.profiles p
WHERE p.auth_user_id = al.actor_id
  AND (al.user_name IS NULL OR al.description IS NULL OR al.login_id IS NULL);

UPDATE public.audit_logs
SET
  user_name = COALESCE(user_name, 'System'),
  login_id = COALESCE(login_id, ''),
  description = COALESCE(description, action),
  status = COALESCE(NULLIF(status, ''), 'success')
WHERE user_name IS NULL OR description IS NULL;

-- Tighten RLS on audit_logs (strictly admin-only SELECT; own-actor INSERT only)
DROP POLICY IF EXISTS "audit_insert_auth" ON public.audit_logs;
CREATE POLICY "audit_insert_auth" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND actor_id = auth.uid());

-- 4. Secure RPC to log client-originated audit events (logout, password change, project edit, etc.)
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_action TEXT,
  p_module TEXT,
  p_description TEXT,
  p_entity_type TEXT DEFAULT 'system',
  p_entity_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'success',
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prof public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE auth_user_id = auth.uid();
  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description,
    entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(),
    v_prof.role,
    COALESCE(v_prof.full_name, 'Authenticated User'),
    COALESCE(v_prof.email, ''),
    p_action,
    COALESCE(NULLIF(trim(p_module), ''), 'System'),
    COALESCE(NULLIF(trim(p_description), ''), p_action),
    COALESCE(NULLIF(trim(p_entity_type), ''), 'system'),
    p_entity_id,
    COALESCE(NULLIF(trim(p_status), ''), 'success'),
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

-- 5. Update create_team RPC to log enriched audit entry
CREATE OR REPLACE FUNCTION public.create_team(p_team_name TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_team_id UUID;
  v_team_code TEXT;
  v_locked BOOLEAN := FALSE;
  v_default_cap INT := 2;
BEGIN
  SELECT * INTO v_student FROM public.students WHERE auth_user_id = auth.uid() AND account_status = 'active';
  IF v_student.id IS NULL THEN RAISE EXCEPTION 'Only active students can create teams.'; END IF;

  SELECT COALESCE((value->>'locked')::boolean, FALSE), COALESCE((value->>'default_capacity')::int, 2)
  INTO v_locked, v_default_cap FROM public.portal_settings WHERE key = 'team_formation';
  IF v_locked THEN RAISE EXCEPTION 'Team formation is currently locked by Admin.'; END IF;

  IF EXISTS (SELECT 1 FROM public.team_members WHERE student_id = v_student.id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'You are already a member of an active team.';
  END IF;

  v_team_code := public.generate_unique_team_code();
  INSERT INTO public.teams (team_code, team_name, department, max_capacity, is_finalized, assigned_reviewer_id, created_by)
  VALUES (v_team_code, trim(p_team_name), v_student.department, v_default_cap, FALSE, v_student.reviewer_id, auth.uid())
  RETURNING id INTO v_team_id;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active)
  VALUES (v_team_id, v_student.id, TRUE, TRUE);

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (auth.uid(), 'Team Created: ' || trim(p_team_name) || ' (' || v_team_code || ')',
    'Share Team ID ' || v_team_code || ' with your teammate to join. Finalize the team once at least 2 members have joined.', 'team_created', 'my-team', v_team_id::text);

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), 'student', v_student.student_name, v_student.roll_number,
    'team.create', 'Team Management',
    v_student.student_name || ' created team "' || trim(p_team_name) || '" (' || v_team_code || ').',
    'team', v_team_id::text, 'success',
    jsonb_build_object('team_code', v_team_code, 'team_name', trim(p_team_name))
  );

  RETURN jsonb_build_object('team_id', v_team_id, 'team_code', v_team_code, 'team_name', trim(p_team_name));
END;
$$;

-- 6. Update verify_team_by_code to include is_finalized
CREATE OR REPLACE FUNCTION public.verify_team_by_code(p_team_code TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_res JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT jsonb_build_object(
    'team_id', t.id,
    'team_code', t.team_code,
    'team_name', t.team_name,
    'project_title', pr.title,
    'project_code', pr.project_code,
    'department', t.department,
    'max_capacity', t.max_capacity,
    'is_locked', t.is_locked,
    'is_finalized', t.is_finalized,
    'member_count', (SELECT COUNT(*) FROM public.team_members tm WHERE tm.team_id = t.id AND tm.is_active = TRUE),
    'leader_name', ls.student_name,
    'leader_roll_number', ls.roll_number,
    'member_names', COALESCE((
      SELECT jsonb_agg(s.student_name ORDER BY tm.is_leader DESC, tm.joined_at)
      FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
      WHERE tm.team_id = t.id AND tm.is_active = TRUE
    ), '[]'::jsonb)
  ) INTO v_res
  FROM public.teams t
  LEFT JOIN public.projects pr ON pr.team_id = t.id
  LEFT JOIN public.team_members lm ON lm.team_id = t.id AND lm.is_leader = TRUE AND lm.is_active = TRUE
  LEFT JOIN public.students ls ON ls.id = lm.student_id
  WHERE upper(t.team_code) = upper(trim(p_team_code));

  IF v_res IS NULL THEN RAISE EXCEPTION 'No team found with Team ID "%".', upper(trim(p_team_code)); END IF;
  RETURN v_res;
END;
$$;

-- 7. Update join_team_by_code to strictly reject finalized/locked teams & log audit event
CREATE OR REPLACE FUNCTION public.join_team_by_code(p_team_code TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_count INT;
  v_leader_auth UUID;
  v_locked BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_student FROM public.students WHERE auth_user_id = auth.uid() AND account_status = 'active';
  IF v_student.id IS NULL THEN RAISE EXCEPTION 'Only active students can join teams.'; END IF;

  SELECT COALESCE((value->>'locked')::boolean, FALSE) INTO v_locked FROM public.portal_settings WHERE key = 'team_formation';
  IF v_locked THEN RAISE EXCEPTION 'Team formation is currently locked by Admin.'; END IF;

  IF EXISTS (SELECT 1 FROM public.team_members WHERE student_id = v_student.id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'You are already a member of an active team.';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE upper(team_code) = upper(trim(p_team_code)) FOR UPDATE;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team ID not found.'; END IF;
  IF v_team.is_finalized THEN RAISE EXCEPTION 'This team has already been finalized and locked. New members cannot join.'; END IF;
  IF v_team.is_locked THEN RAISE EXCEPTION 'This team is locked.'; END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = v_team.id AND is_active = TRUE;
  IF v_count >= v_team.max_capacity THEN
    RAISE EXCEPTION 'Team % is already full (%/%).', v_team.team_code, v_count, v_team.max_capacity;
  END IF;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active) VALUES (v_team.id, v_student.id, FALSE, TRUE);

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (auth.uid(), 'Joined Team ' || v_team.team_name, 'Successfully joined ' || v_team.team_name || ' (' || v_team.team_code || ').', 'team_joined', 'my-team', v_team.id::text);

  SELECT s.auth_user_id INTO v_leader_auth FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = v_team.id AND tm.is_leader = TRUE AND tm.is_active = TRUE LIMIT 1;
  IF v_leader_auth IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (v_leader_auth, 'New Team Member Joined', v_student.student_name || ' joined your team "' || v_team.team_name || '". You can now finalize your team.', 'team_joined', 'my-team', v_team.id::text);
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), 'student', v_student.student_name, v_student.roll_number,
    'team.join', 'Team Management',
    v_student.student_name || ' joined team "' || v_team.team_name || '" (' || v_team.team_code || ').',
    'team', v_team.id::text, 'success',
    jsonb_build_object('team_code', v_team.team_code, 'team_name', v_team.team_name)
  );

  RETURN jsonb_build_object('team_id', v_team.id, 'team_code', v_team.team_code);
END;
$$;

-- 8. New secure RPC: finalize_team (Leader-only, >= 2 active members, locks membership, notifies all, audits)
CREATE OR REPLACE FUNCTION public.finalize_team(p_team_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_leader public.students%ROWTYPE;
  v_count INT;
  v_member RECORD;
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

  UPDATE public.teams
  SET
    is_finalized = TRUE,
    is_locked = TRUE,
    finalized_at = NOW(),
    finalized_by = auth.uid()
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
      'Team Finalized: ' || v_team.team_name,
      'Membership is now locked for "' || v_team.team_name || '" (' || v_count || ' members). The Team Leader can now create the project.',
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
    v_leader.student_name || ' finalized team "' || v_team.team_name || '" with ' || v_count || ' members.',
    'team', p_team_id::text, 'success',
    jsonb_build_object('team_code', v_team.team_code, 'team_name', v_team.team_name, 'member_count', v_count)
  );

  RETURN jsonb_build_object('team_id', p_team_id, 'is_finalized', TRUE, 'member_count', v_count);
END;
$$;

-- 9. Update create_project_for_team to STRICTLY require team finalization for non-admin callers
CREATE OR REPLACE FUNCTION public.create_project_for_team(
  p_team_id UUID, p_title TEXT, p_description TEXT, p_abstract TEXT, p_domain TEXT DEFAULT 'General Innovation'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_project_code TEXT;
  v_project_id UUID;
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
  INSERT INTO public.projects (team_id, project_code, title, description, abstract, domain, current_stage, progress_percent)
  VALUES (p_team_id, v_project_code, trim(p_title), trim(p_description), trim(COALESCE(p_abstract, '')), COALESCE(NULLIF(trim(p_domain), ''), 'General Innovation'), 0, 10)
  RETURNING id INTO v_project_id;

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

-- 10. Enhance save_evaluation_marks & bulk_publish_stage_marks audit metadata
CREATE OR REPLACE FUNCTION public.save_evaluation_marks(
  p_team_id UUID, p_stage_id UUID, p_marks_payload JSONB, p_publish BOOLEAN DEFAULT FALSE, p_change_reason TEXT DEFAULT 'Evaluation update'
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role user_role := public.get_my_role();
  v_rev_id UUID := public.get_my_reviewer_id();
  v_prof public.profiles%ROWTYPE;
  v_eval_id UUID;
  v_max NUMERIC(5,2);
  v_stage_name TEXT;
  v_project public.projects%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_item JSONB;
  v_sid UUID;
  v_criteria JSONB;
  v_total NUMERIC(5,2);
  v_fb TEXT;
  v_prev_marks NUMERIC(5,2);
  v_prev_crit JSONB;
  v_prev_fb TEXT;
  v_stu_auth UUID;
BEGIN
  IF v_role NOT IN ('admin', 'reviewer') THEN RAISE EXCEPTION 'Unauthorized.'; END IF;
  IF v_role = 'reviewer' AND NOT public.reviewer_can_access_team(p_team_id) THEN
    RAISE EXCEPTION 'You are not authorized for this team.';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE auth_user_id = auth.uid();
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  SELECT max_marks, name INTO v_max, v_stage_name FROM public.review_stages WHERE id = p_stage_id;
  SELECT * INTO v_project FROM public.projects WHERE team_id = p_team_id;

  INSERT INTO public.evaluations (team_id, project_id, stage_id, reviewer_id, status, published_at)
  VALUES (p_team_id, v_project.id, p_stage_id, v_rev_id,
    CASE WHEN p_publish THEN 'published'::evaluation_status ELSE 'draft'::evaluation_status END,
    CASE WHEN p_publish THEN NOW() ELSE NULL END)
  ON CONFLICT (team_id, stage_id) DO UPDATE SET
    project_id = COALESCE(EXCLUDED.project_id, public.evaluations.project_id),
    status = CASE WHEN p_publish THEN 'published'::evaluation_status ELSE public.evaluations.status END,
    published_at = CASE WHEN p_publish THEN COALESCE(public.evaluations.published_at, NOW()) ELSE public.evaluations.published_at END,
    evaluated_at = NOW()
  RETURNING id INTO v_eval_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_marks_payload) LOOP
    v_sid := (v_item->>'student_id')::UUID;
    v_criteria := COALESCE(v_item->'criteria_scores', '{}'::jsonb);
    v_total := (v_item->>'marks_obtained')::NUMERIC;
    v_fb := COALESCE(v_item->>'feedback', '');

    IF v_total < 0 OR v_total > v_max THEN RAISE EXCEPTION 'Marks (%) must be 0–%.', v_total, v_max; END IF;

    SELECT marks_obtained, criteria_scores, feedback INTO v_prev_marks, v_prev_crit, v_prev_fb
    FROM public.evaluation_marks WHERE evaluation_id = v_eval_id AND student_id = v_sid;

    INSERT INTO public.evaluation_marks (
      evaluation_id, student_id, team_id, project_code, reviewer_id, stage_id,
      criteria_scores, marks_obtained, max_marks, feedback, is_published
    ) VALUES (
      v_eval_id, v_sid, p_team_id, v_project.project_code, v_rev_id, p_stage_id,
      v_criteria, v_total, v_max, v_fb, p_publish
    )
    ON CONFLICT (evaluation_id, student_id) DO UPDATE SET
      criteria_scores = EXCLUDED.criteria_scores,
      marks_obtained = EXCLUDED.marks_obtained,
      max_marks = EXCLUDED.max_marks,
      feedback = EXCLUDED.feedback,
      project_code = COALESCE(EXCLUDED.project_code, public.evaluation_marks.project_code),
      is_published = CASE WHEN p_publish THEN TRUE ELSE public.evaluation_marks.is_published END;

    INSERT INTO public.evaluation_history (
      evaluation_id, student_id, previous_marks, new_marks, previous_criteria_scores, new_criteria_scores,
      previous_feedback, new_feedback, changed_by, change_reason
    ) VALUES (
      v_eval_id, v_sid, v_prev_marks, v_total, v_prev_crit, v_criteria,
      v_prev_fb, v_fb, auth.uid(), p_change_reason
    );

    IF p_publish THEN
      SELECT auth_user_id INTO v_stu_auth FROM public.students WHERE id = v_sid;
      IF v_stu_auth IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
        VALUES (v_stu_auth, v_stage_name || ' Marks Published',
          'Your individual marks (' || v_total || ' / ' || v_max || ') are now available.', 'marks_published', 'reviews', p_stage_id::text);
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), v_role, COALESCE(v_prof.full_name, 'Reviewer'), COALESCE(v_prof.email, ''),
    CASE WHEN p_publish THEN 'evaluation.publish' ELSE 'evaluation.draft_save' END,
    'Evaluations & Marks',
    CASE WHEN p_publish THEN 'Published ' ELSE 'Saved draft ' END || v_stage_name || ' marks for "' || COALESCE(v_team.team_name, 'Team') || '"' ||
      COALESCE(' (' || v_project.project_code || ')', '') || '.',
    'evaluation', v_eval_id::text, 'success',
    jsonb_build_object('stage', v_stage_name, 'team_name', v_team.team_name, 'project_code', v_project.project_code, 'reason', p_change_reason)
  );

  RETURN v_eval_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_publish_stage_marks(p_stage_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rev_id UUID := public.get_my_reviewer_id();
  v_prof public.profiles%ROWTYPE;
  v_stage public.review_stages%ROWTYPE;
  v_eval RECORD;
  v_mark RECORD;
  v_teams_pub INT := 0;
  v_stu_pub INT := 0;
  v_stu_auth UUID;
BEGIN
  IF NOT public.is_admin() AND v_rev_id IS NULL THEN RAISE EXCEPTION 'Unauthorized.'; END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE auth_user_id = auth.uid();
  SELECT * INTO v_stage FROM public.review_stages WHERE id = p_stage_id;
  IF v_stage.id IS NULL THEN RAISE EXCEPTION 'Invalid stage.'; END IF;

  FOR v_eval IN
    SELECT e.* FROM public.evaluations e
    WHERE e.stage_id = p_stage_id AND e.status = 'draft'
      AND (public.is_admin() OR public.reviewer_can_access_team(e.team_id))
      AND (SELECT COUNT(*) FROM public.evaluation_marks em WHERE em.evaluation_id = e.id)
          >= (SELECT COUNT(*) FROM public.team_members tm WHERE tm.team_id = e.team_id AND tm.is_active = TRUE)
  LOOP
    UPDATE public.evaluations SET status = 'published', published_at = NOW() WHERE id = v_eval.id;
    UPDATE public.evaluation_marks SET is_published = TRUE WHERE evaluation_id = v_eval.id;
    v_teams_pub := v_teams_pub + 1;

    FOR v_mark IN SELECT * FROM public.evaluation_marks WHERE evaluation_id = v_eval.id LOOP
      v_stu_pub := v_stu_pub + 1;
      SELECT auth_user_id INTO v_stu_auth FROM public.students WHERE id = v_mark.student_id;
      IF v_stu_auth IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
        VALUES (v_stu_auth, v_stage.name || ' Marks Published',
          'Your individual marks (' || v_mark.marks_obtained || ' / ' || v_mark.max_marks || ') have been published.',
          'marks_published', 'reviews', p_stage_id::text);
      END IF;
    END LOOP;
  END LOOP;

  INSERT INTO public.audit_logs (
    actor_id, actor_role, user_name, login_id, action, module, description, entity_type, entity_id, status, metadata
  ) VALUES (
    auth.uid(), public.get_my_role(), COALESCE(v_prof.full_name, 'Reviewer'), COALESCE(v_prof.email, ''),
    'evaluation.bulk_publish', 'Evaluations & Marks',
    'Bulk published ' || v_stage.name || ' marks for ' || v_teams_pub || ' team(s) (' || v_stu_pub || ' student(s)).',
    'review_stage', p_stage_id::text, 'success',
    jsonb_build_object('teams_published', v_teams_pub, 'students_published', v_stu_pub)
  );

  RETURN jsonb_build_object('published_teams', v_teams_pub, 'published_students', v_stu_pub);
END;
$$;
