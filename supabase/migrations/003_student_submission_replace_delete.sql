-- ============================================================================
-- Migration 003: Student submission replace/delete policies & 0th review split (10/8/7)
-- ============================================================================

-- 1. Allow students in the team to update/replace or delete their own non-verified submissions
DROP POLICY IF EXISTS "submissions_update_student" ON public.submissions;
CREATE POLICY "submissions_update_student" ON public.submissions
  FOR UPDATE USING (
    public.student_in_team(team_id) AND status <> 'verified'
  );

DROP POLICY IF EXISTS "submissions_delete_student" ON public.submissions;
CREATE POLICY "submissions_delete_student" ON public.submissions
  FOR DELETE USING (
    public.is_admin() OR (public.student_in_team(team_id) AND status <> 'verified')
  );

-- 2. Allow students in the team to delete their old storage objects when replacing/deleting
DROP POLICY IF EXISTS "review_docs_delete" ON storage.objects;
CREATE POLICY "review_docs_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'review-documents' AND (
      public.is_admin()
      OR public.student_in_team((storage.foldername(name))[1]::uuid)
    )
  );

-- 3. Update 0th Review criteria max_marks to 10 / 8 / 7 (Novelty 10, Abstract 8, SDG 7)
UPDATE public.evaluation_criteria ec
SET max_marks = CASE ec.criterion_key
  WHEN 'novelty' THEN 10
  WHEN 'abstract' THEN 8
  WHEN 'sdg' THEN 7
  ELSE ec.max_marks
END
FROM public.review_stages rs
WHERE ec.stage_id = rs.id
  AND rs.stage_number = 0
  AND ec.criterion_key IN ('novelty', 'abstract', 'sdg');
