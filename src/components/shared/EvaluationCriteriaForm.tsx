import React from 'react';
import {
  calculateCriteriaTotal,
  getCriteriaForStage,
  getStageMaxMarks,
  isStageRubricCombinedCap,
} from '../../lib/reviewCriteria';
import { usePortal } from '../../context/PortalContext';
import type { ReviewStage } from '../../types/portal';
import { Badge, Card, INPUT_CLS } from '../ui/Primitives';

interface EvaluationCriteriaFormProps {
  studentName: string;
  registerNumber: string;
  roleLabel: string;
  stage: ReviewStage;
  criteriaScores: Record<string, string>;
  feedback: string;
  hideFeedback?: boolean;
  statusBadge?: React.ReactNode;
  onCriterionChange: (criterionKey: string, value: string) => void;
  onFeedbackChange: (value: string) => void;
}

/**
 * Reusable criterion-wise evaluation card per individual student.
 * Reproduces exact rubric from reference image:
 *   0th Review: Novelty · Abstract · SDG (combined max 25)
 *   1st/2nd/3rd: Feasibility · Proposed Methodology · Background · Literature Survey · Reference Paper (10 each, total 50)
 * Structured cleanly for direct future Supabase persistence.
 */
export function EvaluationCriteriaForm({
  studentName,
  registerNumber,
  roleLabel,
  stage,
  criteriaScores,
  feedback,
  hideFeedback = false,
  statusBadge,
  onCriterionChange,
  onFeedbackChange,
}: EvaluationCriteriaFormProps) {
  const { db } = usePortal();
  const criteria = getCriteriaForStage(stage, db?.evaluation_criteria);
  const maxTotal = getStageMaxMarks(stage);
  const combinedCap = isStageRubricCombinedCap(stage.stage_number);
  const total = calculateCriteriaTotal(criteriaScores);
  const exceedsTotal = total > maxTotal;

  const handleInputChange = (key: string, maxForCriterion: number | null, raw: string) => {
    if (raw === '') {
      onCriterionChange(key, '');
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num)) return;
    if (num < 0) {
      onCriterionChange(key, '0');
      return;
    }
    const cap = maxForCriterion ?? maxTotal;
    if (num > cap) {
      onCriterionChange(key, String(cap));
      return;
    }
    onCriterionChange(key, raw);
  };

  return (
    <Card className="p-4 sm:p-5 flex flex-col gap-3.5 h-full">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-outline-subtle">
        <div className="min-w-0">
          <h3 className="font-headline text-title-md text-on-surface truncate">{studentName}</h3>
          <p className="font-mono text-mono-sm text-primary mt-0.5">
            {registerNumber} • {roleLabel}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {statusBadge}
          <Badge tone={exceedsTotal ? 'error' : 'primary'} mono>
            {stage.name}
          </Badge>
        </div>
      </div>

      {combinedCap && (
        <p className="font-body text-[12px] text-on-surface-muted bg-surface-canvas border border-outline-subtle rounded-md px-3 py-1.5">
          Combined maximum for {stage.name} is <strong className="text-on-surface">{maxTotal} marks</strong> across Novelty, Abstract, and SDG.
        </p>
      )}

      <div className="flex flex-col gap-2">
        {criteria.map((c) => {
          const val = criteriaScores[c.key] ?? '';
          const num = Number(val);
          const hasErr =
            val !== '' &&
            (Number.isNaN(num) || num < 0 || (c.max_marks !== null && num > c.max_marks));

          const handleInputChange = (key: string, maxForCriterion: number | null, raw: string) => {
    if (raw === '') {
      onCriterionChange(key, '');
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num)) return;
    if (num < 0) {
      onCriterionChange(key, '0');
      return;
    }
    const cap = maxForCriterion ?? maxTotal;
    if (num > cap) {
      onCriterionChange(key, String(cap));
      return;
    }
    onCriterionChange(key, raw);
  };

  return (
            <div
              key={c.key}
              className="grid grid-cols-12 items-center gap-2 px-3 py-2 rounded-md bg-surface-canvas border border-outline-subtle"
            >
              <label
                htmlFor={`${registerNumber}-${c.key}`}
                className="col-span-7 sm:col-span-8 font-label text-body-sm font-bold text-on-surface"
              >
                {c.label}
              </label>
              <div className="col-span-5 sm:col-span-4 flex items-center justify-end gap-1.5">
                <input
                  id={`${registerNumber}-${c.key}`}
                  type="number"
                  min={0}
                  max={c.max_marks ?? maxTotal}
                  step="0.5"
                  value={val}
                  onChange={(e) => handleInputChange(c.key, c.max_marks, e.target.value)}
                  placeholder="0"
                  className={`w-20 px-2.5 py-1 text-right rounded-md border font-mono text-mono-sm tabular-nums focus:outline-none focus:ring-2 ${
                    hasErr
                      ? 'border-error bg-error-container/40 text-error focus:ring-error/25'
                      : 'border-outline bg-surface text-on-surface focus:border-primary focus:ring-primary/20'
                  }`}
                />
                <span className="font-mono text-[11px] text-on-surface-muted w-9 text-left tabular-nums">
                  {c.max_marks !== null ? `/ ${c.max_marks}` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Auto-calculated Total */}
      <div
        className={`flex items-center justify-between px-3.5 py-2.5 rounded-md border ${
          exceedsTotal
            ? 'bg-error-container border-error/30 text-on-error-container'
            : 'bg-primary-container/60 border-primary/20 text-on-primary-container'
        }`}
      >
        <span className="font-label text-label-sm uppercase">Calculated Total</span>
        <span className="font-headline text-headline-md tabular-nums">
          {Number.isInteger(total) ? total : total.toFixed(1)} / {maxTotal}
        </span>
      </div>
      {exceedsTotal && (
        <p className="font-body text-body-sm text-error">
          Total marks ({total}) exceed the maximum allowed ({maxTotal}). Adjust criterion scores.
        </p>
      )}

      {!hideFeedback && (
        <label className="flex flex-col gap-1 mt-auto">
          <span className="font-label text-[12px] text-on-surface-muted uppercase">
            Individual Feedback
          </span>
          <textarea
            rows={2}
            value={feedback}
            onChange={(e) => onFeedbackChange(e.target.value)}
            placeholder="Criterion-specific remarks for this student..."
            className={INPUT_CLS}
          />
        </label>
      )}
    </Card>
  );
}

/** Compact read-only criterion breakdown for Student, Reviewer & Admin views */
export function CriteriaScoreBreakdown({
  stage,
  criteriaScores,
  total,
  maxMarks,
}: {
  stage: ReviewStage;
  criteriaScores: Record<string, number> | null | undefined;
  total: number;
  maxMarks: number;
}) {
  const { db } = usePortal();
  const criteria = getCriteriaForStage(stage, db?.evaluation_criteria);
  return (
    <div className="rounded-md border border-outline-subtle overflow-hidden bg-surface-canvas">
      <div className="divide-y divide-outline-subtle">
        {criteria.map((c) => {
          const val = criteriaScores?.[c.key];
          return (
            <div key={c.key} className="flex items-center justify-between px-3 py-1.5 text-body-sm">
              <span className="text-on-surface-muted">{c.label}</span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {val !== undefined ? val : '—'}
                {c.max_marks !== null ? ` / ${c.max_marks}` : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between px-3 py-2 bg-primary-container/50 border-t border-outline-subtle">
        <span className="font-label text-[12px] uppercase text-on-primary-container">Total</span>
        <span className="font-mono text-mono-md font-semibold text-primary tabular-nums">
          {total} / {maxMarks}
        </span>
      </div>
    </div>
  );
}
