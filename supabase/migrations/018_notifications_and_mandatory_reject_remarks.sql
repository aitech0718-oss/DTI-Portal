-- 018: Notifications for Absent Attendance, Project Received/Verified/Rejected, PDF Verified/Rejected & Mandatory Reject Remarks

-- 1. Update create_project_for_team to notify assigned reviewer when submitted (non-draft)
CREATE OR REPLACE FUNCTION public.create_project_for_team(
  p_team_id uuid,
  p_title text,
  p_description text DEFAULT '',
  p_abstract text DEFAULT '',
  p_domain text DEFAULT 'General Innovation',
  p_project_type text DEFAULT 'Software',
  p_theme text DEFAULT '',
  p_as_draft boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_team public.teams%ROWTYPE;
  v_existing public.projects%ROWTYPE;
  v_is_leader boolean := false;
  v_actor_name text := 'Team Leader';
  v_code text;
  v_max int := 0;
  v_project public.projects%ROWTYPE;
  v_status text := CASE WHEN COALESCE(p_as_draft, false) THEN 'draft' ELSE 'pending_verification' END;
  v_reviewer_auth uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found.';
  END IF;

  IF NOT v_team.is_finalized THEN
    RAISE EXCEPTION 'Team must be finalized before creating a project.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id
      AND tm.is_active = true
      AND tm.is_leader = true
      AND s.auth_user_id = v_uid
  ) INTO v_is_leader;

  IF NOT v_is_leader AND public.current_app_role() <> 'admin' THEN
    RAISE EXCEPTION 'Only the Team Leader can submit a project verification request.';
  END IF;

  SELECT COALESCE(full_name, 'Team Leader') INTO v_actor_name
  FROM public.profiles WHERE auth_user_id = v_uid;

  SELECT * INTO v_existing FROM public.projects WHERE team_id = p_team_id;
  IF FOUND THEN
    RETURN jsonb_build_object('project_id', v_existing.id, 'project_code', v_existing.project_code);
  END IF;

  SELECT COALESCE(MAX(NULLIF(regexp_replace(project_code, '^DTI-2027-', ''), '')::int), 0)
    INTO v_max
    FROM public.projects
   WHERE project_code LIKE 'DTI-2027-%';

  v_code := 'DTI-2027-' || lpad((v_max + 1)::text, 3, '0');

  INSERT INTO public.projects (
    team_id, project_code, title, description, abstract, domain, project_type, theme,
    status, verification_status
  )
  VALUES (
    p_team_id, v_code, trim(p_title), COALESCE(p_description, ''), COALESCE(p_abstract, ''),
    COALESCE(NULLIF(trim(p_domain), ''), 'General Innovation'),
    COALESCE(NULLIF(trim(p_project_type), ''), 'Software'),
    COALESCE(trim(p_theme), ''),
    'In Progress',
    v_status
  )
  RETURNING * INTO v_project;

  IF NOT COALESCE(p_as_draft, false) THEN
    INSERT INTO public.project_verification_history (
      project_id, team_id, event_type, actor_id, actor_name, actor_role,
      project_title, project_type, theme, domain, abstract, remarks
    ) VALUES (
      v_project.id, p_team_id, 'submitted', v_uid, v_actor_name, public.current_app_role(),
      v_project.title, v_project.project_type, v_project.theme, v_project.domain, v_project.abstract,
      'Submitted project idea for reviewer verification.'
    );

    -- Notify assigned reviewer
    SELECT r.auth_user_id INTO v_reviewer_auth
    FROM public.reviewers r
    WHERE r.id = v_team.assigned_reviewer_id;

    IF v_reviewer_auth IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
      VALUES (
        v_reviewer_auth,
        'Project Verification Request Received',
        format('Team %s (%s) submitted "%s" for verification.', v_team.team_name, COALESCE(v_team.final_team_id, v_team.team_code), v_project.title),
        'project_request',
        'teams',
        v_team.id::text
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('project_id', v_project.id, 'project_code', v_project.project_code);
END;
$$;

-- 2. Update review_project_request: require remarks when rejecting & notify all active team students
DROP FUNCTION IF EXISTS public.review_project_request(uuid, text, text);

CREATE OR REPLACE FUNCTION public.review_project_request(
  p_project_id uuid,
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
  v_actor_name text := 'Reviewer';
  v_trimmed_remarks text := trim(COALESCE(p_remarks, ''));
  v_project public.projects%ROWTYPE;
  v_team public.teams%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('reviewer', 'admin') THEN
    RAISE EXCEPTION 'Only assigned reviewers or administrators can verify projects.';
  END IF;

  IF p_status NOT IN ('verified', 'rejected', 'pending_verification') THEN
    RAISE EXCEPTION 'Invalid verification status.';
  END IF;

  IF p_status = 'rejected' AND length(v_trimmed_remarks) = 0 THEN
    RAISE EXCEPTION 'Reviewer comments/remarks are required when rejecting a project idea.';
  END IF;

  SELECT COALESCE(full_name, 'Reviewer') INTO v_actor_name
  FROM public.profiles WHERE auth_user_id = v_uid;

  UPDATE public.projects
     SET verification_status = p_status,
         verified_by = CASE WHEN p_status IN ('verified', 'rejected') THEN v_uid ELSE NULL END,
         verified_at = CASE WHEN p_status IN ('verified', 'rejected') THEN now() ELSE NULL END,
         reviewer_remarks = v_trimmed_remarks,
         updated_at = now()
   WHERE id = p_project_id
  RETURNING * INTO v_project;

  IF FOUND AND p_status IN ('verified', 'rejected') THEN
    SELECT * INTO v_team FROM public.teams WHERE id = v_project.team_id;

    INSERT INTO public.project_verification_history (
      project_id, team_id, event_type, actor_id, actor_name, actor_role,
      project_title, project_type, theme, domain, abstract, remarks
    ) VALUES (
      v_project.id, v_project.team_id, p_status, v_uid, v_actor_name, v_role,
      v_project.title, v_project.project_type, v_project.theme, v_project.domain, v_project.abstract,
      COALESCE(NULLIF(v_trimmed_remarks, ''), 'Project verified and confirmed.')
    );

    -- Notify all active students in the team
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    SELECT
      s.auth_user_id,
      CASE WHEN p_status = 'verified' THEN 'Project Idea Verified' ELSE 'Project Idea Rejected — Revision Required' END,
      CASE
        WHEN p_status = 'verified' THEN
          format('Your project "%s" (%s) was verified by %s. Review PDFs & mark entry are now unlocked.', v_project.title, COALESCE(v_team.final_team_id, v_team.team_code), v_actor_name)
        ELSE
          format('Your project "%s" (%s) was rejected by %s. Remarks: %s', v_project.title, COALESCE(v_team.final_team_id, v_team.team_code), v_actor_name, v_trimmed_remarks)
      END,
      CASE WHEN p_status = 'verified' THEN 'project_verified' ELSE 'project_rejected' END,
      'my-project',
      v_project.team_id::text
    FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = v_project.team_id
      AND tm.is_active = true
      AND s.auth_user_id IS NOT NULL;
  END IF;
END;
$$;

-- 3. Trigger: notify student when marked absent in attendance
CREATE OR REPLACE FUNCTION public.notify_on_absent_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_auth uuid;
  v_stage_name text;
BEGIN
  IF NEW.status = 'absent' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'absent') THEN
    SELECT auth_user_id INTO v_student_auth FROM public.students WHERE id = NEW.student_id;
    SELECT name INTO v_stage_name FROM public.review_stages WHERE id = NEW.stage_id;

    IF v_student_auth IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
      VALUES (
        v_student_auth,
        'Marked Absent for Review',
        format('You were marked ABSENT for %s on %s.', COALESCE(v_stage_name, 'Review'), COALESCE(NEW.review_date::text, 'review date')),
        'attendance_absent',
        'attendance',
        NEW.stage_id::text
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_absent_attendance ON public.attendance;
CREATE TRIGGER trg_notify_absent_attendance
  AFTER INSERT OR UPDATE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_absent_attendance();

-- 4. Trigger: notify team students when uploaded review PDF is verified or rejected
CREATE OR REPLACE FUNCTION public.notify_on_submission_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stage_name text;
BEGIN
  IF NEW.status IN ('verified', 'resubmission_requested') AND OLD.status IS DISTINCT FROM NEW.status THEN
    SELECT name INTO v_stage_name FROM public.review_stages WHERE id = NEW.stage_id;

    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    SELECT
      s.auth_user_id,
      CASE WHEN NEW.status = 'verified' THEN 'Review PDF Verified' ELSE 'Review PDF Rejected — Resubmit Required' END,
      CASE
        WHEN NEW.status = 'verified' THEN
          format('%s (%s) was verified.', NEW.document_label, COALESCE(v_stage_name, 'Review'))
        ELSE
          format('%s (%s) was rejected. %s', NEW.document_label, COALESCE(v_stage_name, 'Review'), COALESCE(NULLIF(NEW.reviewer_comments, ''), 'Please re-upload.'))
      END,
      CASE WHEN NEW.status = 'verified' THEN 'submission_verified' ELSE 'submission_rejected' END,
      'reviews',
      NEW.stage_id::text
    FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = NEW.team_id
      AND tm.is_active = true
      AND s.auth_user_id IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_submission_review ON public.submissions;
CREATE TRIGGER trg_notify_submission_review
  AFTER UPDATE ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_submission_review();
