-- ============================================================================
-- REC Design Thinking and Innovation Project Portal (GE23627, 2026-2027)
-- Production Supabase PostgreSQL Schema (v2 - Zero Mock Data, Zero Meetings)
-- College: Rajalakshmi Engineering College | Dept: Information Technology | Sem 6
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- ENUMS
-- ----------------------------------------------------------------------------
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('admin', 'reviewer', 'student'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE account_status AS ENUM ('active', 'inactive'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE evaluation_status AS ENUM ('draft', 'published'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE schedule_pub_status AS ENUM ('draft', 'published'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'excused'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE priority_level AS ENUM ('normal', 'high', 'urgent'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE task_status AS ENUM ('pending', 'in_progress', 'completed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE submission_status AS ENUM ('pending_verification', 'verified', 'resubmission_requested'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'resolved', 'closed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Sequence for atomic Final Project IDs (DTI-2027-001, DTI-2027-002, ...)
CREATE SEQUENCE IF NOT EXISTS public.project_code_seq START 1 INCREMENT 1;

-- Updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. profiles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role user_role NOT NULL DEFAULT 'student',
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT DEFAULT '',
  department TEXT NOT NULL DEFAULT 'Information Technology',
  account_status account_status NOT NULL DEFAULT 'active',
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user ON public.profiles(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. reviewers (exact faculty_id: IT001..IT005)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviewers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  faculty_id TEXT NOT NULL UNIQUE,
  faculty_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  designation TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT 'Information Technology',
  csv_faculty TEXT DEFAULT '',
  expected_student_count INTEGER DEFAULT 0,
  cabin_or_room TEXT DEFAULT '',
  account_status account_status NOT NULL DEFAULT 'active',
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviewers_faculty_id ON public.reviewers(faculty_id);
CREATE INDEX IF NOT EXISTS idx_reviewers_auth_user ON public.reviewers(auth_user_id);
DROP TRIGGER IF EXISTS trg_reviewers_updated_at ON public.reviewers;
CREATE TRIGGER trg_reviewers_updated_at BEFORE UPDATE ON public.reviewers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. students (roll_number strictly TEXT, never numeric!)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  roll_number TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  bucket TEXT NOT NULL DEFAULT '',
  reviewer_id UUID REFERENCES public.reviewers(id) ON DELETE SET NULL,
  department TEXT NOT NULL DEFAULT 'Information Technology',
  semester INTEGER NOT NULL DEFAULT 6,
  section TEXT DEFAULT '',
  batch TEXT DEFAULT '2024-2028',
  account_status account_status NOT NULL DEFAULT 'active',
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_students_roll_number ON public.students(roll_number);
CREATE INDEX IF NOT EXISTS idx_students_reviewer ON public.students(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_students_bucket ON public.students(bucket);
CREATE INDEX IF NOT EXISTS idx_students_auth_user ON public.students(auth_user_id);
DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. teams (Team Name ONLY at creation; separate from projects!)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_code TEXT NOT NULL UNIQUE CHECK (char_length(team_code) BETWEEN 5 AND 6 AND team_code ~ '^[A-Z0-9]+$'),
  team_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Information Technology',
  max_capacity INTEGER NOT NULL DEFAULT 2 CHECK (max_capacity BETWEEN 1 AND 6),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_reviewer_id UUID REFERENCES public.reviewers(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teams_code ON public.teams(team_code);
CREATE INDEX IF NOT EXISTS idx_teams_reviewer ON public.teams(assigned_reviewer_id);
DROP TRIGGER IF EXISTS trg_teams_updated_at ON public.teams;
CREATE TRIGGER trg_teams_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. team_members (1 active team per student, 1 leader per team)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  is_leader BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_student_team ON public.team_members(student_id) WHERE is_active = TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_leader_per_team ON public.team_members(team_id) WHERE is_leader = TRUE AND is_active = TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_team_member ON public.team_members(team_id, student_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_team_members_team ON public.team_members(team_id);

-- ----------------------------------------------------------------------------
-- 6. projects (separate from team creation; Final Project ID: DTI-2027-XXX)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  project_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  abstract TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT 'General Innovation',
  current_stage INTEGER NOT NULL DEFAULT 0 CHECK (current_stage BETWEEN 0 AND 3),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_code ON public.projects(project_code);
DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. review_stages & 8. evaluation_criteria
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.review_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_number INTEGER NOT NULL UNIQUE CHECK (stage_number BETWEEN 0 AND 3),
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  max_marks NUMERIC(5,2) NOT NULL CHECK (max_marks > 0),
  default_deadline DATE,
  description TEXT DEFAULT '',
  required_files JSONB NOT NULL DEFAULT '["Review PDF"]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trg_review_stages_updated_at ON public.review_stages;
CREATE TRIGGER trg_review_stages_updated_at BEFORE UPDATE ON public.review_stages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.evaluation_criteria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE CASCADE,
  criterion_key TEXT NOT NULL,
  label TEXT NOT NULL,
  max_marks NUMERIC(5,2), -- NULL means combined stage cap applies (0th Review)
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stage_id, criterion_key)
);

-- ----------------------------------------------------------------------------
-- 9. review_schedules (ONE common schedule per reviewer + stage)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.review_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_id UUID NOT NULL REFERENCES public.reviewers(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE RESTRICT,
  scheduled_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  venue TEXT NOT NULL,
  instructions TEXT DEFAULT '',
  status schedule_pub_status NOT NULL DEFAULT 'draft',
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reviewer_id, stage_id)
);
CREATE INDEX IF NOT EXISTS idx_schedules_reviewer ON public.review_schedules(reviewer_id);
DROP TRIGGER IF EXISTS trg_review_schedules_updated_at ON public.review_schedules;
CREATE TRIGGER trg_review_schedules_updated_at BEFORE UPDATE ON public.review_schedules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. evaluations, 11. evaluation_marks, 12. evaluation_history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE RESTRICT,
  reviewer_id UUID REFERENCES public.reviewers(id) ON DELETE SET NULL,
  status evaluation_status NOT NULL DEFAULT 'draft',
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, stage_id)
);
CREATE INDEX IF NOT EXISTS idx_evaluations_team ON public.evaluations(team_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_stage ON public.evaluations(stage_id);
DROP TRIGGER IF EXISTS trg_evaluations_updated_at ON public.evaluations;
CREATE TRIGGER trg_evaluations_updated_at BEFORE UPDATE ON public.evaluations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.evaluation_marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id UUID NOT NULL REFERENCES public.evaluations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  project_code TEXT,
  reviewer_id UUID REFERENCES public.reviewers(id) ON DELETE SET NULL,
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE RESTRICT,
  criteria_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  marks_obtained NUMERIC(5,2) NOT NULL CHECK (marks_obtained >= 0),
  max_marks NUMERIC(5,2) NOT NULL CHECK (max_marks > 0),
  feedback TEXT DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (marks_obtained <= max_marks),
  UNIQUE (evaluation_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_eval_marks_student ON public.evaluation_marks(student_id);
CREATE INDEX IF NOT EXISTS idx_eval_marks_stage ON public.evaluation_marks(stage_id);
DROP TRIGGER IF EXISTS trg_evaluation_marks_updated_at ON public.evaluation_marks;
CREATE TRIGGER trg_evaluation_marks_updated_at BEFORE UPDATE ON public.evaluation_marks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.evaluation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id UUID NOT NULL REFERENCES public.evaluations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  previous_marks NUMERIC(5,2),
  new_marks NUMERIC(5,2) NOT NULL,
  previous_criteria_scores JSONB,
  new_criteria_scores JSONB,
  previous_feedback TEXT,
  new_feedback TEXT,
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  change_reason TEXT DEFAULT 'Evaluation update',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eval_history_eval ON public.evaluation_history(evaluation_id);

-- ----------------------------------------------------------------------------
-- 13. attendance, 14. instructions, 15. tasks, 16. submissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status attendance_status NOT NULL DEFAULT 'present',
  review_date DATE NOT NULL DEFAULT CURRENT_DATE,
  marked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  remarks TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stage_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON public.attendance(student_id);
DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at BEFORE UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.instructions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES public.reviewers(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  priority priority_level NOT NULL DEFAULT 'normal',
  due_date DATE,
  is_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trg_instructions_updated_at ON public.instructions;
CREATE TRIGGER trg_instructions_updated_at BEFORE UPDATE ON public.instructions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  due_date DATE,
  priority priority_level NOT NULL DEFAULT 'normal',
  status task_status NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.review_stages(id) ON DELETE RESTRICT,
  document_label TEXT NOT NULL DEFAULT 'Review PDF',
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size_bytes BIGINT DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  status submission_status NOT NULL DEFAULT 'pending_verification',
  reviewer_comments TEXT DEFAULT '',
  verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trg_submissions_updated_at ON public.submissions;
CREATE TRIGGER trg_submissions_updated_at BEFORE UPDATE ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 17. notifications, 18. support_tickets, 19. support_ticket_messages
-- 20. audit_logs, 21. portal_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  reference_type TEXT,
  reference_id TEXT,
  target_view TEXT,
  target_record_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role user_role NOT NULL,
  category TEXT NOT NULL,
  custom_issue TEXT,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  priority priority_level NOT NULL DEFAULT 'normal',
  status ticket_status NOT NULL DEFAULT 'open',
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role user_role,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.portal_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT DEFAULT '',
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- HELPER SECURITY FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE auth_user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE auth_user_id = auth.uid() AND role = 'admin' AND account_status = 'active');
$$;

CREATE OR REPLACE FUNCTION public.get_my_student_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.students WHERE auth_user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_my_reviewer_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.reviewers WHERE auth_user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.student_in_team(p_team_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND s.auth_user_id = auth.uid()
  );
$$;

-- Explicit mixed-reviewer team access rule:
-- A reviewer is authorized for a team if explicitly assigned OR if at least one active
-- team member is assigned to this reviewer in students.reviewer_id.
CREATE OR REPLACE FUNCTION public.reviewer_can_access_team(p_team_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.teams t
    WHERE t.id = p_team_id AND t.assigned_reviewer_id = public.get_my_reviewer_id()
  ) OR EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND s.reviewer_id = public.get_my_reviewer_id()
  );
$$;

-- ============================================================================
-- SECURE TRANSACTIONAL RPC FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generate_unique_team_code()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code TEXT;
  attempts INT := 0;
BEGIN
  LOOP
    code := '';
    FOR i IN 1..6 LOOP
      code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE team_code = code);
    attempts := attempts + 1;
    IF attempts > 50 THEN RAISE EXCEPTION 'Unable to generate unique team code'; END IF;
  END LOOP;
  RETURN code;
END;
$$;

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
  INSERT INTO public.teams (team_code, team_name, department, max_capacity, assigned_reviewer_id, created_by)
  VALUES (v_team_code, trim(p_team_name), v_student.department, v_default_cap, v_student.reviewer_id, auth.uid())
  RETURNING id INTO v_team_id;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active)
  VALUES (v_team_id, v_student.id, TRUE, TRUE);

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (auth.uid(), 'Team Created: ' || trim(p_team_name) || ' (' || v_team_code || ')',
    'Share Team ID ' || v_team_code || ' with your teammate to join.', 'team_created', 'my-team', v_team_id::text);

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'student', 'team.create', 'team', v_team_id::text, jsonb_build_object('team_code', v_team_code));

  RETURN jsonb_build_object('team_id', v_team_id, 'team_code', v_team_code, 'team_name', trim(p_team_name));
END;
$$;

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
  IF v_team.is_locked THEN RAISE EXCEPTION 'This team is locked.'; END IF;

  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = v_team.id AND is_active = TRUE;
  IF v_count >= v_team.max_capacity THEN
    RAISE EXCEPTION 'Team % is already full (%/%).', v_team.team_code, v_count, v_team.max_capacity;
  END IF;

  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active) VALUES (v_team.id, v_student.id, FALSE, TRUE);

  INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
  VALUES (auth.uid(), 'Joined Team ' || v_team.team_name, 'Successfully joined ' || v_team.team_code, 'team_joined', 'my-team', v_team.id::text);

  SELECT s.auth_user_id INTO v_leader_auth FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
  WHERE tm.team_id = v_team.id AND tm.is_leader = TRUE AND tm.is_active = TRUE LIMIT 1;
  IF v_leader_auth IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, target_view, target_record_id)
    VALUES (v_leader_auth, 'New Team Member Joined', v_student.student_name || ' joined your team (' || v_team.team_code || ').', 'team_joined', 'my-team', v_team.id::text);
  END IF;

  RETURN jsonb_build_object('team_id', v_team.id, 'team_code', v_team.team_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_project_for_team(
  p_team_id UUID, p_title TEXT, p_description TEXT, p_abstract TEXT, p_domain TEXT DEFAULT 'General Innovation'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project_code TEXT;
  v_project_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
      WHERE tm.team_id = p_team_id AND tm.is_active = TRUE AND tm.is_leader = TRUE AND s.auth_user_id = auth.uid()
    ) THEN RAISE EXCEPTION 'Only the Team Leader or Admin can create the project.'; END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.projects WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION 'A project already exists for this team.';
  END IF;

  v_project_code := 'DTI-2027-' || lpad(nextval('public.project_code_seq')::text, 3, '0');
  INSERT INTO public.projects (team_id, project_code, title, description, abstract, domain, current_stage, progress_percent)
  VALUES (p_team_id, v_project_code, trim(p_title), trim(p_description), trim(p_abstract), COALESCE(NULLIF(trim(p_domain), ''), 'General Innovation'), 0, 10)
  RETURNING id INTO v_project_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), public.get_my_role(), 'project.create', 'project', v_project_id::text, jsonb_build_object('project_code', v_project_code));

  RETURN jsonb_build_object('project_id', v_project_id, 'project_code', v_project_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_team_capacity(p_team_id UUID, p_new_capacity INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count INT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin only.'; END IF;
  IF p_new_capacity < 1 OR p_new_capacity > 6 THEN RAISE EXCEPTION 'Capacity must be 1–6.'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.team_members WHERE team_id = p_team_id AND is_active = TRUE;
  IF p_new_capacity < v_count THEN RAISE EXCEPTION 'Cannot reduce below active member count (%).', v_count; END IF;
  UPDATE public.teams SET max_capacity = p_new_capacity WHERE id = p_team_id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'admin', 'team.capacity_update', 'team', p_team_id::text, jsonb_build_object('max_capacity', p_new_capacity));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_change_team_leader(p_team_id UUID, p_student_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin only.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.team_members WHERE team_id = p_team_id AND student_id = p_student_id AND is_active = TRUE) THEN
    RAISE EXCEPTION 'Student is not active in this team.';
  END IF;
  UPDATE public.team_members SET is_leader = FALSE WHERE team_id = p_team_id AND is_active = TRUE;
  UPDATE public.team_members SET is_leader = TRUE WHERE team_id = p_team_id AND student_id = p_student_id AND is_active = TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_transfer_student(p_student_id UUID, p_target_team_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_target public.teams%ROWTYPE; v_cnt INT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin only.'; END IF;
  SELECT * INTO v_target FROM public.teams WHERE id = p_target_team_id FOR UPDATE;
  IF v_target.id IS NULL THEN RAISE EXCEPTION 'Target team not found.'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM public.team_members WHERE team_id = p_target_team_id AND is_active = TRUE;
  IF v_cnt >= v_target.max_capacity THEN RAISE EXCEPTION 'Target team is full.'; END IF;
  UPDATE public.team_members SET is_active = FALSE, is_leader = FALSE, left_at = NOW() WHERE student_id = p_student_id AND is_active = TRUE;
  INSERT INTO public.team_members (team_id, student_id, is_leader, is_active) VALUES (p_target_team_id, p_student_id, v_cnt = 0, TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.save_evaluation_marks(
  p_team_id UUID, p_stage_id UUID, p_marks_payload JSONB, p_publish BOOLEAN DEFAULT FALSE, p_change_reason TEXT DEFAULT 'Evaluation update'
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role user_role := public.get_my_role();
  v_rev_id UUID := public.get_my_reviewer_id();
  v_eval_id UUID;
  v_max NUMERIC(5,2);
  v_stage_name TEXT;
  v_project public.projects%ROWTYPE;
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

  RETURN v_eval_id;
END;
$$;

-- Atomic bulk publish for all complete draft evaluations of a stage
CREATE OR REPLACE FUNCTION public.bulk_publish_stage_marks(p_stage_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rev_id UUID := public.get_my_reviewer_id();
  v_stage public.review_stages%ROWTYPE;
  v_eval RECORD;
  v_mark RECORD;
  v_teams_pub INT := 0;
  v_stu_pub INT := 0;
  v_stu_auth UUID;
BEGIN
  IF NOT public.is_admin() AND v_rev_id IS NULL THEN RAISE EXCEPTION 'Unauthorized.'; END IF;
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

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), public.get_my_role(), 'evaluation.bulk_publish', 'review_stage', p_stage_id::text,
    jsonb_build_object('teams_published', v_teams_pub, 'students_published', v_stu_pub));

  RETURN jsonb_build_object('published_teams', v_teams_pub, 'published_students', v_stu_pub);
END;
$$;

-- Safe RPC allowing reviewers and admins to update ONLY required_files per stage
CREATE OR REPLACE FUNCTION public.update_stage_required_files(p_stage_id UUID, p_required_files JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.get_my_role() NOT IN ('admin', 'reviewer') THEN
    RAISE EXCEPTION 'Only reviewers and admins can update required stage files.';
  END IF;
  IF jsonb_typeof(p_required_files) <> 'array' THEN
    RAISE EXCEPTION 'required_files must be a JSON array.';
  END IF;
  UPDATE public.review_stages
  SET required_files = p_required_files
  WHERE id = p_stage_id;
  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), public.get_my_role(), 'stage.required_files_update', 'review_stage', p_stage_id::text,
    jsonb_build_object('required_files', p_required_files));
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instructions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
  USING (auth_user_id = auth.uid() OR public.is_admin() OR public.get_my_role() = 'reviewer');
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING (auth_user_id = auth.uid() OR public.is_admin());
CREATE POLICY "profiles_admin_all" ON public.profiles FOR ALL USING (public.is_admin());

-- Reviewers (authenticated users can view assigned faculty info; no anon access!)
CREATE POLICY "reviewers_select_auth" ON public.reviewers FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "reviewers_update_own" ON public.reviewers FOR UPDATE USING (auth_user_id = auth.uid() OR public.is_admin());
CREATE POLICY "reviewers_admin_all" ON public.reviewers FOR ALL USING (public.is_admin());

-- Students (own record, teammates, assigned reviewer, mixed-reviewer team members, or admin ONLY)
CREATE POLICY "students_select_scoped" ON public.students FOR SELECT USING (
  auth_user_id = auth.uid()
  OR public.is_admin()
  OR reviewer_id = public.get_my_reviewer_id()
  OR EXISTS (
    SELECT 1 FROM public.team_members tm
    WHERE tm.student_id = public.students.id AND tm.is_active = TRUE
      AND public.reviewer_can_access_team(tm.team_id)
  )
  OR EXISTS (
    SELECT 1 FROM public.team_members tm1
    JOIN public.team_members tm2 ON tm1.team_id = tm2.team_id
    WHERE tm1.student_id = public.students.id AND tm2.student_id = public.get_my_student_id()
      AND tm1.is_active = TRUE AND tm2.is_active = TRUE
  )
);
CREATE POLICY "students_update_own" ON public.students FOR UPDATE USING (auth_user_id = auth.uid() OR public.is_admin());
CREATE POLICY "students_admin_all" ON public.students FOR ALL USING (public.is_admin());

-- Teams & Team Members
CREATE POLICY "teams_select" ON public.teams FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(id) OR public.student_in_team(id)
);
CREATE POLICY "teams_admin_all" ON public.teams FOR ALL USING (public.is_admin());

CREATE POLICY "team_members_select" ON public.team_members FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)
);
CREATE POLICY "team_members_admin_all" ON public.team_members FOR ALL USING (public.is_admin());

