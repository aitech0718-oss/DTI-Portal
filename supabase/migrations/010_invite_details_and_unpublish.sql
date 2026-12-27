-- ============================================================================
-- Migration 010: Pending invite inviter details, draft eval status visibility, & unpublish RPC
-- ============================================================================

-- 1. Allow students to see their team's evaluation status ('draft' vs 'published') without exposing marks
DROP POLICY IF EXISTS "evals_select" ON public.evaluations;
CREATE POLICY "evals_select" ON public.evaluations FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR public.reviewer_can_access_team(team_id)
  OR public.student_in_team(team_id)
);

-- 2. RPC to fetch pending team invitations with team name & inviter details
CREATE OR REPLACE FUNCTION public.get_my_pending_invites()
RETURNS TABLE (
  id UUID,
  team_id UUID,
  team_name TEXT,
  invited_by_student_id UUID,
  invited_by_name TEXT,
  invited_by_roll TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    ti.id,
    ti.team_id,
    t.team_name,
    ti.invited_by_student_id,
    inviter.student_name AS invited_by_name,
    inviter.roll_number AS invited_by_roll,
    ti.created_at
  FROM public.team_invitations ti
  JOIN public.teams t ON t.id = ti.team_id
  JOIN public.students inviter ON inviter.id = ti.invited_by_student_id
  JOIN public.students me ON me.id = ti.invited_student_id
  WHERE me.auth_user_id = auth.uid()
    AND ti.status = 'pending'
  ORDER BY ti.created_at DESC;
$$;

-- 3. RPC to bulk-unpublish stage marks (allows reviewer/admin to unpublish anytime)
CREATE OR REPLACE FUNCTION public.bulk_unpublish_stage_marks(p_stage_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rev_id UUID := public.get_my_reviewer_id();
  v_eval RECORD;
  v_teams_unpub INT := 0;
  v_stu_unpub INT := 0;
  v_cnt INT := 0;
BEGIN
  IF NOT public.is_admin() AND v_rev_id IS NULL THEN RAISE EXCEPTION 'Unauthorized.'; END IF;

  FOR v_eval IN
    SELECT e.* FROM public.evaluations e
    WHERE e.stage_id = p_stage_id AND e.status = 'published'
      AND (public.is_admin() OR public.reviewer_can_access_team(e.team_id))
  LOOP
    UPDATE public.evaluations SET status = 'draft', published_at = NULL WHERE id = v_eval.id;
    UPDATE public.evaluation_marks SET is_published = FALSE WHERE evaluation_id = v_eval.id;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
    v_teams_unpub := v_teams_unpub + 1;
    v_stu_unpub := v_stu_unpub + v_cnt;
  END LOOP;

  RETURN jsonb_build_object('unpublished_teams', v_teams_unpub, 'unpublished_students', v_stu_unpub);
END;
$$;
