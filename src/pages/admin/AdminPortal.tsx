import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  Lock,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  User,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../../components/layout/PortalShell';
import { AuditControlCentre } from '../../components/admin/AuditControlCentre';
import { SystemSettingsPage } from '../../components/admin/SystemSettingsPage';
import { PaperPublicationsPage } from '../../components/shared/PaperPublicationsPage';
import { TemplatesPage } from '../../components/shared/TemplatesPage';
import { CriteriaScoreBreakdown, EvaluationCriteriaForm } from '../../components/shared/EvaluationCriteriaForm';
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
  INPUT_CLS,
  Modal,
  Pagination,
  SectionHeader,
  ConfirmDialog,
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
  adminAddStudentToTeam,
  adminAssignReviewerToTeam,
  adminChangeTeamLeader,
  adminCreateCoordinator,
  adminCreateReviewer,
  adminCreateStudent,
  adminRemoveStudentFromTeam,
  adminResetUserPassword,
  adminSetStudentMarkPublished,
  adminToggleGlobalFormationLock,
  adminToggleTeamLock,
  adminToggleUserActive,
  adminUpdateProfileRoles,
  adminUpdateStageConfig,
  adminUpdateTeamCapacity,
  createProject,
  getEnrichedReviewers,
  getEnrichedStudents,
  getEnrichedTeams,
  getSubmissionExportUrl,
  getSubmissionPreviewUrl,
  isFormationLocked,
  reviewOtherDeptMemberRequest,
  reviewSubmission,
  saveAttendance,
  saveCommonReviewSchedule,
  saveCommonScheduleForAllReviewers,
  saveEvaluationMarks,
  updateProjectDetails,
} from '../../services/portalService';
import type { AttendanceStatus, EnrichedStudent, EnrichedTeam, NotificationItem, ReviewStage } from '../../types/portal';

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid, keywords: ['home', 'overview'] },
  { id: 'students', label: 'Manage Students', icon: GraduationCap, keywords: ['roll', 'bucket', 'faculty'] },
  { id: 'reviewers', label: 'Manage Reviewers', icon: UserCog, keywords: ['faculty', 'id'] },
  { id: 'teams', label: 'Teams & Projects', icon: Users, keywords: ['capacity', 'leader', 'project id'] },
  { id: 'reviews', label: 'Review Management', icon: CalendarClock, keywords: ['stage', 'schedule', 'common'] },
  { id: 'marks', label: 'Marks Management', icon: ClipboardList, keywords: ['history', 'correct', 'rubric'] },
  { id: 'attendance', label: 'Attendance', icon: UserCheck, keywords: ['present', 'absent'] },
  { id: 'documents', label: 'Document Management', icon: FileText, keywords: ['pdf', 'signed'] },
  { id: 'templates', label: 'Templates', icon: FileSpreadsheet, keywords: ['template', 'pdf'] },
  { id: 'papers', label: 'Paper Publication', icon: BookOpen, keywords: ['paper', 'journal', 'conference'] },
  { id: 'reports', label: 'Reports & Export', icon: BarChart3, keywords: ['excel', 'pdf'] },
  { id: 'support', label: 'Help & Support', icon: HelpCircle, keywords: ['ticket', 'other'] },
  { id: 'audit', label: 'Audit Logs', icon: ShieldCheck, keywords: ['security', 'log'] },
  { id: 'settings', label: 'System Settings', icon: Settings, keywords: ['maintenance', 'system', 'academic', 'locks'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, keywords: ['alert'] },
  { id: 'profile', label: 'Profile & Account', icon: User, keywords: ['password'] },
];

const PAGE_SIZE = 12;