-- Projects
CREATE POLICY "projects_select" ON public.projects FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)
);
CREATE POLICY "projects_update_leader" ON public.projects FOR UPDATE USING (
  public.is_admin() OR EXISTS (
    SELECT 1 FROM public.team_members tm JOIN public.students s ON s.id = tm.student_id
    WHERE tm.team_id = public.projects.team_id AND tm.is_active = TRUE AND tm.is_leader = TRUE AND s.auth_user_id = auth.uid()
  )
);
CREATE POLICY "projects_admin_all" ON public.projects FOR ALL USING (public.is_admin());

-- Stages & Criteria
CREATE POLICY "stages_select_auth" ON public.review_stages FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "stages_admin_all" ON public.review_stages FOR ALL USING (public.is_admin());
CREATE POLICY "criteria_select_auth" ON public.evaluation_criteria FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "criteria_admin_all" ON public.evaluation_criteria FOR ALL USING (public.is_admin());

-- Common Review Schedules (Draft hidden from students!)
CREATE POLICY "schedules_select" ON public.review_schedules FOR SELECT USING (
  public.is_admin()
  OR reviewer_id = public.get_my_reviewer_id()
  OR (
    status = 'published' AND reviewer_id = (
      SELECT s.reviewer_id FROM public.students s WHERE s.auth_user_id = auth.uid()
    )
  )
);
CREATE POLICY "schedules_write" ON public.review_schedules FOR ALL USING (
  public.is_admin() OR reviewer_id = public.get_my_reviewer_id()
);

