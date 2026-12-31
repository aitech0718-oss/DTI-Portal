import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../../components/layout/PortalShell';
import { CriteriaScoreBreakdown } from '../../components/shared/EvaluationCriteriaForm';
import { TeamProjectTimeline } from '../../components/shared/TeamProjectTimeline';
import { PaperPublicationsPage } from '../../components/shared/PaperPublicationsPage';
import { TemplatesPage } from '../../components/shared/TemplatesPage';
import { NotificationsPage, ProfilePage, SupportTicketsPage } from '../../components/shared/SharedPages';
import { AppBrandLoader } from '../../components/shared/AppBrandLoader';
import {
  Badge,
  BTN_OUTLINE,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  DeptBadge,
  EmptyState,
  getDeptShortCode,
  INPUT_CLS,
  Modal,
  Pagination,
  SectionHeader,
  usePersistedView,
  useViewMode,
  ViewToggle,
} from '../../components/ui/Primitives';
import { usePortal } from '../../context/PortalContext';
import {
  createZipBlob,
  exportToExcel,
  exportToExcelWithLinks,
  exportToPDF,
  exportToPDFWithLinks,
  formatDate,
  formatDateTime,
  resolveSubmissionForExport,
} from '../../lib/exportUtils';
import { getCriteriaForStage } from '../../lib/reviewCriteria';
import {
  adminUpdateStageConfig,
  createReviewStage,
  deleteReviewStage,
  getEnrichedReviewers,
  getEnrichedStudents,
  getEnrichedTeams,
  getSubmissionExportUrl,
  saveCommonScheduleForAllReviewers,
} from '../../services/portalService';
import type { EnrichedTeam, NotificationItem } from '../../types/portal';

const COORDINATOR_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid, keywords: ['home', 'overview'] },
  { id: 'students', label: 'All Students', shortLabel: 'Students', icon: GraduationCap, keywords: ['student', 'roll', 'team formation'] },
  { id: 'teams', label: 'Teams & Projects', shortLabel: 'Teams', icon: Users, keywords: ['team', 'formation', 'project'] },
  { id: 'reviews', label: 'Review Stages & Marks', icon: CalendarClock, keywords: ['stage', 'splits', 'marks', 'add', 'delete'] },
  { id: 'schedules', label: 'Common Review Schedule', icon: Calendar, keywords: ['schedule', 'common', 'date'] },
  { id: 'marks-overview', label: 'Marks Overview', shortLabel: 'Marks', icon: Award, keywords: ['marks', 'overview', 'export'] },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Attendance', icon: UserCheck, keywords: ['present', 'absent'] },
  { id: 'submissions', label: 'Uploaded Files', icon: FileText, keywords: ['pdf', 'documents'] },
  { id: 'templates', label: 'Templates', icon: FileSpreadsheet, keywords: ['template', 'pdf'] },
  { id: 'papers', label: 'Paper Publication', icon: BookOpen, keywords: ['paper', 'journal', 'conference'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, keywords: ['alert'] },
  { id: 'profile', label: 'Profile & Account', icon: User, keywords: ['password'] },
  { id: 'support', label: 'Help & Support', icon: HelpCircle, keywords: ['ticket'] },
];

const PAGE_SIZE = 12;

