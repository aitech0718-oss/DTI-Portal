import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Edit3, FileSpreadsheet, PlusCircle, XCircle } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { exportToExcel, formatDate } from '../../lib/exportUtils';
import { getEnrichedTeams, reviewPaperPublication, submitPaperPublication } from '../../services/portalService';
import type { PaperPublication } from '../../types/portal';
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, EmptyState, INPUT_CLS, Modal, SectionHeader } from '../ui/Primitives';

export function PaperPublicationsPage({ role }: { role: 'student' | 'reviewer' | 'coordinator' | 'admin' }) {
  const { session, db, refresh, notify } = usePortal();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Student submit/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [paperTitle, setPaperTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [pubType, setPubType] = useState<PaperPublication['publication_type']>('Conference');
  const [pubStatus, setPubStatus] = useState<PaperPublication['publication_status']>('Submitted');
  const [doi, setDoi] = useState('');
  const [pubDate, setPubDate] = useState('');
  const [saving, setSaving] = useState(false);

  // Reviewer/Admin verify/reject modal
  const [reviewingPaper, setReviewingPaper] = useState<PaperPublication | null>(null);
  const [remarks, setRemarks] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const teams = useMemo(() => (db ? getEnrichedTeams(db) : []), [db]);
  const myTeam = useMemo(() => {
    if (!session?.student) return null;
    return teams.find((t) => t.members.some((m) => m.student.id === session.student!.id)) ?? null;
  }, [teams, session?.student]);

  const papers = useMemo(() => {
    if (!db) return [];
    const all = db.paper_publications ?? [];
    const q = search.trim().toLowerCase();

    return all
      .filter((p) => {
        if (role === 'student') {
          return myTeam ? p.team_id === myTeam.team.id : false;
        }
        if (role === 'reviewer' && session?.reviewer) {
          const tm = teams.find((t) => t.team.id === p.team_id);
          const revId = session.reviewer.id;
          if (!tm) return false;
          if (tm.team.assigned_reviewer_id !== revId && !tm.members.some((m) => m.student.reviewer_id === revId)) {
            return false;
          }
        }
        if (statusFilter !== 'ALL' && p.verification_status !== statusFilter) return false;
        if (!q) return true;
        const tm = teams.find((t) => t.team.id === p.team_id);
        return (
          p.paper_title.toLowerCase().includes(q) ||
          p.journal_or_conference.toLowerCase().includes(q) ||
          (tm?.team.team_name ?? '').toLowerCase().includes(q) ||
          (tm?.team.final_team_id ?? tm?.team.team_code ?? '').toLowerCase().includes(q)
        );
      })
      .map((p) => ({
        paper: p,
        team: teams.find((t) => t.team.id === p.team_id) ?? null,
      }));
  }, [db, role, myTeam, session?.reviewer, teams, search, statusFilter]);

  if (!session || !db) return null;

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Research & Publications"
        title={`Paper Publications (${papers.length})`}
        subtitle={
          role === 'student'
            ? 'Submit conference/journal paper details for your team and track reviewer verification.'
            : role === 'reviewer'
            ? 'Verify or request revision on paper publications submitted by your assigned teams.'
            : 'Monitor paper publication submissions and verification status across all teams.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {role === 'student' && myTeam && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setPaperTitle('');
                  setVenue('');
                  setPubType('Conference');
                  setPubStatus('Submitted');
                  setDoi('');
                  setPubDate('');
                  setModalOpen(true);
                }}
                className={BTN_PRIMARY}
              >
                <PlusCircle className="w-4 h-4" /> Submit Paper
              </button>
            )}
            {role !== 'student' && (
              <>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search paper, team, ID..."
                  className={`${INPUT_CLS} w-full sm:w-52 py-1.5`}
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="pending_verification">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    exportToExcel(
                      'REC_DTI_Paper_Publications',
                      'Paper Publications',
                      [
                        { header: 'Team ID', key: 'team_id' },
                        { header: 'Team Name', key: 'team_name' },
                        { header: 'Paper Title', key: 'title' },
                        { header: 'Journal / Conference', key: 'venue' },
                        { header: 'Type', key: 'type' },
                        { header: 'Publication Status', key: 'pub_status' },
                        { header: 'Verification', key: 'ver_status' },
                        { header: 'DOI / Link', key: 'doi' },
                      ],
                      papers.map(({ paper, team }) => ({
                        team_id: team?.team.final_team_id ?? team?.team.team_code ?? '—',
                        team_name: team?.team.team_name ?? '—',
                        title: paper.paper_title,
                        venue: paper.journal_or_conference,
                        type: paper.publication_type,
                        pub_status: paper.publication_status,
                        ver_status: paper.verification_status.replace(/_/g, ' '),
                        doi: paper.doi_or_link || '—',
                      }))
                    );
                    notify('Exported Paper Publications to Excel!', 'success');
                  }}
                  className={BTN_OUTLINE}
                >
                  <FileSpreadsheet className="w-4 h-4" /> Export Excel
                </button>
              </>
            )}
          </div>
        }
      />

      {role === 'student' && !myTeam ? (
        <EmptyState
          icon={<BookOpen className="w-5 h-5" />}
          title="Form a Team First"
          description="Create or join a team before submitting a paper publication."
        />
      ) : papers.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-5 h-5" />}
          title="No Paper Publications Yet"
          description={
            role === 'student'
              ? 'Click "Submit Paper" to record your conference or journal paper for reviewer verification.'
              : 'No paper publication submissions match the current filter.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {papers.map(({ paper, team }) => (
            <Card key={paper.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {team && <Badge tone="primary" mono>{team.team.final_team_id ?? team.team.team_code}</Badge>}
                    <Badge tone="neutral">{paper.publication_type}</Badge>
                    <Badge tone="neutral">{paper.publication_status}</Badge>
                  </div>
                  <Badge
                    tone={
                      paper.verification_status === 'verified'
                        ? 'success'
                        : paper.verification_status === 'rejected'
                        ? 'error'
                        : 'warning'
                    }
                  >
                    {paper.verification_status === 'verified'
                      ? 'Verified'
                      : paper.verification_status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Verification'}
                  </Badge>
                </div>

                <h2 className="font-headline text-title-md text-on-surface">{paper.paper_title}</h2>
                <p className="font-body text-body-sm text-on-surface-muted">{paper.journal_or_conference}</p>
                {team && (
                  <p className="font-label text-[12px] text-primary">
                    Team: {team.team.team_name} {team.reviewer ? `• Reviewer: ${team.reviewer.faculty_name}` : ''}
                  </p>
                )}
                {paper.doi_or_link && (
                  <p className="font-mono text-[11px] text-primary break-all">{paper.doi_or_link}</p>
                )}
                {paper.published_date && (
                  <p className="font-mono text-[11px] text-on-surface-muted">Date: {formatDate(paper.published_date)}</p>
                )}
                {paper.reviewer_remarks && (
                  <p className="font-body text-[12px] text-on-surface bg-surface-canvas px-3 py-2 rounded-lg border border-outline-subtle">
                    <strong>Remarks:</strong> {paper.reviewer_remarks}
                  </p>
                )}
              </div>

              <div className="pt-2.5 border-t border-outline-subtle flex flex-wrap justify-end gap-2">
                {role === 'student' && paper.verification_status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(paper.id);
                      setPaperTitle(paper.paper_title);
                      setVenue(paper.journal_or_conference);
                      setPubType(paper.publication_type);
                      setPubStatus(paper.publication_status);
                      setDoi(paper.doi_or_link);
                      setPubDate(paper.published_date ?? '');
                      setModalOpen(true);
                    }}
                    className={BTN_OUTLINE}
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit / Resubmit
                  </button>
                )}
                {(role === 'reviewer' || role === 'admin') && paper.verification_status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewingPaper(paper);
                      setRemarks('');
                    }}
                    className={BTN_PRIMARY}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Review &amp; Verify
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Student Submit/Edit Paper Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Update Paper Publication' : 'Submit Paper Publication'}
        subtitle={`Team: ${myTeam?.team.team_name ?? ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!myTeam) return;
            setSaving(true);
            try {
              await submitPaperPublication(session, myTeam.team.id, {
                id: editingId ?? undefined,
                paper_title: paperTitle,
                journal_or_conference: venue,
                publication_type: pubType,
                publication_status: pubStatus,
                doi_or_link: doi,
                published_date: pubDate || null,
              });
              setModalOpen(false);
              await refresh();
              notify('Paper publication submitted for reviewer verification!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to save paper publication.', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <input required value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} placeholder="Paper Title *" className={INPUT_CLS} />
          <input required value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Journal / Conference Name *" className={INPUT_CLS} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={pubType} onChange={(e) => setPubType(e.target.value as typeof pubType)} className={INPUT_CLS}>
              <option value="Conference">Conference</option>
              <option value="Journal">Journal</option>
              <option value="Book Chapter">Book Chapter</option>
              <option value="Patent">Patent</option>
              <option value="Preprint">Preprint</option>
            </select>
            <select value={pubStatus} onChange={(e) => setPubStatus(e.target.value as typeof pubStatus)} className={INPUT_CLS}>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Accepted">Accepted</option>
              <option value="Published">Published</option>
            </select>
          </div>
          <input value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="DOI / Publication Link (optional)" className={INPUT_CLS} />
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Published / Expected Date</span>
            <input type="date" value={pubDate} onChange={(e) => setPubDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Submitting...' : 'Submit for Verification'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reviewer / Admin Verify or Reject Paper Modal */}
      <Modal
        open={Boolean(reviewingPaper)}
        onClose={() => setReviewingPaper(null)}
        title="Verify Paper Publication"
        subtitle={reviewingPaper?.paper_title ?? ''}
      >
        {reviewingPaper && (
          <div className="flex flex-col gap-3">
            <p className="font-body text-body-sm text-on-surface-muted">
              {reviewingPaper.journal_or_conference} • {reviewingPaper.publication_type} ({reviewingPaper.publication_status})
            </p>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Verification comments (required if rejecting)..."
              className={INPUT_CLS}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={async () => {
                  if (!remarks.trim()) {
                    notify('Please enter remarks when rejecting a paper publication.', 'error');
                    return;
                  }
                  setReviewBusy(true);
                  try {
                    await reviewPaperPublication(session, reviewingPaper.id, reviewingPaper.team_id, 'rejected', remarks);
                    setReviewingPaper(null);
                    await refresh();
                    notify('Paper publication rejected with remarks.', 'info');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  } finally {
                    setReviewBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-error-container text-error font-label text-[12px]"
              >
                <XCircle className="w-4 h-4" /> Reject
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={async () => {
                  setReviewBusy(true);
                  try {
                    await reviewPaperPublication(session, reviewingPaper.id, reviewingPaper.team_id, 'verified', remarks);
                    setReviewingPaper(null);
                    await refresh();
                    notify('Paper publication verified!', 'success');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  } finally {
                    setReviewBusy(false);
                  }
                }}
                className={BTN_PRIMARY}
              >
                <CheckCircle2 className="w-4 h-4" /> Verify Paper
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