-- Evaluations & Individual Marks (Draft hidden from students; student only sees OWN marks!)
CREATE POLICY "evals_select" ON public.evaluations FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR (public.student_in_team(team_id) AND status = 'published')
);
CREATE POLICY "evals_write" ON public.evaluations FOR ALL USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id)
);

CREATE POLICY "marks_select" ON public.evaluation_marks FOR SELECT USING (
  public.is_admin()
  OR public.reviewer_can_access_team(team_id)
  OR (student_id = public.get_my_student_id() AND is_published = TRUE)
);
CREATE POLICY "marks_write" ON public.evaluation_marks FOR ALL USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id)
);

CREATE POLICY "eval_history_select" ON public.evaluation_history FOR SELECT USING (
  public.is_admin() OR EXISTS (
    SELECT 1 FROM public.evaluations e WHERE e.id = evaluation_id AND public.reviewer_can_access_team(e.team_id)
  )
);

-- Attendance, Instructions, Tasks, Submissions
CREATE POLICY "attendance_select" ON public.attendance FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR student_id = public.get_my_student_id()
);
CREATE POLICY "attendance_write" ON public.attendance FOR ALL USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id)
);

CREATE POLICY "instructions_select" ON public.instructions FOR SELECT USING (
  public.is_admin() OR team_id IS NULL OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)
);
CREATE POLICY "instructions_write" ON public.instructions FOR ALL USING (
  public.is_admin() OR (team_id IS NOT NULL AND public.reviewer_can_access_team(team_id))
);
CREATE POLICY "instructions_ack" ON public.instructions FOR UPDATE USING (public.student_in_team(team_id));

