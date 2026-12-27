-- 015: Enforce same assigned faculty/reviewer rule in join_team_by_code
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

  IF v_student.reviewer_id IS NULL OR v_team.assigned_reviewer_id IS DISTINCT FROM v_student.reviewer_id THEN
    RAISE EXCEPTION 'Strict Rule: You can only join a team assigned to your own faculty/reviewer.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = v_team.id AND is_active = TRUE;
  IF v_count >= v_team.max_capacity THEN
    RAISE EXCEPTION 'Team % is already full (%/%).', v_team.team_code, v_count, v_team.max_capacity;
  END IF;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active) VALUES (v_team.id, v_student.id, FALSE, TRUE);

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (auth.uid(), 'Joined Team ' || v_team.team_name, 'Successfully joined ' || v_team.team_name || ' (' || v_team.team_code || ').', 'team_joined', 'team-formation', v_team.id::text);

  SELECT s.auth_user_id INTO v_leader_auth FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = v_team.id AND tm.is_leader = TRUE AND tm.is_active = TRUE LIMIT 1;
  IF v_leader_auth IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (v_leader_auth, 'New Team Member Joined', v_student.student_name || ' (' || v_student.roll_number || ') joined ' || v_team.team_name || '.', 'team_member_joined', 'team-formation', v_team.id::text);
  END IF;

  RETURN jsonb_build_object('team_id', v_team.id, 'team_code', v_team.team_code, 'team_name', v_team.team_name);
END;
$$;
