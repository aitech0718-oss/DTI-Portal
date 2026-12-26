-- ============================================================================
-- REC Design Thinking and Innovation Portal (GE23627, 2026-2027)
-- Structural Seed ONLY (No hardcoded mock students, faculty, or marks!)
-- Actual 315 students and 5 reviewers are imported via scripts/import_dti_data.mjs
-- ============================================================================

INSERT INTO public.review_stages (stage_number, name, subtitle, max_marks, default_deadline, description, required_files)
VALUES
  (0, '0th Review', 'Concept Screening', 25, '2027-01-20',
   'Novelty, Abstract, and SDG alignment (combined max: 25 marks).',
   '["Literature Survey", "Review Report"]'::jsonb),
  (1, '1st Review', 'Methodology & Survey', 50, '2027-02-20',
   'Feasibility, Proposed Methodology, Background, Literature Survey, and Reference Paper (10 marks each).',
   '["Review PDF"]'::jsonb),
  (2, '2nd Review', 'Design & Progress', 50, '2027-03-18',
   'Feasibility, Proposed Methodology, Background, Literature Survey, and Reference Paper (10 marks each).',
   '["Review PDF"]'::jsonb),
  (3, '3rd Review', 'Final Evaluation', 50, '2027-04-15',
   'Feasibility, Proposed Methodology, Background, Literature Survey, and Reference Paper (10 marks each).',
   '["Review PDF", "Final Report"]'::jsonb)
ON CONFLICT (stage_number) DO UPDATE SET
  name = EXCLUDED.name,
  subtitle = EXCLUDED.subtitle,
  max_marks = EXCLUDED.max_marks,
  description = EXCLUDED.description,
  required_files = EXCLUDED.required_files;

-- Exact evaluation criteria matching reference image
INSERT INTO public.evaluation_criteria (stage_id, criterion_key, label, max_marks, sort_order)
SELECT s.id, c.k, c.lbl, c.mx, c.ord
FROM public.review_stages s
JOIN (VALUES
  (0, 'novelty', 'Novelty', NULL::numeric, 1),
  (0, 'abstract', 'Abstract', NULL::numeric, 2),
  (0, 'sdg', 'SDG', NULL::numeric, 3),
  (1, 'feasibility', 'Feasibility', 10::numeric, 1),
  (1, 'proposed_methodology', 'Proposed Methodology', 10::numeric, 2),
  (1, 'background', 'Background', 10::numeric, 3),
  (1, 'literature_survey', 'Literature Survey', 10::numeric, 4),
  (1, 'reference_paper', 'Reference Paper', 10::numeric, 5),
  (2, 'feasibility', 'Feasibility', 10::numeric, 1),
  (2, 'proposed_methodology', 'Proposed Methodology', 10::numeric, 2),
  (2, 'background', 'Background', 10::numeric, 3),
  (2, 'literature_survey', 'Literature Survey', 10::numeric, 4),
  (2, 'reference_paper', 'Reference Paper', 10::numeric, 5),
  (3, 'feasibility', 'Feasibility', 10::numeric, 1),
  (3, 'proposed_methodology', 'Proposed Methodology', 10::numeric, 2),
  (3, 'background', 'Background', 10::numeric, 3),
  (3, 'literature_survey', 'Literature Survey', 10::numeric, 4),
  (3, 'reference_paper', 'Reference Paper', 10::numeric, 5)
) AS c(stage_num, k, lbl, mx, ord) ON s.stage_number = c.stage_num
ON CONFLICT (stage_id, criterion_key) DO UPDATE SET
  label = EXCLUDED.label,
  max_marks = EXCLUDED.max_marks,
  sort_order = EXCLUDED.sort_order;

INSERT INTO public.portal_settings (key, value, description)
VALUES
  ('portal_identity', '{"college":"Rajalakshmi Engineering College","department":"Information Technology","subject":"Design Thinking and Innovation","subject_code":"GE23627","semester":6,"academic_year":"2026-2027"}'::jsonb, 'Official portal metadata'),
  ('team_formation', '{"default_capacity":2,"max_override_capacity":6,"locked":false}'::jsonb, 'Default team capacity and global formation lock'),
  ('auth_policy', '{"force_first_login_change":true}'::jsonb, 'Mandatory first-login password change policy')
ON CONFLICT (key) DO NOTHING;