CREATE POLICY "tasks_select" ON public.tasks FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)
);
CREATE POLICY "tasks_write" ON public.tasks FOR INSERT WITH CHECK (public.is_admin() OR public.reviewer_can_access_team(team_id));
CREATE POLICY "tasks_update" ON public.tasks FOR UPDATE USING (public.is_admin() OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id));
CREATE POLICY "tasks_delete" ON public.tasks FOR DELETE USING (public.is_admin() OR public.reviewer_can_access_team(team_id));

CREATE POLICY "submissions_select" ON public.submissions FOR SELECT USING (
  public.is_admin() OR public.reviewer_can_access_team(team_id) OR public.student_in_team(team_id)
);
CREATE POLICY "submissions_insert" ON public.submissions FOR INSERT WITH CHECK (public.is_admin() OR public.student_in_team(team_id));
CREATE POLICY "submissions_update" ON public.submissions FOR UPDATE USING (public.is_admin() OR public.reviewer_can_access_team(team_id));

-- Notifications, Tickets, Audit, Settings
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "notifications_update" ON public.notifications FOR UPDATE USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "notifications_insert" ON public.notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "tickets_select" ON public.support_tickets FOR SELECT USING (created_by = auth.uid() OR public.is_admin());
CREATE POLICY "tickets_insert" ON public.support_tickets FOR INSERT WITH CHECK (created_by = auth.uid());
CREATE POLICY "tickets_update" ON public.support_tickets FOR UPDATE USING (public.is_admin() OR created_by = auth.uid());

