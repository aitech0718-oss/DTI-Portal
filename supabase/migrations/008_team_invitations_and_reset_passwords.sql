-- ============================================================================
-- Migration 008: Team Invitations (same-reviewer rule) & Reset non-admin passwords to Rec@2026
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Create team_invitations table
CREATE TABLE IF NOT EXISTS public.team_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  invited_student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  invited_by_student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_team_invite
  ON public.team_invitations(team_id, invited_student_id)
  WHERE status = 'pending';

ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_invites_select" ON public.team_invitations;
CREATE POLICY "team_invites_select" ON public.team_invitations FOR SELECT USING (
  public.is_admin()
  OR public.is_coordinator()
  OR invited_student_id = public.get_my_student_id()
  OR invited_by_student_id = public.get_my_student_id()
  OR public.student_in_team(team_id)
);

-- 2. RPC: send_team_invite (strictly within same assigned faculty/reviewer)
CREATE OR REPLACE FUNCTION public.send_team_invite(
  p_team_id UUID,
  p_invited_student_id UUID
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_leader public.students%ROWTYPE;
  v_target public.students%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_count INT;
  v_invite_id UUID;
BEGIN
  SELECT * INTO v_leader FROM public.students WHERE auth_user_id = auth.uid();
  IF v_leader.id IS NULL THEN RAISE EXCEPTION 'Only students can send team invitations.'; END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found.'; END IF;
  IF v_team.is_finalized OR v_team.is_locked THEN RAISE EXCEPTION 'Team is finalized or locked.'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = p_team_id AND student_id = v_leader.id AND is_leader = TRUE AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Only the Team Leader can send invitations.';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = p_team_id AND is_active = TRUE;
  IF v_count >= v_team.max_capacity THEN
    RAISE EXCEPTION 'Team has reached maximum capacity (% members).', v_team.max_capacity;
  END IF;

  SELECT * INTO v_target FROM public.students WHERE id = p_invited_student_id;
  IF v_target.id IS NULL THEN RAISE EXCEPTION 'Invited student not found.'; END IF;
  IF v_target.id = v_leader.id THEN RAISE EXCEPTION 'You cannot invite yourself.'; END IF;

  IF v_leader.reviewer_id IS NULL OR v_target.reviewer_id IS DISTINCT FROM v_leader.reviewer_id THEN
    RAISE EXCEPTION 'Strict Rule: You can only invite students assigned to the same faculty/reviewer.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.team_members WHERE student_id = v_target.id AND is_active = TRUE) THEN
    RAISE EXCEPTION '% is already in an active team.', v_target.student_name;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_invitations
    WHERE team_id = p_team_id AND invited_student_id = v_target.id AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'An invitation is already pending for %.', v_target.student_name;
  END IF;

  INSERT INTO public.team_invitations (team_id, invited_student_id, invited_by_student_id, status)
  VALUES (p_team_id, v_target.id, v_leader.id, 'pending')
  RETURNING id INTO v_invite_id;

  IF v_target.auth_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (
      v_target.auth_user_id,
      'Team Invitation Received',
      v_leader.student_name || ' invited you to join team "' || v_team.team_name || '".',
      'team_invite',
      'team-formation',
      v_invite_id::text
    );
  END IF;

  RETURN v_invite_id;
END;
$$;

-- 3. RPC: respond_team_invite (accept or reject)
CREATE OR REPLACE FUNCTION public.respond_team_invite(
  p_invite_id UUID,
  p_accept BOOLEAN
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_invite public.team_invitations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_leader public.students%ROWTYPE;
  v_count INT;
BEGIN
  SELECT * INTO v_student FROM public.students WHERE auth_user_id = auth.uid();
  IF v_student.id IS NULL THEN RAISE EXCEPTION 'Student profile not found.'; END IF;

  SELECT * INTO v_invite FROM public.team_invitations WHERE id = p_invite_id;
  IF v_invite.id IS NULL OR v_invite.invited_student_id <> v_student.id THEN
    RAISE EXCEPTION 'Invitation not found.';
  END IF;
  IF v_invite.status <> 'pending' THEN
    RAISE EXCEPTION 'This invitation has already been responded to.';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = v_invite.team_id;
  SELECT * INTO v_leader FROM public.students WHERE id = v_invite.invited_by_student_id;

  IF NOT p_accept THEN
    UPDATE public.team_invitations SET status = 'rejected', responded_at = NOW() WHERE id = p_invite_id;
    IF v_leader.auth_user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, target_view)
      VALUES (
        v_leader.auth_user_id,
        'Team Invitation Declined',
        v_student.student_name || ' declined your invitation to join "' || v_team.team_name || '".',
        'team_invite',
        'team-formation'
      );
    END IF;
    RETURN jsonb_build_object('status', 'rejected');
  END IF;

  IF v_team.is_finalized OR v_team.is_locked THEN
    RAISE EXCEPTION 'This team is already finalized or locked.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.team_members WHERE student_id = v_student.id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'You are already a member of an active team.';
  END IF;
  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = v_team.id AND is_active = TRUE;
  IF v_count >= v_team.max_capacity THEN
    RAISE EXCEPTION 'Team has already reached maximum capacity (% members).', v_team.max_capacity;
  END IF;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active)
  VALUES (v_team.id, v_student.id, FALSE, TRUE);

  UPDATE public.team_invitations SET status = 'accepted', responded_at = NOW() WHERE id = p_invite_id;
  UPDATE public.team_invitations SET status = 'cancelled', responded_at = NOW()
  WHERE invited_student_id = v_student.id AND status = 'pending' AND id <> p_invite_id;

  IF v_leader.auth_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view)
    VALUES (
      v_leader.auth_user_id,
      'Team Invitation Accepted',
      v_student.student_name || ' accepted your invitation and joined "' || v_team.team_name || '".',
      'team_invite',
      'team-formation'
    );
  END IF;

  RETURN jsonb_build_object('status', 'accepted', 'team_id', v_team.id);
END;
$$;

-- 4. Reset all non-admin user passwords to Rec@2026 and require password change on next login
UPDATE auth.users u
SET encrypted_password = crypt('Rec@2026', gen_salt('bf')),
    updated_at = NOW()
FROM public.profiles p
WHERE p.auth_user_id = u.id
  AND p.role <> 'admin';

UPDATE public.profiles SET must_change_password = TRUE WHERE role <> 'admin';
UPDATE public.students SET must_change_password = TRUE;
UPDATE public.reviewers SET must_change_password = TRUE;
