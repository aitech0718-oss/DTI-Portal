-- 013: Project Type/Theme Details & Accept/Reject Verification History
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS project_type text NOT NULL DEFAULT 'Software',
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.project_verification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('submitted', 'resubmitted', 'verified', 'rejected')),
  actor_id uuid REFERENCES public.profiles(auth_user_id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT '',
  actor_role text NOT NULL DEFAULT '',
  project_title text NOT NULL DEFAULT '',
  project_type text NOT NULL DEFAULT '',
  theme text NOT NULL DEFAULT '',
  domain text NOT NULL DEFAULT '',
  abstract text NOT NULL DEFAULT '',
  remarks text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proj_ver_hist_project_id ON public.project_verification_history(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proj_ver_hist_team_id ON public.project_verification_history(team_id, created_at DESC);

ALTER TABLE public.project_verification_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read project verification history" ON public.project_verification_history;
CREATE POLICY "Authenticated users can read project verification history"
  ON public.project_verification_history FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert project verification history" ON public.project_verification_history;
CREATE POLICY "Authenticated users can insert project verification history"
  ON public.project_verification_history FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- Backfill initial history for existing projects that do not yet have history entries
INSERT INTO public.project_verification_history (
  project_id, team_id, event_type, actor_name, actor_role, project_title, project_type, theme, domain, abstract, remarks, created_at
)
SELECT
  p.id,
  p.team_id,
  'submitted',
  'Team Leader',
  'student',
  p.title,
  COALESCE(p.project_type, 'Software'),
  COALESCE(p.theme, ''),
  COALESCE(p.domain, ''),
  COALESCE(p.abstract, ''),
  'Initial project submission',
  p.created_at
FROM public.projects p
WHERE NOT EXISTS (
  SELECT 1 FROM public.project_verification_history h WHERE h.project_id = p.id
);

INSERT INTO public.project_verification_history (
  project_id, team_id, event_type, actor_id, actor_name, actor_role, project_title, project_type, theme, domain, abstract, remarks, created_at
)
SELECT
  p.id,
  p.team_id,
  CASE WHEN p.verification_status = 'rejected' THEN 'rejected' ELSE 'verified' END,
  p.verified_by,
  COALESCE((SELECT pr.full_name FROM public.profiles pr WHERE pr.auth_user_id = p.verified_by LIMIT 1), 'Reviewer'),
  'reviewer',
  p.title,
  COALESCE(p.project_type, 'Software'),
  COALESCE(p.theme, ''),
  COALESCE(p.domain, ''),
  COALESCE(p.abstract, ''),
  COALESCE(p.reviewer_remarks, ''),
  COALESCE(p.verified_at, p.updated_at)
FROM public.projects p
WHERE p.verification_status IN ('verified', 'rejected')
  AND NOT EXISTS (
    SELECT 1 FROM public.project_verification_history h
    WHERE h.project_id = p.id AND h.event_type IN ('verified', 'rejected')
  );

DROP FUNCTION IF EXISTS public.create_project_for_team(uuid, text, text, text, text);
DROP FUNCTION IF EXISTS public.create_project_for_team(uuid, text, text, text, text, text, text);

-- Update create_project_for_team to store project_type & theme and log 'submitted'
CREATE OR REPLACE FUNCTION public.create_project_for_team(
  p_team_id uuid,
  p_title text,
  p_description text DEFAULT '',
  p_abstract text DEFAULT '',
  p_domain text DEFAULT 'General Innovation',
  p_project_type text DEFAULT 'Software',
  p_theme text DEFAULT ''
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
      AND tm.invitation_status = 'accepted'
      AND tm.is_leader = true
      AND s.auth_user_id = v_uid
  ) INTO v_is_leader;

  IF NOT v_is_leader AND public.current_app_role() <> 'admin' THEN
    RAISE EXCEPTION 'Only the Team Leader can create the project.';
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
    'pending_verification'
  )
  RETURNING * INTO v_project;

  INSERT INTO public.project_verification_history (
    project_id, team_id, event_type, actor_id, actor_name, actor_role,
    project_title, project_type, theme, domain, abstract, remarks
  ) VALUES (
    v_project.id, p_team_id, 'submitted', v_uid, v_actor_name, COALESCE(public.current_app_role()::text, 'student'),
    v_project.title, v_project.project_type, v_project.theme, v_project.domain, v_project.abstract,
    'Submitted new project idea for reviewer verification.'
  );

  RETURN jsonb_build_object('project_id', v_project.id, 'project_code', v_project.project_code);
END;
$$;

DROP FUNCTION IF EXISTS public.review_project_request(uuid, text, text);

-- Update review_project_request to record accept/reject history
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
  v_role text := public.current_app_role()::text;
  v_actor_name text := 'Reviewer';
  v_project public.projects%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role NOT IN ('reviewer', 'admin') THEN
    RAISE EXCEPTION 'Only assigned reviewers or administrators can verify projects.';
  END IF;

  IF p_status NOT IN ('verified', 'rejected', 'pending_verification') THEN
    RAISE EXCEPTION 'Invalid verification status.';
  END IF;

  SELECT COALESCE(full_name, 'Reviewer') INTO v_actor_name
  FROM public.profiles WHERE auth_user_id = v_uid;

  UPDATE public.projects
     SET verification_status = p_status,
         verified_by = CASE WHEN p_status IN ('verified', 'rejected') THEN v_uid ELSE NULL END,
         verified_at = CASE WHEN p_status IN ('verified', 'rejected') THEN now() ELSE NULL END,
         reviewer_remarks = COALESCE(p_remarks, ''),
         updated_at = now()
   WHERE id = p_project_id
  RETURNING * INTO v_project;

  IF FOUND AND p_status IN ('verified', 'rejected') THEN
    INSERT INTO public.project_verification_history (
      project_id, team_id, event_type, actor_id, actor_name, actor_role,
      project_title, project_type, theme, domain, abstract, remarks
    ) VALUES (
      v_project.id, v_project.team_id, p_status, v_uid, v_actor_name, v_role,
      v_project.title, v_project.project_type, v_project.theme, v_project.domain, v_project.abstract,
      COALESCE(NULLIF(trim(p_remarks), ''), CASE WHEN p_status = 'verified' THEN 'Project verified and confirmed.' ELSE 'Revision requested by reviewer.' END)
    );
  END IF;
END;
$$;
