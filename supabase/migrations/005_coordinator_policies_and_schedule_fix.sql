-- ============================================================================
-- Migration 005: Coordinator read-only RLS policies & review schedule fixes
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_coordinator()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND role = 'coordinator'
      AND account_status = 'active'
  );
$$;

-- Profiles: coordinators can view all profiles
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT USING (
  auth_user_id = auth.uid()
  OR public.is_admin()
  OR public.is_coordinator()
  OR public.get_my_role() = 'reviewer'
);

-- Students: coordinators can view all students
DROP POLICY IF EXISTS "students_select_scoped" ON public.students;
CREATE POLICY "students_select_scoped" ON public.students FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR auth_user_id = auth.uid()
  OR reviewer_id = public.get_my_reviewer_id()
  OR EXISTS (
    SELECT 1 FROM public.team_members tm1
    JOIN public.team_members tm2 ON tm2.team_id = tm1.team_id
    WHERE tm1.student_id = public.students.id AND tm1.is_active = TRUE
      AND tm2.student_id = public.get_my_student_id() AND tm2.is_active = TRUE
  )
  OR EXISTS (
    SELECT 1 FROM public.team_members tm
    WHERE tm.student_id = public.students.id AND tm.is_active = TRUE
      AND public.reviewer_can_access_team(tm.team_id)
  )
);

-- Teams, Team Members, Projects: coordinators have read-only access
DROP POLICY IF EXISTS "teams_select" ON public.teams;
CREATE POLICY "teams_select" ON public.teams FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.student_in_team(id)
  OR public.reviewer_can_access_team(id)
);

DROP POLICY IF EXISTS "team_members_select" ON public.team_members;
CREATE POLICY "team_members_select" ON public.team_members FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.student_in_team(team_id)
  OR public.reviewer_can_access_team(team_id)
);

DROP POLICY IF EXISTS "projects_select" ON public.projects;
CREATE POLICY "projects_select" ON public.projects FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.student_in_team(team_id)
  OR public.reviewer_can_access_team(team_id)
);

-- Review Schedules: coordinators can view all; students can view published schedules for their assigned reviewer OR their team's assigned reviewer
DROP POLICY IF EXISTS "schedules_select" ON public.review_schedules;
CREATE POLICY "schedules_select" ON public.review_schedules FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR reviewer_id = public.get_my_reviewer_id()
  OR (
    status = 'published' AND (
      reviewer_id = (SELECT s.reviewer_id FROM public.students s WHERE s.auth_user_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.teams t
        WHERE t.assigned_reviewer_id = public.review_schedules.reviewer_id
          AND public.student_in_team(t.id)
      )
    )
  )
);

-- Evaluations, Marks, History: coordinators have read-only access
DROP POLICY IF EXISTS "evals_select" ON public.evaluations;
CREATE POLICY "evals_select" ON public.evaluations FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR (public.student_in_team(team_id) AND status = 'published')
);

DROP POLICY IF EXISTS "marks_select" ON public.evaluation_marks;
CREATE POLICY "marks_select" ON public.evaluation_marks FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR (student_id = public.get_my_student_id() AND is_published = TRUE)
);

DROP POLICY IF EXISTS "eval_history_select" ON public.evaluation_history;
CREATE POLICY "eval_history_select" ON public.evaluation_history FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR EXISTS (
    SELECT 1 FROM public.evaluations e
    WHERE e.id = evaluation_id AND public.reviewer_can_access_team(e.team_id)
  )
);

-- Attendance, Instructions, Tasks, Submissions: coordinators have read-only access
DROP POLICY IF EXISTS "attendance_select" ON public.attendance;
CREATE POLICY "attendance_select" ON public.attendance FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR student_id = public.get_my_student_id()
);

DROP POLICY IF EXISTS "instructions_select" ON public.instructions;
CREATE POLICY "instructions_select" ON public.instructions FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR team_id IS NULL
  OR public.student_in_team(team_id)
);

DROP POLICY IF EXISTS "tasks_select" ON public.tasks;
CREATE POLICY "tasks_select" ON public.tasks FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR public.student_in_team(team_id)
);

DROP POLICY IF EXISTS "submissions_select" ON public.submissions;
CREATE POLICY "submissions_select" ON public.submissions FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR public.student_in_team(team_id)
);

-- Storage: coordinators can preview uploaded PDFs (read-only)
DROP POLICY IF EXISTS "review_docs_select" ON storage.objects;
CREATE POLICY "review_docs_select" ON storage.objects FOR SELECT USING (
  bucket_id = 'review-documents' AND (
    public.is_admin()
    OR public.is_coordinator()
    OR public.student_in_team((storage.foldername(name))[1]::uuid)
    OR public.reviewer_can_access_team((storage.foldername(name))[1]::uuid)
  )
);
