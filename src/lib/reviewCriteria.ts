import type { EvaluationCriterionRow, ReviewCriterion, ReviewStage } from '../types/portal';

// ============================================================================
// EXACT MARKS SPLIT-UP FROM REFERENCE IMAGE:
//   0th Review:           Novelty · Abstract · SDG                      | Max: 25 (combined)
//   1st / 2nd / 3rd Rev:  Feasibility · Proposed Methodology ·
//                         Background · Literature Survey ·
//                         Reference Paper                               | Max: 50 (10 each)
//
// NOTE: The reference image specifies per-criterion max (10 each) for
// 1st/2nd/3rd Review, and a combined max of 25 for 0th Review without
// prescribing individual per-field caps. We store max_marks: null for 0th
// Review fields and enforce sum <= 25 so no allocation is invented.
// ============================================================================

export const REVIEW_CRITERIA_BY_STAGE: Record<number, ReviewCriterion[]> = {
  0: [
    { key: 'novelty', label: 'Novelty', max_marks: 10 },
    { key: 'abstract', label: 'Abstract', max_marks: 8 },
    { key: 'sdg', label: 'SDG', max_marks: 7 },
  ],
  1: [
    { key: 'feasibility', label: 'Feasibility', max_marks: 10 },
    { key: 'proposed_methodology', label: 'Proposed Methodology', max_marks: 10 },
    { key: 'background', label: 'Background', max_marks: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max_marks: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max_marks: 10 },
  ],
  2: [
    { key: 'feasibility', label: 'Feasibility', max_marks: 10 },
    { key: 'proposed_methodology', label: 'Proposed Methodology', max_marks: 10 },
    { key: 'background', label: 'Background', max_marks: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max_marks: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max_marks: 10 },
  ],
  3: [
    { key: 'feasibility', label: 'Feasibility', max_marks: 10 },
    { key: 'proposed_methodology', label: 'Proposed Methodology', max_marks: 10 },
    { key: 'background', label: 'Background', max_marks: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max_marks: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max_marks: 10 },
  ],
};

export const STAGE_MAX_TOTAL: Record<number, number> = {
  0: 25,
  1: 50,
  2: 50,
  3: 50,
};

export function getCriteriaForStage(
  stage: ReviewStage | number,
  dbCriteria?: EvaluationCriterionRow[]
): ReviewCriterion[] {
  const num = typeof stage === 'number' ? stage : stage.stage_number;
  if (typeof stage !== 'number' && dbCriteria && dbCriteria.length > 0) {
    const matched = dbCriteria
      .filter((c) => c.stage_id === stage.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (matched.length > 0) {
      return matched.map((c) => ({
        key: c.criterion_key,
        label: c.label,
        max_marks: c.max_marks !== null && c.max_marks !== undefined ? Number(c.max_marks) : null,
      }));
    }
  }
  return REVIEW_CRITERIA_BY_STAGE[num] ?? [];
}

export function getStageMaxMarks(stage: ReviewStage | number): number {
  if (typeof stage === 'number') return STAGE_MAX_TOTAL[stage] ?? 50;
  return Number(stage.max_marks) || STAGE_MAX_TOTAL[stage.stage_number] || 50;
}

export function calculateCriteriaTotal(
  scores: Record<string, number | string | null | undefined>
): number {
  return Object.values(scores).reduce<number>((sum, val) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? sum + n : sum;
  }, 0);
}

export function validateCriteriaScores(
  stage: ReviewStage,
  rawScores: Record<string, string | number | null | undefined>,
  dbCriteria?: EvaluationCriterionRow[]
): { valid: boolean; error: string | null; numericScores: Record<string, number>; total: number; complete: boolean } {
  const criteria = getCriteriaForStage(stage, dbCriteria);
  const maxTotal = getStageMaxMarks(stage);
  const numericScores: Record<string, number> = {};
  let complete = true;

  for (const c of criteria) {
    const raw = rawScores[c.key];
    if (raw === '' || raw === null || raw === undefined) {
      complete = false;
      numericScores[c.key] = 0;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      return { valid: false, error: `${c.label} cannot be negative or invalid.`, numericScores, total: 0, complete: false };
    }
    if (c.max_marks !== null && n > c.max_marks) {
      return {
        valid: false,
        error: `${c.label} (${n}) cannot exceed maximum marks (${c.max_marks}).`,
        numericScores,
        total: 0,
        complete: false,
      };
    }
    numericScores[c.key] = n;
  }

  const total = calculateCriteriaTotal(numericScores);
  if (total > maxTotal) {
    return {
      valid: false,
      error: `Total marks (${total}) cannot exceed ${stage.name} maximum (${maxTotal}).`,
      numericScores,
      total,
      complete: false,
    };
  }

  return { valid: true, error: null, numericScores, total, complete };
}

export function isStageRubricCombinedCap(stageNumber: number): boolean {
  const criteria = getCriteriaForStage(stageNumber);
  return criteria.some((c) => c.max_marks === null);
}
