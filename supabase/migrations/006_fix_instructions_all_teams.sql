-- ============================================================================
-- Migration 006: Allow reviewers to post All-Teams instructions & edit criteria splits
-- ============================================================================

-- 1. Allow reviewers to insert/update/delete instructions for "All Assigned Teams" (team_id IS NULL)
DROP POLICY IF EXISTS "instructions_write" ON public.instructions;
CREATE POLICY "instructions_write" ON public.instructions FOR ALL USING (
  public.is_admin()
  OR (team_id IS NOT NULL AND public.reviewer_can_access_team(team_id))
  OR (team_id IS NULL AND reviewer_id = public.get_my_reviewer_id())
)
WITH CHECK (
  public.is_admin()
  OR (team_id IS NOT NULL AND public.reviewer_can_access_team(team_id))
  OR (team_id IS NULL AND reviewer_id = public.get_my_reviewer_id())
);

-- 2. Scope instructions_select so students see admin broadcasts or their own reviewer's broadcasts
DROP POLICY IF EXISTS "instructions_select" ON public.instructions;
CREATE POLICY "instructions_select" ON public.instructions FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR (team_id IS NOT NULL AND (public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)))
  OR (team_id IS NULL AND (
    reviewer_id IS NULL
    OR reviewer_id = public.get_my_reviewer_id()
    OR reviewer_id = (SELECT s.reviewer_id FROM public.students s WHERE s.auth_user_id = auth.uid())
  ))
);

-- 3. Allow students to acknowledge All-Teams instructions from their reviewer or admin
DROP POLICY IF EXISTS "instructions_ack" ON public.instructions;
CREATE POLICY "instructions_ack" ON public.instructions FOR UPDATE USING (
  public.student_in_team(team_id)
  OR (team_id IS NULL AND (
    reviewer_id IS NULL
    OR reviewer_id = (SELECT s.reviewer_id FROM public.students s WHERE s.auth_user_id = auth.uid())
  ))
);
