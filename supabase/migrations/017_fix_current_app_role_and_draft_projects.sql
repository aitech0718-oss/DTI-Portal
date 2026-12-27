-- 017: Define public.current_app_role() and add 'draft' status for project requests

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.get_my_role()::text, 'student');
$$;

-- Allow 'draft' in projects.verification_status
DO $$
DECLARE
  c_name text;
BEGIN
  SELECT con.conname INTO c_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'projects'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%verification_status%';

  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.projects DROP CONSTRAINT %I;', c_name);
  END IF;
END $$;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_verification_status_check
  CHECK (verification_status IN ('draft', 'pending_verification', 'verified', 'rejected'));

-- Replace create_project_for_team to support p_as_draft and use get_my_role()
DROP FUNCTION IF EXISTS public.create_project_for_team(uuid, text, text, text, text, text, text);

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
  END IF;

  RETURN jsonb_build_object('project_id', v_project.id, 'project_code', v_project.project_code);
END;
$$;
