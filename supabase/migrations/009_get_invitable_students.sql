-- ============================================================================
-- Migration 009: RPC to list invitable students within the same assigned reviewer
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_invitable_students()
RETURNS TABLE (
  id UUID,
  student_name TEXT,
  roll_number TEXT,
  email TEXT,
  section TEXT,
  bucket TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.student_name, s.roll_number, s.email, s.section, s.bucket
  FROM public.students s
  CROSS JOIN (
    SELECT st.id AS my_id, st.reviewer_id AS my_rev_id
    FROM public.students st
    WHERE st.auth_user_id = auth.uid()
    LIMIT 1
  ) me
  WHERE me.my_rev_id IS NOT NULL
    AND s.reviewer_id = me.my_rev_id
    AND s.id <> me.my_id
    AND s.account_status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.student_id = s.id AND tm.is_active = TRUE
    )
  ORDER BY s.roll_number ASC;
$$;