CREATE POLICY "ticket_msgs_select" ON public.support_ticket_messages FOR SELECT USING (
  public.is_admin() OR EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.created_by = auth.uid() AND is_internal = FALSE)
);
CREATE POLICY "ticket_msgs_insert" ON public.support_ticket_messages FOR INSERT WITH CHECK (
  public.is_admin() OR (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.created_by = auth.uid()))
);

CREATE POLICY "audit_select_admin" ON public.audit_logs FOR SELECT USING (public.is_admin());
CREATE POLICY "audit_insert_auth" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "settings_select_auth" ON public.portal_settings FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "settings_admin_all" ON public.portal_settings FOR ALL USING (public.is_admin());

-- ============================================================================
-- STORAGE: PRIVATE BUCKET FOR REVIEW PDFs
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('review-documents', 'review-documents', FALSE, 15728640, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "review_docs_select" ON storage.objects FOR SELECT USING (
  bucket_id = 'review-documents' AND (
    public.is_admin()
    OR public.student_in_team((storage.foldername(name))[1]::uuid)
    OR public.reviewer_can_access_team((storage.foldername(name))[1]::uuid)
  )
);
CREATE POLICY "review_docs_insert" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'review-documents' AND (
    public.is_admin() OR public.student_in_team((storage.foldername(name))[1]::uuid)
  )
);
CREATE POLICY "review_docs_delete" ON storage.objects FOR DELETE USING (
  bucket_id = 'review-documents' AND public.is_admin()
);

-- Enable Realtime notifications (idempotent)
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.support_ticket_messages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