export function CoordinatorPortal() {
  const { session, db, refresh, notify, openPdfPreview } = usePortal();
  const [activeView, setActiveView] = usePersistedView('coordinator', 'dashboard');
  const [focusedTicketId, setFocusedTicketId] = useState<string | null>(null);

  // Filters
  const [reviewerFilter, setReviewerFilter] = useState('ALL');
  const [stuSearch, setStuSearch] = useState('');
  const [stuPage, setStuPage] = useState(1);
  const [teamSearch, setTeamSearch] = useState('');
  const [teamStatusFilter, setTeamStatusFilter] = useState('ALL');
  const [viewingTeam, setViewingTeam] = useState<EnrichedTeam | null>(null);

  // Marks Overview & Card/Table View Modes (Default Card)
  const [overviewStageId, setOverviewStageId] = useState('');
  const [overviewOrder, setOverviewOrder] = useState<'roll' | 'team'>('roll');
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewViewMode, setOverviewViewMode] = useViewMode('coord_marks_overview', 'card');
  const [revSummaryViewMode, setRevSummaryViewMode] = useViewMode('coord_rev_summary', 'card');
  const [stuViewMode, setStuViewMode] = useViewMode('coord_students', 'card');
  const [attViewMode, setAttViewMode] = useViewMode('coord_attendance', 'card');

  // Attendance state
  const [attStageId, setAttStageId] = useState('');
  const [attSearch, setAttSearch] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState('ALL');

  // Uploaded Files state
  const [subStageId, setSubStageId] = useState('');
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('ALL');
  const [subViewMode, setSubViewMode] = useViewMode('coord_submissions', 'card');
  const [exportingDocs, setExportingDocs] = useState<string | null>(null);

  // Coordinator Common Review Schedule Modal state
  const [schModal, setSchModal] = useState<{
    stageId: string;
    stageName: string;
    date: string;
    startTime: string;
    endTime: string;
    venue: string;
    instructions: string;
  } | null>(null);
  const [savingSch, setSavingSch] = useState(false);

  // Coordinator Review Stage Add / Edit Modal state
  const [editingStageModal, setEditingStageModal] = useState<{
    id: string;
    name: string;
    subtitle: string;
    max_marks: number;
    default_deadline: string;
    stage_number: number;
    criteriaSplits: Array<{ key: string; label: string; max_marks: number }>;
  } | null>(null);
  const [createReviewModal, setCreateReviewModal] = useState<{
    name: string;
    subtitle: string;
    max_marks: number;
    criteriaSplits: Array<{ key: string; label: string; max_marks: number }>;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    venue: string;
    instructions: string;
  } | null>(null);
  const [savingNewReview, setSavingNewReview] = useState(false);

  const openCreateReviewModal = () => {
    const nextNum = stages.length > 0 ? Math.max(...stages.map((s) => s.stage_number)) + 1 : 0;
    const defaultMax = 50;
    setCreateReviewModal({
      name: `${nextNum}th Review`,
      subtitle: '',
      max_marks: defaultMax,
      criteriaSplits: [
        { key: 'feasibility', label: 'Feasibility', max_marks: 10 },
        { key: 'proposed_methodology', label: 'Proposed Methodology', max_marks: 10 },
        { key: 'background', label: 'Background', max_marks: 10 },
        { key: 'literature_survey', label: 'Literature Survey', max_marks: 10 },
        { key: 'reference_paper', label: 'Reference Paper', max_marks: 10 },
      ],
      scheduledDate: new Date().toISOString().slice(0, 10),
      startTime: '09:00 AM',
      endTime: '12:00 PM',
      venue: 'Design Thinking Lab',
      instructions: '',
    });
  };

  const students = useMemo(() => (db ? getEnrichedStudents(db) : []), [db]);
  const reviewers = useMemo(() => (db ? getEnrichedReviewers(db) : []), [db]);
  const teams = useMemo(() => (db ? getEnrichedTeams(db) : []), [db]);
  const stages = useMemo(() => (db ? [...db.review_stages].sort((a, b) => a.stage_number - b.stage_number) : []), [db]);

  if (!db || !session) return null;

  const activeOverviewStage = stages.find((s) => s.id === overviewStageId) ?? stages[0];
  const activeAttStage = stages.find((s) => s.id === attStageId) ?? stages[0];
  const activeSubStage = stages.find((s) => s.id === subStageId) ?? stages[0];

  const filteredStudents = students.filter((s) => {
    if (reviewerFilter !== 'ALL' && s.reviewer?.id !== reviewerFilter) return false;
    const q = stuSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.student.student_name.toLowerCase().includes(q) ||
      s.student.roll_number.toLowerCase().includes(q) ||
      s.student.email.toLowerCase().includes(q) ||
      (s.team?.team_name ?? '').toLowerCase().includes(q) ||
      (s.project?.project_code ?? '').toLowerCase().includes(q) ||
      (s.reviewer?.faculty_name ?? '').toLowerCase().includes(q)
    );
  });
  const totalStudentPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((stuPage - 1) * PAGE_SIZE, stuPage * PAGE_SIZE);

  const filteredTeams = teams.filter((t) => {
    if (reviewerFilter !== 'ALL' && t.reviewer?.id !== reviewerFilter && !t.members.some((m) => m.student.reviewer_id === reviewerFilter)) {
      return false;
    }
    if (teamStatusFilter !== 'ALL' && t.teamStatus !== teamStatusFilter) return false;
    const q = teamSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.team.team_name.toLowerCase().includes(q) ||
      (t.project?.project_code ?? '').toLowerCase().includes(q) ||
      (t.project?.title ?? '').toLowerCase().includes(q) ||
      (t.reviewer?.faculty_name ?? '').toLowerCase().includes(q) ||
      t.members.some((m) => m.student.student_name.toLowerCase().includes(q) || m.student.roll_number.toLowerCase().includes(q))
    );
  });

  const formedStudentsCount = students.filter((s) => Boolean(s.team)).length;
  const finalizedTeamsCount = teams.filter((t) => t.team.is_finalized).length;
  const publishedMarksCount = db.evaluation_marks.filter((m) => m.is_published).length;
  const verifiedDocsCount = db.submissions.filter((s) => s.status === 'verified').length;

  const handleNotificationNavigate = (n: NotificationItem) => {
    if (!n.target_view) return;
    if (n.target_view === 'support' && n.target_record_id) setFocusedTicketId(n.target_record_id);
    setActiveView(n.target_view);
  };

  return (
    <PortalShell
      workspaceLabel="Coordinator Workspace"
      navItems={COORDINATOR_NAV}
      mobileBottomNavIds={['dashboard', 'students', 'marks-overview', 'attendance']}
      activeView={activeView}
      onSelectView={setActiveView}
    >
      {/* ==================== DASHBOARD ==================== */}
      {activeView === 'dashboard' && (
        <div className="flex flex-col gap-4">
          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-[11px] uppercase tracking-[0.06em] text-primary">
                Coordinator Workspace • GE23627 • 2026–2027
              </p>
              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-on-surface mt-0.5">
                Welcome, {session.user.full_name}
              </h1>
              <p className="font-body text-body-sm text-on-surface-muted mt-1">
                Monitor all students, team formation, reviewer schedules, marks, attendance, and uploaded files across all reviewers.
              </p>
            </div>
            <Badge tone="primary">Program Coordinator</Badge>
          </Card>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
            <Card className="p-4 flex flex-col gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Total Students</span>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{students.length}</p>
              <span className="font-body text-[12px] text-primary">{formedStudentsCount} in teams • {students.length - formedStudentsCount} ungrouped</span>
            </Card>
            <Card className="p-4 flex flex-col gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Teams &amp; Finalization</span>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{teams.length}</p>
              <span className="font-body text-[12px] text-success">{finalizedTeamsCount} finalized</span>
            </Card>
            <Card className="p-4 flex flex-col gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Published Marks</span>
              <p className="font-headline text-headline-md text-primary tabular-nums">{publishedMarksCount}</p>
              <span className="font-body text-[12px] text-on-surface-muted">{db.evaluation_marks.length} total entries</span>
            </Card>
            <Card className="p-4 flex flex-col gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Uploaded PDFs</span>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{db.submissions.length}</p>
              <span className="font-body text-[12px] text-success">{verifiedDocsCount} verified</span>
            </Card>
          </div>

          <Card className="p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-on-surface">Reviewer Progress Summary</h2>
              <div className="flex flex-wrap items-center gap-2">
                <ViewToggle mode={revSummaryViewMode} onChange={setRevSummaryViewMode} />
                <button type="button" onClick={() => setActiveView('marks-overview')} className="font-label text-label-sm text-primary hover:underline">
                  Open Marks Overview →
                </button>
              </div>
            </div>
            {revSummaryViewMode === 'card' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {reviewers.map((r) => {
                  const revExt = students.filter((s) => s.reviewer?.id === r.reviewer.id && s.student.is_external_dept);
                  const deptCounts: Record<string, number> = {};
                  revExt.forEach((s) => {
                    const code = getDeptShortCode(s.student.department);
                    deptCounts[code] = (deptCounts[code] ?? 0) + 1;
                  });
                  return (
                    <div key={r.reviewer.id} className="p-4 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2.5">
                      <div className="min-w-0">
                        <p className="font-headline text-title-md text-on-surface truncate">{r.reviewer.faculty_name}</p>
                        <p className="font-mono text-[11px] text-primary font-semibold">{r.reviewer.faculty_id}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[12px]">
                        <div className="p-2.5 rounded-lg bg-white border border-outline-subtle">
                          <p className="text-[10px] uppercase text-on-surface-muted font-label">Students</p>
                          <p className="font-headline text-title-md text-primary tabular-nums">{r.assignedStudentsCount}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white border border-outline-subtle">
                          <p className="text-[10px] uppercase text-on-surface-muted font-label">Teams</p>
                          <p className="font-headline text-title-md text-on-surface tabular-nums">{r.assignedTeams.length}</p>
                        </div>
                      </div>
                      {revExt.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          <Badge tone="warning" mono>Other Dept: {revExt.length}</Badge>
                          {Object.entries(deptCounts).map(([k, v]) => (
                            <Badge key={k} tone="neutral" mono>{k}:{v}</Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-outline-subtle">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Faculty</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Students</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Teams</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Schedules Published</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {reviewers.map((r) => {
                      const pubCount = db.review_schedules.filter((s) => s.reviewer_id === r.reviewer.id && s.status === 'published').length;
                      const revExt = students.filter((s) => s.reviewer?.id === r.reviewer.id && s.student.is_external_dept);
                      const deptCounts: Record<string, number> = {};
                      revExt.forEach((s) => {
                        const code = getDeptShortCode(s.student.department);
                        deptCounts[code] = (deptCounts[code] ?? 0) + 1;
                      });
                      return (
                        <tr key={r.reviewer.id}>
                          <td className="px-4 py-2.5">
                            <p className="font-label text-body-sm font-bold text-on-surface">{r.reviewer.faculty_name}</p>
                            <p className="font-mono text-[11px] text-primary">{r.reviewer.faculty_id}</p>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[12px] tabular-nums">{r.assignedStudentsCount}</span>
                              {revExt.length > 0 && (
                                <Badge tone="warning" mono>
                                  Other: {revExt.length} ({Object.entries(deptCounts).map(([k, v]) => `${k}:${v}`).join(', ')})
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">{r.assignedTeams.length}</td>
                          <td className="px-4 py-2.5"><Badge tone={pubCount > 0 ? 'success' : 'neutral'}>{pubCount} / {stages.length}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ==================== ALL STUDENTS & TEAM FORMATION STATUS ==================== */}
      {activeView === 'students' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="All Reviewers"
            title={`All Students (${filteredStudents.length})`}
            subtitle="Inspect every student's mapped reviewer and team formation status."
            actions={
              <>
                <div className="relative w-full sm:w-60">
                  <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={stuSearch}
                    onChange={(e) => { setStuSearch(e.target.value); setStuPage(1); }}
                    placeholder="Search roll no, name, team..."
                    className={`${INPUT_CLS} pl-9 py-1.5`}
                  />
                </div>
                <select
                  value={reviewerFilter}
                  onChange={(e) => { setReviewerFilter(e.target.value); setStuPage(1); }}
                  className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
                >
                  <option value="ALL">All Reviewers</option>
                  {reviewers.map((r) => (
                    <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const extStudents = students.filter((s) => s.student.is_external_dept);
                    if (extStudents.length === 0) {
                      notify('No other-department students added yet.', 'info');
                      return;
                    }
                    exportToExcel(
                      'REC_DTI_Other_Dept_Students',
                      'Other Dept Students',
                      [
                        { header: 'Roll Number', key: 'roll' },
                        { header: 'Student Name', key: 'name' },
                        { header: 'Department', key: 'dept' },
                        { header: 'Semester', key: 'sem' },
                        { header: 'Section', key: 'sec' },
                        { header: 'Email', key: 'email' },
                        { header: 'Team ID', key: 'team_id' },
                        { header: 'Team Name', key: 'team_name' },
                        { header: 'Assigned Reviewer', key: 'reviewer' },
                      ],
                      extStudents.map((s) => ({
                        roll: s.student.roll_number,
                        name: s.student.student_name,
                        dept: s.student.department,
                        sem: s.student.semester,
                        sec: s.student.section || '—',
                        email: s.student.email,
                        team_id: s.team?.final_team_id ?? s.team?.team_code ?? '—',
                        team_name: s.team?.team_name ?? '—',
                        reviewer: s.reviewer ? `${s.reviewer.faculty_name} (${s.reviewer.faculty_id})` : 'Unassigned',
                      }))
                    );
                    notify(`Exported ${extStudents.length} other-department student(s) to Excel.`, 'success');
                  }}
                  className={BTN_OUTLINE}
                >
                  <FileSpreadsheet className="w-4 h-4" /> Other Depts Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const extStudents = students.filter((s) => s.student.is_external_dept);
                    if (extStudents.length === 0) return;
                    exportToPDF(
                      'REC_DTI_Other_Dept_Students',
                      'Other-Department Students Directory',
                      `Total: ${extStudents.length}`,
                      [
                        { header: 'Roll Number', key: 'roll' },
                        { header: 'Student Name', key: 'name' },
                        { header: 'Department', key: 'dept' },
                        { header: 'Team ID', key: 'team_id' },
                        { header: 'Team Name', key: 'team_name' },
                        { header: 'Reviewer', key: 'reviewer' },
                      ],
                      extStudents.map((s) => ({
                        roll: s.student.roll_number,
                        name: s.student.student_name,
                        dept: s.student.department,
                        team_id: s.team?.final_team_id ?? s.team?.team_code ?? '—',
                        team_name: s.team?.team_name ?? '—',
                        reviewer: s.reviewer ? `${s.reviewer.faculty_name} (${s.reviewer.faculty_id})` : 'Unassigned',
                      }))
                    );
                  }}
                  className={BTN_SECONDARY}
                >
                  <Download className="w-4 h-4" /> Other Depts PDF
                </button>
                <ViewToggle mode={stuViewMode} onChange={setStuViewMode} />
              </>
            }
          />
          {stuViewMode === 'card' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {pagedStudents.map((s) => (
                <Card key={s.student.id} className="p-4 flex flex-col justify-between gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" mono>{s.student.roll_number}</Badge>
                      <DeptBadge dept={s.student.department} />
                    </div>
                    <p className="font-headline text-title-md text-on-surface truncate">{s.student.student_name}</p>
                    <p className="font-body text-[12px] text-on-surface-muted truncate">{s.student.bucket || s.student.section || '—'}</p>
                    <p className="font-body text-[12px] text-primary">
                      {s.reviewer ? `${s.reviewer.faculty_name} (${s.reviewer.faculty_id})` : 'Unassigned'}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                    {s.team ? (
                      <>
                        <Badge tone={s.team.is_finalized ? 'success' : 'warning'}>{s.team.is_finalized ? 'Finalized' : 'Forming'}</Badge>
                        <span className="font-label text-[12px] font-bold text-on-surface truncate">{s.team.team_name}</span>
                      </>
                    ) : (
                      <Badge tone="neutral">No Team</Badge>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Roll Number</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team Formation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {pagedStudents.map((s) => (
                    <tr key={s.student.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-primary whitespace-nowrap">{s.student.roll_number}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-label text-body-sm font-bold text-on-surface">{s.student.student_name}</p>
                          <DeptBadge dept={s.student.department} />
                        </div>
                        <p className="font-body text-[11px] text-on-surface-muted">{s.student.bucket || s.student.section}</p>
                      </td>
                      <td className="px-4 py-2.5 font-body text-[12px]">{s.reviewer ? `${s.reviewer.faculty_name} (${s.reviewer.faculty_id})` : 'Unassigned'}</td>
                      <td className="px-4 py-2.5">
                        {s.team ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={s.team.is_finalized ? 'success' : 'warning'}>{s.team.is_finalized ? 'Finalized' : 'Forming'}</Badge>
                            <span className="font-body text-[12px] text-on-surface">{s.team.team_name}</span>
                          </div>
                        ) : (
                          <Badge tone="neutral">No Team</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {filteredStudents.length > PAGE_SIZE && (
            <Pagination page={stuPage} totalPages={totalStudentPages} totalItems={filteredStudents.length} onPageChange={setStuPage} />
          )}
        </div>
      )}

      {/* ==================== TEAMS & PROJECTS ==================== */}
      {activeView === 'teams' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Team Formation & Projects"
            title={`Teams & Projects (${filteredTeams.length})`}
            actions={
              <>
                <input type="search" value={teamSearch} onChange={(e) => setTeamSearch(e.target.value)} placeholder="Search team, team ID..." className={`${INPUT_CLS} w-full sm:w-56 py-1.5`} />
                <select value={teamStatusFilter} onChange={(e) => setTeamStatusFilter(e.target.value)} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Statuses</option>
                  <option value="Finalized">Finalized</option>
                  <option value="Ready to Finalize">Ready to Finalize</option>
                  <option value="Waiting for Member">Waiting for Member</option>
                </select>
                <select value={reviewerFilter} onChange={(e) => setReviewerFilter(e.target.value)} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Reviewers</option>
                  {reviewers.map((r) => <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>)}
                </select>
              </>
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTeams.map((t) => (
              <Card key={t.team.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3.5 border border-outline-subtle shadow-[0_2px_10px_rgba(74,14,110,0.04)]">
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-subtle">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={t.project ? 'success' : 'warning'} mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                      {t.team.final_team_id && <Badge tone="primary" mono>{t.team.final_team_id}</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={t.team.is_finalized ? 'success' : 'primary'}>{t.teamStatus}</Badge>
                      {t.project && (
                        <Badge
                          tone={
                            t.project.verification_status === 'verified'
                              ? 'success'
                              : t.project.verification_status === 'rejected'
                              ? 'error'
                              : 'warning'
                          }
                        >
                          {t.project.verification_status === 'verified'
                            ? 'Verified'
                            : t.project.verification_status === 'rejected'
                            ? 'Rejected'
                            : 'Pending'}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline text-title-md text-on-surface">{t.team.team_name}</h2>
                    <p className="font-label text-body-sm font-bold text-primary">{t.project?.title ?? 'Project not created yet'}</p>
                  </div>
                  <p className="font-label text-[12px] font-semibold text-primary">Reviewer: {t.reviewer?.faculty_name ?? 'Unassigned'}</p>
                  <p className="font-body text-[11px] text-on-surface-muted leading-snug">
                    {t.members.map((m) => `${m.student.student_name} (${m.student.roll_number})`).join(', ')}
                  </p>
                  <TeamProjectTimeline team={t.team} project={t.project} compact />
                </div>
                <div className="pt-2.5 border-t border-outline-subtle flex justify-end">
                  <button type="button" onClick={() => setViewingTeam(t)} className="inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline">
                    <Eye className="w-3.5 h-3.5" /> View Details
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ==================== REVIEW STAGES & MARKS (Add / Edit / Delete Stages & Splits) ==================== */}
      {activeView === 'reviews' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Review Configuration"
            title={`Review Stages & Marks Split-Up (${stages.length})`}
            subtitle="Configure number of reviews, fixed max marks, and criterion splits uniformly across all reviewers."
            actions={
              <button
                type="button"
                onClick={openCreateReviewModal}
                className={BTN_PRIMARY}
              >
                <Plus className="w-4 h-4" /> Add Review Stage
              </button>
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {stages.map((s) => {
              const critList = getCriteriaForStage(s, db.evaluation_criteria);
              return (
                <Card key={s.id} className="p-4 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-headline text-title-md text-on-surface">{s.name}</h2>
                      <Badge tone="primary" mono>Max {s.max_marks}</Badge>
                    </div>
                    <p className="font-body text-[12px] text-on-surface-muted">{s.subtitle || s.description}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {critList.map((c) => (
                        <Badge key={c.key} tone="neutral" mono>{c.label}: {c.max_marks ?? s.max_marks}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-on-surface-muted">{formatDate(s.default_deadline)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingStageModal({
                          id: s.id,
                          name: s.name,
                          subtitle: s.subtitle,
                          max_marks: s.max_marks,
                          default_deadline: s.default_deadline ? s.default_deadline.slice(0, 10) : '',
                          stage_number: s.stage_number,
                          criteriaSplits: critList.map((c) => ({
                            key: c.key,
                            label: c.label,
                            max_marks: Number(c.max_marks ?? 0),
                          })),
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      <Pencil className="w-3 h-3" /> Edit Splits
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== COMMON REVIEW SCHEDULE (One Common Schedule for All Reviewers) ==================== */}
      {activeView === 'schedules' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Common Academic Calendar"
            title="Common Review Schedule"
            subtitle="Set one common review schedule per stage applied uniformly across all faculty reviewers and students."
            actions={
              <button
                type="button"
                onClick={openCreateReviewModal}
                className={BTN_PRIMARY}
              >
                <Plus className="w-4 h-4" /> Add Extra Schedule
              </button>
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {stages.map((stg) => {
              const stageSchedules = db.review_schedules.filter((s) => s.stage_id === stg.id);
              const sample = stageSchedules.find((s) => s.status === 'published') ?? stageSchedules[0] ?? null;
              const publishedCount = stageSchedules.filter((s) => s.status === 'published').length;
              return (
                <Card key={stg.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary">{stg.name}</Badge>
                      {sample ? (
                        <Badge tone={publishedCount > 0 ? 'success' : 'warning'}>
                          {publishedCount > 0 ? 'Published' : 'Draft'}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Not Scheduled</Badge>
                      )}
                    </div>
                    <h2 className="font-headline text-title-md text-on-surface">{stg.subtitle}</h2>
                    {sample ? (
                      <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1">
                        <p className="font-mono text-[12px] font-bold text-on-surface">{formatDate(sample.scheduled_date)}</p>
                        <p className="font-body text-[12px] text-on-surface-muted">{sample.start_time} – {sample.end_time}</p>
                        <p className="font-body text-[12px] text-primary">{sample.venue}</p>
                      </div>
                    ) : (
                      <p className="font-body text-[12px] text-on-surface-muted">
                        No common schedule published yet for this review.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSchModal({
                          stageId: stg.id,
                          stageName: stg.name,
                          date: sample?.scheduled_date ?? new Date().toISOString().slice(0, 10),
                          startTime: sample?.start_time ?? '09:00 AM',
                          endTime: sample?.end_time ?? '12:00 PM',
                          venue: sample?.venue ?? 'Design Thinking Lab',
                          instructions: sample?.instructions ?? '',
                        })
                      }
                      className={sample ? BTN_OUTLINE : BTN_PRIMARY}
                    >
                      <Calendar className="w-4 h-4" /> {sample ? 'Edit Common Schedule' : 'Set Common Schedule'}
                    </button>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveView('reviews')}
                        className="font-label text-[11px] text-primary hover:underline"
                      >
                        Split Marks →
                      </button>
                      {stages.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteReviewStage(stg.id);
                              await refresh();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Unable to delete schedule.', 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1 font-label text-[11px] text-error hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== MARKS OVERVIEW (All Reviewers, Read-Only) ==================== */}
      {activeView === 'marks-overview' && activeOverviewStage && (() => {
        const criteria = getCriteriaForStage(activeOverviewStage);
        const rows = students
          .filter((s) => reviewerFilter === 'ALL' || s.reviewer?.id === reviewerFilter)
          .map((s) => {
            const ev = s.team ? db.evaluations.find((e) => e.team_id === s.team!.id && e.stage_id === activeOverviewStage.id) ?? null : null;
            const mark = ev ? db.evaluation_marks.find((m) => m.evaluation_id === ev.id && m.student_id === s.student.id) ?? null : null;
            return {
              student: s.student,
              reviewer: s.reviewer,
              teamDisplay: s.team?.final_team_id ?? s.team?.team_code ?? 'No Team',
              mark,
            };
          })
          .filter((r) => {
            const q = overviewSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              r.student.student_name.toLowerCase().includes(q) ||
              r.student.roll_number.toLowerCase().includes(q) ||
              r.teamDisplay.toLowerCase().includes(q)
            );
          })
          .sort((a, b) => (overviewOrder === 'team' ? a.teamDisplay.localeCompare(b.teamDisplay) : a.student.roll_number.localeCompare(b.student.roll_number)));

        const exportOverview = (format: 'excel' | 'pdf') => {
          const cols = [
            { header: 'Team ID', key: 'team' },
            { header: 'Student', key: 'student' },
            { header: 'Reg No', key: 'reg_no' },
            { header: 'Reviewer', key: 'reviewer' },
            ...criteria.map((c) => ({ header: `${c.label} (${c.max_marks ?? activeOverviewStage.max_marks})`, key: c.key })),
            { header: `Total (${activeOverviewStage.max_marks})`, key: 'total' },
            { header: 'Status', key: 'status' },
          ];
          const exportRows = rows.map((r) => {
            const out: Record<string, unknown> = {
              team: r.teamDisplay,
              student: r.student.student_name,
              reg_no: r.student.roll_number,
              reviewer: r.reviewer?.faculty_name ?? '—',
              total: r.mark ? r.mark.marks_obtained : '—',
              status: r.mark ? (r.mark.is_published ? 'Published' : 'Draft') : 'Pending',
            };
            criteria.forEach((c) => {
              out[c.key] = r.mark?.criteria_scores?.[c.key] ?? '—';
            });
            return out;
          });
          if (format === 'excel') exportToExcel(`Coordinator_Marks_${activeOverviewStage.name}`, activeOverviewStage.name, cols, exportRows);
          else exportToPDF(`Coordinator_Marks_${activeOverviewStage.name}`, `Coordinator Marks Overview — ${activeOverviewStage.name}`, 'All Reviewers', cols, exportRows);
          notify(`Exported Marks Overview (${format.toUpperCase()})`, 'success');
        };

        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-headline text-headline-lg text-on-surface">Marks Overview (All Reviewers)</h1>
                <p className="font-body text-body-sm text-on-surface-muted mt-0.5">Criterion-wise marks across every student and reviewer.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const extRows = rows.filter((r) => r.student.is_external_dept);
                    if (extRows.length === 0) {
                      notify('No other-department students found.', 'info');
                      return;
                    }
                    exportToExcel(
                      `Coordinator_Other_Dept_Marks_${activeOverviewStage.name}`,
                      'Other Dept Marks',
                      [
                        { header: 'Team ID', key: 'team' },
                        { header: 'Student', key: 'student' },
                        { header: 'Roll No', key: 'reg_no' },
                        { header: 'Department', key: 'dept' },
                        { header: 'Reviewer', key: 'reviewer' },
                        ...criteria.map((c) => ({ header: c.label, key: c.key })),
                        { header: `Total (${activeOverviewStage.max_marks})`, key: 'total' },
                      ],
                      extRows.map((r) => {
                        const out: Record<string, unknown> = {
                          team: r.teamDisplay,
                          student: r.student.student_name,
                          reg_no: r.student.roll_number,
                          dept: r.student.department,
                          reviewer: r.reviewer?.faculty_name ?? '—',
                          total: r.mark ? r.mark.marks_obtained : '—',
                        };
                        criteria.forEach((c) => {
                          out[c.key] = r.mark?.criteria_scores?.[c.key] ?? '—';
                        });
                        return out;
                      })
                    );
                    notify(`Exported ${extRows.length} other-department student mark(s) to Excel.`, 'success');
                  }}
                  className={BTN_OUTLINE}
                >
                  <FileSpreadsheet className="w-4 h-4" /> Other Depts Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const extStudents = students.filter((s) => s.student.is_external_dept);
                    if (extStudents.length === 0) return;
                    exportToPDF(
                      'REC_DTI_Other_Dept_Students',
                      'Other-Department Students Directory',
                      `Total: ${extStudents.length}`,
                      [
                        { header: 'Roll Number', key: 'roll' },
                        { header: 'Student Name', key: 'name' },
                        { header: 'Department', key: 'dept' },
                        { header: 'Team ID', key: 'team_id' },
                        { header: 'Team Name', key: 'team_name' },
                        { header: 'Reviewer', key: 'reviewer' },
                      ],
                      extStudents.map((s) => ({
                        roll: s.student.roll_number,
                        name: s.student.student_name,
                        dept: s.student.department,
                        team_id: s.team?.final_team_id ?? s.team?.team_code ?? '—',
                        team_name: s.team?.team_name ?? '—',
                        reviewer: s.reviewer ? `${s.reviewer.faculty_name} (${s.reviewer.faculty_id})` : 'Unassigned',
                      }))
                    );
                  }}
                  className={BTN_SECONDARY}
                >
                  <Download className="w-4 h-4" /> Other Depts PDF
                </button>
                <button type="button" onClick={() => exportOverview('excel')} className={BTN_OUTLINE}><FileSpreadsheet className="w-4 h-4" /> Excel</button>
                <button type="button" onClick={() => exportOverview('pdf')} className={BTN_PRIMARY}><Download className="w-4 h-4" /> PDF</button>
              </div>
            </div>

            <Card className="p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {stages.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOverviewStageId(s.id)}
                      className={`px-4 py-1.5 rounded-full font-label text-[12px] ${s.id === activeOverviewStage.id ? 'bg-primary text-on-primary' : 'bg-primary-container/50 text-primary'}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center p-1 rounded-full bg-surface-canvas border border-outline-subtle">
                    <button type="button" onClick={() => setOverviewOrder('roll')} className={`px-3 py-1 rounded-full font-label text-[11px] ${overviewOrder === 'roll' ? 'bg-primary text-on-primary' : 'text-on-surface-muted'}`}>Roll No</button>
                    <button type="button" onClick={() => setOverviewOrder('team')} className={`px-3 py-1 rounded-full font-label text-[11px] ${overviewOrder === 'team' ? 'bg-primary text-on-primary' : 'text-on-surface-muted'}`}>Team ID</button>
                  </div>
                  <ViewToggle mode={overviewViewMode} onChange={setOverviewViewMode} />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input type="search" value={overviewSearch} onChange={(e) => setOverviewSearch(e.target.value)} placeholder="Search team, student, roll no..." className={`${INPUT_CLS} flex-1 rounded-full`} />
                <select value={reviewerFilter} onChange={(e) => setReviewerFilter(e.target.value)} className="px-4 py-2 border border-outline rounded-full bg-surface font-body text-body-sm">
                  <option value="ALL">All Reviewers</option>
                  {reviewers.map((r) => <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>)}
                </select>
              </div>
            </Card>

            {overviewViewMode === 'table' ? (
              <Card className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reg No</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                      {criteria.map((c) => (
                        <th key={c.key} className="px-3 py-2.5 font-label text-[10px] uppercase text-on-surface-muted text-center">{c.label.slice(0, 4)}</th>
                      ))}
                      <th className="px-3.5 py-2.5 font-label text-[10px] uppercase text-primary text-center">TOT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {rows.map((r) => (
                      <tr key={r.student.id}>
                        <td className="px-4 py-3 font-mono text-[12px] font-bold text-primary whitespace-nowrap">{r.teamDisplay}</td>
                        <td className="px-4 py-3 font-label text-body-sm font-bold whitespace-nowrap">{r.student.student_name}</td>
                        <td className="px-4 py-3 font-mono text-[12px] text-on-surface-muted whitespace-nowrap">{r.student.roll_number}</td>
                        <td className="px-4 py-3 font-body text-body-sm text-primary whitespace-nowrap">{r.reviewer?.faculty_name ?? '—'}</td>
                        {criteria.map((c) => (
                          <td key={c.key} className="px-3 py-3 font-mono text-center tabular-nums">{r.mark?.criteria_scores?.[c.key] ?? '—'}</td>
                        ))}
                        <td className="px-3.5 py-3 font-headline text-title-md text-primary text-center tabular-nums">{r.mark ? r.mark.marks_obtained : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rows.map((r) => (
                  <Card key={r.student.id} className="p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" mono>{r.student.roll_number}</Badge>
                      <span className="font-mono text-[12px] text-on-surface-muted">{r.teamDisplay}</span>
                    </div>
                    <h2 className="font-headline text-title-md text-on-surface">{r.student.student_name}</h2>
                    <p className="font-body text-[12px] text-primary">Reviewer: {r.reviewer?.faculty_name ?? '—'}</p>
                    <CriteriaScoreBreakdown stage={activeOverviewStage} criteriaScores={r.mark?.criteria_scores} total={r.mark?.marks_obtained ?? 0} maxMarks={activeOverviewStage.max_marks} />
                  </Card>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== ATTENDANCE (All Reviewers, Read-Only) ==================== */}
      {activeView === 'attendance' && activeAttStage && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Reviewer Students"
            title="Student Attendance"
            actions={
              <>
                <select value={reviewerFilter} onChange={(e) => setReviewerFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Reviewers</option>
                  {reviewers.map((r) => (
                    <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>
                  ))}
                </select>
                <select value={attStageId || activeAttStage.id} onChange={(e) => setAttStageId(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select value={attStatusFilter} onChange={(e) => setAttStatusFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </select>
                <input type="search" value={attSearch} onChange={(e) => setAttSearch(e.target.value)} placeholder="Search roll no, name..." className={`${INPUT_CLS} w-full sm:w-52 py-1.5`} />
                <ViewToggle mode={attViewMode} onChange={setAttViewMode} />
              </>
            }
          />
          {(() => {
            const attRows = students
              .filter((s) => Boolean(s.reviewer) && (reviewerFilter === 'ALL' || s.reviewer?.id === reviewerFilter))
              .map((s) => ({
                s,
                att: db.attendance.find((a) => a.stage_id === activeAttStage.id && a.student_id === s.student.id) ?? null,
              }))
              .filter(({ s, att }) => {
                if (attStatusFilter !== 'ALL' && (att?.status ?? 'none') !== attStatusFilter) return false;
                const q = attSearch.trim().toLowerCase();
                if (!q) return true;
                return s.student.student_name.toLowerCase().includes(q) || s.student.roll_number.toLowerCase().includes(q);
              });

            return attViewMode === 'card' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {attRows.map(({ s, att }) => (
                  <Card key={s.student.id} className="p-4 flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-label text-body-sm font-bold text-on-surface truncate">{s.student.student_name}</p>
                          <DeptBadge dept={s.student.department} />
                        </div>
                        <p className="font-mono text-[11px] text-primary mt-0.5">{s.student.roll_number}</p>
                      </div>
                      <Badge tone={att?.status === 'present' ? 'success' : att?.status === 'absent' ? 'error' : att?.status === 'excused' ? 'warning' : 'neutral'}>
                        {att ? att.status : 'Not Marked'}
                      </Badge>
                    </div>
                    <div className="pt-2 border-t border-outline-subtle flex items-center justify-between text-[11px] text-on-surface-muted">
                      <span className="truncate">{s.reviewer?.faculty_name ?? '—'}</span>
                      <span className="font-mono shrink-0">{att ? formatDate(att.review_date) : '—'}</span>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Roll No</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {attRows.map(({ s, att }) => (
                      <tr key={s.student.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{s.student.roll_number}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-label text-body-sm font-bold">{s.student.student_name}</span>
                            <DeptBadge dept={s.student.department} />
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{s.reviewer?.faculty_name ?? '—'}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{att ? formatDate(att.review_date) : '—'}</td>
                        <td className="px-4 py-2.5">
                          <Badge tone={att?.status === 'present' ? 'success' : att?.status === 'absent' ? 'error' : att?.status === 'excused' ? 'warning' : 'neutral'}>
                            {att ? att.status : 'Not Marked'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            );
          })()}
        </div>
      )}

      {/* ==================== UPLOADED FILES (Reviewer-Wise + Missing Slots + ZIP + Clickable Hyperlinks) ==================== */}
      {activeView === 'submissions' && (() => {
        const cleanSegment = (s: string) => s.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Unknown';
        const targetStages = subStageId ? stages.filter((s) => s.id === subStageId) : stages;

        type SlotItem = {
          key: string;
          teamId: string;
          teamLabel: string;
          teamName: string;
          stageId: string;
          stageName: string;
          stageNumber: number;
          isPublished: boolean;
          docLabel: string;
          sub: (typeof db.submissions)[number] | null;
        };

        const finalizedTeams = teams.filter((t) => t.team.is_finalized);
        const allSlots: SlotItem[] = [];
        finalizedTeams.forEach((tm) => {
          const rev = tm.reviewer ?? (tm.team.assigned_reviewer_id ? db.reviewers.find((r) => r.id === tm.team.assigned_reviewer_id) ?? null : null);
          const revId = rev?.id ?? 'UNASSIGNED';
          if (reviewerFilter !== 'ALL' && revId !== reviewerFilter) return;

          targetStages.forEach((stg) => {
            const isPublished = rev
              ? db.review_schedules.some((sch) => sch.reviewer_id === rev.id && sch.stage_id === stg.id && sch.status === 'published')
              : false;
            const reqDocs = stg.required_files && stg.required_files.length > 0 ? stg.required_files : ['Review PDF'];
            const teamStageSubs = db.submissions.filter((s) => s.team_id === tm.team.id && s.stage_id === stg.id);

            reqDocs.forEach((docLabel) => {
              const matched =
                teamStageSubs.find((s) => s.document_label === docLabel) ??
                (docLabel.replace(/\s*\((required|optional)\)\s*$/i, '').trim().toLowerCase() === 'review pdf' && teamStageSubs.length === 1
                  ? teamStageSubs[0]
                  : null);
              allSlots.push({
                key: `${tm.team.id}-${stg.id}-${docLabel}`,
                teamId: tm.team.id,
                teamLabel: tm.team.final_team_id ?? tm.team.team_code,
                teamName: tm.team.team_name,
                stageId: stg.id,
                stageName: stg.name,
                stageNumber: stg.stage_number,
                isPublished,
                docLabel,
                sub: matched ?? null,
              });
            });
          });
        });

        const verifiedCount = allSlots.filter((x) => x.sub?.status === 'verified').length;
        const pendingCount = allSlots.filter((x) => x.sub?.status === 'pending_verification').length;
        const rejectedCount = allSlots.filter((x) => x.sub?.status === 'resubmission_requested').length;
        const missingSlotCount = allSlots.filter((x) => !x.sub).length;

        const filteredSlots = allSlots.filter((slot) => {
          if (subStatusFilter === 'missing' && slot.sub !== null) return false;
          if (subStatusFilter !== 'ALL' && subStatusFilter !== 'missing' && slot.sub?.status !== subStatusFilter) return false;
          const q = subSearch.trim().toLowerCase();
          if (!q) return true;
          const tm = teams.find((t) => t.team.id === slot.teamId);
          return (
            slot.docLabel.toLowerCase().includes(q) ||
            (slot.sub?.file_name ?? '').toLowerCase().includes(q) ||
            slot.teamName.toLowerCase().includes(q) ||
            slot.teamLabel.toLowerCase().includes(q) ||
            (tm?.reviewer?.faculty_name ?? '').toLowerCase().includes(q) ||
            (tm?.reviewer?.faculty_id ?? '').toLowerCase().includes(q)
          );
        });

        const filteredSubs = filteredSlots.map((s) => s.sub).filter((s): s is NonNullable<typeof s> => Boolean(s));

        type StageBucket = { stageName: string; stageNumber: number; isPublished: boolean; slots: SlotItem[] };
        type TeamBucket = { teamId: string; teamLabel: string; teamName: string; stages: Map<string, StageBucket> };
        type ReviewerBucket = { reviewerKey: string; reviewerName: string; facultyId: string; teams: Map<string, TeamBucket> };

        const reviewerMap = new Map<string, ReviewerBucket>();
        filteredSlots.forEach((slot) => {
          const tm = teams.find((t) => t.team.id === slot.teamId);
          const rev = tm?.reviewer ?? (tm?.team.assigned_reviewer_id ? db.reviewers.find((r) => r.id === tm.team.assigned_reviewer_id) ?? null : null);
          const revKey = rev?.id ?? 'UNASSIGNED';
          const revName = rev?.faculty_name ?? 'Unassigned Reviewer';
          const facId = rev?.faculty_id ?? 'ZZZ';

          if (!reviewerMap.has(revKey)) {
            reviewerMap.set(revKey, { reviewerKey: revKey, reviewerName: revName, facultyId: facId, teams: new Map() });
          }
          const revBucket = reviewerMap.get(revKey)!;

          if (!revBucket.teams.has(slot.teamId)) {
            revBucket.teams.set(slot.teamId, { teamId: slot.teamId, teamLabel: slot.teamLabel, teamName: slot.teamName, stages: new Map() });
          }
          const teamBucket = revBucket.teams.get(slot.teamId)!;

          if (!teamBucket.stages.has(slot.stageId)) {
            teamBucket.stages.set(slot.stageId, {
              stageName: slot.stageName,
              stageNumber: slot.stageNumber,
              isPublished: slot.isPublished,
              slots: [],
            });
          }
          teamBucket.stages.get(slot.stageId)!.slots.push(slot);
        });

        const reviewerGroups = Array.from(reviewerMap.values()).sort((a, b) =>
          a.facultyId.localeCompare(b.facultyId, undefined, { numeric: true, sensitivity: 'base' })
        );

        const handleDownloadZip = async () => {
          if (filteredSubs.length === 0) {
            notify('No uploaded files to zip.', 'info');
            return;
          }
          setExportingDocs('zip');
          try {
            const entries: Array<{ path: string; data: Uint8Array }> = [];
            const missingReport: string[] = [];
            const encoder = new TextEncoder();
            let downloadedCount = 0;

            for (const sub of filteredSubs) {
              const tm = teams.find((t) => t.team.id === sub.team_id);
              const rev = tm?.reviewer ?? (tm?.team.assigned_reviewer_id ? db.reviewers.find((r) => r.id === tm.team.assigned_reviewer_id) ?? null : null);
              const stg = stages.find((s) => s.id === sub.stage_id);
              const revFolder = cleanSegment(rev ? `${rev.faculty_name} (${rev.faculty_id})` : 'Unassigned Reviewer');
              const teamFolder = cleanSegment(tm?.team.final_team_id ?? tm?.team.team_code ?? sub.team_id);
              const reviewFolder = cleanSegment(stg?.name ?? 'Review');
              const fileName = cleanSegment(sub.file_name);
              const resolved = await resolveSubmissionForExport(sub.file_path, getSubmissionExportUrl, true);
              if (resolved.available && resolved.bytes) {
                entries.push({ path: `${revFolder}/${teamFolder}/${reviewFolder}/${fileName}`, data: resolved.bytes });
                downloadedCount++;
              } else {
                const msg = `MISSING FILE: ${sub.file_name}\nTeam: ${teamFolder}\nReview: ${reviewFolder}\nReviewer: ${revFolder}\nReason: ${resolved.reason ?? 'Not found in storage'}\n`;
                entries.push({ path: `${revFolder}/${teamFolder}/${reviewFolder}/MISSING_${fileName}.txt`, data: encoder.encode(msg) });
                missingReport.push(`${revFolder}/${teamFolder}/${reviewFolder}/${fileName} — ${resolved.reason ?? 'Missing'}`);
              }
            }
            if (missingReport.length > 0) {
              entries.unshift({
                path: 'MISSING_FILES_REPORT.txt',
                data: encoder.encode(`Missing Files (${missingReport.length}):\n\n${missingReport.join('\n')}\n`),
              });
            }
            const blob = createZipBlob(entries);
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `REC_DTI_Uploaded_Files_${new Date().toISOString().slice(0, 10)}.zip`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            notify(
              missingReport.length > 0
                ? `Downloaded ZIP: ${downloadedCount} PDF(s), ${missingReport.length} missing file(s) marked.`
                : `Downloaded ZIP with ${downloadedCount} PDF(s).`,
              missingReport.length > 0 ? 'info' : 'success'
            );
          } catch (err) {
            notify(err instanceof Error ? err.message : 'ZIP export failed.', 'error');
          } finally {
            setExportingDocs(null);
          }
        };

        const handleExportLinks = async (format: 'excel' | 'pdf') => {
          if (filteredSubs.length === 0) {
            notify('No uploaded files to export.', 'info');
            return;
          }
          setExportingDocs(format);
          try {
            const cols = [
              { header: 'Reviewer', key: 'reviewer' },
              { header: 'Team ID', key: 'team_id' },
              { header: 'Team Name', key: 'team_name' },
              { header: 'Published Review', key: 'stage' },
              { header: 'Document Type', key: 'doc_type' },
              { header: 'Uploaded File (Click to Open)', key: 'file_name' },
              { header: 'Status', key: 'status' },
              { header: 'Uploaded At', key: 'uploaded_at' },
            ];
            const exportRows: Array<Record<string, unknown> & { _links?: Record<string, string> }> = [];
            let missingCount = 0;
            for (const sub of filteredSubs) {
              const tm = teams.find((t) => t.team.id === sub.team_id);
              const rev = tm?.reviewer ?? (tm?.team.assigned_reviewer_id ? db.reviewers.find((r) => r.id === tm.team.assigned_reviewer_id) ?? null : null);
              const stg = stages.find((s) => s.id === sub.stage_id);
              const resolved = await resolveSubmissionForExport(sub.file_path, getSubmissionExportUrl, false);
              if (!resolved.available) missingCount++;
              exportRows.push({
                reviewer: rev ? `${rev.faculty_name} (${rev.faculty_id})` : 'Unassigned',
                team_id: tm?.team.final_team_id ?? tm?.team.team_code ?? '—',
                team_name: tm?.team.team_name ?? '—',
                stage: stg?.name ?? '—',
                doc_type: sub.document_label,
                file_name: resolved.available ? sub.file_name : `[MISSING] ${sub.file_name}`,
                status: resolved.available ? sub.status.replace(/_/g, ' ') : 'MISSING',
                uploaded_at: formatDateTime(sub.uploaded_at),
                _links: resolved.available && resolved.signedUrl ? { file_name: resolved.signedUrl } : undefined,
              });
            }
            if (format === 'excel') {
              exportToExcelWithLinks('REC_DTI_Coordinator_Documents', 'Uploaded Documents', cols, exportRows);
            } else {
              exportToPDFWithLinks(
                'REC_DTI_Coordinator_Documents',
                'Reviewer-Wise Uploaded Documents',
                `Filter: ${reviewerFilter === 'ALL' ? 'All Reviewers' : 'Selected Reviewer'}${missingCount > 0 ? ` • ${missingCount} Missing` : ''}`,
                cols,
                exportRows
              );
            }
            notify(
              missingCount > 0
                ? `Exported ${format.toUpperCase()} (${missingCount} missing file(s) marked as MISSING).`
                : `Exported ${format.toUpperCase()} with clickable PDF links!`,
              missingCount > 0 ? 'info' : 'success'
            );
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Export failed.', 'error');
          } finally {
            setExportingDocs(null);
          }
        };

        return (
          <div className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Reviewer-Wise Signed Review Sheets"
              title={`Uploaded Files (${filteredSlots.length})`}
              subtitle="Track uploaded & missing required PDFs by Reviewer → Team ID → Review Stage."
              actions={
                <>
                  <select value={subStageId} onChange={(e) => setSubStageId(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                    <option value="">All Reviews</option>
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <select value={reviewerFilter} onChange={(e) => setReviewerFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                    <option value="ALL">All Reviewers</option>
                    {reviewers.map((r) => <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>)}
                  </select>
                  <select value={subStatusFilter} onChange={(e) => setSubStatusFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                    <option value="ALL">All Statuses</option>
                    <option value="verified">Verified</option>
                    <option value="pending_verification">Pending</option>
                    <option value="resubmission_requested">Rejected</option>
                    <option value="missing">Missing</option>
                  </select>
                  <button type="button" disabled={exportingDocs !== null} onClick={() => void handleDownloadZip()} className={BTN_PRIMARY}>
                    {exportingDocs && <AppBrandLoader variant="export" overlay />}
                    <Download className="w-4 h-4" /> {exportingDocs === 'zip' ? 'Zipping...' : 'Download ZIP'}
                  </button>
                  <button type="button" disabled={exportingDocs !== null} onClick={() => void handleExportLinks('excel')} className={BTN_OUTLINE}>
                    <FileSpreadsheet className="w-4 h-4" /> {exportingDocs === 'excel' ? 'Exporting...' : 'Excel (Links)'}
                  </button>
                  <button type="button" disabled={exportingDocs !== null} onClick={() => void handleExportLinks('pdf')} className={BTN_SECONDARY}>
                    <Download className="w-4 h-4" /> {exportingDocs === 'pdf' ? 'Exporting...' : 'PDF (Links)'}
                  </button>
                  <ViewToggle mode={subViewMode} onChange={setSubViewMode} />
                </>
              }
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="p-3.5 flex items-center justify-between">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Verified</span>
                <Badge tone="success" mono>{verifiedCount}</Badge>
              </Card>
              <Card className="p-3.5 flex items-center justify-between">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Pending</span>
                <Badge tone="primary" mono>{pendingCount}</Badge>
              </Card>
              <Card className="p-3.5 flex items-center justify-between">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Rejected</span>
                <Badge tone="error" mono>{rejectedCount}</Badge>
              </Card>
              <Card className="p-3.5 flex items-center justify-between">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Missing</span>
                <Badge tone="warning" mono>{missingSlotCount}</Badge>
              </Card>
            </div>
            <input
              type="search"
              value={subSearch}
              onChange={(e) => setSubSearch(e.target.value)}
              placeholder="Search file name, team, team ID, or reviewer..."
              className={`${INPUT_CLS} rounded-full`}
            />

            {reviewerGroups.length === 0 ? (
              <EmptyState icon={<AlertCircle className="w-5 h-5" />} title="No uploaded files found" description="Adjust filters to view uploaded PDFs." />
            ) : (
              <div className="flex flex-col gap-4">
                {reviewerGroups.map((revGroup) => {
                  const teamBuckets = Array.from(revGroup.teams.values()).sort((a, b) => a.teamLabel.localeCompare(b.teamLabel));
                  const totalRevDocs = teamBuckets.reduce(
                    (sum, tb) => sum + Array.from(tb.stages.values()).reduce((s2, sb) => s2 + sb.slots.length, 0),
                    0
                  );
                  return (
                    <Card key={revGroup.reviewerKey} className="p-4 sm:p-5 flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-subtle">
                        <div className="flex items-center gap-2.5">
                          <Badge tone="primary" mono>{revGroup.facultyId === 'ZZZ' ? '—' : revGroup.facultyId}</Badge>
                          <h2 className="font-headline text-headline-md text-on-surface">{revGroup.reviewerName}</h2>
                        </div>
                        <Badge tone="neutral">{teamBuckets.length} Team(s) • {totalRevDocs} Slot(s)</Badge>
                      </div>

                      <div className="flex flex-col gap-3">
                        {teamBuckets.map((tb) => {
                          const stageBuckets = Array.from(tb.stages.values()).sort((a, b) => a.stageNumber - b.stageNumber);
                          return (
                            <div key={tb.teamId} className="p-3.5 rounded-xl bg-surface-canvas/70 border border-outline-subtle flex flex-col gap-3">
                              <div className="flex items-center gap-2">
                                <Badge tone="success" mono>{tb.teamLabel}</Badge>
                                <span className="font-headline text-title-md text-on-surface">{tb.teamName}</span>
                              </div>

                              {stageBuckets.map((sb) => (
                                <div key={sb.stageName} className="pl-3 border-l-2 border-primary/30 flex flex-col gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-label text-body-sm font-bold text-primary">{sb.stageName}</span>
                                    <Badge tone={sb.isPublished ? 'success' : 'neutral'}>
                                      {sb.isPublished ? 'Published Review' : 'Unpublished Stage'}
                                    </Badge>
                                  </div>

                                  {subViewMode === 'card' ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                      {sb.slots.map((slot) => {
                                        const sub = slot.sub;
                                        return (
                                          <div
                                            key={slot.key}
                                            className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                                              sub ? 'bg-surface border-outline-subtle' : 'bg-warning-container/20 border-warning/30'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <p className="font-label text-[11px] uppercase text-on-surface-muted">{slot.docLabel}</p>
                                              <p className="font-mono text-[12px] text-primary font-medium truncate">
                                                {sub ? sub.file_name : 'Not uploaded yet'}
                                              </p>
                                              {sub && (
                                                <p className="font-body text-[11px] text-on-surface-muted">{formatDateTime(sub.uploaded_at)}</p>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                              {!sub ? (
                                                <Badge tone="warning">Missing</Badge>
                                              ) : (
                                                <>
                                                  <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                                    {sub.status === 'pending_verification' ? 'Pending' : sub.status.replace(/_/g, ' ')}
                                                  </Badge>
                                                  <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface border border-outline text-primary font-label text-[11px] hover:bg-primary-container">
                                                    <Eye className="w-3.5 h-3.5" /> Preview
                                                  </button>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto rounded-lg border border-outline-subtle bg-surface">
                                      <table className="w-full text-left border-collapse">
                                        <thead className="bg-surface-canvas border-b border-outline-subtle">
                                          <tr>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Document</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">File</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted text-right">Action</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-outline-subtle">
                                          {sb.slots.map((slot) => {
                                            const sub = slot.sub;
                                            return (
                                              <tr key={slot.key}>
                                                <td className="px-3 py-2 font-body text-[12px]">{slot.docLabel}</td>
                                                <td className="px-3 py-2 font-mono text-[12px] text-primary">
                                                  {sub ? sub.file_name : <span className="text-on-surface-muted italic">Not uploaded yet</span>}
                                                </td>
                                                <td className="px-3 py-2">
                                                  {!sub ? (
                                                    <Badge tone="warning">Missing</Badge>
                                                  ) : (
                                                    <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                                      {sub.status === 'pending_verification' ? 'Pending' : sub.status.replace(/_/g, ' ')}
                                                    </Badge>
                                                  )}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                  {sub ? (
                                                    <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className="font-label text-label-sm text-primary hover:underline">Preview</button>
                                                  ) : (
                                                    <span className="font-body text-[11px] text-on-surface-muted">—</span>
                                                  )}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {activeView === 'templates' && <TemplatesPage canManage />}
      {activeView === 'papers' && <PaperPublicationsPage role="coordinator" />}
      {activeView === 'notifications' && <NotificationsPage heading="Coordinator Notifications" onNavigateNotification={handleNotificationNavigate} />}
      {activeView === 'profile' && <ProfilePage />}
      {activeView === 'support' && <SupportTicketsPage initialTicketId={focusedTicketId} />}

      {/* Unified Create Review + Mark Split + Common Schedule Modal */}
      <Modal
        open={Boolean(createReviewModal)}
        onClose={() => setCreateReviewModal(null)}
        title={createReviewModal ? `Create ${createReviewModal.name || 'New Review'}` : 'Create Review'}
        subtitle="Configure review details, mark split-up, and common schedule (save as draft or publish)."
        maxWidth="max-w-xl"
      >
        {createReviewModal && (() => {
          const splitSum = createReviewModal.criteriaSplits.reduce((acc, c) => acc + Number(c.max_marks || 0), 0);
          const exceedsMax = splitSum > createReviewModal.max_marks;
          const handleCreateWithSchedule = async (publish: boolean) => {
            if (!createReviewModal.name.trim() || !createReviewModal.subtitle.trim()) {
              notify('Enter review stage name and subtitle.', 'error');
              return;
            }
            if (exceedsMax) {
              notify(`Split-up sum (${splitSum}) cannot exceed max marks (${createReviewModal.max_marks}).`, 'error');
              return;
            }
            setSavingNewReview(true);
            try {
              const nextNum = stages.length > 0 ? Math.max(...stages.map((s) => s.stage_number)) + 1 : 0;
              const created = await createReviewStage({
                stage_number: nextNum,
                name: createReviewModal.name,
                subtitle: createReviewModal.subtitle,
                max_marks: createReviewModal.max_marks,
                default_deadline: createReviewModal.scheduledDate || null,
                criteriaSplits: createReviewModal.criteriaSplits.map((c) => ({
                  criterion_key: c.key,
                  label: c.label,
                  max_marks: Number(c.max_marks),
                })),
              });
              await saveCommonScheduleForAllReviewers(session, db, {
                stageId: created.id,
                scheduledDate: createReviewModal.scheduledDate,
                startTime: createReviewModal.startTime,
                endTime: createReviewModal.endTime,
                venue: createReviewModal.venue,
                instructions: createReviewModal.instructions,
                publish,
              });
              setCreateReviewModal(null);
              await refresh();
              notify(
                publish
                  ? `${createReviewModal.name} created & common schedule published!`
                  : `${createReviewModal.name} created & schedule saved as draft.`,
                'success'
              );
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to create review.', 'error');
            } finally {
              setSavingNewReview(false);
            }
          };

          return (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Review Name *</span>
                  <input required value={createReviewModal.name} onChange={(e) => setCreateReviewModal({ ...createReviewModal, name: e.target.value })} placeholder="4th Review" className={INPUT_CLS} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Subtitle *</span>
                  <input required value={createReviewModal.subtitle} onChange={(e) => setCreateReviewModal({ ...createReviewModal, subtitle: e.target.value })} placeholder="Final Demo & Viva" className={INPUT_CLS} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Max Marks</span>
                  <input type="number" min={1} required value={createReviewModal.max_marks} onChange={(e) => setCreateReviewModal({ ...createReviewModal, max_marks: Number(e.target.value) || 0 })} className={INPUT_CLS} />
                </label>
              </div>

              <div className="p-3 rounded-lg bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-[11px] uppercase text-primary">Marks Split-Up</span>
                  <div className="flex items-center gap-2">
                    <Badge tone={exceedsMax ? 'error' : 'success'} mono>Sum: {splitSum} / {createReviewModal.max_marks}</Badge>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = createReviewModal.criteriaSplits.length + 1;
                        setCreateReviewModal({
                          ...createReviewModal,
                          criteriaSplits: [
                            ...createReviewModal.criteriaSplits,
                            { key: `criterion_${Date.now().toString(36)}_${nextIdx}`, label: `Criterion ${nextIdx}`, max_marks: 0 },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary font-label text-[11px]"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Split
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-outline-subtle max-h-40 overflow-y-auto">
                  {createReviewModal.criteriaSplits.map((c, idx) => (
                    <div key={c.key} className="flex items-center justify-between py-1.5 gap-2">
                      <input
                        type="text"
                        required
                        value={c.label}
                        onChange={(e) => setCreateReviewModal({
                          ...createReviewModal,
                          criteriaSplits: createReviewModal.criteriaSplits.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                        })}
                        className="flex-1 min-w-[130px] px-2.5 py-1 rounded-md border border-outline bg-surface font-body text-body-sm"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={createReviewModal.max_marks}
                          value={c.max_marks}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(createReviewModal.max_marks, Number(e.target.value) || 0));
                            setCreateReviewModal({
                              ...createReviewModal,
                              criteriaSplits: createReviewModal.criteriaSplits.map((item, i) => (i === idx ? { ...item, max_marks: val } : item)),
                            });
                          }}
                          className="w-20 px-2 py-1 text-right rounded-md border border-outline bg-surface font-mono text-mono-sm"
                        />
                        {createReviewModal.criteriaSplits.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setCreateReviewModal({
                              ...createReviewModal,
                              criteriaSplits: createReviewModal.criteriaSplits.filter((_, i) => i !== idx),
                            })}
                            className="p-1 rounded-md text-error hover:bg-error-container"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Scheduled Date</span>
                <input type="date" value={createReviewModal.scheduledDate} onChange={(e) => setCreateReviewModal({ ...createReviewModal, scheduledDate: e.target.value })} className={INPUT_CLS} />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Start Time</span>
                  <input value={createReviewModal.startTime} onChange={(e) => setCreateReviewModal({ ...createReviewModal, startTime: e.target.value })} className={INPUT_CLS} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">End Time</span>
                  <input value={createReviewModal.endTime} onChange={(e) => setCreateReviewModal({ ...createReviewModal, endTime: e.target.value })} className={INPUT_CLS} />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Venue</span>
                <input value={createReviewModal.venue} onChange={(e) => setCreateReviewModal({ ...createReviewModal, venue: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Instructions</span>
                <textarea rows={2} value={createReviewModal.instructions} onChange={(e) => setCreateReviewModal({ ...createReviewModal, instructions: e.target.value })} placeholder="Optional instructions..." className={INPUT_CLS} />
              </label>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button type="button" disabled={savingNewReview || exceedsMax} onClick={() => void handleCreateWithSchedule(false)} className={BTN_OUTLINE}>
                  Save Draft
                </button>
                <button type="button" disabled={savingNewReview || exceedsMax} onClick={() => void handleCreateWithSchedule(true)} className={BTN_PRIMARY}>
                  Publish Common Schedule
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Edit Review Stage & Splits Modal (Coordinator) */}
      <Modal
        open={Boolean(editingStageModal)}
        onClose={() => setEditingStageModal(null)}
        title={`Configure ${editingStageModal?.name ?? 'Review Stage'}`}
        subtitle="Add, edit, or delete mark splits. Split-up total cannot exceed Fixed Max Marks."
        maxWidth="max-w-lg"
      >
        {editingStageModal && (() => {
          const splitSum = editingStageModal.criteriaSplits.reduce((acc, c) => acc + Number(c.max_marks || 0), 0);
          const exceedsMax = splitSum > editingStageModal.max_marks;
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (exceedsMax) {
                  notify(`Split-up sum (${splitSum}) cannot exceed max marks (${editingStageModal.max_marks}).`, 'error');
                  return;
                }
                try {
                  await adminUpdateStageConfig(
                    editingStageModal.id,
                    {
                      name: editingStageModal.name.trim(),
                      subtitle: editingStageModal.subtitle.trim(),
                      max_marks: editingStageModal.max_marks,
                      default_deadline: editingStageModal.default_deadline || null,
                    },
                    editingStageModal.criteriaSplits.map((c, idx) => ({
                      criterion_key: c.key,
                      label: c.label,
                      max_marks: Number(c.max_marks),
                      display_order: idx + 1,
                    }))
                  );
                  setEditingStageModal(null);
                  await refresh();
                  notify(`${editingStageModal.name} updated.`, 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Update failed.', 'error');
                }
              }}
              className="flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required value={editingStageModal.name} onChange={(e) => setEditingStageModal({ ...editingStageModal, name: e.target.value })} placeholder="Stage Name" className={INPUT_CLS} />
                <input required value={editingStageModal.subtitle} onChange={(e) => setEditingStageModal({ ...editingStageModal, subtitle: e.target.value })} placeholder="Subtitle" className={INPUT_CLS} />
                <input type="number" min={1} required value={editingStageModal.max_marks} onChange={(e) => setEditingStageModal({ ...editingStageModal, max_marks: Number(e.target.value) })} placeholder="Max Marks" className={INPUT_CLS} />
                <input type="date" value={editingStageModal.default_deadline} onChange={(e) => setEditingStageModal({ ...editingStageModal, default_deadline: e.target.value })} className={INPUT_CLS} />
              </div>
              <div className="p-3.5 rounded-lg bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-[11px] uppercase text-primary">Marks Split-Up (Add / Edit / Delete)</span>
                  <div className="flex items-center gap-2">
                    <Badge tone={exceedsMax ? 'error' : 'success'} mono>Sum: {splitSum} / {editingStageModal.max_marks}</Badge>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = editingStageModal.criteriaSplits.length + 1;
                        setEditingStageModal({
                          ...editingStageModal,
                          criteriaSplits: [
                            ...editingStageModal.criteriaSplits,
                            { key: `criterion_${Date.now().toString(36)}_${nextIdx}`, label: `Criterion ${nextIdx}`, max_marks: 0 },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary font-label text-[11px]"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Split
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-outline-subtle">
                  {editingStageModal.criteriaSplits.map((c, idx) => (
                    <div key={c.key} className="flex flex-wrap items-center justify-between py-2 gap-2">
                      <input
                        type="text"
                        required
                        value={c.label}
                        onChange={(e) => setEditingStageModal({
                          ...editingStageModal,
                          criteriaSplits: editingStageModal.criteriaSplits.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                        })}
                        className="flex-1 min-w-[140px] px-2.5 py-1 rounded-md border border-outline bg-surface font-body text-body-sm"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={editingStageModal.max_marks}
                          required
                          value={c.max_marks}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(editingStageModal.max_marks, Number(e.target.value) || 0));
                            setEditingStageModal({
                              ...editingStageModal,
                              criteriaSplits: editingStageModal.criteriaSplits.map((item, i) => (i === idx ? { ...item, max_marks: val } : item)),
                            });
                          }}
                          className="w-20 px-2.5 py-1 text-right rounded-md border border-outline bg-surface font-mono text-mono-sm"
                        />
                        {editingStageModal.criteriaSplits.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setEditingStageModal({
                              ...editingStageModal,
                              criteriaSplits: editingStageModal.criteriaSplits.filter((_, i) => i !== idx),
                            })}
                            className="p-1.5 rounded-md text-error hover:bg-error-container"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditingStageModal(null)} className={BTN_OUTLINE}>Cancel</button>
                <button type="submit" disabled={exceedsMax} className={BTN_PRIMARY}>Save Stage</button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <Modal
        open={Boolean(viewingTeam)}
        onClose={() => setViewingTeam(null)}
        title={viewingTeam?.project?.title ?? viewingTeam?.team.team_name ?? 'Team Details'}
        subtitle={viewingTeam ? `Team: ${viewingTeam.team.team_name} • Team ID: ${viewingTeam.team.final_team_id ?? viewingTeam.team.team_code}` : ''}
        maxWidth="max-w-2xl"
      >
        {viewingTeam && (
          <div className="flex flex-col gap-3">
            <TeamProjectTimeline team={viewingTeam.team} project={viewingTeam.project} />
            {viewingTeam.project && (
              <div className="p-3.5 rounded-md bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[11px] uppercase text-primary">Abstract</p>
                <p className="font-body text-body-sm text-on-surface mt-1 whitespace-pre-wrap">{viewingTeam.project.abstract}</p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              {viewingTeam.members.map((m) => (
                <div key={m.student.id} className="p-3 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-label text-body-sm font-bold text-on-surface">{m.student.student_name}</p>
                      <DeptBadge dept={m.student.department} />
                    </div>
                    <p className="font-mono text-[11px] text-primary break-all mt-0.5">{m.student.roll_number} • {m.student.email}</p>
                  </div>
                  <Badge tone={m.membership.is_leader ? 'primary' : 'neutral'} className="shrink-0">{m.membership.is_leader ? 'Leader' : 'Member'}</Badge>
                </div>
              ))}
            </div>
            {(() => {
              const teamSdgs = (db.sdg_submissions ?? []).filter((s) => s.team_id === viewingTeam.team.id);
              if (teamSdgs.length === 0) return null;
              return (
                <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-primary">Attached SDG Submissions ({teamSdgs.length})</p>
                  {teamSdgs.map((sdg) => (
                    <div key={sdg.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {sdg.sdg_goals.map((g) => (
                            <Badge key={g} tone="primary">{g}</Badge>
                          ))}
                        </div>
                        <button type="button" onClick={() => void openPdfPreview(sdg.file_path, sdg.file_name)} className={BTN_OUTLINE}>
                          <Eye className="w-3.5 h-3.5" /> Preview SDG PDF
                        </button>
                      </div>
                      <p className="font-label text-body-sm font-bold text-on-surface">{sdg.title}</p>
                      <p className="font-body text-[12px] text-on-surface-muted">{sdg.summary}</p>
                      {(sdg.attached_stage_ids ?? []).length > 0 && (
                        <p className="font-mono text-[11px] text-primary">
                          Attached to: {sdg.attached_stage_ids.map((id) => stages.find((st) => st.id === id)?.name ?? '').filter(Boolean).join(', ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
            {(() => {
              const teamPapers = (db.paper_publications ?? []).filter((p) => p.team_id === viewingTeam.team.id);
              if (teamPapers.length === 0) return null;
              return (
                <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-primary">Paper Publications ({teamPapers.length})</p>
                  {teamPapers.map((p) => (
                    <div key={p.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-body-sm font-bold text-on-surface">{p.paper_title}</span>
                        <Badge tone={p.verification_status === 'verified' ? 'success' : p.verification_status === 'rejected' ? 'error' : 'warning'}>
                          {p.verification_status === 'verified' ? 'Verified' : p.verification_status === 'rejected' ? 'Rejected' : 'Pending'}
                        </Badge>
                      </div>
                      <p className="font-body text-[12px] text-on-surface-muted">{p.journal_or_conference} • {p.publication_type} ({p.publication_status})</p>
                      {p.doi_or_link && <p className="font-mono text-[11px] text-primary break-all">{p.doi_or_link}</p>}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Common Schedule Modal (Applies to All Reviewers) */}
      <Modal
        open={Boolean(schModal)}
        onClose={() => setSchModal(null)}
        title={schModal ? `Common Schedule — ${schModal.stageName}` : 'Common Schedule'}
        subtitle="Applies uniformly to all faculty reviewers and notifies all students when published."
      >
        {schModal && (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Scheduled Date</span>
              <input type="date" value={schModal.date} onChange={(e) => setSchModal({ ...schModal, date: e.target.value })} className={INPUT_CLS} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Start Time</span>
                <input value={schModal.startTime} onChange={(e) => setSchModal({ ...schModal, startTime: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">End Time</span>
                <input value={schModal.endTime} onChange={(e) => setSchModal({ ...schModal, endTime: e.target.value })} className={INPUT_CLS} />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Venue</span>
              <input value={schModal.venue} onChange={(e) => setSchModal({ ...schModal, venue: e.target.value })} className={INPUT_CLS} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Instructions</span>
              <textarea rows={2} value={schModal.instructions} onChange={(e) => setSchModal({ ...schModal, instructions: e.target.value })} className={INPUT_CLS} placeholder="Optional instructions..." />
            </label>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingSch}
                onClick={async () => {
                  setSavingSch(true);
                  try {
                    await saveCommonScheduleForAllReviewers(session, db, {
                      stageId: schModal.stageId,
                      scheduledDate: schModal.date,
                      startTime: schModal.startTime,
                      endTime: schModal.endTime,
                      venue: schModal.venue,
                      instructions: schModal.instructions,
                      publish: false,
                    });
                    setSchModal(null);
                    await refresh();
                    notify('Common schedule saved as draft across all reviewers.', 'success');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  } finally {
                    setSavingSch(false);
                  }
                }}
                className={BTN_OUTLINE}
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingSch}
                onClick={async () => {
                  setSavingSch(true);
                  try {
                    await saveCommonScheduleForAllReviewers(session, db, {
                      stageId: schModal.stageId,
                      scheduledDate: schModal.date,
                      startTime: schModal.startTime,
                      endTime: schModal.endTime,
                      venue: schModal.venue,
                      instructions: schModal.instructions,
                      publish: true,
                    });
                    setSchModal(null);
                    await refresh();
                    notify('Common review schedule published to all reviewers & students!', 'success');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  } finally {
                    setSavingSch(false);
                  }
                }}
                className={BTN_PRIMARY}
              >
                Publish Common Schedule
              </button>
            </div>
          </div>
        )}
      </Modal>
    </PortalShell>
  );
}