export function AdminPortal() {
  const { session, db, refresh, notify, openPdfPreview } = usePortal();
  const [activeView, setActiveView] = usePersistedView('admin', 'dashboard');
  const [focusedTicketId, setFocusedTicketId] = useState<string | null>(null);

  const [stuViewMode, setStuViewMode] = useViewMode('adm_students', 'card');
  const [revViewMode, setRevViewMode] = useViewMode('adm_reviewers', 'card');
  const [teamViewMode, setTeamViewMode] = useViewMode('adm_teams', 'card');
  const [reviewViewMode, setReviewViewMode] = useViewMode('adm_reviews', 'card');
  const [marksViewMode, setMarksViewMode] = useViewMode('adm_marks', 'card');
  const [attViewMode, setAttViewMode] = useViewMode('adm_att', 'card');
  const [docViewMode, setDocViewMode] = useViewMode('adm_docs', 'card');
  const [repViewMode, setRepViewMode] = useViewMode('adm_reports', 'card');

  // Student filters & modals
  const [stuSearch, setStuSearch] = useState('');
  const [stuBucket, setStuBucket] = useState('ALL');
  const [stuGroup, setStuGroup] = useState('ALL');
  const [stuRevFilter, setStuRevFilter] = useState('ALL');
  const [stuPage, setStuPage] = useState(1);
  const [createStuOpen, setCreateStuOpen] = useState(false);
  const [newStu, setNewStu] = useState({
    student_name: '',
    email: '',
    roll_number: '',
    bucket: '',
    reviewer_id: '',
    section: 'A',
    batch: '2024-2028',
  });
  const [viewingStudent, setViewingStudent] = useState<EnrichedStudent | null>(null);

  // Reviewer & Coordinator modals
  const [revSearch, setRevSearch] = useState('');
  const [createRevOpen, setCreateRevOpen] = useState(false);
  const [newRev, setNewRev] = useState({
    faculty_name: '',
    email: '',
    faculty_id: '',
    designation: 'Assistant Professor',
    cabin_or_room: '',
  });
  const [createCoordOpen, setCreateCoordOpen] = useState(false);
  const [newCoord, setNewCoord] = useState({
    full_name: '',
    email: '',
    phone: '',
    department: 'Information Technology',
  });
  const [resettingUser, setResettingUser] = useState<{ authUserId: string; name: string } | null>(null);
  const [resettingPwd, setResettingPwd] = useState(false);

  // Team & project management filters & modals
  const [teamSearch, setTeamSearch] = useState('');
  const [teamFacFilter, setTeamFacFilter] = useState('ALL');
  const [teamStatusFilter, setTeamStatusFilter] = useState('ALL');
  const [managingTeamId, setManagingTeamId] = useState<string | null>(null);
  const [capacityInput, setCapacityInput] = useState(2);
  const [addStudentId, setAddStudentId] = useState('');
  const [editProjTitle, setEditProjTitle] = useState('');
  const [editProjDesc, setEditProjDesc] = useState('');
  const [editProjAbstract, setEditProjAbstract] = useState('');

  // Marks correction modal
  const [editingMark, setEditingMark] = useState<{
    teamId: string;
    stage: ReviewStage;
    studentId: string;
    studentName: string;
    rollNumber: string;
    criteria: Record<string, string>;
    feedback: string;
    reason: string;
  } | null>(null);

  // Common Schedule form & Stage Edit Modal
  const [schRevId, setSchRevId] = useState('');
  const [schStageId, setSchStageId] = useState('');
  const [schDate, setSchDate] = useState('2027-03-14');
  const [schStartTime, setSchStartTime] = useState('09:00 AM');
  const [schEndTime, setSchEndTime] = useState('12:00 PM');
  const [schVenue, setSchVenue] = useState('Design Thinking Lab');
  const [schInstructions, setSchInstructions] = useState('');
  const [editingStageModal, setEditingStageModal] = useState<{
    id: string;
    name: string;
    subtitle: string;
    max_marks: number;
    default_deadline: string;
    stage_number: number;
    criteriaSplits: Array<{ key: string; label: string; max_marks: number }>;
  } | null>(null);

  // Filters
  const [marksSearch, setMarksSearch] = useState('');
  const [togglingMarkId, setTogglingMarkId] = useState<string | null>(null);
  const [attFilter, setAttFilter] = useState('ALL');
  const [docFilter, setDocFilter] = useState('ALL');
  const [docRevFilter, setDocRevFilter] = useState('ALL');
  const [exportingDocs, setExportingDocs] = useState<string | null>(null);

  const students = useMemo(() => (db ? getEnrichedStudents(db) : []), [db]);
  const reviewers = useMemo(() => (db ? getEnrichedReviewers(db) : []), [db]);
  const teams = useMemo(() => (db ? getEnrichedTeams(db) : []), [db]);
  const stages = useMemo(() => (db ? [...db.review_stages].sort((a, b) => a.stage_number - b.stage_number) : []), [db]);
  const coordinators = useMemo(() => (db ? db.profiles.filter((p) => p.role === 'coordinator') : []), [db]);

  useEffect(() => {
    if (!db || !schRevId || !schStageId) return;
    const existing = db.review_schedules.find((s) => s.reviewer_id === schRevId && s.stage_id === schStageId);
    if (existing) {
      setSchDate(existing.scheduled_date);
      setSchStartTime(existing.start_time);
      setSchEndTime(existing.end_time);
      setSchVenue(existing.venue);
      setSchInstructions(existing.instructions);
    }
  }, [db, schRevId, schStageId]);

  if (!db || !session) return null;

  const formationLocked = isFormationLocked(db);
  const openTicketsCount = db.support_tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
  const pendingDocsCount = db.submissions.filter((s) => s.status === 'pending_verification').length;
  const managingTeam: EnrichedTeam | null = teams.find((t) => t.team.id === managingTeamId) ?? null;
  const buckets = Array.from(new Set(students.map((s) => s.student.bucket).filter(Boolean))).sort();
  const extractGroup = (bucket: string) => {
    const m = bucket.match(/\bG\d+\b/i);
    return m ? m[0].toUpperCase() : '';
  };
  const groups = Array.from(new Set(students.map((s) => extractGroup(s.student.bucket)).filter(Boolean))).sort();

  // Strictly filter WITHOUT re-sorting — preserves original Excel source_order!
  const filteredStudents = students.filter((s) => {
    const q = stuSearch.trim().toLowerCase();
    const matchesBucket = stuBucket === 'ALL' || s.student.bucket === stuBucket;
    const matchesGroup = stuGroup === 'ALL' || extractGroup(s.student.bucket) === stuGroup;
    const matchesRev = stuRevFilter === 'ALL' || s.reviewer?.faculty_id === stuRevFilter;
    const matchesQ =
      !q ||
      s.student.student_name.toLowerCase().includes(q) ||
      s.student.roll_number.toLowerCase().includes(q) ||
      s.student.email.toLowerCase().includes(q) ||
      s.student.bucket.toLowerCase().includes(q) ||
      (s.reviewer?.faculty_name ?? '').toLowerCase().includes(q) ||
      (s.reviewer?.faculty_id ?? '').toLowerCase().includes(q) ||
      (s.project?.project_code ?? '').toLowerCase().includes(q);
    return matchesBucket && matchesGroup && matchesRev && matchesQ;
  });
  const totalStuPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((stuPage - 1) * PAGE_SIZE, stuPage * PAGE_SIZE);

  const allFacultyDirectory = useMemo(() => {
    const revEntries = db.reviewers.map((reviewer) => ({
      reviewer,
      assignedStudentsCount: db.students.filter((s) => s.reviewer_id === reviewer.id).length,
      assignedTeams: db.teams.filter((t) => t.assigned_reviewer_id === reviewer.id),
    }));
    const revAuthIds = new Set(db.reviewers.map((r) => r.auth_user_id).filter(Boolean));
    const standaloneCoords = coordinators
      .filter((c) => !revAuthIds.has(c.auth_user_id))
      .map((c) => ({
        reviewer: {
          id: c.id,
          auth_user_id: c.auth_user_id,
          faculty_id: 'COORD',
          faculty_name: c.full_name,
          email: c.email,
          designation: 'Coordinator',
          department: c.department,
          csv_faculty: '',
          expected_student_count: 0,
          cabin_or_room: '',
          account_status: c.account_status,
          must_change_password: c.must_change_password,
          created_at: c.created_at,
          updated_at: c.updated_at,
        },
        assignedStudentsCount: 0,
        assignedTeams: [],
      }));
    return [...revEntries, ...standaloneCoords];
  }, [db, coordinators]);

  const filteredReviewers = allFacultyDirectory.filter((r) => {
    const q = revSearch.trim().toLowerCase();
    return (
      !q ||
      r.reviewer.faculty_name.toLowerCase().includes(q) ||
      r.reviewer.faculty_id.toLowerCase().includes(q) ||
      r.reviewer.email.toLowerCase().includes(q)
    );
  });

  // Deduplicated teams matching search, mixed-faculty filter, and status filter
  const filteredTeams = teams.filter((t) => {
    const q = teamSearch.trim().toLowerCase();
    const matchesFac =
      teamFacFilter === 'ALL' ||
      t.team.assigned_reviewer_id === teamFacFilter ||
      t.members.some((m) => m.student.reviewer_id === teamFacFilter);

    const matchesStatus =
      teamStatusFilter === 'ALL' ||
      (teamStatusFilter === 'awaiting' && !t.team.is_finalized && t.members.length < 2) ||
      (teamStatusFilter === 'ready' && !t.team.is_finalized && t.members.length >= 2) ||
      (teamStatusFilter === 'finalized' && t.team.is_finalized) ||
      (teamStatusFilter === 'project_created' && Boolean(t.project));

    const matchesQ =
      !q ||
      t.team.team_code.toLowerCase().includes(q) ||
      t.team.team_name.toLowerCase().includes(q) ||
      (t.project?.project_code ?? '').toLowerCase().includes(q) ||
      (t.project?.title ?? '').toLowerCase().includes(q) ||
      t.members.some((m) => m.student.student_name.toLowerCase().includes(q) || m.student.roll_number.toLowerCase().includes(q));

    return matchesFac && matchesStatus && matchesQ;
  });

  const openManageTeam = (t: EnrichedTeam) => {
    setManagingTeamId(t.team.id);
    setCapacityInput(t.team.max_capacity);
    setEditProjTitle(t.project?.title ?? '');
    setEditProjDesc(t.project?.description ?? '');
    setEditProjAbstract(t.project?.abstract ?? '');
    setAddStudentId('');
  };

  const handleNotificationNavigate = (n: NotificationItem) => {
    if (!n.target_view) return;
    if (n.target_view === 'support' && n.target_record_id) setFocusedTicketId(n.target_record_id);
    setActiveView(n.target_view);
  };

  const REPORT_DEFS = [
    { key: 'student_performance', title: 'Student Performance', desc: 'Total marks & attendance per student.' },
    { key: 'team_performance', title: 'Team & Project Performance', desc: 'Team ID, Team ID, reviewer, capacity & progress.' },
    { key: 'individual_marks', title: 'Individual Marks & Criteria', desc: 'Criterion-wise marks & publication status per student.' },
    { key: 'review_completion', title: 'Review Completion Matrix', desc: '0th to 3rd review status across all teams.' },
    { key: 'attendance', title: 'Attendance Report', desc: 'Individual review attendance ledger.' },
    { key: 'reviewer_activity', title: 'Reviewer Activity', desc: 'Assigned students, teams, evaluations & PDFs verified.' },
    { key: 'document_submissions', title: 'Document Submissions', desc: 'Signed PDF status & reviewer comments.' },
  ] as const;

  const generateReport = (reportKey: (typeof REPORT_DEFS)[number]['key'], format: 'pdf' | 'excel') => {
    let title = '';
    let columns: Array<{ header: string; key: string }> = [];
    let rows: Record<string, unknown>[] = [];

    if (reportKey === 'student_performance') {
      title = 'Student Performance Report';
      columns = [
        { header: 'Roll Number', key: 'roll' },
        { header: 'Student Name', key: 'name' },
        { header: 'Bucket', key: 'bucket' },
        { header: 'Faculty ID', key: 'fac' },
        { header: 'Team ID', key: 'team' },
        { header: 'Team ID', key: 'proj' },
        { header: 'Total Marks', key: 'marks' },
        { header: 'Max', key: 'max' },
        { header: 'Attendance %', key: 'att' },
      ];
      rows = students.map((s) => {
        const marks = db.evaluation_marks.filter((m) => m.student_id === s.student.id);
        const tot = marks.reduce((sum, m) => sum + Number(m.marks_obtained), 0);
        const mx = marks.reduce((sum, m) => sum + Number(m.max_marks), 0);
        const att = db.attendance.filter((a) => a.student_id === s.student.id);
        const pres = att.filter((a) => a.status === 'present').length;
        return {
          roll: s.student.roll_number,
          name: s.student.student_name,
          bucket: s.student.bucket,
          fac: s.reviewer?.faculty_id ?? 'Unassigned',
          team: s.team?.team_code ?? 'Unassigned',
          proj: s.team?.final_team_id ?? s.team?.team_code ?? 'Not Created',
          marks: tot,
          max: mx,
          att: att.length > 0 ? `${Math.round((pres / att.length) * 100)}%` : '—',
        };
      });
    } else if (reportKey === 'team_performance') {
      title = 'Team & Project Performance Report';
      columns = [
        { header: 'Team ID', key: 'proj' },
        { header: 'Team ID', key: 'code' },
        { header: 'Team Name', key: 'tname' },
        { header: 'Project Title', key: 'title' },
        { header: 'Reviewer', key: 'rev' },
        { header: 'Members / Cap', key: 'cap' },
        { header: 'Status', key: 'status' },
      ];
      rows = teams.map((t) => ({
        proj: t.team.final_team_id ?? t.team.team_code,
        code: t.team.team_code,
        tname: t.team.team_name,
        title: t.project?.title ?? '—',
        rev: t.reviewer ? `${t.reviewer.faculty_name} (${t.reviewer.faculty_id})` : 'Unassigned',
        cap: `${t.members.length} / ${t.team.max_capacity}`,
        status: t.projectStatus,
      }));
    } else if (reportKey === 'individual_marks') {
      title = 'Individual Criterion-wise Marks Report';
      columns = [
        { header: 'Team ID', key: 'proj' },
        { header: 'Team ID', key: 'code' },
        { header: 'Roll Number', key: 'roll' },
        { header: 'Student', key: 'name' },
        { header: 'Stage', key: 'stage' },
        { header: 'Criteria Breakdown', key: 'criteria' },
        { header: 'Total', key: 'marks' },
        { header: 'Status', key: 'status' },
      ];
      rows = db.evaluation_marks.map((m) => {
        const ev = db.evaluations.find((e) => e.id === m.evaluation_id);
        const tm = db.teams.find((t) => t.id === ev?.team_id);
        const proj = db.projects.find((p) => p.team_id === tm?.id);
        const stg = stages.find((s) => s.id === ev?.stage_id);
        const stu = students.find((s) => s.student.id === m.student_id);
        const crit = stg
          ? getCriteriaForStage(stg).map((c) => `${c.label}: ${m.criteria_scores?.[c.key] ?? 0}`).join(' | ')
          : '';
        return {
          proj: tm?.final_team_id ?? tm?.team_code ?? 'Not Created',
          code: tm?.team_code ?? '—',
          roll: stu?.student.roll_number ?? '—',
          name: stu?.student.student_name ?? '—',
          stage: stg?.name ?? '—',
          criteria: crit,
          marks: `${m.marks_obtained} / ${m.max_marks}`,
          status: m.is_published ? 'Published' : 'Draft',
        };
      });
    } else if (reportKey === 'review_completion') {
      title = 'Review Completion Matrix';
      columns = [
        { header: 'Team ID', key: 'proj' },
        { header: 'Team ID', key: 'code' },
        { header: '0th Review', key: 's0' },
        { header: '1st Review', key: 's1' },
        { header: '2nd Review', key: 's2' },
        { header: '3rd Review', key: 's3' },
      ];
      rows = teams.map((t) => {
        const row: Record<string, unknown> = { proj: t.team.final_team_id ?? t.team.team_code, code: t.team.team_code };
        [0, 1, 2, 3].forEach((n) => {
          const stg = stages.find((s) => s.stage_number === n);
          const ev = stg ? db.evaluations.find((e) => e.team_id === t.team.id && e.stage_id === stg.id) : null;
          row[`s${n}`] = ev?.status === 'published' ? 'Published' : ev ? 'Draft' : 'Pending';
        });
        return row;
      });
    } else if (reportKey === 'attendance') {
      title = 'Attendance Report';
      columns = [
        { header: 'Team ID', key: 'proj' },
        { header: 'Team ID', key: 'code' },
        { header: 'Stage', key: 'stage' },
        { header: 'Roll Number', key: 'roll' },
        { header: 'Student', key: 'name' },
        { header: 'Date', key: 'date' },
        { header: 'Status', key: 'status' },
      ];
      rows = db.attendance.map((a) => {
        const tm = db.teams.find((t) => t.id === a.team_id);
        const proj = db.projects.find((p) => p.team_id === a.team_id);
        const stg = stages.find((s) => s.id === a.stage_id);
        const stu = students.find((s) => s.student.id === a.student_id);
        return {
          proj: tm?.final_team_id ?? tm?.team_code ?? 'Not Created',
          code: tm?.team_code ?? '—',
          stage: stg?.name ?? '—',
          roll: stu?.student.roll_number ?? '—',
          name: stu?.student.student_name ?? '—',
          date: a.review_date,
          status: a.status.toUpperCase(),
        };
      });
    } else if (reportKey === 'reviewer_activity') {
      title = 'Reviewer Activity Report';
      columns = [
        { header: 'Faculty ID', key: 'emp' },
        { header: 'Reviewer Name', key: 'name' },
        { header: 'Assigned Students', key: 'stus' },
        { header: 'Assigned Teams', key: 'teams' },
        { header: 'Evaluations', key: 'evals' },
        { header: 'Docs Verified', key: 'docs' },
      ];
      rows = reviewers.map((r) => ({
        emp: r.reviewer.faculty_id,
        name: r.reviewer.faculty_name,
        stus: r.assignedStudentsCount,
        teams: r.assignedTeams.length,
        evals: db.evaluations.filter((e) => e.reviewer_id === r.reviewer.id).length,
        docs: db.submissions.filter((s) => s.verified_by === r.reviewer.auth_user_id && s.status === 'verified').length,
      }));
    } else {
      title = 'Document Submissions Report';
      columns = [
        { header: 'Team ID', key: 'proj' },
        { header: 'Team ID', key: 'code' },
        { header: 'Stage', key: 'stage' },
        { header: 'File Name', key: 'file' },
        { header: 'Uploaded', key: 'date' },
        { header: 'Status', key: 'status' },
      ];
      rows = db.submissions.map((s) => {
        const tm = db.teams.find((t) => t.id === s.team_id);
        const proj = db.projects.find((p) => p.team_id === s.team_id);
        const stg = stages.find((st) => st.id === s.stage_id);
        return {
          proj: tm?.final_team_id ?? tm?.team_code ?? 'Not Created',
          code: tm?.team_code ?? '—',
          stage: stg?.name ?? '—',
          file: s.file_name,
          date: formatDate(s.uploaded_at),
          status: s.status.replace(/_/g, ' '),
        };
      });
    }

    if (format === 'excel') exportToExcel(`REC_GE23627_${reportKey}`, title, columns, rows);
    else exportToPDF(`REC_GE23627_${reportKey}`, title, 'GE23627 • Academic Year 2026–2027', columns, rows);
    notify(`Exported ${title} (${format.toUpperCase()})`, 'success');
  };

  return (
    <PortalShell
      workspaceLabel="Admin Workspace"
      navItems={ADMIN_NAV}
      activeView={activeView}
      onSelectView={setActiveView}
    >
      {/* ==================== DASHBOARD (100% Live DB Counts) ==================== */}
      {activeView === 'dashboard' && (
        <div className="flex flex-col gap-4">
          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-[11px] uppercase tracking-[0.06em] text-primary">
                Admin Governance Console • GE23627 • 2026–2027
              </p>
              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-on-surface mt-0.5">
                Welcome, {session.user.full_name}
              </h1>
              <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                Live Supabase directory counts, team capacities, Original Team IDs, common review schedules, marks &amp; reports.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await adminToggleGlobalFormationLock(session, !formationLocked);
                    await refresh();
                    notify(formationLocked ? 'Team formation unlocked globally.' : 'Team formation locked globally.', 'info');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  }
                }}
                className={formationLocked ? BTN_SECONDARY : BTN_OUTLINE}
              >
                {formationLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>{formationLocked ? 'Unlock Formation' : 'Lock Formation'}</span>
              </button>
            </div>
          </Card>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
            <Card className="p-4 flex flex-col justify-between gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Total Students</span>
              <p className="font-headline text-headline-lg text-on-surface tabular-nums">{students.length}</p>
              <p className="font-body text-[12px] text-primary">{students.filter((s) => !s.team).length} without team</p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Teams &amp; Projects</span>
              <p className="font-headline text-headline-lg text-on-surface tabular-nums">{teams.length} / {db.projects.length}</p>
              <p className="font-body text-[12px] text-on-surface-muted">
                {teams.filter((t) => !t.project).length} awaiting project
              </p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Pending Signed PDFs</span>
              <p className="font-headline text-headline-lg text-on-warning-container tabular-nums">{pendingDocsCount}</p>
              <p className="font-body text-[12px] text-on-surface-muted">{db.submissions.length} total uploads</p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-1.5">
              <span className="font-body text-body-sm text-on-surface-muted">Open Tickets</span>
              <p className="font-headline text-headline-lg text-primary tabular-nums">{openTicketsCount}</p>
              <p className="font-body text-[12px] text-on-surface-muted">{reviewers.length} reviewers</p>
            </Card>
          </div>

          {/* Live Student Distribution per Reviewer */}
          <Card className="p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-on-surface">Reviewer Assignment Distribution</h2>
              <button type="button" onClick={() => setActiveView('reviewers')} className="font-label text-label-sm text-primary hover:underline">
                Manage Reviewers →
              </button>
            </div>
            {reviewers.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-muted">
                No reviewers imported yet. Run <code className="font-mono text-primary">npm run import:dti</code> after placing both Excel sheets in <code className="font-mono">data/</code>.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {reviewers.map((r) => (
                  <div key={r.reviewer.id} className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-1">
                      <Badge tone="primary" mono>{r.reviewer.faculty_id}</Badge>
                      {r.reviewer.expected_student_count > 0 && (
                        <Badge tone={r.assignedStudentsCount === r.reviewer.expected_student_count ? 'success' : 'warning'}>
                          {r.assignedStudentsCount === r.reviewer.expected_student_count ? 'Match' : `Exp ${r.reviewer.expected_student_count}`}
                        </Badge>
                      )}
                    </div>
                    <p className="font-label text-body-sm font-bold text-on-surface truncate mt-1">{r.reviewer.faculty_name}</p>
                    <p className="font-headline text-headline-md text-primary tabular-nums">{r.assignedStudentsCount}</p>
                    <p className="font-body text-[11px] text-on-surface-muted">assigned students • {r.assignedTeams.length} teams</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-7 p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">Recent Audit Logs</h2>
                <button type="button" onClick={() => setActiveView('audit')} className="font-label text-label-sm text-primary hover:underline">
                  View All →
                </button>
              </div>
              {db.audit_logs.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted">No audit logs recorded yet.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {db.audit_logs.slice(0, 6).map((log) => {
                    const actor = db.profiles.find((p) => p.auth_user_id === log.actor_id);
                    return (
                      <div key={log.id} className="p-2.5 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-primary">{log.action}</span>
                          <span className="font-body text-[12px] text-on-surface-muted ml-2">by {actor?.full_name ?? 'System'}</span>
                        </div>
                        <span className="font-body text-[11px] text-on-surface-muted tabular-nums">{formatDateTime(log.created_at)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="lg:col-span-5 p-4 sm:p-5 flex flex-col gap-2.5">
              <h2 className="font-headline text-headline-md text-on-surface">Quick Actions</h2>
              <button type="button" onClick={() => { setActiveView('students'); setCreateStuOpen(true); }} className="w-full p-3 rounded-md bg-surface-canvas border border-outline-subtle hover:bg-primary-container text-left flex items-center justify-between">
                <span className="font-label text-body-sm font-bold text-on-surface">Provision Student Account</span>
                <Plus className="w-4 h-4 text-primary" />
              </button>
              <button type="button" onClick={() => { setActiveView('reviewers'); setCreateRevOpen(true); }} className="w-full p-3 rounded-md bg-surface-canvas border border-outline-subtle hover:bg-primary-container text-left flex items-center justify-between">
                <span className="font-label text-body-sm font-bold text-on-surface">Add Reviewer &amp; Faculty ID</span>
                <Plus className="w-4 h-4 text-primary" />
              </button>
              <button type="button" onClick={() => setActiveView('teams')} className="w-full p-3 rounded-md bg-surface-canvas border border-outline-subtle hover:bg-primary-container text-left flex items-center justify-between">
                <span className="font-label text-body-sm font-bold text-on-surface">Override Individual Team Capacity</span>
                <Settings className="w-4 h-4 text-primary" />
              </button>
              <button type="button" onClick={() => setActiveView('reports')} className="w-full p-3 rounded-md bg-surface-canvas border border-outline-subtle hover:bg-primary-container text-left flex items-center justify-between">
                <span className="font-label text-body-sm font-bold text-on-surface">Export PDF &amp; Excel Reports</span>
                <Download className="w-4 h-4 text-primary" />
              </button>
            </Card>
          </div>
        </div>
      )}

      {/* ==================== MANAGE STUDENTS ==================== */}
      {activeView === 'students' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Student Directory • Original Excel Order Preserved"
            title={`Manage Students (${filteredStudents.length} / ${students.length})`}
            subtitle="Filtering preserves exact original Excel import order (source_order). Bulk import via scripts/import_dti_data.mjs."
            actions={
              <>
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
                <button type="button" onClick={() => setCreateStuOpen(true)} className={BTN_PRIMARY}>
                  <Plus className="w-4 h-4" /> Add Student
                </button>
                <ViewToggle mode={stuViewMode} onChange={setStuViewMode} />
              </>
            }
          />
          <Card className="p-4 flex flex-col gap-3">
            <div className="flex flex-wrap gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={stuSearch}
                  onChange={(e) => { setStuSearch(e.target.value); setStuPage(1); }}
                  placeholder="Search name, roll no, email, bucket, faculty..."
                  className={`${INPUT_CLS} pl-9 py-1.5`}
                />
              </div>
              {groups.length > 0 && (
                <select value={stuGroup} onChange={(e) => { setStuGroup(e.target.value); setStuPage(1); }} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Groups</option>
                  {groups.map((g) => <option key={g} value={g}>Group {g}</option>)}
                </select>
              )}
              {buckets.length > 0 && (
                <select value={stuBucket} onChange={(e) => { setStuBucket(e.target.value); setStuPage(1); }} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Buckets</option>
                  {buckets.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              )}
              <select value={stuRevFilter} onChange={(e) => { setStuRevFilter(e.target.value); setStuPage(1); }} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                <option value="ALL">All Faculty</option>
                {reviewers.map((r) => (
                  <option key={r.reviewer.id} value={r.reviewer.faculty_id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>
                ))}
              </select>
            </div>

            {filteredStudents.length === 0 ? (
              <EmptyState icon={<GraduationCap className="w-5 h-5" />} title="No students found" description="Import DTI_GE23627_Students.xlsx or add a student manually." />
            ) : stuViewMode === 'card' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {pagedStudents.map((s) => (
                  <Card key={s.student.id} className="p-3.5 flex flex-col justify-between gap-2.5 bg-surface-canvas/40">
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <Badge tone="primary" mono>{s.student.roll_number}</Badge>
                        <Badge tone={s.student.account_status === 'active' ? 'success' : 'error'}>
                          {s.student.account_status}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2 min-w-0">
                        <p className="font-headline text-title-md text-on-surface truncate">{s.student.student_name}</p>
                        <DeptBadge dept={s.student.department} />
                      </div>
                      <p className="font-body text-[12px] text-on-surface-muted truncate">{s.student.email}</p>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {s.reviewer && <Badge tone="neutral" mono>{s.reviewer.faculty_id}</Badge>}
                        {s.team ? <Badge tone="primary" mono>{s.team.team_code}</Badge> : <Badge tone="warning">No Team</Badge>}
                        {s.team?.final_team_id && <Badge tone="primary" mono>{s.team.final_team_id}</Badge>}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-outline-subtle text-[12px]">
                      <button type="button" onClick={() => setViewingStudent(s)} className="font-label text-primary hover:underline">View</button>
                      {s.student.auth_user_id && (
                        <button
                          type="button"
                          onClick={() => setResettingUser({ authUserId: s.student.auth_user_id!, name: s.student.student_name })}
                          className="font-label text-on-surface-muted hover:text-primary"
                        >
                          Reset Pwd
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await adminToggleUserActive(s.student.auth_user_id, 'student', s.student.id, s.student.account_status !== 'active');
                          await refresh();
                        }}
                        className={`font-label ${s.student.account_status === 'active' ? 'text-error' : 'text-success'}`}
                      >
                        {s.student.account_status === 'active' ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-outline-subtle">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Roll Number</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Name &amp; Email</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Faculty</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Bucket</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Team / Project</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                      <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {pagedStudents.map((s) => (
                      <tr key={s.student.id}>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-primary whitespace-nowrap">{s.student.roll_number}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-label text-body-sm font-bold text-on-surface">{s.student.student_name}</p>
                            <DeptBadge dept={s.student.department} />
                          </div>
                          <p className="font-body text-[11px] text-on-surface-muted">{s.student.email}</p>
                        </td>
                        <td className="px-3.5 py-2.5 font-body text-[12px] whitespace-nowrap">
                          {s.reviewer ? `${s.reviewer.faculty_id} • ${s.reviewer.faculty_name}` : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 font-body text-[12px] text-on-surface-muted">{s.student.bucket}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {s.team ? <Badge tone="primary" mono>{s.team.team_code}</Badge> : <Badge tone="neutral">No Team</Badge>}
                            {s.team?.final_team_id && <Badge tone="primary" mono>{s.team.final_team_id}</Badge>}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5"><Badge tone={s.student.account_status === 'active' ? 'success' : 'error'}>{s.student.account_status}</Badge></td>
                        <td className="px-3.5 py-2.5 text-right space-x-2.5 whitespace-nowrap">
                          <button type="button" onClick={() => setViewingStudent(s)} className="font-label text-label-sm text-primary hover:underline">View</button>
                          {s.student.auth_user_id && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminResetUserPassword(s.student.auth_user_id!);
                                  notify(`Password reset to Rec@2026.`, 'success');
                                } catch (err) {
                                  notify(err instanceof Error ? err.message : 'Failed.', 'error');
                                }
                              }}
                              className="font-label text-label-sm text-on-surface-muted hover:text-primary"
                            >
                              Reset Pwd
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await adminToggleUserActive(s.student.auth_user_id, 'student', s.student.id, s.student.account_status !== 'active');
                              await refresh();
                            }}
                            className={`font-label text-label-sm ${s.student.account_status === 'active' ? 'text-error' : 'text-success'}`}
                          >
                            {s.student.account_status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={stuPage} totalPages={totalStuPages} totalItems={filteredStudents.length} onPageChange={setStuPage} />
          </Card>
        </div>
      )}

      {/* ==================== MANAGE REVIEWERS ==================== */}
      {activeView === 'reviewers' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Faculty Directory"
            title={`Manage Reviewers & Coordinators (${allFacultyDirectory.length})`}
            actions={
              <>
                <input type="search" value={revSearch} onChange={(e) => setRevSearch(e.target.value)} placeholder="Search name, ID, email..." className={`${INPUT_CLS} w-full sm:w-56 py-1.5`} />
                <button type="button" onClick={() => setCreateCoordOpen(true)} className={BTN_SECONDARY}><Plus className="w-4 h-4" /> Add Coordinator</button>
                <button type="button" onClick={() => setCreateRevOpen(true)} className={BTN_PRIMARY}><Plus className="w-4 h-4" /> Add Reviewer</button>
                <ViewToggle mode={revViewMode} onChange={setRevViewMode} />
              </>
            }
          />
          {filteredReviewers.length === 0 ? (
            <EmptyState icon={<UserCog className="w-5 h-5" />} title="No reviewers found" description="Import DTI_GE23627_Faculty.xlsx or add a reviewer manually." />
          ) : revViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredReviewers.map((r) => {
                const prof = db.profiles.find((p) => p.auth_user_id === r.reviewer.auth_user_id);
                const curRoles: Array<'reviewer' | 'coordinator' | 'admin'> =
                  prof?.authorized_roles && prof.authorized_roles.length > 0
                    ? (prof.authorized_roles.filter((x): x is 'reviewer' | 'coordinator' | 'admin' => x !== 'student'))
                    : [((prof?.role && prof.role !== 'student' ? prof.role : 'reviewer') as 'reviewer' | 'coordinator' | 'admin')];
                return (
                  <Card key={r.reviewer.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="font-headline text-title-md text-on-surface truncate">{r.reviewer.faculty_name}</h2>
                            {curRoles.length > 1 && <Badge tone="success">Multi-Role ({curRoles.length})</Badge>}
                          </div>
                          <p className="font-body text-[12px] text-on-surface-muted truncate">{r.reviewer.email}</p>
                        </div>
                        <Badge tone="primary" mono>{r.reviewer.faculty_id}</Badge>
                      </div>
                      <p className="font-body text-[12px] text-on-surface-muted">
                        {r.reviewer.designation || 'Faculty'} • {r.assignedStudentsCount} students • {r.assignedTeams.length} teams
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(['reviewer', 'coordinator', 'admin'] as const).map((roleOption) => {
                          const isSelected = curRoles.includes(roleOption);
                          const label =
                            roleOption === 'reviewer'
                              ? 'Faculty / Reviewer'
                              : roleOption === 'coordinator'
                              ? 'Coordinator'
                              : 'Administrator';
                          return (
                            <button
                              key={roleOption}
                              type="button"
                              disabled={!r.reviewer.auth_user_id}
                              onClick={async () => {
                                if (!r.reviewer.auth_user_id) return;
                                const nextRoles = isSelected
                                  ? curRoles.filter((x) => x !== roleOption)
                                  : [...curRoles, roleOption];
                                if (nextRoles.length === 0) {
                                  notify('At least one role must remain assigned.', 'info');
                                  return;
                                }
                                try {
                                  await adminUpdateProfileRoles(r.reviewer.auth_user_id, nextRoles);
                                  await refresh();
                                  notify(
                                    isSelected
                                      ? `Removed ${label} role from ${r.reviewer.faculty_name}.`
                                      : `Added ${label} role to ${r.reviewer.faculty_name}.`,
                                    'success'
                                  );
                                } catch (err) {
                                  notify(err instanceof Error ? err.message : 'Role update failed.', 'error');
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                                isSelected
                                  ? 'bg-primary text-on-primary shadow-xs hover:bg-primary/90'
                                  : 'bg-surface-canvas border border-outline text-on-surface-muted hover:border-primary hover:text-primary'
                              }`}
                            >
                              {isSelected ? `✓ ${label}` : `+ ${label}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2.5 border-t border-outline-subtle">
                      {r.reviewer.auth_user_id ? (
                        <button
                          type="button"
                          onClick={() => setResettingUser({ authUserId: r.reviewer.auth_user_id!, name: r.reviewer.faculty_name })}
                          className="inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Reset Pwd
                        </button>
                      ) : (
                        <span className="font-body text-[11px] text-on-surface-muted">Auth pending</span>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await adminToggleUserActive(r.reviewer.auth_user_id, 'reviewer', r.reviewer.id, r.reviewer.account_status !== 'active');
                          await refresh();
                        }}
                        className={`font-label text-label-sm ${r.reviewer.account_status === 'active' ? 'text-error' : 'text-success'}`}
                      >
                        {r.reviewer.account_status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Faculty ID</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Faculty Name &amp; Email</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Designation</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Students / Teams</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {filteredReviewers.map((r) => (
                    <tr key={r.reviewer.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{r.reviewer.faculty_id}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-label text-body-sm font-bold text-on-surface">{r.reviewer.faculty_name}</p>
                        <p className="font-body text-[11px] text-on-surface-muted">{r.reviewer.email}</p>
                      </td>
                      <td className="px-4 py-2.5 font-body text-[12px] text-on-surface-muted">{r.reviewer.designation || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px] whitespace-nowrap">
                        {r.assignedStudentsCount} students / {r.assignedTeams.length} teams
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={r.reviewer.account_status === 'active' ? 'success' : 'error'}>{r.reviewer.account_status}</Badge></td>
                      <td className="px-4 py-2.5 text-right space-x-3 whitespace-nowrap">
                        {r.reviewer.auth_user_id && (
                          <button
                            type="button"
                            onClick={() => setResettingUser({ authUserId: r.reviewer.auth_user_id!, name: r.reviewer.faculty_name })}
                            className="font-label text-label-sm text-primary hover:underline"
                          >
                            Reset Pwd
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await adminToggleUserActive(r.reviewer.auth_user_id, 'reviewer', r.reviewer.id, r.reviewer.account_status !== 'active');
                            await refresh();
                          }}
                          className={`font-label text-label-sm ${r.reviewer.account_status === 'active' ? 'text-error' : 'text-success'}`}
                        >
                          {r.reviewer.account_status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== TEAMS & PROJECTS ==================== */}
      {activeView === 'teams' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Governance & Capacity"
            title={`Teams & Projects (${filteredTeams.length} of ${teams.length})`}
            subtitle="Mixed-faculty teams appear under each member's assigned faculty without duplicates."
            actions={
              <ViewToggle mode={teamViewMode} onChange={setTeamViewMode} />
            }
          />
          <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search team name, project name, Team ID..."
                className={`${INPUT_CLS} pl-9 py-1.5`}
              />
            </div>
            <select
              value={teamFacFilter}
              onChange={(e) => setTeamFacFilter(e.target.value)}
              className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
            >
              <option value="ALL">All Faculty</option>
              {[...reviewers]
                .sort((a, b) => a.reviewer.faculty_id.localeCompare(b.reviewer.faculty_id))
                .map((r) => (
                  <option key={r.reviewer.id} value={r.reviewer.id}>
                    {r.reviewer.faculty_id} – {r.reviewer.faculty_name}
                  </option>
                ))}
            </select>
            <select
              value={teamStatusFilter}
              onChange={(e) => setTeamStatusFilter(e.target.value)}
              className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="awaiting">Awaiting members</option>
              <option value="ready">Ready to finalize</option>
              <option value="finalized">Finalized</option>
              <option value="project_created">Project created</option>
            </select>
            {(teamSearch || teamFacFilter !== 'ALL' || teamStatusFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setTeamSearch('');
                  setTeamFacFilter('ALL');
                  setTeamStatusFilter('ALL');
                }}
                className="font-label text-label-sm text-primary hover:underline px-2"
              >
                Clear Filters
              </button>
            )}
          </Card>
          {filteredTeams.length === 0 ? (
            <EmptyState icon={<Users className="w-5 h-5" />} title="No teams created yet" description="Student teams and their projects will appear here once created." />
          ) : teamViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTeams.map((t) => (
                <Card key={t.team.id} className="p-4 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge tone="primary" mono>{t.team.team_code}</Badge>
                      <Badge tone={t.team.final_team_id ? "primary" : "neutral"} mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                    </div>
                    <div>
                      <h2 className="font-headline text-title-md text-on-surface">{t.team.team_name}</h2>
                      <p className="font-body text-[12px] text-on-surface-muted truncate">{t.project?.title ?? 'No project registered yet'}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={t.teamStatus === 'Finalized' ? 'success' : t.teamStatus === 'Ready to Finalize' ? 'primary' : 'warning'}>{t.members.length}/{t.team.max_capacity} • {t.teamStatus}</Badge>
                      <Badge tone={t.team.is_locked ? 'warning' : 'neutral'}>{t.team.is_locked ? 'Locked' : 'Open'}</Badge>
                    </div>
                    <p className="font-body text-[12px] text-on-surface-muted">
                      Reviewer: <strong className="text-on-surface">{t.reviewer?.faculty_name ?? 'Unassigned'}</strong>
                    </p>
                  </div>
                  <div className="pt-2 border-t border-outline-subtle flex items-center justify-between">
                    <button type="button" onClick={async () => { await adminToggleTeamLock(t.team.id, !t.team.is_locked); await refresh(); }} className="font-label text-label-sm text-on-surface-muted hover:text-primary">
                      {t.team.is_locked ? 'Unlock' : 'Lock'}
                    </button>
                    <button type="button" onClick={() => openManageTeam(t)} className={BTN_OUTLINE}>Manage</button>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team Name &amp; ID</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team ID</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Members / Cap</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {filteredTeams.map((t) => (
                    <tr key={t.team.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-label text-body-sm font-bold text-on-surface">{t.team.team_name}</p>
                        <p className="font-mono text-[11px] text-primary">{t.team.team_code}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        {t.project ? (
                          <div>
                            <Badge tone="primary" mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                            <p className="font-body text-[11px] text-on-surface-muted mt-0.5">{t.project.title}</p>
                          </div>
                        ) : (
                          <Badge tone="warning">Project Not Created</Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={t.team.max_capacity > 2 ? 'primary' : 'neutral'} mono>
                          {t.members.length} / {t.team.max_capacity}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={t.team.assigned_reviewer_id ?? ''}
                          onChange={async (e) => {
                            await adminAssignReviewerToTeam(t.team.id, e.target.value || null);
                            await refresh();
                            notify(`Reviewer updated for ${t.team.team_code}.`, 'success');
                          }}
                          className="px-2.5 py-1 border border-outline rounded-md bg-surface font-body text-[12px]"
                        >
                          <option value="">Unassigned</option>
                          {reviewers.map((r) => (
                            <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={t.projectStatus === 'Ready for Review' ? 'success' : t.projectStatus === 'Project Created' ? 'primary' : 'warning'}>
                          {t.projectStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button type="button" onClick={() => openManageTeam(t)} className={BTN_OUTLINE}>Manage</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== REVIEW MANAGEMENT ==================== */}
      {activeView === 'reviews' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Fixed Rubric & Reviewer-Wise Schedules"
            title="Review Management"
            subtitle="Marks and criterion splits are fixed for all reviewers. Manage deadlines and reviewer-wise schedules below."
            actions={<ViewToggle mode={reviewViewMode} onChange={setReviewViewMode} />}
          />
          {reviewViewMode === 'card' ? (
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
                      <p className="font-body text-[12px] text-on-surface-muted">{s.description}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {critList.map((c) => (
                          <span key={c.key} className="px-2 py-0.5 rounded-full bg-surface-canvas border border-outline-subtle font-mono text-[10px] text-primary">
                            {c.label}: {c.max_marks ?? s.max_marks}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2.5 border-t border-outline-subtle">
                      <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                        {formatDate(s.default_deadline)}
                      </span>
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
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        <Pencil className="w-3 h-3" /> Edit Stage
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Stage</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Marks Split-Up (Fixed)</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Max Marks</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Deadline</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {stages.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5 font-label text-body-sm font-bold text-on-surface">{s.name}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {getCriteriaForStage(s, db.evaluation_criteria).map((c) => (
                            <Badge key={c.key} tone="neutral" mono>{c.label}: {c.max_marks ?? s.max_marks}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-mono-sm text-primary">{s.max_marks}</td>
                      <td className="px-4 py-2.5 font-body text-[12px] tabular-nums">{formatDate(s.default_deadline)}</td>
                      <td className="px-4 py-2.5 text-right">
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
                              criteriaSplits: getCriteriaForStage(s, db.evaluation_criteria).map((c) => ({
                                key: c.key,
                                label: c.label,
                                max_marks: Number(c.max_marks ?? 0),
                              })),
                            })
                          }
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          Edit Stage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {/* Publish / Update Common Schedule Across All Reviewers */}
          <Card className="p-5 flex flex-col gap-3">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Publish Common Review Schedule (All Reviewers)</h2>
              <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                Assign or update one common review schedule per stage applied uniformly across all faculty reviewers and students.
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!schStageId) {
                  notify('Please select a review stage.', 'error');
                  return;
                }
                try {
                  const res = await saveCommonScheduleForAllReviewers(session, db, {
                    stageId: schStageId,
                    scheduledDate: schDate,
                    startTime: schStartTime,
                    endTime: schEndTime,
                    venue: schVenue,
                    instructions: schInstructions,
                    publish: true,
                  });
                  await refresh();
                  notify(`Common schedule published across ${res.reviewerCount} reviewer(s) (${res.notifiedStudents} student notifications)!`, 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Failed.', 'error');
                }
              }}
              className="grid grid-cols-1 md:grid-cols-5 gap-2.5"
            >
              <select required value={schStageId} onChange={(e) => setSchStageId(e.target.value)} className={INPUT_CLS}>
                <option value="">Stage</option>
                {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input type="date" required value={schDate} onChange={(e) => setSchDate(e.target.value)} className={INPUT_CLS} />
              <input type="text" required value={schStartTime} onChange={(e) => setSchStartTime(e.target.value)} placeholder="9:00 AM" className={INPUT_CLS} />
              <input type="text" required value={schEndTime} onChange={(e) => setSchEndTime(e.target.value)} placeholder="12:00 PM" className={INPUT_CLS} />
              <input type="text" required value={schVenue} onChange={(e) => setSchVenue(e.target.value)} placeholder="Venue" className={INPUT_CLS} />
              <input type="text" value={schInstructions} onChange={(e) => setSchInstructions(e.target.value)} placeholder="Common instructions / remarks..." className={`${INPUT_CLS} md:col-span-4`} />
              <button type="submit" className={BTN_PRIMARY}>Publish Common Schedule</button>
            </form>
          </Card>

          {/* Reviewer-Wise Schedules Overview */}
          <Card className="p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">Reviewer-Wise Schedules</h2>
                <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                  View scheduled dates, time windows, venues, and publication status per reviewer.
                </p>
              </div>
              <Badge tone="primary">{db.review_schedules.length} Schedule(s)</Badge>
            </div>
            <div className="overflow-x-auto rounded-md border border-outline-subtle">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                    {stages.map((s) => (
                      <th key={s.id} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">{s.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {reviewers.map((r) => (
                    <tr key={r.reviewer.id} className="hover:bg-surface-canvas/50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-label text-body-sm font-bold text-on-surface">{r.reviewer.faculty_name}</p>
                        <p className="font-mono text-[11px] text-primary">{r.reviewer.faculty_id} • {r.assignedStudentsCount} students</p>
                      </td>
                      {stages.map((stg) => {
                        const sch = db.review_schedules.find((s) => s.reviewer_id === r.reviewer.id && s.stage_id === stg.id);
                        return (
                          <td key={stg.id} className="px-4 py-3 align-top">
                            {sch ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSchRevId(r.reviewer.id);
                                  setSchStageId(stg.id);
                                }}
                                className="text-left flex flex-col gap-1 hover:opacity-80"
                              >
                                <Badge tone={sch.status === 'published' ? 'success' : 'warning'}>
                                  {sch.status}
                                </Badge>
                                <span className="font-mono text-[11px] text-on-surface tabular-nums">
                                  {formatDate(sch.scheduled_date)}
                                </span>
                                <span className="font-body text-[11px] text-on-surface-muted">
                                  {sch.start_time} – {sch.end_time}
                                </span>
                                <span className="font-body text-[11px] text-primary truncate max-w-[140px]">
                                  {sch.venue}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSchRevId(r.reviewer.id);
                                  setSchStageId(stg.id);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-container text-primary border border-primary/20 font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors shadow-xs"
                              >
                                <Plus className="w-3.5 h-3.5" /> Schedule
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ==================== MARKS MANAGEMENT ==================== */}
      {activeView === 'marks' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Criterion-Wise Evaluation Ledger"
            title="Marks Management"
            actions={
              <>
                <input type="search" value={marksSearch} onChange={(e) => setMarksSearch(e.target.value)} placeholder="Search Team ID, student..." className={`${INPUT_CLS} w-full sm:w-56 py-1.5`} />
                <ViewToggle mode={marksViewMode} onChange={setMarksViewMode} />
              </>
            }
          />
          {(() => {
            const items = db.evaluation_marks
              .map((m) => {
                const ev = db.evaluations.find((e) => e.id === m.evaluation_id);
                const tm = db.teams.find((t) => t.id === ev?.team_id);
                const proj = db.projects.find((p) => p.team_id === ev?.team_id);
                const stg = stages.find((s) => s.id === ev?.stage_id);
                const stu = students.find((s) => s.student.id === m.student_id);
                return { m, ev, tm, proj, stg, stu };
              })
              .filter(({ tm, proj, stu }) => {
                const q = marksSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  (proj?.project_code ?? '').toLowerCase().includes(q) ||
                  (tm?.team_code ?? '').toLowerCase().includes(q) ||
                  (stu?.student.student_name ?? '').toLowerCase().includes(q) ||
                  (stu?.student.roll_number ?? '').toLowerCase().includes(q)
                );
              });

            const openCorrect = (row: (typeof items)[number]) => {
              if (!row.ev || !row.stg || !row.stu) return;
              const map: Record<string, string> = {};
              getCriteriaForStage(row.stg).forEach((c) => {
                map[c.key] = row.m.criteria_scores?.[c.key] !== undefined ? String(row.m.criteria_scores[c.key]) : '';
              });
              setEditingMark({
                teamId: row.ev.team_id,
                stage: row.stg,
                studentId: row.m.student_id,
                studentName: row.stu.student.student_name,
                rollNumber: row.stu.student.roll_number,
                criteria: map,
                feedback: row.m.feedback,
                reason: '',
              });
            };

            if (items.length === 0) {
              return <EmptyState icon={<ClipboardList className="w-5 h-5" />} title="No marks recorded yet" description="Evaluations submitted by reviewers will appear here." />;
            }

            return marksViewMode === 'card' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((row) => row.stg && (
                  <Card key={row.m.id} className="p-4 flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge tone="primary" mono>{row.tm?.final_team_id ?? row.tm?.team_code}</Badge>
                      <Badge tone={row.m.is_published ? 'success' : 'warning'}>{row.m.is_published ? 'Published' : 'Draft'}</Badge>
                    </div>
                    <div>
                      <p className="font-headline text-title-md text-on-surface">{row.stu?.student.student_name}</p>
                      <p className="font-mono text-[11px] text-on-surface-muted">{row.stu?.student.roll_number} • {row.stg.name}</p>
                    </div>
                    <CriteriaScoreBreakdown stage={row.stg} criteriaScores={row.m.criteria_scores} total={row.m.marks_obtained} maxMarks={row.m.max_marks} />
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-outline-subtle">
                      <button
                        type="button"
                        disabled={togglingMarkId === row.m.id}
                        onClick={async () => {
                          setTogglingMarkId(row.m.id);
                          try {
                            await adminSetStudentMarkPublished(row.m.id, row.m.evaluation_id, !row.m.is_published);
                            await refresh();
                            notify(
                              `${row.stu?.student.student_name ?? 'Student'} mark ${row.m.is_published ? 'unpublished' : 'published'}.`,
                              row.m.is_published ? 'info' : 'success'
                            );
                          } catch (err) {
                            notify(err instanceof Error ? err.message : 'Failed to update publish status.', 'error');
                          } finally {
                            setTogglingMarkId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-label text-[11px] transition-colors ${
                          row.m.is_published
                            ? 'bg-warning-container text-on-warning-container hover:bg-warning hover:text-on-warning'
                            : 'bg-success-container text-success hover:bg-success hover:text-on-success'
                        }`}
                      >
                        {togglingMarkId === row.m.id
                          ? 'Updating...'
                          : row.m.is_published
                          ? 'Unpublish'
                          : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCorrect(row)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        <Pencil className="w-3 h-3" /> Correct Marks
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team ID</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Stage</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Total</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                      <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {items.map((row) => (
                      <tr key={row.m.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{row.tm?.final_team_id ?? row.tm?.team_code}</td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{row.stg?.name}</td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{row.stu?.student.student_name} ({row.stu?.student.roll_number})</td>
                        <td className="px-4 py-2.5 font-mono text-mono-sm tabular-nums">{row.m.marks_obtained} / {row.m.max_marks}</td>
                        <td className="px-4 py-2.5"><Badge tone={row.m.is_published ? 'success' : 'warning'}>{row.m.is_published ? 'Published' : 'Draft'}</Badge></td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={togglingMarkId === row.m.id}
                              onClick={async () => {
                                setTogglingMarkId(row.m.id);
                                try {
                                  await adminSetStudentMarkPublished(row.m.id, row.m.evaluation_id, !row.m.is_published);
                                  await refresh();
                                  notify(
                                    `${row.stu?.student.student_name ?? 'Student'} mark ${row.m.is_published ? 'unpublished' : 'published'}.`,
                                    row.m.is_published ? 'info' : 'success'
                                  );
                                } catch (err) {
                                  notify(err instanceof Error ? err.message : 'Failed to update publish status.', 'error');
                                } finally {
                                  setTogglingMarkId(null);
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-[11px] transition-colors ${
                                row.m.is_published
                                  ? 'bg-warning-container text-on-warning-container hover:bg-warning hover:text-on-warning'
                                  : 'bg-success-container text-success hover:bg-success hover:text-on-success'
                              }`}
                            >
                              {togglingMarkId === row.m.id ? '...' : row.m.is_published ? 'Unpublish' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openCorrect(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors"
                            >
                              <Pencil className="w-3 h-3" /> Correct
                            </button>
                          </div>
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

      {/* ==================== ATTENDANCE MANAGEMENT ==================== */}
      {activeView === 'attendance' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Attendance Ledger"
            title="Attendance Management"
            actions={
              <>
                <select value={attFilter} onChange={(e) => setAttFilter(e.target.value)} className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                  <option value="ALL">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </select>
                <ViewToggle mode={attViewMode} onChange={setAttViewMode} />
              </>
            }
          />
          {db.attendance.filter((a) => attFilter === 'ALL' || a.status === attFilter).length === 0 ? (
            <EmptyState icon={<UserCheck className="w-5 h-5" />} title="No attendance records" description="Reviewer attendance records will appear here." />
          ) : attViewMode === 'card' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {db.attendance.filter((a) => attFilter === 'ALL' || a.status === attFilter).map((a) => {
                const tm = db.teams.find((t) => t.id === a.team_id);
                const proj = db.projects.find((p) => p.team_id === a.team_id);
                const stg = stages.find((s) => s.id === a.stage_id);
                const stu = students.find((s) => s.student.id === a.student_id);
                return (
                  <Card key={a.id} className="p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code}</Badge>
                      <Badge tone={a.status === 'present' ? 'success' : a.status === 'absent' ? 'error' : 'warning'}>{a.status}</Badge>
                    </div>
                    <p className="font-label text-body-sm font-bold text-on-surface">{stu?.student.student_name}</p>
                    <p className="font-body text-[12px] text-on-surface-muted">{stg?.name} • {formatDate(a.review_date)}</p>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team ID</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Stage</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {db.attendance.filter((a) => attFilter === 'ALL' || a.status === attFilter).map((a) => {
                    const tm = db.teams.find((t) => t.id === a.team_id);
                    const proj = db.projects.find((p) => p.team_id === a.team_id);
                    const stg = stages.find((s) => s.id === a.stage_id);
                    const stu = students.find((s) => s.student.id === a.student_id);
                    return (
                      <tr key={a.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{tm?.final_team_id ?? tm?.team_code}</td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{stg?.name}</td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{stu?.student.student_name} ({stu?.student.roll_number})</td>
                        <td className="px-4 py-2.5 font-body text-[12px] tabular-nums">{formatDate(a.review_date)}</td>
                        <td className="px-4 py-2.5">
                          <select
                            value={a.status}
                            onChange={async (e) => {
                              await saveAttendance(session, { teamId: a.team_id, stageId: a.stage_id, reviewDate: a.review_date, records: [{ student_id: a.student_id, status: e.target.value as AttendanceStatus, remarks: a.remarks }] });
                              await refresh();
                              notify('Attendance updated.', 'success');
                            }}
                            className="px-2.5 py-1 border border-outline rounded-md bg-surface font-label text-[11px]"
                          >
                            <option value="present">Present</option>
                            <option value="absent">Absent</option>
                            <option value="excused">Excused</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== DOCUMENT MANAGEMENT (Reviewer-Wise + ZIP + Hyperlinked Excel/PDF) ==================== */}
      {activeView === 'documents' && (() => {
        const cleanSegment = (s: string) => s.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Unknown';
        const filteredSubs = db.submissions.filter((sub) => {
          if (docFilter !== 'ALL' && sub.status !== docFilter) return false;
          const tm = teams.find((t) => t.team.id === sub.team_id);
          const revId = tm?.reviewer?.id ?? tm?.team.assigned_reviewer_id ?? 'UNASSIGNED';
          if (docRevFilter !== 'ALL' && revId !== docRevFilter) return false;
          return true;
        });

        // Build structured hierarchy: Reviewer -> Team -> Published Review Stage -> Uploaded Files
        type StageBucket = { stageName: string; stageNumber: number; isPublished: boolean; subs: typeof filteredSubs };
        type TeamBucket = { teamId: string; teamLabel: string; teamName: string; stages: Map<string, StageBucket> };
        type ReviewerBucket = { reviewerKey: string; reviewerName: string; facultyId: string; teams: Map<string, TeamBucket> };

        const reviewerMap = new Map<string, ReviewerBucket>();
        filteredSubs.forEach((sub) => {
          const tm = teams.find((t) => t.team.id === sub.team_id);
          const rev = tm?.reviewer ?? (tm?.team.assigned_reviewer_id ? db.reviewers.find((r) => r.id === tm.team.assigned_reviewer_id) ?? null : null);
          const revKey = rev?.id ?? 'UNASSIGNED';
          const revName = rev?.faculty_name ?? 'Unassigned Reviewer';
          const facId = rev?.faculty_id ?? '—';

          if (!reviewerMap.has(revKey)) {
            reviewerMap.set(revKey, { reviewerKey: revKey, reviewerName: revName, facultyId: facId, teams: new Map() });
          }
          const revBucket = reviewerMap.get(revKey)!;

          const teamLabel = tm?.team.final_team_id ?? tm?.team.team_code ?? sub.team_id;
          const teamName = tm?.team.team_name ?? 'Team';
          if (!revBucket.teams.has(sub.team_id)) {
            revBucket.teams.set(sub.team_id, { teamId: sub.team_id, teamLabel, teamName, stages: new Map() });
          }
          const teamBucket = revBucket.teams.get(sub.team_id)!;

          const stg = stages.find((s) => s.id === sub.stage_id);
          const isPublished = rev
            ? db.review_schedules.some((sch) => sch.reviewer_id === rev.id && sch.stage_id === sub.stage_id && sch.status === 'published')
            : false;
          const stgKey = sub.stage_id;
          if (!teamBucket.stages.has(stgKey)) {
            teamBucket.stages.set(stgKey, {
              stageName: stg?.name ?? 'Review',
              stageNumber: stg?.stage_number ?? 99,
              isPublished,
              subs: [],
            });
          }
          teamBucket.stages.get(stgKey)!.subs.push(sub);
        });

        const reviewerGroups = Array.from(reviewerMap.values()).sort((a, b) => a.reviewerName.localeCompare(b.reviewerName));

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
                entries.push({
                  path: `${revFolder}/${teamFolder}/${reviewFolder}/${fileName}`,
                  data: resolved.bytes,
                });
                downloadedCount++;
              } else {
                const msg = `MISSING FILE: ${sub.file_name}\nTeam: ${teamFolder}\nReview: ${reviewFolder}\nReviewer: ${revFolder}\nReason: ${resolved.reason ?? 'Not found in storage'}\n`;
                entries.push({
                  path: `${revFolder}/${teamFolder}/${reviewFolder}/MISSING_${fileName}.txt`,
                  data: encoder.encode(msg),
                });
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
              exportToExcelWithLinks('REC_DTI_Documents_Index', 'Uploaded Documents', cols, exportRows);
            } else {
              exportToPDFWithLinks(
                'REC_DTI_Documents_Index',
                'Reviewer-Wise Uploaded Documents',
                `Filter: ${docRevFilter === 'ALL' ? 'All Reviewers' : 'Selected Reviewer'}${missingCount > 0 ? ` • ${missingCount} Missing` : ''}`,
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
              title={`Document Management (${filteredSubs.length})`}
              subtitle="Organized by Reviewer → Team ID → Published Review → Uploaded PDFs."
              actions={
                <>
                  <select value={docRevFilter} onChange={(e) => setDocRevFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                    <option value="ALL">All Reviewers</option>
                    {reviewers.map((r) => (
                      <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>
                    ))}
                  </select>
                  <select value={docFilter} onChange={(e) => setDocFilter(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                    <option value="ALL">All Statuses</option>
                    <option value="pending_verification">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="resubmission_requested">Rejected</option>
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
                  <ViewToggle mode={docViewMode} onChange={setDocViewMode} />
                </>
              }
            />

            {reviewerGroups.length === 0 ? (
              <EmptyState icon={<FileText className="w-5 h-5" />} title="No documents uploaded" description="Student PDF submissions will appear here grouped by reviewer." />
            ) : (
              <div className="flex flex-col gap-4">
                {reviewerGroups.map((revGroup) => {
                  const teamBuckets = Array.from(revGroup.teams.values()).sort((a, b) => a.teamLabel.localeCompare(b.teamLabel));
                  const totalRevDocs = teamBuckets.reduce(
                    (sum, tb) => sum + Array.from(tb.stages.values()).reduce((s2, sb) => s2 + sb.subs.length, 0),
                    0
                  );
                  return (
                    <Card key={revGroup.reviewerKey} className="p-4 sm:p-5 flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-subtle">
                        <div className="flex items-center gap-2.5">
                          <Badge tone="primary" mono>{revGroup.facultyId}</Badge>
                          <h2 className="font-headline text-headline-md text-on-surface">{revGroup.reviewerName}</h2>
                        </div>
                        <Badge tone="neutral">{teamBuckets.length} Team(s) • {totalRevDocs} File(s)</Badge>
                      </div>

                      <div className="flex flex-col gap-3">
                        {teamBuckets.map((tb) => {
                          const stageBuckets = Array.from(tb.stages.values()).sort((a, b) => a.stageNumber - b.stageNumber);
                          return (
                            <div key={tb.teamId} className="p-3.5 rounded-xl bg-surface-canvas/70 border border-outline-subtle flex flex-col gap-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <Badge tone="success" mono>{tb.teamLabel}</Badge>
                                  <span className="font-headline text-title-md text-on-surface">{tb.teamName}</span>
                                </div>
                              </div>

                              {stageBuckets.map((sb) => (
                                <div key={sb.stageName} className="pl-3 border-l-2 border-primary/30 flex flex-col gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-label text-body-sm font-bold text-primary">{sb.stageName}</span>
                                    <Badge tone={sb.isPublished ? 'success' : 'neutral'}>
                                      {sb.isPublished ? 'Published Review' : 'Unpublished Stage'}
                                    </Badge>
                                  </div>

                                  {docViewMode === 'card' ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                      {sb.subs.map((sub) => (
                                        <div key={sub.id} className="p-3 rounded-lg bg-surface border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                                          <div className="min-w-0">
                                            <p className="font-label text-[11px] uppercase text-on-surface-muted">{sub.document_label}</p>
                                            <p className="font-mono text-[12px] text-primary font-medium truncate">{sub.file_name}</p>
                                            <p className="font-body text-[11px] text-on-surface-muted">{formatDateTime(sub.uploaded_at)}</p>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                              {sub.status.replace(/_/g, ' ')}
                                            </Badge>
                                            <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className="px-3 py-1 rounded-full bg-surface border border-outline text-primary font-label text-[11px] hover:bg-primary-container">
                                              Preview
                                            </button>
                                            {sub.status !== 'verified' && (
                                              <button type="button" onClick={async () => { await reviewSubmission(session, sub.id, 'verified', 'Verified by Admin.'); await refresh(); notify('Verified!', 'success'); }} className="px-3 py-1 rounded-full bg-success-container text-success font-label text-[11px] hover:bg-success hover:text-on-success">
                                                Verify
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto rounded-lg border border-outline-subtle bg-surface">
                                      <table className="w-full text-left border-collapse">
                                        <thead className="bg-surface-canvas border-b border-outline-subtle">
                                          <tr>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Document</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">File</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                                            <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-outline-subtle">
                                          {sb.subs.map((sub) => (
                                            <tr key={sub.id}>
                                              <td className="px-3 py-2 font-body text-[12px]">{sub.document_label}</td>
                                              <td className="px-3 py-2 font-mono text-[12px] text-primary">{sub.file_name}</td>
                                              <td className="px-3 py-2"><Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>{sub.status.replace(/_/g, ' ')}</Badge></td>
                                              <td className="px-3 py-2 text-right space-x-2 whitespace-nowrap">
                                                <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className="font-label text-label-sm text-primary hover:underline">Preview</button>
                                                {sub.status !== 'verified' && (
                                                  <button type="button" onClick={async () => { await reviewSubmission(session, sub.id, 'verified', 'Verified by Admin.'); await refresh(); }} className="font-label text-label-sm text-success hover:underline">Verify</button>
                                                )}
                                              </td>
                                            </tr>
                                          ))}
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

      {/* ==================== REPORTS ==================== */}
      {activeView === 'reports' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Exports"
            title="Reports & Analytics"
            subtitle="All 7 reports include Team ID, Team ID, and exact rubric breakdown."
            actions={<ViewToggle mode={repViewMode} onChange={setRepViewMode} />}
          />
          {repViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {REPORT_DEFS.map((rep) => (
                <Card key={rep.key} className="p-4 flex flex-col justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-title-md text-on-surface">{rep.title}</h2>
                    <p className="font-body text-[12px] text-on-surface-muted mt-0.5">{rep.desc}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => generateReport(rep.key, 'excel')} className={`${BTN_SECONDARY} flex-1 py-1.5 text-[12px]`}>
                      <FileSpreadsheet className="w-4 h-4" /> Excel
                    </button>
                    <button type="button" onClick={() => generateReport(rep.key, 'pdf')} className={`${BTN_PRIMARY} flex-1 py-1.5 text-[12px]`}>
                      <Download className="w-4 h-4" /> PDF
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Report</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Description</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {REPORT_DEFS.map((rep) => (
                    <tr key={rep.key}>
                      <td className="px-4 py-3 font-label text-body-sm font-bold text-on-surface">{rep.title}</td>
                      <td className="px-4 py-3 font-body text-[12px] text-on-surface-muted">{rep.desc}</td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button type="button" onClick={() => generateReport(rep.key, 'excel')} className="font-label text-label-sm text-primary hover:underline">Excel</button>
                        <button type="button" onClick={() => generateReport(rep.key, 'pdf')} className="font-label text-label-sm text-primary hover:underline">PDF</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== AUDIT LOGS (Centralized Audit Control Centre) ==================== */}
      {activeView === 'audit' && (
        <AuditControlCentre logs={db.audit_logs} profiles={db.profiles} notify={notify} />
      )}
      {activeView === 'templates' && <TemplatesPage canManage />}
      {activeView === 'papers' && <PaperPublicationsPage role="admin" />}
      {activeView === 'settings' && <SystemSettingsPage />}

      {activeView === 'support' && <SupportTicketsPage isAdmin initialTicketId={focusedTicketId} />}
      {activeView === 'notifications' && (
        <NotificationsPage heading="Admin Notifications" onNavigateNotification={handleNotificationNavigate} />
      )}
      {activeView === 'profile' && <ProfilePage />}

      {/* ==================== MODALS ==================== */}
      <Modal open={createStuOpen} onClose={() => setCreateStuOpen(false)} title="Provision Student Account" subtitle="Temporary password defaults to Rec@2026 (new password required at first login).">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await adminCreateStudent({
                student_name: newStu.student_name,
                email: newStu.email,
                roll_number: newStu.roll_number,
                bucket: newStu.bucket,
                reviewer_id: newStu.reviewer_id || null,
                section: newStu.section,
                batch: newStu.batch,
              });
              setCreateStuOpen(false);
              setNewStu({ student_name: '', email: '', roll_number: '', bucket: '', reviewer_id: '', section: 'A', batch: '2024-2028' });
              await refresh();
              notify('Student provisioned!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Failed.', 'error');
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input required placeholder="Student Name" value={newStu.student_name} onChange={(e) => setNewStu({ ...newStu, student_name: e.target.value })} className={`${INPUT_CLS} sm:col-span-2`} />
          <input required placeholder="Unique Roll Number (TEXT)" value={newStu.roll_number} onChange={(e) => setNewStu({ ...newStu, roll_number: e.target.value })} className={INPUT_CLS} />
          <input required type="email" placeholder="Official REC Email" value={newStu.email} onChange={(e) => setNewStu({ ...newStu, email: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Bucket" value={newStu.bucket} onChange={(e) => setNewStu({ ...newStu, bucket: e.target.value })} className={INPUT_CLS} />
          <select value={newStu.reviewer_id} onChange={(e) => setNewStu({ ...newStu, reviewer_id: e.target.value })} className={INPUT_CLS}>
            <option value="">Assign Reviewer...</option>
            {reviewers.map((r) => <option key={r.reviewer.id} value={r.reviewer.id}>{r.reviewer.faculty_id} — {r.reviewer.faculty_name}</option>)}
          </select>
          <input placeholder="Section" value={newStu.section} onChange={(e) => setNewStu({ ...newStu, section: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Batch" value={newStu.batch} onChange={(e) => setNewStu({ ...newStu, batch: e.target.value })} className={INPUT_CLS} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateStuOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" className={BTN_PRIMARY}>Create Student</button>
          </div>
        </form>
      </Modal>

      <Modal open={createRevOpen} onClose={() => setCreateRevOpen(false)} title="Create Reviewer Account" subtitle="Faculty ID must be unique (e.g., IT001).">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await adminCreateReviewer(newRev);
              setCreateRevOpen(false);
              setNewRev({ faculty_name: '', email: '', faculty_id: '', designation: 'Assistant Professor', cabin_or_room: '' });
              await refresh();
              notify('Reviewer created!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Failed.', 'error');
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input required placeholder="Faculty Full Name" value={newRev.faculty_name} onChange={(e) => setNewRev({ ...newRev, faculty_name: e.target.value })} className={`${INPUT_CLS} sm:col-span-2`} />
          <input required placeholder="Unique Faculty ID (e.g., IT001)" value={newRev.faculty_id} onChange={(e) => setNewRev({ ...newRev, faculty_id: e.target.value })} className={INPUT_CLS} />
          <input required type="email" placeholder="Official Email" value={newRev.email} onChange={(e) => setNewRev({ ...newRev, email: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Designation" value={newRev.designation} onChange={(e) => setNewRev({ ...newRev, designation: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Cabin / Room" value={newRev.cabin_or_room} onChange={(e) => setNewRev({ ...newRev, cabin_or_room: e.target.value })} className={INPUT_CLS} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateRevOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" className={BTN_PRIMARY}>Create Reviewer</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewingStudent)} onClose={() => setViewingStudent(null)} title={viewingStudent?.student.student_name ?? ''} subtitle={`${viewingStudent?.student.roll_number ?? ''} • ${viewingStudent?.team?.final_team_id ?? viewingStudent?.team?.team_code ?? 'No Team'}`}>
        {viewingStudent && (
          <div className="flex flex-col gap-3">
            <p className="font-body text-body-sm text-on-surface-muted">
              {viewingStudent.student.email} • {viewingStudent.student.department} • Bucket: {viewingStudent.student.bucket || '—'}
            </p>
            <p className="font-body text-body-sm text-on-surface">
              Assigned Faculty: <strong>{viewingStudent.reviewer ? `${viewingStudent.reviewer.faculty_name} (${viewingStudent.reviewer.faculty_id})` : 'Unassigned'}</strong>
            </p>
            {db.evaluation_marks.filter((m) => m.student_id === viewingStudent.student.id).map((m) => {
              const ev = db.evaluations.find((e) => e.id === m.evaluation_id);
              const stg = stages.find((s) => s.id === ev?.stage_id);
              return stg ? (
                <div key={m.id}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-label text-body-sm font-bold">{stg.name}</span>
                    <Badge tone={m.is_published ? 'success' : 'warning'}>{m.is_published ? 'Published' : 'Draft'}</Badge>
                  </div>
                  <CriteriaScoreBreakdown stage={stg} criteriaScores={m.criteria_scores} total={m.marks_obtained} maxMarks={m.max_marks} />
                </div>
              ) : null;
            })}
          </div>
        )}
      </Modal>

      {/* Manage Team & Project Modal */}
      <Modal
        open={Boolean(managingTeam)}
        onClose={() => setManagingTeamId(null)}
        title={`Manage Team: ${managingTeam?.team.team_name ?? ''} (${managingTeam?.team.team_code ?? ''})`}
        subtitle={`Team ID: ${managingTeam?.team.final_team_id ?? managingTeam?.team.team_code ?? '—'}`}
        maxWidth="max-w-2xl"
      >
        {managingTeam && (
          <div className="flex flex-col gap-4">
            <div className="p-3.5 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-label text-body-sm font-bold text-on-surface">Individual Team Capacity (IT + Optional Members)</p>
                <p className="font-body text-[12px] text-on-surface-muted">Increase member limit specifically for {managingTeam.team.team_code}.</p>
              </div>
              <div className="flex items-center gap-2">
                <input type="number" min={Math.max(1, managingTeam.members.length)} max={10} value={capacityInput} onChange={(e) => setCapacityInput(Number(e.target.value))} className="w-20 px-2.5 py-1 border border-outline rounded-md bg-surface font-mono text-center" />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminUpdateTeamCapacity(managingTeam.team.id, capacityInput);
                      await refresh();
                      notify(`Capacity updated to ${capacityInput}.`, 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Failed.', 'error');
                    }
                  }}
                  className={BTN_PRIMARY}
                >
                  Update
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="font-headline text-title-md text-on-surface">Members &amp; Leader</h3>
              {managingTeam.members.map((m) => (
                <div key={m.student.id} className="p-3 rounded-md bg-surface border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-label text-body-sm font-bold text-on-surface">
                      {m.student.student_name} {m.membership.is_leader && <Badge tone="primary" className="ml-1">Leader</Badge>}
                    </p>
                    <p className="font-mono text-[11px] text-on-surface-muted">{m.student.roll_number}</p>
                  </div>
                  <div className="flex gap-2">
                    {!m.membership.is_leader && (
                      <button type="button" onClick={async () => { await adminChangeTeamLeader(managingTeam.team.id, m.student.id); await refresh(); }} className="font-label text-label-sm text-primary hover:underline">Make Leader</button>
                    )}
                    <button type="button" onClick={async () => { await adminRemoveStudentFromTeam(managingTeam.team.id, m.student.id); await refresh(); }} className="font-label text-label-sm text-error hover:underline">Remove</button>
                  </div>
                </div>
              ))}
              {(() => {
                const extReqs = (db.other_dept_member_requests ?? []).filter((r) => r.team_id === managingTeam.team.id);
                if (extReqs.length === 0) return null;
                return (
                  <div className="flex flex-col gap-2 pt-2">
                    <p className="font-label text-[11px] uppercase text-primary">Other-Department Member Requests ({extReqs.length})</p>
                    {extReqs.map((req) => (
                      <div key={req.id} className="p-2.5 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-label text-body-sm font-bold text-on-surface">{req.student_name} ({req.roll_number})</p>
                          <p className="font-body text-[11px] text-on-surface-muted">{req.department} • Sem {req.semester}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={req.status === 'approved' ? 'success' : req.status === 'rejected' ? 'error' : 'warning'}>{req.status}</Badge>
                          {req.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await reviewOtherDeptMemberRequest(req.id, 'approved', 'Approved by Admin');
                                  await refresh();
                                  notify(`Approved ${req.student_name} (${req.department})!`, 'success');
                                }}
                                className="px-2.5 py-1 rounded-full bg-success text-on-success font-label text-[11px]"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await reviewOtherDeptMemberRequest(req.id, 'rejected', 'Rejected by Admin');
                                  await refresh();
                                  notify('Rejected other-department request.', 'info');
                                }}
                                className="px-2.5 py-1 rounded-full bg-error-container text-error font-label text-[11px]"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {req.status === 'approved' && !db.profiles.some((p) => p.email.toLowerCase() === (req.email || '').toLowerCase()) && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await adminCreateStudent({
                                    student_name: req.student_name,
                                    email: req.email || `${req.roll_number.toLowerCase()}@rajalakshmi.edu.in`,
                                    roll_number: req.roll_number,
                                    bucket: `Other Dept (${req.department})`,
                                    section: req.section || undefined,
                                    reviewer_id: managingTeam.team.assigned_reviewer_id,
                                  });
                                  await refresh();
                                  notify(`Created portal login for ${req.student_name} (${req.roll_number})!`, 'success');
                                } catch (err) {
                                  notify(err instanceof Error ? err.message : 'Unable to create login account.', 'error');
                                }
                              }}
                              className="px-2.5 py-1 rounded-full bg-primary text-on-primary font-label text-[11px]"
                            >
                              + One-Click Create User
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
              <div className="flex gap-2">
                <select value={addStudentId} onChange={(e) => setAddStudentId(e.target.value)} className={INPUT_CLS}>
                  <option value="">Add / transfer student into this team...</option>
                  {students.filter((s) => !managingTeam.members.some((m) => m.student.id === s.student.id)).map((s) => (
                    <option key={s.student.id} value={s.student.id}>
                      {s.student.student_name} ({s.student.roll_number}) {s.team ? `— from ${s.team.team_code}` : '— Unassigned'}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!addStudentId}
                  onClick={async () => {
                    try {
                      await adminAddStudentToTeam(managingTeam.team.id, addStudentId);
                      setAddStudentId('');
                      await refresh();
                      notify('Student added/transferred.', 'success');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Failed.', 'error');
                    }
                  }}
                  className={`${BTN_SECONDARY} shrink-0`}
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-3 border-t border-outline-subtle">
              <h3 className="font-headline text-title-md text-on-surface">
                {managingTeam.project ? `Project Details (${managingTeam.team.final_team_id ?? managingTeam.team.team_code})` : 'Create Project for Team'}
              </h3>
              <input placeholder="Project Title" value={editProjTitle} onChange={(e) => setEditProjTitle(e.target.value)} className={INPUT_CLS} />
              <textarea rows={2} placeholder="Project Description" value={editProjDesc} onChange={(e) => setEditProjDesc(e.target.value)} className={INPUT_CLS} />
              <textarea rows={4} placeholder="Project Abstract" value={editProjAbstract} onChange={(e) => setEditProjAbstract(e.target.value)} className={INPUT_CLS} />
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (managingTeam.project) {
                      await updateProjectDetails(session, managingTeam.team.id, { title: editProjTitle, description: editProjDesc, abstract: editProjAbstract });
                      notify('Project details updated.', 'success');
                    } else {
                      await createProject(session, managingTeam.team.id, { title: editProjTitle, description: editProjDesc, abstract: editProjAbstract });
                      notify(`Project created for Team ${managingTeam.team.final_team_id ?? managingTeam.team.team_code}!`, 'success');
                    }
                    await refresh();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                  }
                }}
                className={`${BTN_PRIMARY} self-start`}
              >
                {managingTeam.project ? 'Save Project Details' : 'Create Project & Generate ID'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Criterion-Wise Marks Correction Modal */}
      <Modal
        open={Boolean(editingMark)}
        onClose={() => setEditingMark(null)}
        title={`Correct Marks — ${editingMark?.studentName ?? ''}`}
        subtitle={editingMark?.stage.name}
        maxWidth="max-w-lg"
      >
        {editingMark && (
          <div className="flex flex-col gap-3">
            <EvaluationCriteriaForm
              studentName={editingMark.studentName}
              registerNumber={editingMark.rollNumber}
              roleLabel="Admin Correction"
              stage={editingMark.stage}
              criteriaScores={editingMark.criteria}
              feedback={editingMark.feedback}
              onCriterionChange={(key, value) =>
                setEditingMark({ ...editingMark, criteria: { ...editingMark.criteria, [key]: value } })
              }
              onFeedbackChange={(feedback) => setEditingMark({ ...editingMark, feedback })}
            />
            <input
              type="text"
              required
              value={editingMark.reason}
              onChange={(e) => setEditingMark({ ...editingMark, reason: e.target.value })}
              placeholder="Reason for admin correction (required for audit log)..."
              className={INPUT_CLS}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingMark(null)} className={BTN_OUTLINE}>Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!editingMark.reason.trim()) {
                    notify('Please provide a reason for the audit log.', 'error');
                    return;
                  }
                  try {
                    await saveEvaluationMarks(session, db, {
                      teamId: editingMark.teamId,
                      stageId: editingMark.stage.id,
                      entries: [{ student_id: editingMark.studentId, criteria_scores: editingMark.criteria, feedback: editingMark.feedback }],
                      publish: true,
                      changeReason: editingMark.reason,
                    });
                    setEditingMark(null);
                    await refresh();
                    notify('Marks corrected & logged in audit history.', 'success');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Validation failed.', 'error');
                  }
                }}
                className={BTN_PRIMARY}
              >
                <CheckCircle2 className="w-4 h-4" /> Save Correction
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Review Stage & Marks Split-Up Modal (replaces window.prompt) */}
      <Modal
        open={Boolean(editingStageModal)}
        onClose={() => setEditingStageModal(null)}
        title={`Configure ${editingStageModal?.name ?? 'Review Stage'}`}
        subtitle="Marks & criterion splits are fixed uniformly for all reviewers. Split-up total cannot exceed Fixed Max Marks."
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
                  notify(`${editingStageModal.name} configuration updated.`, 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Update failed.', 'error');
                }
              }}
              className="flex flex-col gap-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Stage Name</span>
                  <input
                    required
                    value={editingStageModal.name}
                    onChange={(e) => setEditingStageModal({ ...editingStageModal, name: e.target.value })}
                    className={INPUT_CLS}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Subtitle</span>
                  <input
                    required
                    value={editingStageModal.subtitle}
                    onChange={(e) => setEditingStageModal({ ...editingStageModal, subtitle: e.target.value })}
                    className={INPUT_CLS}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Fixed Max Marks</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingStageModal.max_marks}
                    onChange={(e) => setEditingStageModal({ ...editingStageModal, max_marks: Number(e.target.value) })}
                    className={INPUT_CLS}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Default Deadline</span>
                  <input
                    type="date"
                    value={editingStageModal.default_deadline}
                    onChange={(e) => setEditingStageModal({ ...editingStageModal, default_deadline: e.target.value })}
                    className={INPUT_CLS}
                  />
                </label>
              </div>

              <div className="p-3.5 rounded-lg bg-surface-canvas border border-outline-subtle flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-[11px] uppercase text-primary">Editable Marks Split-Up (Add / Edit / Delete)</span>
                  <div className="flex items-center gap-2">
                    <Badge tone={exceedsMax ? 'error' : 'success'} mono>
                      Sum: {splitSum} / {editingStageModal.max_marks}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = editingStageModal.criteriaSplits.length + 1;
                        setEditingStageModal({
                          ...editingStageModal,
                          criteriaSplits: [
                            ...editingStageModal.criteriaSplits,
                            {
                              key: `criterion_${Date.now().toString(36)}_${nextIdx}`,
                              label: `Criterion ${nextIdx}`,
                              max_marks: 0,
                            },
                          ],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container text-primary font-label text-[11px] hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Split
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-outline-subtle">
                  {editingStageModal.criteriaSplits.map((c, idx) => (
                    <div key={c.key} className="flex flex-wrap items-center justify-between py-2 text-body-sm gap-2">
                      <input
                        type="text"
                        required
                        value={c.label}
                        onChange={(e) => {
                          const nextSplits = editingStageModal.criteriaSplits.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          );
                          setEditingStageModal({ ...editingStageModal, criteriaSplits: nextSplits });
                        }}
                        placeholder="Criterion name"
                        className="flex-1 min-w-[140px] px-2.5 py-1 rounded-md border border-outline bg-surface font-body text-body-sm focus:border-primary focus:outline-none"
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
                            const nextSplits = editingStageModal.criteriaSplits.map((item, i) =>
                              i === idx ? { ...item, max_marks: val } : item
                            );
                            setEditingStageModal({ ...editingStageModal, criteriaSplits: nextSplits });
                          }}
                          className="w-20 px-2.5 py-1 text-right rounded-md border border-outline bg-surface font-mono text-mono-sm focus:border-primary focus:outline-none"
                        />
                        <span className="font-mono text-[11px] text-on-surface-muted">marks</span>
                        {editingStageModal.criteriaSplits.length > 1 && (
                          <button
                            type="button"
                            aria-label="Delete split"
                            onClick={() => {
                              setEditingStageModal({
                                ...editingStageModal,
                                criteriaSplits: editingStageModal.criteriaSplits.filter((_, i) => i !== idx),
                              });
                            }}
                            className="p-1.5 rounded-md text-error hover:bg-error-container transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {exceedsMax && (
                  <p className="font-body text-[12px] text-error">
                    Total split-up ({splitSum}) exceeds Fixed Max Marks ({editingStageModal.max_marks}).
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditingStageModal(null)} className={BTN_OUTLINE}>Cancel</button>
                <button type="submit" disabled={exceedsMax} className={BTN_PRIMARY}>Save Stage Config</button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Create Coordinator Modal */}
      <Modal
        open={createCoordOpen}
        onClose={() => setCreateCoordOpen(false)}
        title="Create Coordinator Account"
        subtitle="Read-only access across all reviewers, students, marks, attendance, teams, and uploaded files. Temporary password: Rec@2026."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await adminCreateCoordinator(newCoord);
              setCreateCoordOpen(false);
              setNewCoord({ full_name: '', email: '', phone: '', department: 'Information Technology' });
              await refresh();
              notify('Coordinator account created! Default password: Rec@2026', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Failed.', 'error');
            }
          }}
          className="flex flex-col gap-3"
        >
          <input required placeholder="Coordinator Full Name" value={newCoord.full_name} onChange={(e) => setNewCoord({ ...newCoord, full_name: e.target.value })} className={INPUT_CLS} />
          <input required type="email" placeholder="Official Email" value={newCoord.email} onChange={(e) => setNewCoord({ ...newCoord, email: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Phone (optional)" value={newCoord.phone} onChange={(e) => setNewCoord({ ...newCoord, phone: e.target.value })} className={INPUT_CLS} />
          <input placeholder="Department" value={newCoord.department} onChange={(e) => setNewCoord({ ...newCoord, department: e.target.value })} className={INPUT_CLS} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateCoordOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" className={BTN_PRIMARY}>Create Coordinator</button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(resettingUser)}
        title="Reset User Password?"
        description={`Reset password for "${resettingUser?.name ?? ''}" to the default temporary password Rec@2026?`}
        confirmLabel={resettingPwd ? 'Resetting...' : 'Yes, Reset Password'}
        onCancel={() => setResettingUser(null)}
        onConfirm={async () => {
          if (!resettingUser) return;
          setResettingPwd(true);
          try {
            await adminResetUserPassword(resettingUser.authUserId);
            setResettingUser(null);
            notify(`Password for ${resettingUser.name} reset to Rec@2026.`, 'success');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Failed to reset password.', 'error');
          } finally {
            setResettingPwd(false);
          }
        }}
      >
        <p className="font-body text-body-sm text-on-surface-muted">
          The user will be required to set a new personal password on their next login.
        </p>
      </ConfirmDialog>
    </PortalShell>
  );
}
