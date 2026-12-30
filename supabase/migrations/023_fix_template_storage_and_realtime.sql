-- 023: Fix template storage RLS policies & enable Supabase Realtime across all portal tables

-- 1. Fix storage.objects policies for 'review-documents' bucket so 'templates/*' paths work cleanly
-- (Previous policies attempted (storage.foldername(name))[1]::uuid which failed when folder was 'templates')
DROP POLICY IF EXISTS "review_docs_select" ON storage.objects;
CREATE POLICY "review_docs_select" ON storage.objects FOR SELECT USING (
  bucket_id = 'review-documents' AND (
    public.is_admin()
    OR public.is_coordinator()
    OR ((storage.foldername(name))[1] = 'templates' AND auth.role() = 'authenticated')
    OR (
      (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND (
        public.student_in_team((storage.foldername(name))[1]::uuid)
        OR public.reviewer_can_access_team((storage.foldername(name))[1]::uuid)
      )
    )
  )
);

DROP POLICY IF EXISTS "review_docs_insert" ON storage.objects;
CREATE POLICY "review_docs_insert" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'review-documents' AND (
    public.is_admin()
    OR (
      (storage.foldername(name))[1] = 'templates'
      AND (public.is_coordinator() OR public.get_my_role() = 'reviewer')
    )
    OR (
      (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.student_in_team((storage.foldername(name))[1]::uuid)
    )
  )
);

DROP POLICY IF EXISTS "review_docs_delete" ON storage.objects;
CREATE POLICY "review_docs_delete" ON storage.objects FOR DELETE USING (
  bucket_id = 'review-documents' AND (
    public.is_admin()
    OR (
      (storage.foldername(name))[1] = 'templates'
      AND (public.is_coordinator() OR public.get_my_role() = 'reviewer')
    )
    OR (
      (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.student_in_team((storage.foldername(name))[1]::uuid)
    )
  )
);

-- 2. Enable Supabase Realtime on all portal tables (idempotent)
DO $$
DECLARE
  t text;
  tbls text[] := ARRAY[
    'profiles',
    'reviewers',
    'students',
    'teams',
    'team_members',
    'team_invitations',
    'projects',
    'review_stages',
    'evaluation_criteria',
    'review_schedules',
    'evaluations',
    'evaluation_marks',
    'evaluation_history',
    'attendance',
    'instructions',
    'tasks',
    'submissions',
    'notifications',
    'support_tickets',
    'support_ticket_messages',
    'audit_logs',
    'portal_settings',
    'project_verification_history',
    'maintenance_settings',
    'maintenance_allowed_users',
    'other_dept_member_requests',
    'paper_publications',
    'review_templates',
    'sdg_submissions'
  ];
BEGIN
  FOREACH t IN ARRAY tbls LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    WHEN undefined_table THEN
      NULL;
    END;
  END LOOP;
END $$;
