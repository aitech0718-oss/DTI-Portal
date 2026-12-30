import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  GraduationCap,
  HelpCircle,
  History,
  LayoutGrid,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  User,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../../components/layout/PortalShell';
import { CriteriaScoreBreakdown, EvaluationCriteriaForm } from '../../components/shared/EvaluationCriteriaForm';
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
  ConfirmDialog,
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
  bulkPublishStageMarks,
  bulkUnpublishStageMarks,
  createInstruction,
  createTask,
  getBulkPublishSummary,
  getEnrichedStudents,
  getEnrichedTeams,
  getSubmissionExportUrl,
  reviewOtherDeptMemberRequest,
  reviewPaperPublication,
  reviewProjectRequest,
  reviewSubmission,
  saveAttendance,
  saveCommonReviewSchedule,
  saveEvaluationMarks,
  unpublishTeamMarks,
  updateStageRequiredFiles,
} from '../../services/portalService';
import type {
  AttendanceStatus,
  BulkPublishSummary,
  EnrichedTeam,
  NotificationItem,
  PriorityLevel,
  SubmissionStatus,
} from '../../types/portal';

const FILE_TYPE_PRESETS = [
  'Review PDF',
  'Literature Survey',
  'Review Report',
  'Signed Review Sheet',
  'Abstract Document',
  'Design Thinking Canvas',
  'Prototype Documentation',
  'Presentation Slides',
];

const REVIEWER_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid, keywords: ['home', 'overview'] },
  { id: 'assigned-students', label: 'Assigned Students', icon: GraduationCap, keywords: ['student', 'roll', 'bucket'] },
  { id: 'assigned-teams', label: 'My Teams', shortLabel: 'Teams', icon: Users, keywords: ['team', 'project id', 'student'] },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Attendance', icon: UserCheck, keywords: ['present', 'absent'] },
  { id: 'schedule', label: 'Review Schedule', icon: Calendar, keywords: ['calendar', 'common', 'date'] },
  { id: 'evaluation', label: 'Mark Entry', shortLabel: 'Marks', icon: ClipboardCheck, keywords: ['marks', 'bulk', 'publish', 'rubric'] },
  { id: 'marks-overview', label: 'Marks Overview', icon: Award, keywords: ['overview', 'table', 'cards', 'export'] },
  { id: 'submissions', label: 'Uploaded Files', icon: FileText, keywords: ['pdf', 'verify'] },
  { id: 'templates', label: 'Templates', icon: FileSpreadsheet, keywords: ['template', 'pdf', 'sample'] },
  { id: 'papers', label: 'Paper Publication', icon: BookOpen, keywords: ['journal', 'conference', 'paper'] },
  { id: 'instructions', label: 'Instructions', icon: Megaphone, keywords: ['directive', 'remarks'] },
  { id: 'tasks', label: 'Tasks', icon: CheckCircle2, keywords: ['assign', 'deadline'] },
  { id: 'history', label: 'History & Reports', icon: History, keywords: ['audit', 'log', 'export', 'excel', 'pdf'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, keywords: ['alert'] },
  { id: 'profile', label: 'Profile', icon: User, keywords: ['account'] },
  { id: 'support', label: 'Help & Support', icon: HelpCircle, keywords: ['ticket', 'other'] },
];

const PAGE_SIZE = 12;

export function ReviewerPortal() {
  const { session, db, refresh, notify, openPdfPreview } = usePortal();
  const [activeView, setActiveView] = usePersistedView('reviewer', 'dashboard');

  // View modes
  const [studentsViewMode, setStudentsViewMode] = useViewMode('rev_students', 'card');
  const [teamsViewMode, setTeamsViewMode] = useViewMode('rev_teams', 'card');
  const [scheduleViewMode, setScheduleViewMode] = useViewMode('rev_schedule', 'card');
  const [submissionsViewMode, setSubmissionsViewMode] = useViewMode('rev_submissions', 'card');
  const [overviewViewMode, setOverviewViewMode] = useViewMode('rev_marks_overview', 'card');
  const [historyViewMode, setHistoryViewMode] = useViewMode('rev_history', 'card');
  const [instructionsViewMode, setInstructionsViewMode] = useViewMode('rev_instructions', 'card');
  const [tasksViewMode, setTasksViewMode] = useViewMode('rev_tasks', 'card');

  // Filters & deep-link focus
  const [studentSearch, setStudentSearch] = useState('');
  const [studentBucket, setStudentBucket] = useState('ALL');
  const [studentPage, setStudentPage] = useState(1);
  const [teamSearch, setTeamSearch] = useState('');
  const [projectStatusFilter, setProjectStatusFilter] = useState('ALL');
  const [viewingTeam, setViewingTeam] = useState<EnrichedTeam | null>(null);
  const [focusedSubmissionId, setFocusedSubmissionId] = useState<string | null>(null);
  const [focusedTicketId, setFocusedTicketId] = useState<string | null>(null);

  // Common Schedule form
  const [schStageId, setSchStageId] = useState('');
  const [schDate, setSchDate] = useState('2027-03-12');
  const [schStartTime, setSchStartTime] = useState('09:00 AM');
  const [schEndTime, setSchEndTime] = useState('12:00 PM');
  const [schVenue, setSchVenue] = useState('Design Thinking Lab');
  const [schInstructions, setSchInstructions] = useState('');
  const [confirmPublishSchedule, setConfirmPublishSchedule] = useState(false);

  // Marks Entry UI state (matches reference image)
  const [marksTopTab, setMarksTopTab] = useState<'entry' | 'submissions' | 'remarks'>('entry');
  const [marksSubTab, setMarksSubTab] = useState<'enter' | 'history'>('enter');
  const [evalTeamSearch, setEvalTeamSearch] = useState('');
  const [evalTeamShowAll, setEvalTeamShowAll] = useState(false);
  const [evalTeamId, setEvalTeamId] = useState('');
  const [evalStageId, setEvalStageId] = useState('');
  const [evalDrafts, setEvalDrafts] = useState<Record<string, { criteria: Record<string, string>; feedback: string }>>({});
  const [evalReason, setEvalReason] = useState('');
  const [editingEval, setEditingEval] = useState(false);
  const [viewingEvalModal, setViewingEvalModal] = useState(false);
  const [savingEval, setSavingEval] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkPublishSummary | null>(null);

  // Required Files selector inside Marks Entry
  const [newFilePreset, setNewFilePreset] = useState(FILE_TYPE_PRESETS[0]);
  const [newFileReqType, setNewFileReqType] = useState<'Optional Template' | 'Required'>('Optional Template');
  const [newFileTemplateId, setNewFileTemplateId] = useState('');
  const [savingFiles, setSavingFiles] = useState(false);

  // Attendance state
  const [attMode, setAttMode] = useState<'review' | 'team'>('review');
  const [attTeamId, setAttTeamId] = useState('');
  const [attStageId, setAttStageId] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attDrafts, setAttDrafts] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});
  const [attEditing, setAttEditing] = useState(false);

  // Instructions form
  const [insTeamId, setInsTeamId] = useState('ALL');
  const [insTitle, setInsTitle] = useState('');
  const [insContent, setInsContent] = useState('');
  const [insPriority, setInsPriority] = useState<PriorityLevel>('normal');
  const [insDueDate, setInsDueDate] = useState('');

  // Task form
  const [tskTeamId, setTskTeamId] = useState('');
  const [tskTitle, setTskTitle] = useState('');
  const [tskDesc, setTskDesc] = useState('');
  const [tskDueDate, setTskDueDate] = useState('');
  const [tskPriority, setTskPriority] = useState<PriorityLevel>('normal');

  // Submission comment modal
  const [reviewingSub, setReviewingSub] = useState<{ id: string; fileName: string; action: SubmissionStatus } | null>(null);
  const [subComment, setSubComment] = useState('');

  // Marks Overview state
  const [overviewStageId, setOverviewStageId] = useState('');
  const [overviewOrder, setOverviewOrder] = useState<'roll' | 'team'>('roll');
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewSection, setOverviewSection] = useState('ALL');

  // Uploaded Files (Image 5) state
  const [subStageId, setSubStageId] = useState('');
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('ALL');
  const [exportingDocs, setExportingDocs] = useState<string | null>(null);
  const [projectRemarks, setProjectRemarks] = useState('');
  const [verifyingProjectId, setVerifyingProjectId] = useState<string | null>(null);

  const myReviewer = session?.reviewer ?? null;

  // Mixed-reviewer rule: accessible if team is directly assigned to reviewer OR any active member belongs to reviewer
  const assignedTeams = useMemo(() => {
    if (!db || !myReviewer) return [];
    return getEnrichedTeams(db).filter(
      (t) =>
        t.team.assigned_reviewer_id === myReviewer.id ||
        t.members.some((m) => m.student.reviewer_id === myReviewer.id)
    );
  }, [db, myReviewer]);

  const assignedStudents = useMemo(() => {
    if (!db || !myReviewer) return [];
    return getEnrichedStudents(db)
      .filter((s) => s.student.reviewer_id === myReviewer.id)
      .sort((a, b) => a.student.roll_number.localeCompare(b.student.roll_number));
  }, [db, myReviewer]);

  const assignedTeamIds = useMemo(() => new Set(assignedTeams.map((t) => t.team.id)), [assignedTeams]);

  const stages = useMemo(() => {
    if (!db) return [];
    return [...db.review_stages].sort((a, b) => a.stage_number - b.stage_number);
  }, [db]);

  const publishedStages = useMemo(() => {
    if (!db || !myReviewer) return [];
    const pubIds = new Set(
      db.review_schedules
        .filter((s) => s.reviewer_id === myReviewer.id && s.status === 'published')
        .map((s) => s.stage_id)
    );
    return stages.filter((s) => pubIds.has(s.id));
  }, [db, myReviewer, stages]);

  useEffect(() => {
    if (assignedTeams.length > 0) {
      const firstId = assignedTeams[0].team.id;
      if (!evalTeamId || !assignedTeams.some((t) => t.team.id === evalTeamId)) setEvalTeamId(firstId);
      if (!attTeamId || !assignedTeams.some((t) => t.team.id === attTeamId)) setAttTeamId(firstId);
      if (!tskTeamId) setTskTeamId(firstId);
    }
    if (publishedStages.length > 0) {
      if (!evalStageId || !publishedStages.some((s) => s.id === evalStageId)) {
        setEvalStageId(publishedStages[0].id);
      }
      if (!attStageId || !publishedStages.some((s) => s.id === attStageId)) {
        setAttStageId(publishedStages[0].id);
      }
    } else {
      if (evalStageId) setEvalStageId('');
      if (attStageId) setAttStageId('');
    }
    if (stages.length > 0) {
      if (!schStageId) setSchStageId(stages[0].id);
      if (!overviewStageId) setOverviewStageId(stages[0].id);
      if (!subStageId) setSubStageId(stages[0].id);
    }
  }, [assignedTeams, stages, publishedStages, evalTeamId, attTeamId, insTeamId, tskTeamId, evalStageId, attStageId, schStageId, overviewStageId, subStageId]);

  useEffect(() => {
    if (!db || !myReviewer || !schStageId) return;
    const existing = db.review_schedules.find(
      (s) => s.reviewer_id === myReviewer.id && s.stage_id === schStageId
    );
    if (existing) {
      setSchDate(existing.scheduled_date);
      setSchStartTime(existing.start_time);
      setSchEndTime(existing.end_time);
      setSchVenue(existing.venue);
      setSchInstructions(existing.instructions);
    } else {
      setSchInstructions('');
    }
  }, [db, myReviewer, schStageId]);

  useEffect(() => {
    if (!db || !evalTeamId || !evalStageId) return;
    const team = assignedTeams.find((t) => t.team.id === evalTeamId);
    const stage = stages.find((s) => s.id === evalStageId);
    if (!team || !stage) return;
    const evalRec = db.evaluations.find((e) => e.team_id === evalTeamId && e.stage_id === evalStageId);
    const criteria = getCriteriaForStage(stage);
    const next: Record<string, { criteria: Record<string, string>; feedback: string }> = {};
    team.members.forEach((m) => {
      const mark = evalRec
        ? db.evaluation_marks.find((em) => em.evaluation_id === evalRec.id && em.student_id === m.student.id)
        : undefined;
      const map: Record<string, string> = {};
      criteria.forEach((c) => {
        const val = mark?.criteria_scores?.[c.key];
        map[c.key] = val !== undefined ? String(val) : '';
      });
      next[m.student.id] = { criteria: map, feedback: mark?.feedback ?? '' };
    });
    setEvalDrafts(next);
    setEditingEval(false);
  }, [db, evalTeamId, evalStageId, assignedTeams, stages]);

  useEffect(() => {
    if (!db || !attStageId) return;
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    if (attMode === 'team') {
      const team = assignedTeams.find((t) => t.team.id === attTeamId);
      if (!team) return;
      team.members.forEach((m) => {
        const rec = db.attendance.find((a) => a.stage_id === attStageId && a.student_id === m.student.id);
        next[m.student.id] = { status: rec?.status ?? 'present', remarks: rec?.remarks ?? '' };
      });
    } else {
      assignedStudents.forEach((s) => {
        const rec = db.attendance.find((a) => a.stage_id === attStageId && a.student_id === s.student.id);
        next[s.student.id] = { status: rec?.status ?? 'present', remarks: rec?.remarks ?? '' };
      });
    }
    setAttDrafts(next);
    setAttEditing(false);
  }, [db, attMode, attTeamId, attStageId, assignedTeams, assignedStudents]);

  if (!db || !session) return null;

  const buckets = Array.from(new Set(assignedStudents.map((s) => s.student.bucket).filter(Boolean))).sort();
  const filteredStudents = assignedStudents.filter((s) => {
    const q = studentSearch.trim().toLowerCase();
    const matchesBucket = studentBucket === 'ALL' || s.student.bucket === studentBucket;
    const matchesQ =
      !q ||
      s.student.student_name.toLowerCase().includes(q) ||
      s.student.roll_number.toLowerCase().includes(q) ||
      s.student.email.toLowerCase().includes(q) ||
      s.student.bucket.toLowerCase().includes(q) ||
      (s.team?.team_name ?? '').toLowerCase().includes(q) ||
      (s.project?.project_code ?? '').toLowerCase().includes(q);
    return matchesBucket && matchesQ;
  });
  const totalStudentPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((studentPage - 1) * PAGE_SIZE, studentPage * PAGE_SIZE);

  const myCommonSchedules = myReviewer
    ? db.review_schedules
        .filter((s) => s.reviewer_id === myReviewer.id)
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
    : [];

  const mySubmissions = db.submissions
    .filter((s) => assignedTeamIds.has(s.team_id))
    .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());
  const pendingDocs = mySubmissions.filter((s) => s.status === 'pending_verification');

  const myEvaluations = db.evaluations.filter((e) => assignedTeamIds.has(e.team_id));
  const publishedEvals = myEvaluations.filter((e) => e.status === 'published').length;
  const draftEvals = myEvaluations.filter((e) => e.status === 'draft').length;
  const totalExpectedEvals = assignedTeams.length * stages.length;

  const myAttendance = db.attendance.filter((a) => assignedTeamIds.has(a.team_id));
  const attPresent = myAttendance.filter((a) => a.status === 'present').length;
  const attRate = myAttendance.length > 0 ? ((attPresent / myAttendance.length) * 100).toFixed(1) : '—';

  const myMarks = db.evaluation_marks.filter((m) => myEvaluations.some((e) => e.id === m.evaluation_id));
  const avgScorePct =
    myMarks.length > 0
      ? ((myMarks.reduce((s, m) => s + Number(m.marks_obtained), 0) / myMarks.reduce((s, m) => s + Number(m.max_marks), 0)) * 100).toFixed(1)
      : '—';

  const adminAuthIds = useMemo(
    () => new Set(db.profiles.filter((p) => p.role === 'admin').map((p) => p.auth_user_id)),
    [db.profiles]
  );

  const myHistory = db.evaluation_history
    .filter(
      (h) =>
        myEvaluations.some((e) => e.id === h.evaluation_id) &&
        !(h.changed_by && adminAuthIds.has(h.changed_by))
    )
    .sort((a, b) => new Date(b.changed_at).getTime() - new Date(a.changed_at).getTime());

  const myInstructions = db.instructions.filter((i) => !i.team_id || assignedTeamIds.has(i.team_id));
  const myTasks = db.tasks.filter((t) => assignedTeamIds.has(t.team_id));

  const filteredAssigned = assignedTeams.filter((t) => {
    const q = teamSearch.trim().toLowerCase();
    const matchesStatus = projectStatusFilter === 'ALL' || t.projectStatus === projectStatusFilter;
    const matchesQ =
      !q ||
      t.team.team_name.toLowerCase().includes(q) ||
      (t.project?.project_code ?? '').toLowerCase().includes(q) ||
      (t.project?.title ?? '').toLowerCase().includes(q) ||
      t.members.some(
        (m) => m.student.student_name.toLowerCase().includes(q) || m.student.roll_number.toLowerCase().includes(q)
      );
    return matchesStatus && matchesQ;
  });

  const filteredEvalTeams = assignedTeams.filter((t) => {
    const q = evalTeamSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.team.team_name.toLowerCase().includes(q) ||
      (t.project?.project_code ?? '').toLowerCase().includes(q) ||
      (t.project?.title ?? '').toLowerCase().includes(q)
    );
  });

  const selectedEvalTeam = assignedTeams.find((t) => t.team.id === evalTeamId) ?? null;
  const selectedEvalStage = stages.find((s) => s.id === evalStageId) ?? null;
  const selectedEvalRecord =
    selectedEvalTeam && selectedEvalStage
      ? db.evaluations.find((e) => e.team_id === selectedEvalTeam.team.id && e.stage_id === selectedEvalStage.id) ?? null
      : null;
  const selectedEvalMarks = selectedEvalRecord
    ? db.evaluation_marks.filter((m) => m.evaluation_id === selectedEvalRecord.id)
    : [];

  const selectedAttTeam = assignedTeams.find((t) => t.team.id === attTeamId) ?? null;
  const selectedSchStage = stages.find((s) => s.id === schStageId) ?? null;

  const handleNotificationNavigate = (n: NotificationItem) => {
    const view = n.target_view;
    if (!view) {
      notify('This notification has no linked page.', 'info');
      return;
    }
    if ((view === 'assigned-teams' || view === 'teams') && n.target_record_id) {
      const target = assignedTeams.find((t) => t.team.id === n.target_record_id);
      if (target) setViewingTeam(target);
      setActiveView('assigned-teams');
      return;
    }
    if (view === 'teams') {
      setActiveView('assigned-teams');
      return;
    }
    if (view === 'evaluation' && n.target_record_id) {
      const [tId, sId] = n.target_record_id.split(':');
      if (tId && assignedTeamIds.has(tId)) setEvalTeamId(tId);
      if (sId && stages.some((s) => s.id === sId)) setEvalStageId(sId);
      setActiveView('evaluation');
      return;
    }
    if (view === 'submissions' && n.target_record_id) {
      setFocusedSubmissionId(n.target_record_id);
      setActiveView('submissions');
      return;
    }
    if (view === 'attendance' && n.target_record_id) {
      if (stages.some((s) => s.id === n.target_record_id)) setAttStageId(n.target_record_id);
      setActiveView('attendance');
      return;
    }
    if (view === 'schedule' && n.target_record_id) {
      const sch = myCommonSchedules.find((s) => s.id === n.target_record_id);
      if (sch) setSchStageId(sch.stage_id);
      setActiveView('schedule');
      return;
    }
    if (view === 'support' && n.target_record_id) {
      setFocusedTicketId(n.target_record_id);
      setActiveView('support');
      return;
    }
    setActiveView(view);
  };

  const handleSaveScheduleAction = async (publish: boolean) => {
    if (!myReviewer || !schStageId) return;
    try {
      const res = await saveCommonReviewSchedule(session, db, {
        reviewerId: myReviewer.id,
        stageId: schStageId,
        scheduledDate: schDate,
        startTime: schStartTime,
        endTime: schEndTime,
        venue: schVenue,
        instructions: schInstructions,
        publish,
      });
      setConfirmPublishSchedule(false);
      await refresh();
      if (publish) {
        notify(`Schedule published! Notified ${res.notifiedTeams} team(s) (${res.notifiedStudents} student(s)).`, 'success');
      } else {
        notify('Common schedule saved as Draft (hidden from students).', 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save schedule.', 'error');
    }
  };

  const handleSaveTeamMarks = async (publish: boolean) => {
    if (!selectedEvalTeam || !selectedEvalStage) return;
    const evalSchedule = myCommonSchedules.find((s) => s.stage_id === selectedEvalStage.id && s.status === 'published');
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!evalSchedule || todayIso < evalSchedule.scheduled_date) {
      notify(
        evalSchedule
          ? `Mark entry opens on ${formatDate(evalSchedule.scheduled_date)}.`
          : 'Publish a review schedule before entering marks.',
        'error'
      );
      return;
    }
    const criteria = getCriteriaForStage(selectedEvalStage, db.evaluation_criteria);
    const hasIncomplete = selectedEvalTeam.members.some((m) => {
      const draft = evalDrafts[m.student.id]?.criteria ?? {};
      return criteria.some((c) => {
        const val = draft[c.key];
        return val === undefined || val === null || String(val).trim() === '';
      });
    });
    if (hasIncomplete) {
      notify('Please enter all criterion marks for every team member before submitting.', 'error');
      return;
    }
    setSavingEval(true);
    try {
      const entries = selectedEvalTeam.members.map((m) => ({
        student_id: m.student.id,
        criteria_scores: evalDrafts[m.student.id]?.criteria ?? {},
        feedback: evalDrafts[m.student.id]?.feedback ?? '',
      }));
      await saveEvaluationMarks(session, db, {
        teamId: selectedEvalTeam.team.id,
        stageId: selectedEvalStage.id,
        entries,
        publish,
        changeReason: evalReason || (publish ? 'Published evaluation marks' : 'Saved criterion-wise draft marks'),
      });
      setEvalReason('');
      setEditingEval(false);
      await refresh();
      notify(
        publish
          ? `Marks published to ${selectedEvalTeam.team.team_name} (${selectedEvalStage.name})!`
          : `Draft marks saved for ${selectedEvalTeam.team.team_name}. Hidden from team.`,
        publish ? 'success' : 'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Validation failed.', 'error');
    } finally {
      setSavingEval(false);
    }
  };

  const handleAddRequiredFile = async () => {
    if (!selectedEvalStage) return;
    const label = newFileReqType === 'Required' ? `${newFilePreset} (Required)` : newFilePreset;
    const current = selectedEvalStage.required_files ?? [];
    if (current.includes(label)) {
      notify(`"${label}" is already added for ${selectedEvalStage.name}.`, 'info');
      return;
    }
    setSavingFiles(true);
    try {
      const nextTemplates = { ...(selectedEvalStage.file_templates ?? {}) };
      if (newFileTemplateId) nextTemplates[label] = newFileTemplateId;
      await updateStageRequiredFiles(selectedEvalStage.id, [...current, label], nextTemplates);
      setNewFileTemplateId('');
      await refresh();
      notify(`Added "${label}" to ${selectedEvalStage.name} required files.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update required files.', 'error');
    } finally {
      setSavingFiles(false);
    }
  };

  const handleRemoveRequiredFile = async (label: string) => {
    if (!selectedEvalStage) return;
    setSavingFiles(true);
    try {
      const next = (selectedEvalStage.required_files ?? []).filter((f) => f !== label);
      await updateStageRequiredFiles(selectedEvalStage.id, next);
      await refresh();
      notify(`Removed "${label}".`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove file.', 'error');
    } finally {
      setSavingFiles(false);
    }
  };

  const handleOpenBulkPublish = () => {
    if (!selectedEvalStage || !myReviewer) return;
    const summary = getBulkPublishSummary(db, myReviewer.id, selectedEvalStage.id);
    setBulkSummary(summary);
  };

  const handleConfirmBulkPublish = async () => {
    if (!bulkSummary) return;
    try {
      const res = await bulkPublishStageMarks(bulkSummary.stage_id);
      setBulkSummary(null);
      await refresh();
      notify(
        `Published ${bulkSummary.stage_name} marks for ${res.published_teams} team(s) (${res.published_students} student(s)).`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk publish failed.', 'error');
    }
  };

  const handleSaveAttendance = async () => {
    if (!selectedAttTeam || !attStageId) return;
    try {
      await saveAttendance(session, {
        teamId: selectedAttTeam.team.id,
        stageId: attStageId,
        reviewDate: attDate,
        records: selectedAttTeam.members.map((m) => ({
          student_id: m.student.id,
          status: attDrafts[m.student.id]?.status ?? 'present',
          remarks: attDrafts[m.student.id]?.remarks ?? '',
        })),
      });
      await refresh();
      notify('Attendance saved successfully!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save attendance.', 'error');
    }
  };

  const handleConfirmSubmissionAction = async () => {
    if (!reviewingSub) return;
    try {
      await reviewSubmission(session, reviewingSub.id, reviewingSub.action, subComment);
      setReviewingSub(null);
      setSubComment('');
      await refresh();
      notify(reviewingSub.action === 'verified' ? 'Document verified!' : 'Resubmission requested.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const exportReviewerMarks = (format: 'pdf' | 'excel') => {
    const columns = [
      { header: 'Team ID', key: 'project_code' },
      { header: 'Team Name', key: 'team_name' },
      { header: 'Roll Number', key: 'roll_no' },
      { header: 'Student Name', key: 'name' },
      { header: 'Stage', key: 'stage' },
      { header: 'Total Marks', key: 'marks' },
      { header: 'Max', key: 'max' },
      { header: 'Status', key: 'status' },
      { header: 'Criteria Breakdown', key: 'criteria' },
    ];
    const rows = myMarks.map((m) => {
      const ev = db.evaluations.find((e) => e.id === m.evaluation_id);
      const tm = db.teams.find((t) => t.id === ev?.team_id);
      const proj = db.projects.find((p) => p.team_id === tm?.id);
      const stg = stages.find((s) => s.id === ev?.stage_id);
      const stu = db.students.find((s) => s.id === m.student_id);
      const critStr = stg
        ? getCriteriaForStage(stg)
            .map((c) => `${c.label}: ${m.criteria_scores?.[c.key] ?? 0}`)
            .join(', ')
        : '';
      return {
        project_code: tm?.final_team_id ?? tm?.team_code ?? 'Not Created',
        team_name: tm?.team_name ?? '—',
        roll_no: stu?.roll_number ?? '—',
        name: stu?.student_name ?? '—',
        stage: stg?.name ?? '—',
        marks: m.marks_obtained,
        max: m.max_marks,
        status: m.is_published ? 'Published' : 'Draft',
        criteria: critStr,
      };
    });
    if (format === 'excel') {
      exportToExcel('REC_GE23627_Reviewer_Marks', 'Marks Report', columns, rows);
    } else {
      exportToPDF('REC_GE23627_Reviewer_Marks', 'Reviewer Individual Marks Report', `Reviewer: ${myReviewer?.faculty_name ?? session.user.full_name}`, columns, rows);
    }
    notify(`Exported Reviewer Marks (${format.toUpperCase()})`, 'success');
  };

  return (
    <PortalShell
      workspaceLabel="Reviewer Workspace"
      navItems={REVIEWER_NAV}
      mobileBottomNavIds={['dashboard', 'assigned-teams', 'attendance', 'evaluation']}
      activeView={activeView}
      onSelectView={setActiveView}
    >
      {/* ==================== DASHBOARD ==================== */}
      {activeView === 'dashboard' && (
        <div className="flex flex-col gap-4">
          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-label text-[11px] uppercase tracking-[0.06em] text-primary">
                Reviewer Workspace • GE23627 • 2026–2027
              </p>
              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-on-surface mt-0.5">
                Welcome back, {myReviewer?.faculty_name ?? session.user.full_name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge tone="neutral" mono>{myReviewer?.faculty_id ?? 'FACULTY'}</Badge>
                <Badge tone="primary">
                  {myReviewer?.designation || 'Faculty'} • {myReviewer?.department ?? 'Information Technology'}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setActiveView('schedule')} className={BTN_SECONDARY}>
                <Calendar className="w-4 h-4" /> Common Schedule
              </button>
              <button type="button" onClick={() => setActiveView('evaluation')} className={BTN_PRIMARY}>
                <ClipboardCheck className="w-4 h-4" /> Mark Entry
              </button>
            </div>
          </Card>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Assigned Students</span>
                <span className="w-8 h-8 rounded-full bg-primary-container text-primary flex items-center justify-center"><GraduationCap className="w-4 h-4" /></span>
              </div>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{assignedStudents.length}</p>
              <p className="font-body text-[12px] text-on-surface-muted">{assignedTeams.length} team(s) formed</p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Evaluations</span>
                <span className="w-8 h-8 rounded-full bg-success-container text-on-success-container flex items-center justify-center"><CheckCircle2 className="w-4 h-4" /></span>
              </div>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{publishedEvals} / {totalExpectedEvals}</p>
              <p className="font-body text-[12px] text-on-warning-container font-bold">{draftEvals} Draft Ready</p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Pending PDFs</span>
                <span className="w-8 h-8 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center"><FileText className="w-4 h-4" /></span>
              </div>
              <p className="font-headline text-headline-md text-on-surface tabular-nums">{pendingDocs.length}</p>
              <p className="font-body text-[12px] text-on-surface-muted">Awaiting verification</p>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Attendance Rate</span>
                <span className="w-8 h-8 rounded-full bg-success-container text-on-success-container flex items-center justify-center"><UserCheck className="w-4 h-4" /></span>
              </div>
              <p className="font-headline text-headline-md text-success tabular-nums">{attRate === '—' ? '—' : `${attRate}%`}</p>
              <p className="font-body text-[12px] text-on-surface-muted">{attPresent} / {myAttendance.length} present</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-8 p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">Common Review Schedules</h2>
                <button type="button" onClick={() => setActiveView('schedule')} className="font-label text-label-sm text-primary hover:underline">
                  Manage Schedules →
                </button>
              </div>
              {myCommonSchedules.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted">No schedules created yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {myCommonSchedules.map((s) => {
                    const stg = stages.find((st) => st.id === s.stage_id);
                    return (
                      <div key={s.id} className="p-3.5 rounded-md bg-surface-canvas border border-outline-subtle flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-body-sm font-bold text-on-surface">{stg?.name}</span>
                          <Badge tone={s.status === 'published' ? 'success' : 'warning'}>{s.status}</Badge>
                        </div>
                        <p className="font-mono text-[12px] text-primary tabular-nums">
                          {formatDate(s.scheduled_date)} • {s.start_time} – {s.end_time}
                        </p>
                        <p className="font-body text-[12px] text-on-surface-muted truncate">{s.venue}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="lg:col-span-4 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md text-on-surface">Pending Submissions</h2>
                <button type="button" onClick={() => setActiveView('submissions')} className="font-label text-label-sm text-primary hover:underline">
                  Verify All
                </button>
              </div>
              {pendingDocs.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted">No pending PDFs.</p>
              ) : (
                pendingDocs.slice(0, 4).map((sub) => {
                  const tm = db.teams.find((t) => t.id === sub.team_id);
                  const proj = db.projects.find((p) => p.team_id === sub.team_id);
                  const stg = stages.find((s) => s.id === sub.stage_id);
                  return (
                    <div key={sub.id} className="p-3 rounded-md bg-surface-canvas border border-outline-subtle flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-semibold text-primary truncate">
                          {tm?.final_team_id ?? tm?.team_code ?? 'No Team'} • {stg?.name}
                        </p>
                        <p className="font-body text-[12px] text-on-surface-muted truncate">{tm?.team_name}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusedSubmissionId(sub.id);
                          setActiveView('submissions');
                        }}
                        className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-[11px] shrink-0"
                      >
                        Review
                      </button>
                    </div>
                  );
                })
              )}
            </Card>
          </div>
        </div>
      )}

      {/* ==================== ASSIGNED STUDENTS ==================== */}
      {activeView === 'assigned-students' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow={`Faculty ID: ${myReviewer?.faculty_id ?? '—'}`}
            title={`Assigned Students (${assignedStudents.length})`}
            subtitle="Students mapped to your Faculty ID in GE23627 (Information Technology • Semester 6)."
            actions={
              <>
                <div className="relative w-full sm:w-60">
                  <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => { setStudentSearch(e.target.value); setStudentPage(1); }}
                    placeholder="Search name, roll no, email..."
                    className={`${INPUT_CLS} pl-9 py-1.5`}
                  />
                </div>
                {buckets.length > 0 && (
                  <select
                    value={studentBucket}
                    onChange={(e) => { setStudentBucket(e.target.value); setStudentPage(1); }}
                    className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
                  >
                    <option value="ALL">All Buckets</option>
                    {buckets.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                )}
                <ViewToggle mode={studentsViewMode} onChange={setStudentsViewMode} />
              </>
            }
          />

          {assignedStudents.length > 0 && (() => {
            const extStudents = assignedStudents.filter((s) => s.student.is_external_dept);
            const deptCounts: Record<string, number> = {};
            extStudents.forEach((s) => {
              const code = getDeptShortCode(s.student.department);
              deptCounts[code] = (deptCounts[code] ?? 0) + 1;
            });
            return (
              <Card className="p-4 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-label text-[10px] uppercase tracking-wider text-primary">Department Breakdown</p>
                    <h2 className="font-headline text-title-md text-on-surface">
                      Other-Department Students ({extStudents.length})
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Object.keys(deptCounts).length === 0 ? (
                      <Badge tone="neutral">All IT Students</Badge>
                    ) : (
                      Object.entries(deptCounts).map(([code, cnt]) => (
                        <Badge key={code} tone="warning" mono>{code}: {cnt}</Badge>
                      ))
                    )}
                  </div>
                </div>
                {extStudents.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-outline-subtle">
                    {extStudents.map((s) => (
                      <div key={s.student.id} className="p-2.5 rounded-lg bg-surface-canvas border border-outline-subtle flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-label text-body-sm font-bold text-on-surface truncate">{s.student.student_name}</span>
                            <DeptBadge dept={s.student.department} />
                          </div>
                          <p className="font-mono text-[11px] text-primary truncate">{s.student.roll_number}{s.team ? ` • ${s.team.team_name}` : ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })()}

          {filteredStudents.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="No assigned students found"
              description="Once Excel data is imported, your assigned students will appear here."
            />
          ) : studentsViewMode === 'card' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {pagedStudents.map((s) => (
                <Card key={s.student.id} className="p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="primary" mono>{s.student.roll_number}</Badge>
                    <Badge tone={s.student.account_status === 'active' ? 'success' : 'error'}>
                      {s.student.account_status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-headline text-title-md text-on-surface truncate">{s.student.student_name}</p>
                    <DeptBadge dept={s.student.department} />
                  </div>
                  <p className="font-body text-[12px] text-on-surface-muted truncate">{s.student.email}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-subtle">
                    <Badge tone="neutral">{s.student.bucket || 'IT'}</Badge>
                    {s.team ? <Badge tone="primary">{s.team.team_name}</Badge> : <Badge tone="warning">No Team</Badge>}
                    {s.team?.final_team_id && <Badge tone="primary" mono>{s.team.final_team_id}</Badge>}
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
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Bucket</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team / Project</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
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
                        <p className="font-body text-[11px] text-on-surface-muted">{s.student.email}</p>
                      </td>
                      <td className="px-4 py-2.5 font-body text-[12px] text-on-surface-muted">{s.student.bucket}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {s.team ? <Badge tone="primary">{s.team.team_name}</Badge> : <Badge tone="neutral">No Team</Badge>}
                          {s.team?.final_team_id && <Badge tone="primary" mono>{s.team.final_team_id}</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={s.student.account_status === 'active' ? 'success' : 'error'}>{s.student.account_status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {filteredStudents.length > PAGE_SIZE && (
            <Pagination page={studentPage} totalPages={totalStudentPages} totalItems={filteredStudents.length} onPageChange={setStudentPage} />
          )}
        </div>
      )}

      {/* ==================== MY TEAMS ==================== */}
      {activeView === 'assigned-teams' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Assigned Teams & Projects"
            title={`My Teams (${assignedTeams.length})`}
            subtitle="Search by Team ID (e.g., DTI-2027-001), Project Title, Team Name, or Roll Number."
            actions={
              <>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={teamSearch}
                    onChange={(e) => setTeamSearch(e.target.value)}
                    placeholder="Search DTI-2027-001, team..."
                    className={`${INPUT_CLS} pl-9 py-1.5`}
                  />
                </div>
                <select
                  value={projectStatusFilter}
                  onChange={(e) => setProjectStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Project Not Created">Project Not Created</option>
                  <option value="Project Created">Project Created</option>
                  <option value="Ready for Review">Ready for Review</option>
                </select>
                <ViewToggle mode={teamsViewMode} onChange={setTeamsViewMode} />
              </>
            }
          />

          {filteredAssigned.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No matching teams"
              description="Teams formed by your assigned students (or assigned by Admin) will appear here."
            />
          ) : teamsViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAssigned.map((t) => (
                <Card key={t.team.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3.5 border border-outline-subtle shadow-[0_2px_10px_rgba(74,14,110,0.04)]">
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-subtle">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={t.project ? 'success' : 'warning'} mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                        {t.team.final_team_id && <Badge tone="primary" mono>{t.team.final_team_id}</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={t.teamStatus === 'Finalized' ? 'success' : t.teamStatus === 'Ready to Finalize' ? 'primary' : 'warning'}>
                          {t.teamStatus}
                        </Badge>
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-headline text-title-md text-on-surface">{t.team.team_name}</h2>
                        <span className="font-mono text-[11px] text-on-surface-muted">{t.members.length}/{t.team.max_capacity} Members</span>
                      </div>
                      <p className="font-label text-body-sm font-bold text-primary">
                        {t.project?.title ?? 'Project Not Created Yet'}
                      </p>
                    </div>

                    <p className="font-body text-[11px] text-on-surface-muted leading-snug">
                      {t.members.map((m) => `${m.student.student_name} (${m.student.roll_number})`).join(', ') || 'No active members'}
                    </p>
                    <TeamProjectTimeline team={t.team} project={t.project} compact />
                  </div>
                  <div className="pt-2.5 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {t.project && t.project.verification_status !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => setViewingTeam(t)}
                          className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-[11px]"
                        >
                          Review &amp; Verify
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => setViewingTeam(t)} className="font-label text-label-sm text-primary hover:underline inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" /> Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEvalTeamId(t.team.id);
                          setMarksTopTab('entry');
                          setActiveView('evaluation');
                        }}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        Marks →
                      </button>
                    </div>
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
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team Name</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Project Title</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Members</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {filteredAssigned.map((t) => (
                    <tr key={t.team.id}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {t.project ? (
                          <Badge tone="primary" mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                        ) : (
                          <Badge tone="warning">Project Not Created</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-label text-body-sm font-bold text-on-surface">{t.team.team_name}</p>
                        <p className="font-body text-[11px] text-on-surface-muted">{t.team.department}</p>
                      </td>
                      <td className="px-4 py-3 font-body text-body-sm text-on-surface">{t.project?.title ?? '—'}</td>
                      <td className="px-4 py-3 font-body text-[12px] text-on-surface-muted">
                        {t.members.length}/{t.team.max_capacity} • {t.members.map((m) => m.student.student_name).join(', ')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={t.projectStatus === 'Ready for Review' ? 'success' : 'neutral'}>{t.projectStatus}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <button type="button" onClick={() => setViewingTeam(t)} className="font-label text-label-sm text-primary hover:underline">Details</button>
                        <button
                          type="button"
                          onClick={() => {
                            setEvalTeamId(t.team.id);
                            setMarksTopTab('entry');
                            setActiveView('evaluation');
                          }}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          Evaluate →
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

      {/* ==================== COMMON REVIEW SCHEDULE (View-Only for Reviewer — Managed by Coordinator) ==================== */}
      {activeView === 'schedule' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Common Academic Calendar"
            title="Review Schedule"
            subtitle="Common review schedules are configured and published centrally by the Coordinator."
            actions={<ViewToggle mode={scheduleViewMode} onChange={setScheduleViewMode} />}
          />

          {scheduleViewMode === 'card' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {stages.map((stage) => {
                const sch = myCommonSchedules.find((s) => s.stage_id === stage.id);
                const isPublished = sch?.status === 'published';
                return (
                  <Card
                    key={stage.id}
                    className={`p-5 flex flex-col justify-between gap-3.5 border-t-4 ${
                      isPublished
                        ? 'border-t-success'
                        : sch
                        ? 'border-t-warning'
                        : 'border-t-outline-subtle'
                    }`}
                  >
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Badge tone="primary" className="mb-1.5">Stage {stage.stage_number}</Badge>
                          <h3 className="font-headline text-title-md text-on-surface">{stage.name}</h3>
                          <p className="font-body text-[12px] text-on-surface-muted mt-0.5 line-clamp-1">{stage.subtitle}</p>
                        </div>
                        <Badge tone={isPublished ? 'success' : sch ? 'warning' : 'neutral'}>
                          {sch ? sch.status : 'Pending'}
                        </Badge>
                      </div>
                      {sch ? (
                        <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                          <div className="flex items-center gap-2 text-body-sm">
                            <Calendar className="w-4 h-4 text-primary shrink-0" />
                            <span className="font-mono font-bold text-on-surface tabular-nums">
                              {formatDate(sch.scheduled_date)}
                            </span>
                          </div>
                          <p className="font-mono text-[12px] text-primary font-semibold">
                            {sch.start_time} – {sch.end_time}
                          </p>
                          <p className="font-body text-[12px] text-on-surface-muted">
                            Venue: <strong className="text-on-surface">{sch.venue}</strong>
                          </p>
                          {sch.instructions && (
                            <p className="font-body text-[12px] text-on-surface-muted border-t border-outline-subtle pt-2 mt-0.5 leading-relaxed">
                              {sch.instructions}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-surface-canvas border border-dashed border-outline text-center">
                          <p className="font-body text-[12px] text-on-surface-muted italic">
                            Awaiting common schedule from Coordinator.
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="pt-2 border-t border-outline-subtle flex items-center justify-between text-[11px] font-label text-on-surface-muted">
                      <span>Max Marks</span>
                      <span className="font-mono font-bold text-primary">{stage.max_marks}</span>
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
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Time Window</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Venue</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {stages.map((stage) => {
                    const sch = myCommonSchedules.find((s) => s.stage_id === stage.id);
                    return (
                      <tr key={stage.id}>
                        <td className="px-4 py-3 font-label text-body-sm font-bold text-on-surface">{stage.name}</td>
                        <td className="px-4 py-3 font-body text-[12px] tabular-nums">{sch ? formatDate(sch.scheduled_date) : '—'}</td>
                        <td className="px-4 py-3 font-mono text-[11px]">{sch ? `${sch.start_time} – ${sch.end_time}` : '—'}</td>
                        <td className="px-4 py-3 font-body text-[12px]">{sch?.venue ?? '—'}</td>
                        <td className="px-4 py-3">
                          <Badge tone={sch?.status === 'published' ? 'success' : sch ? 'warning' : 'neutral'}>
                            {sch ? sch.status : 'Not Scheduled'}
                          </Badge>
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

      {/* ==================== MARKS ENTRY (Clean, Direct Entry) ==================== */}
      {activeView === 'evaluation' && (
        <div className="flex flex-col gap-4">
          {true && (
            <>
              {/* Title row + Enter Marks / Evaluation History toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-headline text-headline-lg text-on-surface">Marks Entry</h1>
                  <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                    0th Review: Novelty (10), Abstract (8), SDG (7) — Max 25. 1st, 2nd &amp; 3rd Reviews: 5 Criteria × 10 marks — Max 50.
                  </p>
                </div>
                <div className="inline-flex items-center p-1 rounded-full bg-surface border border-outline-subtle shadow-sm">
                  <button
                    type="button"
                    onClick={() => setMarksSubTab('enter')}
                    className={`px-4 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                      marksSubTab === 'enter' ? 'bg-primary text-on-primary' : 'text-on-surface-muted hover:text-primary'
                    }`}
                  >
                    Enter Marks
                  </button>
                  <button
                    type="button"
                    onClick={() => setMarksSubTab('history')}
                    className={`px-4 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                      marksSubTab === 'history' ? 'bg-primary text-on-primary' : 'text-on-surface-muted hover:text-primary'
                    }`}
                  >
                    Evaluation History ({myHistory.length})
                  </button>
                </div>
              </div>

              {marksSubTab === 'history' ? (
                myHistory.length === 0 ? (
                  <EmptyState icon={<History className="w-5 h-5" />} title="No evaluation history yet" description="Saved and published mark changes will appear here." />
                ) : (
                  <Card className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-surface-canvas border-b border-outline-subtle">
                        <tr>
                          <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                          <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Project / Stage</th>
                          <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                          <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Marks</th>
                          <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-subtle">
                        {myHistory.map((h) => {
                          const ev = db.evaluations.find((e) => e.id === h.evaluation_id);
                          const tm = db.teams.find((t) => t.id === ev?.team_id);
                          const proj = db.projects.find((p) => p.team_id === ev?.team_id);
                          const stg = stages.find((s) => s.id === ev?.stage_id);
                          const stu = db.students.find((s) => s.id === h.student_id);
                          return (
                            <tr key={h.id}>
                              <td className="px-4 py-2.5 font-body text-[12px] tabular-nums text-on-surface-muted whitespace-nowrap">{formatDateTime(h.changed_at)}</td>
                              <td className="px-4 py-2.5 font-mono text-[11px] text-primary whitespace-nowrap">{tm?.final_team_id ?? tm?.team_code ?? 'No Team'} • {stg?.name}</td>
                              <td className="px-4 py-2.5 font-body text-[12px]">{stu?.student_name} ({stu?.roll_number})</td>
                              <td className="px-4 py-2.5 font-mono text-mono-sm">{h.previous_marks ?? '—'} → <strong>{h.new_marks}</strong></td>
                              <td className="px-4 py-2.5 font-body text-[12px] text-on-surface-muted">{h.change_reason}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                )
              ) : publishedStages.length === 0 ? (
                <EmptyState
                  icon={<Calendar className="w-5 h-5" />}
                  title="No Published Reviews Yet"
                  description="Publish a review schedule in Review Schedule first. Only published reviews are available for mark entry."
                  action={
                    <button type="button" onClick={() => setActiveView('schedule')} className={BTN_PRIMARY}>
                      Go to Review Schedule
                    </button>
                  }
                />
              ) : assignedTeams.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="No Teams Assigned Yet"
                  description="Once your assigned students create teams, they will appear here for evaluation."
                />
              ) : (
                <>
                  {/* 1. SELECT TEAM (Show max 3 + Show More + Search when >3 + Auto-scroll to Mark Entry) */}
                  <Card className="p-4 sm:p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-[11px] uppercase tracking-[0.06em] text-on-surface-muted">
                        1. Select Team ({filteredEvalTeams.length})
                      </span>
                      {assignedTeams.length > 3 && (
                        <div className="relative w-full sm:w-64">
                          <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="search"
                            value={evalTeamSearch}
                            onChange={(e) => setEvalTeamSearch(e.target.value)}
                            placeholder="Search Team ID or Team name..."
                            className={`${INPUT_CLS} pl-8 py-1.5 text-[12px]`}
                          />
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(evalTeamShowAll || evalTeamSearch.trim() ? filteredEvalTeams : filteredEvalTeams.slice(0, 3)).map((t) => {
                        const selected = t.team.id === evalTeamId;
                        return (
                          <button
                            key={t.team.id}
                            type="button"
                            onClick={() => {
                              setEvalTeamId(t.team.id);
                              setTimeout(() => {
                                document.getElementById('mark-entry-target')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }, 80);
                            }}
                            className={`text-left rounded-2xl p-4 border-2 transition-all ${
                              selected
                                ? 'border-primary bg-primary-container/50 shadow-sm'
                                : 'border-outline-subtle bg-surface-canvas/40 hover:border-primary/40'
                            }`}
                          >
                            <p className="font-mono text-[11px] font-semibold text-primary">
                              {t.team.final_team_id ?? t.team.team_code}
                            </p>
                            <p className="font-headline text-title-md text-on-surface mt-0.5 truncate">
                              {t.team.team_name}
                            </p>
                            <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                              {t.team.department === 'Information Technology' ? 'IT' : t.team.department} • {t.members.length} member{t.members.length === 1 ? '' : 's'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    {!evalTeamSearch.trim() && filteredEvalTeams.length > 3 && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() => setEvalTeamShowAll((s) => !s)}
                          className={BTN_OUTLINE}
                        >
                          {evalTeamShowAll ? 'Show Less' : `Show More (${filteredEvalTeams.length - 3} more)`}
                        </button>
                      </div>
                    )}
                  </Card>

                  {/* Stage pills (published reviews only) */}
                  <div id="mark-entry-target" className="scroll-mt-20 flex flex-wrap items-center gap-2">
                    {publishedStages.map((s) => {
                      const active = s.id === evalStageId;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setEvalStageId(s.id)}
                          className={`px-4 py-2 rounded-full font-label text-[13px] transition-all ${
                            active
                              ? 'bg-primary text-on-primary shadow-sm'
                              : 'bg-surface border border-outline-subtle text-on-surface hover:border-primary/50 hover:text-primary'
                          }`}
                        >
                          {s.name} • Max {s.max_marks}
                        </button>
                      );
                    })}
                  </div>

                  {/* Select Files Required to Upload (Stage X) */}
                  {selectedEvalStage && (
                    <Card className="p-4 sm:p-5 flex flex-col gap-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="w-10 h-10 rounded-xl bg-primary-container text-primary flex items-center justify-center shrink-0">
                            <FileUp className="w-5 h-5" />
                          </span>
                          <div>
                            <h2 className="font-headline text-title-md text-on-surface">
                              Select Files Required to Upload (Stage {selectedEvalStage.stage_number})
                            </h2>
                            <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                              Choose which documents students must upload after evaluation for Stage {selectedEvalStage.stage_number}.
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {(selectedEvalStage.required_files ?? []).length === 0 ? (
                            <span className="font-body text-[12px] text-on-surface-muted italic">No files configured</span>
                          ) : (
                            (selectedEvalStage.required_files ?? []).map((label) => (
                              <span
                                key={label}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-outline-subtle font-label text-[12px] text-on-surface shadow-xs"
                              >
                                <span>{label}</span>
                                <button
                                  type="button"
                                  disabled={savingFiles}
                                  onClick={() => void handleRemoveRequiredFile(label)}
                                  className="text-on-surface-muted hover:text-error transition-colors"
                                  title={`Remove ${label}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <select
                          value={newFilePreset}
                          onChange={(e) => setNewFilePreset(e.target.value)}
                          className={`${INPUT_CLS} flex-1`}
                        >
                          {FILE_TYPE_PRESETS.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                        <select
                          value={newFileReqType}
                          onChange={(e) => setNewFileReqType(e.target.value as 'Optional Template' | 'Required')}
                          className={`${INPUT_CLS} sm:w-48`}
                        >
                          <option value="Optional Template">Optional Template</option>
                          <option value="Required">Required</option>
                        </select>
                        <select
                          value={newFileTemplateId}
                          onChange={(e) => setNewFileTemplateId(e.target.value)}
                          className={`${INPUT_CLS} sm:w-52`}
                        >
                          <option value="">No Template Attached</option>
                          {(db.review_templates ?? []).map((t) => (
                            <option key={t.id} value={t.id}>{t.title} ({t.document_label})</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={savingFiles}
                          onClick={() => void handleAddRequiredFile()}
                          className={`${BTN_PRIMARY} shrink-0`}
                        >
                          <Plus className="w-4 h-4" /> Add File
                        </button>
                      </div>
                    </Card>
                  )}

                  {/* Saved Evaluation Banner OR Inline Evaluation Criteria Form */}
                  {selectedEvalTeam && selectedEvalStage && (() => {
                    if (!selectedEvalTeam.team.is_finalized || !selectedEvalTeam.project || selectedEvalTeam.project.verification_status !== 'verified') {
                      return (
                        <Card className="p-5 flex flex-wrap items-center justify-between gap-3 border-warning/40 bg-warning-container/30">
                          <div>
                            <p className="font-headline text-title-md text-on-surface">
                              Mark Entry Locked for "{selectedEvalTeam.team.team_name}"
                            </p>
                            <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                              Marks can only be entered after the team finalizes team formation, creates their project, and you verify/confirm the project.
                            </p>
                          </div>
                          <Badge tone="warning">
                            {!selectedEvalTeam.team.is_finalized
                              ? 'Team Not Finalized'
                              : !selectedEvalTeam.project
                              ? 'Project Not Created'
                              : 'Project Not Verified'}
                          </Badge>
                        </Card>
                      );
                    }
                    const evalSchedule = myCommonSchedules.find((s) => s.stage_id === selectedEvalStage.id && s.status === 'published');
                    const todayIso = new Date().toISOString().slice(0, 10);
                    const isMarkEntryOpen = Boolean(evalSchedule && todayIso >= evalSchedule.scheduled_date);

                    if (!isMarkEntryOpen) {
                      return (
                        <Card className="p-5 flex flex-wrap items-center justify-between gap-3 border-warning/40 bg-warning-container/30">
                          <div className="flex items-center gap-3">
                            <Calendar className="w-5 h-5 text-on-warning-container shrink-0" />
                            <div>
                              <p className="font-headline text-title-md text-on-surface">
                                Mark Entry Locked Until {evalSchedule ? formatDate(evalSchedule.scheduled_date) : 'Review Date'}
                              </p>
                              <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                                Marks can only be entered on or after the scheduled review date.
                              </p>
                            </div>
                          </div>
                          <Badge tone="warning">
                            {evalSchedule ? `Opens ${formatDate(evalSchedule.scheduled_date)}` : 'Schedule Required'}
                          </Badge>
                        </Card>
                      );
                    }

                    return selectedEvalRecord && !editingEval ? (
                      <Card className="p-4 sm:p-5 flex flex-col gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="w-10 h-10 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
                              <CheckCircle2 className="w-5 h-5" />
                            </span>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[12px]">
                                  Marks Assigned ({selectedEvalTeam.members.length} Member{selectedEvalTeam.members.length === 1 ? '' : 's'})
                                </span>
                                {selectedEvalRecord.status === 'draft' ? (
                                  <span className="px-2.5 py-0.5 rounded-full bg-surface-canvas border border-outline-subtle text-on-surface-muted font-label text-[12px]">
                                    Hidden from Team
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[12px]">
                                    Published
                                  </span>
                                )}
                              </div>
                              <p className="font-body text-body-sm text-on-surface-muted mt-1">
                                Stage {selectedEvalStage.stage_number} evaluation saved on {formatDateTime(selectedEvalRecord.updated_at)}.
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {selectedEvalRecord.status === 'draft' ? (
                              <button
                                type="button"
                                disabled={savingEval}
                                onClick={() => void handleSaveTeamMarks(true)}
                                className={BTN_PRIMARY}
                              >
                                <Send className="w-4 h-4" /> Publish Marks
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={savingEval}
                                onClick={async () => {
                                  setSavingEval(true);
                                  try {
                                    await unpublishTeamMarks(selectedEvalTeam.team.id, selectedEvalStage.id);
                                    await refresh();
                                    notify(`Unpublished ${selectedEvalStage.name} marks for ${selectedEvalTeam.team.team_name}.`, 'info');
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'Failed to unpublish.', 'error');
                                  } finally {
                                    setSavingEval(false);
                                  }
                                }}
                                className={BTN_SECONDARY}
                              >
                                Unpublish Marks
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setViewingEvalModal(true)}
                              className={BTN_OUTLINE}
                            >
                              <Eye className="w-4 h-4" /> View
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEval(true)}
                              className={BTN_OUTLINE}
                            >
                              <Pencil className="w-4 h-4" /> Edit
                            </button>
                          </div>
                        </div>

                        {/* Compact per-student score chips */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {selectedEvalTeam.members.map((m) => {
                            const mk = selectedEvalMarks.find((em) => em.student_id === m.student.id);
                            return (
                              <div
                                key={m.student.id}
                                className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-surface-canvas/60 border border-outline-subtle"
                              >
                                <div className="min-w-0">
                                  <p className="font-label text-body-sm font-bold text-on-surface truncate">
                                    {m.student.student_name}
                                  </p>
                                  <p className="font-mono text-[11px] text-on-surface-muted">
                                    {m.student.roll_number}
                                  </p>
                                </div>
                                <span className="px-3 py-1 rounded-full bg-primary-container text-primary font-mono text-[13px] font-bold tabular-nums shrink-0">
                                  {mk ? mk.marks_obtained : '—'} / {selectedEvalStage.max_marks}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </Card>
                    ) : (
                      <>
                        {selectedEvalTeam.members.length === 0 ? (
                          <EmptyState icon={<Users className="w-5 h-5" />} title="No active members" description="This team has no active students to evaluate yet." />
                        ) : (
                          <>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                              {selectedEvalTeam.members.map((m) => {
                                const draft = evalDrafts[m.student.id] ?? { criteria: {}, feedback: '' };
                                return (
                                  <EvaluationCriteriaForm
                                    key={m.student.id}
                                    studentName={m.student.student_name}
                                    registerNumber={m.student.roll_number}
                                    roleLabel={m.membership.is_leader ? 'Team Leader' : 'Team Member'}
                                    stage={selectedEvalStage}
                                    criteriaScores={draft.criteria}
                                    feedback={draft.feedback}
                                    hideFeedback
                                    onCriterionChange={(key, value) =>
                                      setEvalDrafts((prev) => ({
                                        ...prev,
                                        [m.student.id]: {
                                          ...draft,
                                          criteria: { ...draft.criteria, [key]: value },
                                        },
                                      }))
                                    }
                                    onFeedbackChange={(value) =>
                                      setEvalDrafts((prev) => ({
                                        ...prev,
                                        [m.student.id]: { ...draft, feedback: value },
                                      }))
                                    }
                                  />
                                );
                              })}
                            </div>

                            <Card className="p-4 flex flex-wrap items-center justify-end gap-3">
                              <div className="flex flex-wrap items-center gap-2.5">
                                {selectedEvalRecord && (
                                  <button type="button" onClick={() => setEditingEval(false)} className={BTN_OUTLINE}>
                                    Cancel
                                  </button>
                                )}
                                <button type="button" disabled={savingEval} onClick={() => void handleSaveTeamMarks(false)} className={BTN_PRIMARY}>
                                  Submit Marks
                                </button>
                              </div>
                            </Card>
                          </>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
            </>
          )}

          {marksTopTab === 'submissions' && (
            <div className="flex flex-col gap-3">
              <SectionHeader title="Student Submissions" subtitle="Verify uploaded PDFs for your assigned teams." actions={<ViewToggle mode={submissionsViewMode} onChange={setSubmissionsViewMode} />} />
              {mySubmissions.length === 0 ? (
                <EmptyState icon={<FileText className="w-5 h-5" />} title="No submissions yet" description="Uploaded PDFs will appear here." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {mySubmissions.map((sub) => {
                    const tm = db.teams.find((t) => t.id === sub.team_id);
                    const proj = db.projects.find((p) => p.team_id === sub.team_id);
                    const stg = stages.find((s) => s.id === sub.stage_id);
                    return (
                      <Card key={sub.id} className="p-4 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code ?? 'No Team'} • {stg?.name}</Badge>
                          <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                            {sub.status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                        <p className="font-mono text-mono-sm text-on-surface truncate">{sub.file_name}</p>
                        <p className="font-body text-[12px] text-on-surface-muted">{sub.document_label} • {formatDateTime(sub.uploaded_at)}</p>
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-outline-subtle">
                          <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className={BTN_OUTLINE}>Preview</button>
                          <button type="button" onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'verified' }); setSubComment('Verified.'); }} className="px-3.5 py-1.5 rounded-full bg-success text-on-success font-label text-[11px]">Verify</button>
                          <button type="button" onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'resubmission_requested' }); setSubComment(''); }} className="px-3.5 py-1.5 rounded-full bg-error text-on-error font-label text-[11px]">Reject</button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {marksTopTab === 'remarks' && (
            <div className="flex flex-col gap-3">
              <SectionHeader title="Reviewer Remarks & Instructions" subtitle="Quickly review or add instructions for the selected team." />
              {myInstructions.length === 0 ? (
                <EmptyState icon={<Megaphone className="w-5 h-5" />} title="No remarks yet" description="Use the Instructions view to send directives to your assigned teams." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {myInstructions.map((i) => {
                    const tm = db.teams.find((t) => t.id === i.team_id);
                    const proj = db.projects.find((p) => p.team_id === i.team_id);
                    return (
                      <Card key={i.id} className="p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code ?? 'ALL'}</Badge>
                          <Badge tone={i.is_acknowledged ? 'success' : 'warning'}>{i.is_acknowledged ? 'Acknowledged' : 'Pending'}</Badge>
                        </div>
                        <p className="font-headline text-title-md text-on-surface">{i.title}</p>
                        <p className="font-body text-[12px] text-on-surface-muted">{i.content}</p>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MARKS OVERVIEW (Images 3 & 4, No Supervisor) ==================== */}
      {activeView === 'marks-overview' && (() => {
        const activeStage = stages.find((s) => s.id === overviewStageId) ?? stages[0];
        const criteria = activeStage ? getCriteriaForStage(activeStage) : [];
        const shortLabel = (key: string, label: string) => {
          const map: Record<string, string> = {
            novelty: 'NOV',
            abstract: 'ABS',
            sdg: 'SDG',
            feasibility: 'FEAS',
            proposed_methodology: 'METH',
            background: 'BG',
            literature_survey: 'LIT',
            reference_paper: 'REF',
          };
          return map[key] ?? label.slice(0, 4).toUpperCase();
        };

        const overviewSections = Array.from(
          new Set(
            assignedStudents.map((s) => s.student.section || s.student.bucket || 'IT').filter(Boolean)
          )
        ).sort();

        const rows = assignedStudents
          .map((s) => {
            const tm = s.team ? assignedTeams.find((t) => t.team.id === s.team?.id) : null;
            const proj = s.project ?? tm?.project ?? null;
            const ev =
              s.team && activeStage
                ? db.evaluations.find((e) => e.team_id === s.team!.id && e.stage_id === activeStage.id) ?? null
                : null;
            const mark = ev
              ? db.evaluation_marks.find((m) => m.evaluation_id === ev.id && m.student_id === s.student.id) ?? null
              : null;
            const sec = s.student.section || s.student.bucket || 'IT';
            return {
              student: s.student,
              team: s.team,
              project: proj,
              reviewer: s.reviewer ?? tm?.reviewer ?? myReviewer,
              evaluation: ev,
              mark,
              sectionLabel: sec,
              teamDisplay: s.team?.final_team_id ?? s.team?.team_code ?? 'No Team',
            };
          })
          .filter((r) => {
            if (overviewSection !== 'ALL' && r.sectionLabel !== overviewSection) return false;
            const q = overviewSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              r.student.student_name.toLowerCase().includes(q) ||
              r.student.roll_number.toLowerCase().includes(q) ||
              r.teamDisplay.toLowerCase().includes(q) ||
              (r.team?.team_name ?? '').toLowerCase().includes(q)
            );
          })
          .sort((a, b) => {
            if (overviewOrder === 'team') {
              const cmp = a.teamDisplay.localeCompare(b.teamDisplay);
              if (cmp !== 0) return cmp;
            }
            return a.student.roll_number.localeCompare(b.student.roll_number);
          });

        const exportOverview = (format: 'excel' | 'pdf') => {
          if (!activeStage) return;
          const cols = [
            { header: 'Team ID', key: 'team' },
            { header: 'Student', key: 'student' },
            { header: 'Reg No', key: 'reg_no' },
            { header: 'Assigned Reviewer', key: 'reviewer' },
            ...criteria.map((c) => ({ header: `${c.label} (${c.max_marks ?? activeStage.max_marks})`, key: c.key })),
            { header: `Total (${activeStage.max_marks})`, key: 'total' },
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
          if (format === 'excel') {
            exportToExcel(`Marks_Overview_${activeStage.name.replace(/\s+/g, '_')}`, activeStage.name, cols, exportRows);
          } else {
            exportToPDF(
              `Marks_Overview_${activeStage.name.replace(/\s+/g, '_')}`,
              `Marks Overview — ${activeStage.name}`,
              `Reviewer: ${myReviewer?.faculty_name ?? session.user.full_name}`,
              cols,
              exportRows
            );
          }
          notify(`Exported Marks Overview (${format.toUpperCase()})`, 'success');
        };

        const isActiveStagePublished = Boolean(activeStage && publishedStages.some((s) => s.id === activeStage.id));
        const hasAnyPublishedMarksInStage = Boolean(
          activeStage &&
            db.evaluations.some(
              (e) => e.stage_id === activeStage.id && e.status === 'published' && assignedTeamIds.has(e.team_id)
            )
        );

        return (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-headline text-headline-lg text-on-surface">Marks Overview</h1>
                <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                  Reviewer criterion-wise marks for every team member in {overviewOrder === 'roll' ? 'Roll No' : 'Team ID'} order.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isActiveStagePublished && activeStage && myReviewer && (
                  <>
                    <button
                      type="button"
                      onClick={() => setBulkSummary(getBulkPublishSummary(db, myReviewer.id, activeStage.id))}
                      className={BTN_PRIMARY}
                    >
                      <Send className="w-4 h-4" /> Publish Marks
                    </button>
                    {hasAnyPublishedMarksInStage && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await bulkUnpublishStageMarks(activeStage.id);
                            await refresh();
                            notify(
                              `Unpublished ${activeStage.name} marks for ${res.unpublished_teams} team(s).`,
                              'info'
                            );
                          } catch (err) {
                            notify(err instanceof Error ? err.message : 'Failed to unpublish.', 'error');
                          }
                        }}
                        className={BTN_SECONDARY}
                      >
                        Unpublish Marks
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const extStudents = assignedStudents.filter((s) => s.student.is_external_dept);
                    if (extStudents.length === 0) {
                      notify('No other-department students assigned to you.', 'info');
                      return;
                    }
                    exportToExcel(
                      `REC_DTI_Other_Dept_Marks_${activeStage?.name.replace(/\s+/g, '_') ?? 'Review'}`,
                      'Other Dept Marks',
                      [
                        { header: 'Roll Number', key: 'roll' },
                        { header: 'Student Name', key: 'name' },
                        { header: 'Department', key: 'dept' },
                        { header: 'Team ID', key: 'team_id' },
                        { header: 'Team Name', key: 'team_name' },
                        ...criteria.map((c) => ({ header: c.label, key: c.key })),
                        { header: 'Total', key: 'total' },
                      ],
                      extStudents.map((s) => {
                        const ev = s.team && activeStage
                          ? db.evaluations.find((e) => e.team_id === s.team!.id && e.stage_id === activeStage.id) ?? null
                          : null;
                        const mk = ev
                          ? db.evaluation_marks.find((m) => m.evaluation_id === ev.id && m.student_id === s.student.id) ?? null
                          : null;
                        const row: Record<string, unknown> = {
                          roll: s.student.roll_number,
                          name: s.student.student_name,
                          dept: s.student.department,
                          team_id: s.team?.final_team_id ?? s.team?.team_code ?? '—',
                          team_name: s.team?.team_name ?? '—',
                          total: mk ? `${mk.marks_obtained} / ${mk.max_marks}` : '—',
                        };
                        criteria.forEach((c) => {
                          row[c.key] = mk?.criteria_scores?.[c.key] ?? '—';
                        });
                        return row;
                      })
                    );
                    notify(`Exported ${extStudents.length} other-department student mark(s) to Excel.`, 'success');
                  }}
                  className={BTN_OUTLINE}
                >
                  <FileSpreadsheet className="w-4 h-4" /> Other Depts Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const extStudents = assignedStudents.filter((s) => s.student.is_external_dept);
                    if (extStudents.length === 0) return;
                    const cols = [
                      { header: 'Roll Number', key: 'roll' },
                      { header: 'Student Name', key: 'name' },
                      { header: 'Department', key: 'dept' },
                      { header: 'Team ID', key: 'team_id' },
                      ...criteria.map((c) => ({ header: c.label, key: c.key })),
                      { header: 'Total', key: 'total' },
                    ];
                    const pdfRows = extStudents.map((s) => {
                      const ev = s.team && activeStage
                        ? db.evaluations.find((e) => e.team_id === s.team!.id && e.stage_id === activeStage.id) ?? null
                        : null;
                      const mk = ev
                        ? db.evaluation_marks.find((m) => m.evaluation_id === ev.id && m.student_id === s.student.id) ?? null
                        : null;
                      const row: Record<string, unknown> = {
                        roll: s.student.roll_number,
                        name: s.student.student_name,
                        dept: s.student.department,
                        team_id: s.team?.final_team_id ?? s.team?.team_code ?? '—',
                        total: mk ? `${mk.marks_obtained} / ${mk.max_marks}` : '—',
                      };
                      criteria.forEach((c) => {
                        row[c.key] = mk?.criteria_scores?.[c.key] ?? '—';
                      });
                      return row;
                    });
                    exportToPDF(
                      `REC_DTI_Other_Dept_Marks_${activeStage?.name.replace(/\s+/g, '_') ?? 'Review'}`,
                      `Other-Department Marks — ${activeStage?.name ?? 'Review'}`,
                      `Reviewer: ${myReviewer?.faculty_name ?? ''}`,
                      cols,
                      pdfRows
                    );
                  }}
                  className={BTN_SECONDARY}
                >
                  <Download className="w-4 h-4" /> Other Depts PDF
                </button>
                <button type="button" onClick={() => exportOverview('excel')} className={BTN_OUTLINE}>
                  <FileSpreadsheet className="w-4 h-4" /> Excel
                </button>
                <button type="button" onClick={() => exportOverview('pdf')} className={BTN_SECONDARY}>
                  <Download className="w-4 h-4" /> PDF
                </button>
              </div>
            </div>

            {/* Filter & Toggle Bar Card */}
            <Card className="p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {stages.map((s) => {
                    const active = s.id === activeStage?.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setOverviewStageId(s.id)}
                        className={`px-4 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                          active
                            ? 'bg-primary text-on-primary shadow-sm'
                            : 'bg-primary-container/50 text-primary hover:bg-primary-container'
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center p-1 rounded-full bg-surface-canvas border border-outline-subtle">
                    <button
                      type="button"
                      onClick={() => setOverviewOrder('roll')}
                      className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                        overviewOrder === 'roll' ? 'bg-primary text-on-primary' : 'text-on-surface-muted hover:text-primary'
                      }`}
                    >
                      Roll No Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverviewOrder('team')}
                      className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                        overviewOrder === 'team' ? 'bg-primary text-on-primary' : 'text-on-surface-muted hover:text-primary'
                      }`}
                    >
                      Team ID Order
                    </button>
                  </div>
                  <ViewToggle mode={overviewViewMode} onChange={setOverviewViewMode} />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={overviewSearch}
                    onChange={(e) => setOverviewSearch(e.target.value)}
                    placeholder="Search team, student, reg no..."
                    className={`${INPUT_CLS} pl-9 rounded-full`}
                  />
                </div>
                <select
                  value={overviewSection}
                  onChange={(e) => setOverviewSection(e.target.value)}
                  className="px-4 py-2 border border-outline rounded-full bg-surface font-body text-body-sm"
                >
                  <option value="ALL">All Sections</option>
                  {overviewSections.map((sec) => (
                    <option key={sec} value={sec}>{sec}</option>
                  ))}
                </select>
              </div>
            </Card>

            {rows.length === 0 ? (
              <EmptyState
                icon={<Award className="w-5 h-5" />}
                title="No matching student marks"
                description="Try adjusting your search or section filter."
              />
            ) : overviewViewMode === 'table' ? (
              <Card className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-canvas border-b border-outline-subtle">
                    <tr>
                      <th rowSpan={2} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted align-bottom">Team</th>
                      <th rowSpan={2} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted align-bottom">Student</th>
                      <th rowSpan={2} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted align-bottom">Reg No</th>
                      <th rowSpan={2} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted align-bottom">Assigned Reviewer</th>
                      <th colSpan={criteria.length + 1} className="px-4 py-1.5 font-label text-[11px] uppercase text-primary text-center border-l border-outline-subtle">
                        Reviewer Marks
                      </th>
                    </tr>
                    <tr className="border-t border-outline-subtle">
                      {criteria.map((c) => (
                        <th key={c.key} className="px-3 py-1.5 font-label text-[10px] uppercase text-on-surface-muted text-center border-l border-outline-subtle">
                          {shortLabel(c.key, c.label)}
                        </th>
                      ))}
                      <th className="px-3.5 py-1.5 font-label text-[10px] uppercase text-primary text-center border-l border-outline-subtle">
                        TOT
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {rows.map((r) => (
                      <tr key={r.student.id} className="hover:bg-surface-canvas/50">
                        <td className="px-4 py-3 font-mono text-[12px] font-bold text-primary whitespace-nowrap">
                          {r.teamDisplay}
                        </td>
                        <td className="px-4 py-3 font-headline text-title-md text-on-surface whitespace-nowrap">
                          {r.student.student_name}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-on-surface-muted whitespace-nowrap">
                          {r.student.roll_number}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-primary whitespace-nowrap">
                          {r.reviewer?.faculty_name ?? '—'}
                        </td>
                        {criteria.map((c) => {
                          const val = r.mark?.criteria_scores?.[c.key];
                          return (
                            <td key={c.key} className="px-3 py-3 font-headline text-title-md text-primary text-center tabular-nums border-l border-outline-subtle">
                              {val !== undefined ? val : '—'}
                            </td>
                          );
                        })}
                        <td className="px-3.5 py-3 font-headline text-title-md font-bold text-primary text-center tabular-nums border-l border-outline-subtle">
                          {r.mark ? r.mark.marks_obtained : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rows.map((r) => (
                  <Card key={r.student.id} className="p-4 sm:p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" mono>{r.student.roll_number}</Badge>
                      <span className="font-mono text-[12px] text-on-surface-muted font-semibold">{r.teamDisplay}</span>
                    </div>
                    <h2 className="font-headline text-title-md text-on-surface">{r.student.student_name}</h2>
                    <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-[12px] text-on-surface-muted">Reviewer</span>
                        {r.mark && (
                          <Badge tone={r.mark.is_published ? 'success' : 'warning'}>
                            {r.mark.is_published ? 'Published' : 'Draft'}
                          </Badge>
                        )}
                      </div>
                      <p className="font-headline text-headline-md text-primary tabular-nums">
                        {r.mark ? r.mark.marks_obtained : '—'}/{activeStage?.max_marks ?? 25}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {criteria.map((c) => {
                          const val = r.mark?.criteria_scores?.[c.key];
                          return (
                            <span
                              key={c.key}
                              className="px-2.5 py-0.5 rounded-full bg-surface border border-primary/25 font-mono text-[11px] text-primary tabular-nums"
                            >
                              {c.label.slice(0, 4)}:{val !== undefined ? val : '—'}/{c.max_marks ?? activeStage?.max_marks}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== ATTENDANCE ==================== */}
      {activeView === 'attendance' && (() => {
        const publishedSchedules = myCommonSchedules.filter((s) => s.status === 'published');
        const activeAttSchedule = publishedSchedules.find((s) => s.stage_id === attStageId) ?? publishedSchedules[0] ?? null;
        const effectiveAttStageId = activeAttSchedule?.stage_id ?? '';
        const effectiveAttDate = activeAttSchedule?.scheduled_date ?? '';
        const todayIso = new Date().toISOString().slice(0, 10);
        const isReviewDateToday = Boolean(effectiveAttDate && todayIso >= effectiveAttDate);

        const targetStudents =
          attMode === 'review'
            ? assignedStudents.map((s) => ({
                student: s.student,
                teamId: s.team?.id ?? '',
                teamLabel: s.team?.final_team_id ?? s.team?.team_code ?? 'No Team',
              }))
            : (selectedAttTeam?.members ?? []).map((m) => ({
                student: m.student,
                teamId: selectedAttTeam?.team.id ?? '',
                teamLabel: selectedAttTeam?.team.final_team_id ?? selectedAttTeam?.team.team_code ?? '',
              }));

        const saveableTargets = targetStudents.filter((t) => Boolean(t.teamId));
        const savedForTarget = saveableTargets.filter((t) =>
          db.attendance.some((a) => a.stage_id === effectiveAttStageId && a.student_id === t.student.id)
        );
        const isAlreadySaved = saveableTargets.length > 0 && savedForTarget.length === saveableTargets.length;
        const showList = attEditing;

        const handleSaveAttendanceClick = async () => {
          if (!isReviewDateToday) {
            notify(`Attendance can only be entered on ${formatDate(effectiveAttDate)}.`, 'error');
            return;
          }
          try {
            if (attMode === 'team' && selectedAttTeam) {
              await saveAttendance(session, {
                teamId: selectedAttTeam.team.id,
                stageId: effectiveAttStageId,
                reviewDate: effectiveAttDate,
                records: selectedAttTeam.members.map((m) => ({
                  student_id: m.student.id,
                  status: attDrafts[m.student.id]?.status ?? 'present',
                  remarks: attDrafts[m.student.id]?.remarks ?? '',
                })),
              });
            } else {
              const byTeam = new Map<string, Array<{ student_id: string; status: AttendanceStatus; remarks?: string }>>();
              saveableTargets.forEach((t) => {
                const arr = byTeam.get(t.teamId) ?? [];
                arr.push({
                  student_id: t.student.id,
                  status: attDrafts[t.student.id]?.status ?? 'present',
                  remarks: attDrafts[t.student.id]?.remarks ?? '',
                });
                byTeam.set(t.teamId, arr);
              });
              if (byTeam.size === 0) {
                notify('No students with teams found to save attendance.', 'error');
                return;
              }
              for (const [tId, recs] of byTeam.entries()) {
                await saveAttendance(session, {
                  teamId: tId,
                  stageId: effectiveAttStageId,
                  reviewDate: effectiveAttDate,
                  records: recs,
                });
              }
            }
            setAttEditing(false);
            await refresh();
            notify('Attendance saved successfully!', 'success');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Failed to save attendance.', 'error');
          }
        };

        return (
          <div className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Review-Wise & Team-Wise Attendance"
              title="Mark Student Attendance"
              subtitle="Default view is Review-wise across your assigned students; switch to Team-wise anytime."
              actions={
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="inline-flex items-center p-1 rounded-full bg-surface-canvas border border-outline-subtle">
                    <button
                      type="button"
                      onClick={() => {
                        setAttMode('review');
                        setAttEditing(false);
                      }}
                      className={`px-3 py-1 rounded-full font-label text-[11px] ${attMode === 'review' ? 'bg-primary text-on-primary' : 'text-on-surface-muted'}`}
                    >
                      Review-wise
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttMode('team');
                        setAttEditing(false);
                      }}
                      className={`px-3 py-1 rounded-full font-label text-[11px] ${attMode === 'team' ? 'bg-primary text-on-primary' : 'text-on-surface-muted'}`}
                    >
                      Team-wise
                    </button>
                  </div>
                  {publishedSchedules.length > 0 && attMode === 'team' && (
                    <select
                      value={effectiveAttStageId}
                      onChange={(e) => {
                        const stgId = e.target.value;
                        setAttStageId(stgId);
                        const sch = publishedSchedules.find((s) => s.stage_id === stgId);
                        if (sch) setAttDate(sch.scheduled_date);
                      }}
                      className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
                    >
                      {publishedSchedules.map((sch) => {
                        const stg = stages.find((s) => s.id === sch.stage_id);
                        return (
                          <option key={sch.id} value={sch.stage_id}>
                            {formatDate(sch.scheduled_date)} — {stg?.name ?? 'Review'}
                          </option>
                        );
                      })}
                    </select>
                  )}
                  {attMode === 'team' && showList && (
                    <select value={attTeamId} onChange={(e) => setAttTeamId(e.target.value)} className="w-full sm:w-auto px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm">
                      {assignedTeams.map((t) => (
                        <option key={t.team.id} value={t.team.id}>
                          {t.team.final_team_id ?? t.team.team_code} • {t.team.team_name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              }
            />
            {publishedSchedules.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" />}
                title="No Published Review Dates"
                description="Publish a review schedule first. Attendance can only be entered on a published review date."
                action={
                  <button type="button" onClick={() => setActiveView('schedule')} className={BTN_PRIMARY}>
                    Go to Review Schedule
                  </button>
                }
              />
            ) : !showList && attMode === 'review' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {publishedSchedules.map((sch) => {
                  const stg = stages.find((s) => s.id === sch.stage_id);
                  const teamStudents = assignedStudents.filter((s) => Boolean(s.team?.id));
                  const attRecs = teamStudents
                    .map((s) => db.attendance.find((a) => a.stage_id === sch.stage_id && a.student_id === s.student.id))
                    .filter((a): a is NonNullable<typeof a> => Boolean(a));
                  const savedCount = attRecs.length;
                  const pCnt = attRecs.filter((a) => a.status === 'present').length;
                  const aCnt = attRecs.filter((a) => a.status === 'absent').length;
                  const eCnt = attRecs.filter((a) => a.status === 'excused').length;
                  const isToday = todayIso === sch.scheduled_date;
                  const allMarked = teamStudents.length > 0 && savedCount === teamStudents.length;

                  return (
                    <Card key={sch.id} className="p-5 flex flex-col justify-between gap-3.5">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h2 className="font-headline text-title-md text-on-surface">
                              {stg?.name ?? 'Review'} — {stg?.subtitle ?? ''}
                            </h2>
                            <p className="font-mono text-[12px] text-primary mt-0.5 tabular-nums">
                              {formatDate(sch.scheduled_date)} • {sch.start_time} – {sch.end_time}
                            </p>
                            <p className="font-body text-[12px] text-on-surface-muted">{sch.venue}</p>
                          </div>
                          <Badge tone={allMarked ? 'success' : isToday ? 'primary' : 'warning'}>
                            {allMarked ? 'Attendance Saved' : isToday ? 'Open Today' : 'Scheduled'}
                          </Badge>
                        </div>

                        <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="text-on-surface-muted">
                            Marked: <strong className="text-on-surface">{savedCount} / {teamStudents.length}</strong>
                          </span>
                          <span className="text-on-surface-muted">
                            Present: <strong className="text-success">{pCnt}</strong> • Absent: <strong className="text-error">{aCnt}</strong> • Excused: <strong className="text-on-warning-container">{eCnt}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between gap-2">
                        <span className="font-body text-[11px] text-on-surface-muted">
                          {assignedStudents.length} assigned student(s)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAttStageId(sch.stage_id);
                            setAttDate(sch.scheduled_date);
                            setAttEditing(true);
                          }}
                          className={allMarked ? BTN_OUTLINE : BTN_PRIMARY}
                        >
                          <Pencil className="w-3.5 h-3.5" /> {allMarked ? 'Edit Attendance' : 'Mark Attendance'}
                        </button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : !showList && attMode === 'team' ? (
              assignedTeams.length === 0 ? (
                <EmptyState icon={<Users className="w-5 h-5" />} title="No teams available" description="Teams assigned to you will appear here." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {assignedTeams.map((t) => {
                    const activeStg = stages.find((s) => s.id === effectiveAttStageId);
                    const attRecs = t.members
                      .map((m) => db.attendance.find((a) => a.stage_id === effectiveAttStageId && a.student_id === m.student.id))
                      .filter((a): a is NonNullable<typeof a> => Boolean(a));
                    const savedCount = attRecs.length;
                    const pCnt = attRecs.filter((a) => a.status === 'present').length;
                    const aCnt = attRecs.filter((a) => a.status === 'absent').length;
                    const eCnt = attRecs.filter((a) => a.status === 'excused').length;
                    const allMarked = t.members.length > 0 && savedCount === t.members.length;

                    return (
                      <Card key={t.team.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone="primary" mono>{t.team.final_team_id ?? t.team.team_code}</Badge>
                            <Badge tone={allMarked ? 'success' : isReviewDateToday ? 'primary' : 'warning'}>
                              {allMarked ? 'Saved' : isReviewDateToday ? 'Open Today' : 'Scheduled'}
                            </Badge>
                          </div>
                          <div>
                            <h2 className="font-headline text-title-md text-on-surface truncate">{t.team.team_name}</h2>
                            <p className="font-body text-[12px] text-on-surface-muted truncate">
                              {t.project?.title ?? 'Project Not Created'}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle text-[12px] flex flex-col gap-1">
                            <div className="flex items-center justify-between">
                              <span className="font-label text-primary font-bold">{activeStg?.name ?? 'Review'}</span>
                              <span className="font-mono text-[11px] text-on-surface-muted">{formatDate(effectiveAttDate)}</span>
                            </div>
                            <p className="text-on-surface-muted">
                              Present: <strong className="text-success">{pCnt}</strong> • Absent: <strong className="text-error">{aCnt}</strong> • Excused: <strong className="text-on-warning-container">{eCnt}</strong>
                            </p>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between gap-2">
                          <span className="font-body text-[11px] text-on-surface-muted">{t.members.length} member(s)</span>
                          <button
                            type="button"
                            onClick={() => {
                              setAttTeamId(t.team.id);
                              setAttEditing(true);
                            }}
                            className={allMarked ? BTN_OUTLINE : BTN_PRIMARY}
                          >
                            <Pencil className="w-3.5 h-3.5" /> {allMarked ? 'Edit Attendance' : 'Mark Attendance'}
                          </button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )
            ) : targetStudents.length === 0 ? (
              <EmptyState icon={<UserCheck className="w-5 h-5" />} title="No students available" description="Students assigned to you will appear here for attendance." />
            ) : (
              <Card className="p-4 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className={`w-full sm:flex-1 min-w-0 p-3 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isReviewDateToday
                      ? 'bg-success-container/60 border-success/25 text-on-success-container'
                      : 'bg-warning-container/60 border-warning/30 text-on-warning-container'
                  }`}>
                    <div className="flex items-start sm:items-center gap-2 text-body-sm min-w-0">
                      <Calendar className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
                      <span className="min-w-0">
                        {stages.find((s) => s.id === effectiveAttStageId)?.name ?? 'Review'} •{' '}
                        <strong>{formatDate(effectiveAttDate)}</strong>
                        {!isReviewDateToday && ' — Attendance can only be marked on the scheduled review date.'}
                      </span>
                    </div>
                    <Badge tone={isReviewDateToday ? 'success' : 'warning'} className="self-start sm:self-center">
                      {isReviewDateToday ? 'Open Today' : 'Locked Until Review Date'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setAttEditing(false)} className={BTN_OUTLINE}>
                      Back to Cards
                    </button>
                    <button
                      type="button"
                      disabled={!isReviewDateToday || saveableTargets.length === 0}
                      onClick={() => void handleSaveAttendanceClick()}
                      className={BTN_PRIMARY}
                    >
                      Save Attendance
                    </button>
                  </div>
                </div>

                {(() => {
                  const renderAttRow = ({ student, teamId, teamLabel }: (typeof targetStudents)[number]) => {
                    const cur = attDrafts[student.id] ?? { status: 'present' as AttendanceStatus, remarks: '' };
                    const canMark = isReviewDateToday && Boolean(teamId);
                    return (
                      <div key={student.id} className="p-3.5 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-label text-body-md font-bold text-on-surface truncate">{student.student_name}</p>
                            {student.is_external_dept && <Badge tone="warning">{student.department}</Badge>}
                          </div>
                          <p className="font-mono text-[11px] text-primary">
                            {student.roll_number} {teamLabel ? `• ${teamLabel}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          {!teamId ? (
                            <Badge tone="neutral">No Team Yet</Badge>
                          ) : (
                            (['present', 'absent', 'excused'] as AttendanceStatus[]).map((st) => {
                              const active = cur.status === st;
                              const cls =
                                st === 'present' ? 'bg-success text-on-success' : st === 'absent' ? 'bg-error text-on-error' : 'bg-warning text-on-warning';
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={!canMark}
                                  onClick={() => setAttDrafts((prev) => ({ ...prev, [student.id]: { ...cur, status: st } }))}
                                  className={`px-3 py-1 rounded-full font-label text-[11px] capitalize disabled:opacity-60 ${active ? cls : 'bg-surface border border-outline text-on-surface hover:bg-primary-container'}`}
                                >
                                  {st}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  };

                  if (attMode === 'review') {
                    const itStudents = targetStudents.filter((t) => !t.student.is_external_dept);
                    const otherDeptStudents = targetStudents.filter((t) => t.student.is_external_dept);
                    return (
                      <div className="flex flex-col gap-3">
                        {itStudents.map(renderAttRow)}
                        {otherDeptStudents.length > 0 && (
                          <div className="pt-3 border-t border-outline-subtle flex flex-col gap-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-label text-[11px] uppercase tracking-wider text-primary">
                                Other Department Students ({otherDeptStudents.length})
                              </p>
                              <Badge tone="warning">External Dept</Badge>
                            </div>
                            {otherDeptStudents.map(renderAttRow)}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return <div className="flex flex-col gap-2.5">{targetStudents.map(renderAttRow)}</div>;
                })()}
              </Card>
            )}
          </div>
        );
      })()}

      {/* ==================== INSTRUCTIONS ==================== */}
      {activeView === 'instructions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-4 p-5 flex flex-col gap-3">
            <h1 className="font-headline text-headline-md text-on-surface">Issue Instruction</h1>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await createInstruction(session, {
                    teamId: insTeamId === 'ALL' ? null : insTeamId,
                    title: insTitle,
                    content: insContent,
                    priority: insPriority,
                    dueDate: insDueDate || null,
                  });
                  setInsTitle('');
                  setInsContent('');
                  await refresh();
                  notify('Instruction issued!', 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Failed.', 'error');
                }
              }}
              className="flex flex-col gap-3"
            >
              <select value={insTeamId} onChange={(e) => setInsTeamId(e.target.value)} className={INPUT_CLS}>
                <option value="ALL">All Assigned Teams</option>
                {assignedTeams.map((t) => (
                  <option key={t.team.id} value={t.team.id}>{t.team.final_team_id ?? t.team.team_code} — {t.team.team_name}</option>
                ))}
              </select>
              <input type="text" required value={insTitle} onChange={(e) => setInsTitle(e.target.value)} placeholder="Instruction Title" className={INPUT_CLS} />
              <textarea rows={3} required value={insContent} onChange={(e) => setInsContent(e.target.value)} placeholder="Deliverables and instructions..." className={INPUT_CLS} />
              <div className="grid grid-cols-2 gap-2">
                <select value={insPriority} onChange={(e) => setInsPriority(e.target.value as PriorityLevel)} className={INPUT_CLS}>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
                <input type="date" value={insDueDate} onChange={(e) => setInsDueDate(e.target.value)} className={INPUT_CLS} />
              </div>
              <button type="submit" className={BTN_PRIMARY}>Assign Instruction</button>
            </form>
          </Card>

          <div className="lg:col-span-8 flex flex-col gap-3">
            <SectionHeader title="Issued Instructions" actions={<ViewToggle mode={instructionsViewMode} onChange={setInstructionsViewMode} />} />
            {myInstructions.length === 0 ? (
              <EmptyState icon={<Megaphone className="w-5 h-5" />} title="No instructions issued" description="Directives assigned to teams will appear here." />
            ) : instructionsViewMode === 'card' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {myInstructions.map((i) => {
                  const tm = db.teams.find((t) => t.id === i.team_id);
                  const proj = db.projects.find((p) => p.team_id === i.team_id);
                  return (
                    <Card key={i.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code ?? 'ALL'}</Badge>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={i.priority === 'urgent' ? 'error' : i.priority === 'high' ? 'warning' : 'neutral'}>{i.priority}</Badge>
                            <Badge tone={i.is_acknowledged ? 'success' : 'warning'}>{i.is_acknowledged ? 'Acknowledged' : 'Pending'}</Badge>
                          </div>
                        </div>
                        <p className="font-headline text-title-md text-on-surface">{i.title}</p>
                        <p className="font-body text-body-sm text-on-surface-muted leading-relaxed">{i.content}</p>
                      </div>
                      <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between text-[11px] text-on-surface-muted">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5" /> Due: {formatDate(i.due_date)}
                        </span>
                        <span className="truncate">{tm?.team_name ?? 'All Teams'}</span>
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
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Project / Team</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Title</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Due</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {myInstructions.map((i) => {
                      const tm = db.teams.find((t) => t.id === i.team_id);
                      const proj = db.projects.find((p) => p.team_id === i.team_id);
                      return (
                        <tr key={i.id}>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{tm?.final_team_id ?? tm?.team_code ?? 'ALL'}</td>
                          <td className="px-4 py-2.5 font-label text-body-sm text-on-surface">{i.title}</td>
                          <td className="px-4 py-2.5 font-body text-[12px] tabular-nums">{formatDate(i.due_date)}</td>
                          <td className="px-4 py-2.5"><Badge tone={i.is_acknowledged ? 'success' : 'warning'}>{i.is_acknowledged ? 'Acknowledged' : 'Pending'}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ==================== TASKS ==================== */}
      {activeView === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-4 p-5 flex flex-col gap-3">
            <h1 className="font-headline text-headline-md text-on-surface">Assign Task</h1>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!tskTeamId) {
                  notify('Select a team first.', 'error');
                  return;
                }
                try {
                  await createTask(session, {
                    teamId: tskTeamId,
                    title: tskTitle,
                    description: tskDesc,
                    dueDate: tskDueDate || null,
                    priority: tskPriority,
                  });
                  setTskTitle('');
                  setTskDesc('');
                  await refresh();
                  notify('Task assigned!', 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Failed.', 'error');
                }
              }}
              className="flex flex-col gap-3"
            >
              <select value={tskTeamId} onChange={(e) => setTskTeamId(e.target.value)} className={INPUT_CLS}>
                <option value="">Select Team</option>
                {assignedTeams.map((t) => (
                  <option key={t.team.id} value={t.team.id}>{t.team.final_team_id ?? t.team.team_code} — {t.team.team_name}</option>
                ))}
              </select>
              <input type="text" required value={tskTitle} onChange={(e) => setTskTitle(e.target.value)} placeholder="Task Title" className={INPUT_CLS} />
              <textarea rows={3} value={tskDesc} onChange={(e) => setTskDesc(e.target.value)} placeholder="Task details..." className={INPUT_CLS} />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={tskDueDate} onChange={(e) => setTskDueDate(e.target.value)} className={INPUT_CLS} />
                <select value={tskPriority} onChange={(e) => setTskPriority(e.target.value as PriorityLevel)} className={INPUT_CLS}>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <button type="submit" className={BTN_PRIMARY}>Assign Task</button>
            </form>
          </Card>

          <div className="lg:col-span-8 flex flex-col gap-3">
            <SectionHeader title="Assigned Tasks" actions={<ViewToggle mode={tasksViewMode} onChange={setTasksViewMode} />} />
            {myTasks.length === 0 ? (
              <EmptyState icon={<CheckCircle2 className="w-5 h-5" />} title="No tasks assigned" description="Create a task for one of your assigned teams." />
            ) : tasksViewMode === 'card' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {myTasks.map((t) => {
                  const tm = db.teams.find((x) => x.id === t.team_id);
                  const proj = db.projects.find((p) => p.team_id === t.team_id);
                  return (
                    <Card key={t.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code ?? 'No Team'}</Badge>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={t.priority === 'urgent' ? 'error' : t.priority === 'high' ? 'warning' : 'neutral'}>{t.priority}</Badge>
                            <Badge tone={t.status === 'completed' ? 'success' : t.status === 'in_progress' ? 'warning' : 'neutral'}>
                              {t.status.replace('_', ' ')}
                            </Badge>
                          </div>
                        </div>
                        <p className="font-headline text-title-md text-on-surface">{t.title}</p>
                        <p className="font-body text-body-sm text-on-surface-muted leading-relaxed">{t.description}</p>
                      </div>
                      <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between text-[11px] text-on-surface-muted">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5" /> Due: {formatDate(t.due_date)}
                        </span>
                        <span className="truncate">{tm?.team_name}</span>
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
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Project / Team</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Task</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Due</th>
                      <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-subtle">
                    {myTasks.map((t) => {
                      const tm = db.teams.find((x) => x.id === t.team_id);
                      const proj = db.projects.find((p) => p.team_id === t.team_id);
                      return (
                        <tr key={t.id}>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-primary">{tm?.final_team_id ?? tm?.team_code ?? 'No Team'}</td>
                          <td className="px-4 py-2.5 font-label text-body-sm text-on-surface">{t.title}</td>
                          <td className="px-4 py-2.5 font-body text-[12px] tabular-nums">{formatDate(t.due_date)}</td>
                          <td className="px-4 py-2.5"><Badge tone={t.status === 'completed' ? 'success' : t.status === 'in_progress' ? 'warning' : 'neutral'}>{t.status.replace('_', ' ')}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ==================== UPLOADED FILES (Image 5 UI/UX) ==================== */}
      {activeView === 'submissions' && (() => {
        const activeSubStage = stages.find((s) => s.id === subStageId) ?? stages[0];
        const stageSchedule = myCommonSchedules.find((s) => s.stage_id === activeSubStage?.id);
        const docColumns = (activeSubStage?.required_files && activeSubStage.required_files.length > 0)
          ? activeSubStage.required_files
          : ['Review PDF'];

        const stageSubs = mySubmissions.filter((s) => s.stage_id === activeSubStage?.id);

        const teamRows = assignedTeams
          .map((t) => {
            const teamSubs = stageSubs.filter((s) => s.team_id === t.team.id);
            const docMap: Record<string, typeof teamSubs[0] | undefined> = {};
            docColumns.forEach((docLabel) => {
              docMap[docLabel] =
                teamSubs.find((s) => s.document_label === docLabel) ??
                (docLabel === 'Review PDF' ? teamSubs[0] : undefined);
            });
            const sec = t.members[0]?.student.section
              ? `IT ${t.members[0].student.section}`
              : t.members[0]?.student.bucket || 'IT';
            return {
              teamData: t,
              teamDisplay: t.team.final_team_id ?? t.team.team_code,
              reviewerName: t.reviewer?.faculty_name ?? myReviewer?.faculty_name ?? '—',
              sectionLabel: sec,
              docMap,
              teamSubs,
            };
          })
          .filter((row) => {
            const q = subSearch.trim().toLowerCase();
            const matchesQ =
              !q ||
              row.teamDisplay.toLowerCase().includes(q) ||
              row.teamData.team.team_name.toLowerCase().includes(q) ||
              row.reviewerName.toLowerCase().includes(q) ||
              row.teamData.members.some(
                (m) => m.student.student_name.toLowerCase().includes(q) || m.student.roll_number.toLowerCase().includes(q)
              );
            if (!matchesQ) return false;
            if (subStatusFilter === 'ALL') return true;
            const docs = docColumns.map((d) => row.docMap[d]);
            if (subStatusFilter === 'missing') return docs.some((d) => !d);
            return docs.some((d) => d?.status === subStatusFilter);
          });

        const totalVerified = stageSubs.filter((s) => s.status === 'verified').length;
        const missingOrAwaiting = assignedTeams.reduce((acc, t) => {
          const teamSubs = stageSubs.filter((s) => s.team_id === t.team.id);
          const unverifiedSlots = docColumns.filter((docLabel) => {
            const found =
              teamSubs.find((s) => s.document_label === docLabel) ??
              (docLabel === 'Review PDF' ? teamSubs[0] : undefined);
            return !found || found.status !== 'verified';
          }).length;
          return acc + unverifiedSlots;
        }, 0);

        const groupedBySection = teamRows.reduce<Record<string, typeof teamRows>>((acc, row) => {
          if (!acc[row.sectionLabel]) acc[row.sectionLabel] = [];
          acc[row.sectionLabel].push(row);
          return acc;
        }, {});

        const cleanSegment = (s: string) => s.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Unknown';
        const filteredStageSubs = stageSubs.filter((sub) => subStatusFilter === 'ALL' || sub.status === subStatusFilter);

        const handleDownloadZip = async () => {
          if (filteredStageSubs.length === 0) {
            notify('No uploaded files to zip for this stage.', 'info');
            return;
          }
          setExportingDocs('zip');
          try {
            const entries: Array<{ path: string; data: Uint8Array }> = [];
            const missingReport: string[] = [];
            const encoder = new TextEncoder();
            let downloadedCount = 0;
            const revFolder = cleanSegment(myReviewer ? `${myReviewer.faculty_name} (${myReviewer.faculty_id})` : 'Reviewer');
            for (const sub of filteredStageSubs) {
              const tm = assignedTeams.find((t) => t.team.id === sub.team_id);
              const teamFolder = cleanSegment(tm?.team.final_team_id ?? tm?.team.team_code ?? sub.team_id);
              const reviewFolder = cleanSegment(activeSubStage?.name ?? 'Review');
              const fileName = cleanSegment(sub.file_name);
              const resolved = await resolveSubmissionForExport(sub.file_path, getSubmissionExportUrl, true);
              if (resolved.available && resolved.bytes) {
                entries.push({ path: `${revFolder}/${teamFolder}/${reviewFolder}/${fileName}`, data: resolved.bytes });
                downloadedCount++;
              } else {
                const msg = `MISSING FILE: ${sub.file_name}\nTeam: ${teamFolder}\nReview: ${reviewFolder}\nReason: ${resolved.reason ?? 'Not found in storage'}\n`;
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
            a.download = `${cleanSegment(myReviewer?.faculty_id ?? 'Reviewer')}_${cleanSegment(activeSubStage?.name ?? 'Files')}.zip`;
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
          if (!activeSubStage || filteredStageSubs.length === 0) {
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
            for (const sub of filteredStageSubs) {
              const tm = assignedTeams.find((t) => t.team.id === sub.team_id);
              const resolved = await resolveSubmissionForExport(sub.file_path, getSubmissionExportUrl, false);
              if (!resolved.available) missingCount++;
              exportRows.push({
                reviewer: myReviewer ? `${myReviewer.faculty_name} (${myReviewer.faculty_id})` : 'Reviewer',
                team_id: tm?.team.final_team_id ?? tm?.team.team_code ?? '—',
                team_name: tm?.team.team_name ?? '—',
                stage: activeSubStage.name,
                doc_type: sub.document_label,
                file_name: resolved.available ? sub.file_name : `[MISSING] ${sub.file_name}`,
                status: resolved.available ? sub.status.replace(/_/g, ' ') : 'MISSING',
                uploaded_at: formatDateTime(sub.uploaded_at),
                _links: resolved.available && resolved.signedUrl ? { file_name: resolved.signedUrl } : undefined,
              });
            }
            if (format === 'excel') {
              exportToExcelWithLinks(`Uploaded_Files_${activeSubStage.name.replace(/\s+/g, '_')}`, activeSubStage.name, cols, exportRows);
            } else {
              exportToPDFWithLinks(
                `Uploaded_Files_${activeSubStage.name.replace(/\s+/g, '_')}`,
                `Uploaded Files — ${activeSubStage.name}`,
                `Reviewer: ${myReviewer?.faculty_name ?? session.user.full_name}${missingCount > 0 ? ` • ${missingCount} Missing` : ''}`,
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-headline text-headline-lg text-on-surface">Uploaded Files</h1>
                <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                  Review PDFs grouped by section for verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
              </div>
            </div>

            {/* Stage pills + Scheduled pill */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {stages.map((s) => {
                  const active = s.id === activeSubStage?.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSubStageId(s.id)}
                      className={`px-4 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                        active
                          ? 'bg-primary text-on-primary shadow-sm'
                          : 'bg-surface border border-outline-subtle text-on-surface hover:border-primary/50 hover:text-primary'
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
              <span className="px-3.5 py-1 rounded-full bg-primary-container/60 text-primary font-label text-[12px]">
                {stageSchedule
                  ? `Scheduled: ${formatDate(stageSchedule.scheduled_date)}`
                  : 'Not Scheduled Yet'}
              </span>
            </div>

            {/* 3 Summary Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Card className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-body text-body-sm text-on-surface-muted">Assigned Teams</p>
                  <p className="font-headline text-headline-md text-on-surface mt-1 tabular-nums">{assignedTeams.length}</p>
                </div>
                <span className="w-10 h-10 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </span>
              </Card>
              <Card className="p-4 flex items-center justify-between gap-3 border-success/30">
                <div>
                  <p className="font-body text-body-sm text-success">Reviewer Verified</p>
                  <p className="font-headline text-headline-md text-success mt-1 tabular-nums">{totalVerified}</p>
                </div>
                <span className="w-10 h-10 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </span>
              </Card>
              <Card className="p-4 flex items-center justify-between gap-3 border-warning/40">
                <div>
                  <p className="font-body text-body-sm text-on-warning-container">Missing / Awaiting Verify</p>
                  <p className="font-headline text-headline-md text-on-warning-container mt-1 tabular-nums">{missingOrAwaiting}</p>
                </div>
                <span className="w-10 h-10 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </span>
              </Card>
            </div>

            {/* Search & Status Filter & View Toggle */}
            <Card className="p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="Search team code, name, or reviewer..."
                  className={`${INPUT_CLS} pl-9 rounded-full`}
                />
              </div>
              <select
                value={subStatusFilter}
                onChange={(e) => setSubStatusFilter(e.target.value)}
                className="px-4 py-2 border border-outline rounded-full bg-surface font-body text-body-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="verified">Verified</option>
                <option value="pending_verification">Pending Verification</option>
                <option value="resubmission_requested">Resubmission Requested</option>
                <option value="missing">Missing</option>
              </select>
              <ViewToggle mode={submissionsViewMode} onChange={setSubmissionsViewMode} />
            </Card>

            {teamRows.length === 0 ? (
              <EmptyState icon={<FileText className="w-5 h-5" />} title="No matching teams" description="Adjust your search or status filter to view team uploads." />
            ) : (
              Object.entries(groupedBySection).map(([sectionName, secRows]) => (
                <div key={sectionName} className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="font-headline text-title-md text-primary">{sectionName}</h2>
                    <span className="font-body text-[12px] text-on-surface-muted">{secRows.length} team(s)</span>
                  </div>

                  {submissionsViewMode === 'table' ? (
                    <Card className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-surface-canvas border-b border-outline-subtle">
                          <tr>
                            <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Team</th>
                            <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reviewer</th>
                            {docColumns.map((docLabel) => (
                              <th key={docLabel} className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">
                                {docLabel}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-subtle">
                          {secRows.map((row) => (
                            <tr key={row.teamData.team.id} className="hover:bg-surface-canvas/50">
                              <td className="px-4 py-3 whitespace-nowrap">
                                <p className="font-mono text-[13px] font-bold text-primary">{row.teamDisplay}</p>
                                <p className="font-body text-[11px] text-on-surface-muted">{row.teamData.team.team_name}</p>
                              </td>
                              <td className="px-4 py-3 font-body text-body-sm text-primary whitespace-nowrap">
                                {row.reviewerName}
                              </td>
                              {docColumns.map((docLabel) => {
                                const sub = row.docMap[docLabel];
                                const isFocused = sub && focusedSubmissionId === sub.id;
                                return (
                                  <td key={docLabel} className={`px-4 py-3 ${isFocused ? 'bg-primary-container/30' : ''}`}>
                                    {!sub ? (
                                      <Badge tone="warning">Missing</Badge>
                                    ) : (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                          {sub.status === 'pending_verification' ? 'Pending' : sub.status.replace(/_/g, ' ')}
                                        </Badge>
                                        {sub.status !== 'verified' && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'verified' }); setSubComment('Verified.'); }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-success font-label text-[11px] hover:bg-success hover:text-on-success transition-colors"
                                            >
                                              <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'resubmission_requested' }); setSubComment(''); }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container text-error font-label text-[11px] hover:bg-error hover:text-on-error transition-colors"
                                            >
                                              <XCircle className="w-3.5 h-3.5" /> Reject
                                            </button>
                                          </>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => void openPdfPreview(sub.file_path, sub.file_name)}
                                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface border border-outline text-primary font-label text-[11px] hover:bg-primary-container transition-colors"
                                        >
                                          <Eye className="w-3.5 h-3.5" /> Preview
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {secRows.map((row) => (
                        <Card key={row.teamData.team.id} className="p-4 flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-mono text-[12px] font-bold text-primary">{row.teamDisplay}</p>
                              <p className="font-headline text-title-md text-on-surface">{row.teamData.team.team_name}</p>
                            </div>
                            <span className="font-body text-[12px] text-primary">{row.reviewerName}</span>
                          </div>
                          <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                            {docColumns.map((docLabel) => {
                              const sub = row.docMap[docLabel];
                              return (
                                <div key={docLabel} className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-label text-[11px] uppercase text-on-surface-muted">{docLabel}</span>
                                  {!sub ? (
                                    <Badge tone="warning">Missing</Badge>
                                  ) : (
                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                      <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                        {sub.status === 'pending_verification' ? 'Pending' : sub.status.replace(/_/g, ' ')}
                                      </Badge>
                                      {sub.status !== 'verified' && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'verified' }); setSubComment('Verified.'); }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-success font-label text-[11px] hover:bg-success hover:text-on-success transition-colors"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => { setReviewingSub({ id: sub.id, fileName: sub.file_name, action: 'resubmission_requested' }); setSubComment(''); }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container text-error font-label text-[11px] hover:bg-error hover:text-on-error transition-colors"
                                          >
                                            <XCircle className="w-3.5 h-3.5" /> Reject
                                          </button>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => void openPdfPreview(sub.file_path, sub.file_name)}
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface border border-outline text-primary font-label text-[11px] hover:bg-primary-container transition-colors"
                                      >
                                        <Eye className="w-3.5 h-3.5" /> Preview
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </Card>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        );
      })()}

      {/* ==================== HISTORY & REPORTS ==================== */}
      {activeView === 'history' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Audit Trail & Analytics"
            title="History & Reports"
            actions={
              <>
                <button type="button" onClick={() => exportReviewerMarks('excel')} className={BTN_SECONDARY}>
                  <FileSpreadsheet className="w-4 h-4" /> Excel
                </button>
                <button type="button" onClick={() => exportReviewerMarks('pdf')} className={BTN_PRIMARY}>
                  <Download className="w-4 h-4" /> PDF
                </button>
                <ViewToggle mode={historyViewMode} onChange={setHistoryViewMode} />
              </>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4">
              <p className="font-body text-body-sm text-on-surface-muted">Review Completion</p>
              <p className="font-headline text-display-md text-primary tabular-nums mt-1">
                {totalExpectedEvals > 0 ? Math.round((publishedEvals / totalExpectedEvals) * 100) : 0}%
              </p>
            </Card>
            <Card className="p-4">
              <p className="font-body text-body-sm text-on-surface-muted">Average Student Score</p>
              <p className="font-headline text-display-md text-on-surface tabular-nums mt-1">
                {avgScorePct === '—' ? '—' : `${avgScorePct}%`}
              </p>
            </Card>
            <Card className="p-4">
              <p className="font-body text-body-sm text-on-surface-muted">Average Attendance</p>
              <p className="font-headline text-display-md text-success tabular-nums mt-1">
                {attRate === '—' ? '—' : `${attRate}%`}
              </p>
            </Card>
          </div>
          {myHistory.length === 0 ? (
            <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No evaluation history yet" description="Audit trail records appear here once marks are saved or published." />
          ) : historyViewMode === 'table' ? (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Project / Stage</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Student</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Marks</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {myHistory.map((h) => {
                    const ev = db.evaluations.find((e) => e.id === h.evaluation_id);
                    const tm = db.teams.find((t) => t.id === ev?.team_id);
                    const proj = db.projects.find((p) => p.team_id === ev?.team_id);
                    const stg = stages.find((s) => s.id === ev?.stage_id);
                    const stu = db.students.find((s) => s.id === h.student_id);
                    return (
                      <tr key={h.id}>
                        <td className="px-4 py-2.5 font-body text-[12px] tabular-nums text-on-surface-muted whitespace-nowrap">{formatDateTime(h.changed_at)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-primary whitespace-nowrap">{tm?.final_team_id ?? tm?.team_code ?? 'No Team'} • {stg?.name}</td>
                        <td className="px-4 py-2.5 font-body text-[12px]">{stu?.student_name} ({stu?.roll_number})</td>
                        <td className="px-4 py-2.5 font-mono text-mono-sm">{h.previous_marks ?? '—'} → <strong>{h.new_marks}</strong></td>
                        <td className="px-4 py-2.5 font-body text-[12px] text-on-surface-muted">{h.change_reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {myHistory.map((h) => {
                const ev = db.evaluations.find((e) => e.id === h.evaluation_id);
                const tm = db.teams.find((t) => t.id === ev?.team_id);
                const proj = db.projects.find((p) => p.team_id === ev?.team_id);
                const stg = stages.find((s) => s.id === ev?.stage_id);
                const stu = db.students.find((s) => s.id === h.student_id);
                return (
                  <Card key={h.id} className="p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" mono>{tm?.final_team_id ?? tm?.team_code ?? 'No Team'} • {stg?.name}</Badge>
                      <span className="font-mono text-mono-sm">{h.previous_marks ?? '—'} → <strong>{h.new_marks}</strong></span>
                    </div>
                    <p className="font-label text-body-sm text-on-surface">{stu?.student_name} ({stu?.roll_number})</p>
                    <p className="font-body text-[12px] text-on-surface-muted">{h.change_reason}</p>
                    <p className="font-body text-[11px] text-on-surface-muted tabular-nums">{formatDateTime(h.changed_at)}</p>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeView === 'templates' && <TemplatesPage canManage />}
      {activeView === 'papers' && <PaperPublicationsPage role="reviewer" />}
      {activeView === 'notifications' && (
        <NotificationsPage heading="Reviewer Notifications" onNavigateNotification={handleNotificationNavigate} />
      )}
      {activeView === 'profile' && <ProfilePage />}
      {activeView === 'support' && <SupportTicketsPage initialTicketId={focusedTicketId} />}

      {/* Read-only Evaluation Breakdown Modal (from "View" button in Marks Entry banner) */}
      <Modal
        open={viewingEvalModal && Boolean(selectedEvalTeam) && Boolean(selectedEvalStage)}
        onClose={() => setViewingEvalModal(false)}
        title={`${selectedEvalStage?.name ?? ''} Breakdown — ${selectedEvalTeam?.team.team_name ?? ''}`}
        subtitle={`Team ID: ${selectedEvalTeam?.team.final_team_id ?? selectedEvalTeam?.team.team_code ?? ""}`}
        maxWidth="max-w-2xl"
      >
        {selectedEvalTeam && selectedEvalStage && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {selectedEvalTeam.members.map((m) => {
              const mk = selectedEvalMarks.find((em) => em.student_id === m.student.id);
              return (
                <div key={m.student.id} className="flex flex-col gap-2">
                  <div>
                    <p className="font-headline text-title-md text-on-surface">{m.student.student_name}</p>
                    <p className="font-mono text-[11px] text-primary">{m.student.roll_number}</p>
                  </div>
                  <CriteriaScoreBreakdown
                    stage={selectedEvalStage}
                    criteriaScores={mk?.criteria_scores}
                    total={mk?.marks_obtained ?? 0}
                    maxMarks={selectedEvalStage.max_marks}
                  />
                  {mk?.feedback && (
                    <p className="font-body text-[12px] text-on-surface-muted bg-surface-canvas px-3 py-2 rounded-md border border-outline-subtle">
                      <strong>Feedback:</strong> {mk.feedback}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Team & Project Details Modal */}
      <Modal
        open={Boolean(viewingTeam)}
        onClose={() => setViewingTeam(null)}
        title={viewingTeam?.project?.title ?? viewingTeam?.team.team_name ?? 'Team Details'}
        subtitle={viewingTeam ? `Team: ${viewingTeam.team.team_name} • Team ID: ${viewingTeam.team.final_team_id ?? viewingTeam.team.team_code}` : ''}
        maxWidth="max-w-2xl"
      >
        {viewingTeam && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {viewingTeam.team.final_team_id && (
                <Badge tone="primary" mono>Original Team ID: {viewingTeam.team.final_team_id}</Badge>
              )}
              {viewingTeam.project ? (
                <Badge tone="primary" mono>Team ID: {viewingTeam.team.final_team_id ?? viewingTeam.team.team_code}</Badge>
              ) : (
                <Badge tone="warning">Project Not Created</Badge>
              )}
              <Badge tone={viewingTeam.teamStatus === 'Finalized' ? 'success' : viewingTeam.teamStatus === 'Ready to Finalize' ? 'primary' : 'warning'}>
                {viewingTeam.teamStatus} ({viewingTeam.members.length}/{viewingTeam.team.max_capacity})
              </Badge>
            </div>
            <TeamProjectTimeline team={viewingTeam.team} project={viewingTeam.project} />
            {viewingTeam.project && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{viewingTeam.project.project_type || 'Software'}</Badge>
                  {viewingTeam.project.theme && <Badge tone="primary">{viewingTeam.project.theme}</Badge>}
                  {viewingTeam.project.domain && <Badge tone="neutral">{viewingTeam.project.domain}</Badge>}
                </div>
                <div>
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Description</p>
                  <p className="font-body text-body-sm text-on-surface mt-0.5">{viewingTeam.project.description}</p>
                </div>
                <div className="p-3.5 rounded-md bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-primary">Abstract</p>
                  <p className="font-body text-body-sm text-on-surface mt-1 whitespace-pre-wrap">{viewingTeam.project.abstract}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2.5">
                  {verifyingProjectId === viewingTeam.project.id && <AppBrandLoader variant="verify" overlay />}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-[11px] uppercase text-primary">Project Verification</span>
                    <Badge
                      tone={
                        viewingTeam.project.verification_status === 'verified'
                          ? 'success'
                          : viewingTeam.project.verification_status === 'rejected'
                          ? 'error'
                          : 'warning'
                      }
                    >
                      {viewingTeam.project.verification_status === 'verified'
                        ? 'Confirmed'
                        : viewingTeam.project.verification_status === 'rejected'
                        ? 'Revision Requested'
                        : 'Pending Verification'}
                    </Badge>
                  </div>
                  {viewingTeam.project.verification_status !== 'verified' && (
                    <>
                      <input
                        type="text"
                        value={projectRemarks}
                        onChange={(e) => setProjectRemarks(e.target.value)}
                        placeholder="Verification remarks (required if rejecting)..."
                        className={INPUT_CLS}
                      />
                      <div className="flex flex-wrap gap-2 justify-end">
                        <button
                          type="button"
                          disabled={verifyingProjectId === viewingTeam.project.id}
                          onClick={async () => {
                            if (!projectRemarks.trim()) {
                              notify('Please enter rejection comments/remarks before rejecting.', 'error');
                              return;
                            }
                            setVerifyingProjectId(viewingTeam.project!.id);
                            try {
                              await reviewProjectRequest(viewingTeam.project!.id, 'rejected', projectRemarks);
                              setProjectRemarks('');
                              setViewingTeam(null);
                              await refresh();
                              notify('Revision requested for project with your remarks.', 'info');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Action failed.', 'error');
                            } finally {
                              setVerifyingProjectId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-error-container text-error font-label text-[11px]"
                        >
                          Reject &amp; Request Revision
                        </button>
                        <button
                          type="button"
                          disabled={verifyingProjectId === viewingTeam.project.id}
                          onClick={async () => {
                            setVerifyingProjectId(viewingTeam.project!.id);
                            try {
                              await reviewProjectRequest(viewingTeam.project!.id, 'verified', projectRemarks);
                              setProjectRemarks('');
                              setViewingTeam(null);
                              await refresh();
                              notify(`Confirmed project for ${viewingTeam.team.team_name}!`, 'success');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Verification failed.', 'error');
                            } finally {
                              setVerifyingProjectId(null);
                            }
                          }}
                          className={BTN_PRIMARY}
                        >
                          Verify &amp; Confirm Project
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {(() => {
                  const verHistory = (db.project_verification_history ?? [])
                    .filter((h) => h.project_id === viewingTeam.project!.id)
                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
                  if (verHistory.length === 0) return null;
                  return (
                    <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                      <p className="font-label text-[11px] uppercase text-primary">Accept &amp; Rejection History ({verHistory.length})</p>
                      <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
                        {verHistory.map((h) => (
                          <div key={h.id} className="p-2.5 rounded-lg bg-surface border border-outline-subtle flex flex-col gap-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <Badge tone={h.event_type === 'verified' ? 'success' : h.event_type === 'rejected' ? 'error' : 'primary'}>
                                {h.event_type === 'verified' ? 'Accepted' : h.event_type === 'rejected' ? 'Rejected' : h.event_type === 'resubmitted' ? 'Resubmitted' : 'Submitted'}
                              </Badge>
                              <span className="font-mono text-[10px] text-on-surface-muted">{formatDateTime(h.created_at)}</span>
                            </div>
                            <p className="font-body text-[11px] text-on-surface">
                              <strong>{h.actor_name}:</strong> {h.project_title}
                            </p>
                            {h.remarks && <p className="font-body text-[11px] text-on-surface-muted">{h.remarks}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
            <div className="flex flex-col gap-2">
              <p className="font-label text-[11px] uppercase text-on-surface-muted">Members</p>
              {viewingTeam.members.map((m) => (
                <div key={m.student.id} className="p-3 rounded-md bg-surface-canvas border border-outline-subtle flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-label text-body-sm font-bold text-on-surface">{m.student.student_name}</p>
                      <DeptBadge dept={m.student.department} />
                    </div>
                    <p className="font-mono text-[11px] text-primary break-all mt-0.5">{m.student.roll_number} • {m.student.email}</p>
                  </div>
                  <Badge tone={m.membership.is_leader ? 'primary' : 'neutral'} className="shrink-0">
                    {m.membership.is_leader ? 'Leader' : 'Member'}
                  </Badge>
                </div>
              ))}
            </div>

            {(() => {
              const extReqs = (db.other_dept_member_requests ?? []).filter((r) => r.team_id === viewingTeam.team.id);
              const teamPapers = (db.paper_publications ?? []).filter((p) => p.team_id === viewingTeam.team.id);
              const teamSdgs = (db.sdg_submissions ?? []).filter((s) => s.team_id === viewingTeam.team.id);
              return (
                <>
                  {teamSdgs.length > 0 && (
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
                  )}
                  {extReqs.length > 0 && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                      <p className="font-label text-[11px] uppercase text-primary">Other-Department Member Requests ({extReqs.length})</p>
                      {extReqs.map((req) => (
                        <div key={req.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-label text-body-sm font-bold text-on-surface">{req.student_name} ({req.roll_number})</span>
                            <Badge tone={req.status === 'approved' ? 'success' : req.status === 'rejected' ? 'error' : 'warning'}>{req.status}</Badge>
                          </div>
                          <p className="font-body text-[12px] text-on-surface-muted">
                            Dept: <strong>{req.department}</strong> • Sem {req.semester}{req.section ? ` • Sec ${req.section}` : ''}
                          </p>
                          {req.email && (
                            <p className="font-mono text-[11px] text-primary break-all">{req.email}</p>
                          )}
                          {req.status === 'pending' && (
                            <div className="flex flex-col gap-2 pt-1">
                              <input
                                type="text"
                                value={projectRemarks}
                                onChange={(e) => setProjectRemarks(e.target.value)}
                                placeholder="Remarks (required if rejecting)..."
                                className={`${INPUT_CLS} py-1.5 text-[12px]`}
                              />
                              <div className="flex flex-wrap gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!projectRemarks.trim()) {
                                      setProjectRemarks('Please review and resubmit with valid details.');
                                      return;
                                    }
                                    try {
                                      await reviewOtherDeptMemberRequest(req.id, 'rejected', projectRemarks);
                                      setProjectRemarks('');
                                      setViewingTeam(null);
                                      await refresh();
                                    } catch (err) {
                                      notify(err instanceof Error ? err.message : 'Failed.', 'error');
                                    }
                                  }}
                                  className="px-3.5 py-1.5 rounded-full bg-error-container text-error font-label text-[11px]"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await reviewOtherDeptMemberRequest(req.id, 'approved', projectRemarks);
                                      setProjectRemarks('');
                                      setViewingTeam(null);
                                      await refresh();
                                    } catch (err) {
                                      notify(err instanceof Error ? err.message : 'Failed.', 'error');
                                    }
                                  }}
                                  className="px-3.5 py-1.5 rounded-full bg-success text-on-success font-label text-[11px]"
                                >
                                  Approve Member
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {teamPapers.length > 0 && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                      <p className="font-label text-[11px] uppercase text-primary">Paper Publications ({teamPapers.length})</p>
                      {teamPapers.map((p) => (
                        <div key={p.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-label text-body-sm font-bold text-on-surface">{p.paper_title}</span>
                            <Badge tone={p.verification_status === 'verified' ? 'success' : p.verification_status === 'rejected' ? 'error' : 'warning'}>
                              {p.verification_status === 'verified' ? 'Verified' : p.verification_status === 'rejected' ? 'Rejected' : 'Pending'}
                            </Badge>
                          </div>
                          <p className="font-body text-[12px] text-on-surface-muted">{p.journal_or_conference} • {p.publication_type} ({p.publication_status})</p>
                          {p.doi_or_link && <p className="font-mono text-[11px] text-primary break-all">{p.doi_or_link}</p>}
                          {p.verification_status !== 'verified' && (
                            <div className="flex flex-wrap gap-2 justify-end">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!projectRemarks.trim()) {
                                    notify('Enter remarks in the box above before rejecting.', 'error');
                                    return;
                                  }
                                  try {
                                    await reviewPaperPublication(session, p.id, viewingTeam.team.id, 'rejected', projectRemarks);
                                    setProjectRemarks('');
                                    await refresh();
                                    notify('Paper publication rejected with remarks.', 'info');
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                                  }
                                }}
                                className="px-3 py-1 rounded-full bg-error-container text-error font-label text-[11px]"
                              >
                                Reject Paper
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await reviewPaperPublication(session, p.id, viewingTeam.team.id, 'verified', projectRemarks);
                                    setProjectRemarks('');
                                    await refresh();
                                    notify('Paper publication verified!', 'success');
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'Failed.', 'error');
                                  }
                                }}
                                className="px-3 py-1 rounded-full bg-success text-on-success font-label text-[11px]"
                              >
                                Verify Paper
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Confirm Publish Common Schedule */}
      <ConfirmDialog
        open={confirmPublishSchedule}
        title={`Publish ${selectedSchStage?.name ?? 'Review'} Schedule?`}
        description="Publish this common review schedule to all assigned students?"
        confirmLabel="Publish Schedule"
        onCancel={() => setConfirmPublishSchedule(false)}
        onConfirm={() => void handleSaveScheduleAction(true)}
      >
        <div className="p-3 rounded-md bg-surface-canvas border border-outline-subtle text-body-sm space-y-1">
          <p><strong>Date:</strong> {formatDate(schDate)} ({schStartTime} – {schEndTime})</p>
          <p><strong>Venue:</strong> {schVenue}</p>
          <p><strong>Will notify:</strong> {assignedStudents.length} student(s) across {assignedTeams.length} team(s)</p>
        </div>
      </ConfirmDialog>

      {/* Confirm Bulk Publish Marks */}
      <ConfirmDialog
        open={Boolean(bulkSummary)}
        title={`Publish all ${bulkSummary?.stage_name ?? ''} marks?`}
        confirmLabel={bulkSummary && bulkSummary.eligible_teams_count > 0 ? 'Publish Eligible Marks' : 'Close'}
        onCancel={() => setBulkSummary(null)}
        onConfirm={() => {
          if (bulkSummary && bulkSummary.eligible_teams_count > 0) {
            void handleConfirmBulkPublish();
          } else {
            setBulkSummary(null);
          }
        }}
      >
        {bulkSummary && (
          <div className="flex flex-col gap-2.5 text-body-sm">
            <div className="p-3 rounded-md bg-surface-canvas border border-outline-subtle space-y-1">
              <p><strong>Eligible Teams:</strong> {bulkSummary.eligible_teams_count}</p>
              <p><strong>Eligible Students:</strong> {bulkSummary.eligible_students_count}</p>
              <p><strong>Already Published Teams:</strong> {bulkSummary.already_published_count}</p>
              <p><strong>Incomplete Evaluations:</strong> {bulkSummary.incomplete_teams.length}</p>
            </div>
            {bulkSummary.incomplete_teams.length > 0 && (
              <div className="p-3 rounded-md bg-warning-container/60 border border-warning/25 text-[12px] text-on-warning-container">
                <p className="font-bold mb-1">Skipped (incomplete — finish drafts first):</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {bulkSummary.incomplete_teams.map((t) => (
                    <li key={t.team_name}>
                      <span className="font-semibold">{t.team_name}</span>: {t.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>

      {/* Submission Verification Comment Modal */}
      <Modal
        open={Boolean(reviewingSub)}
        onClose={() => setReviewingSub(null)}
        title={reviewingSub?.action === 'verified' ? 'Verify Signed PDF' : 'Request Resubmission'}
        subtitle={reviewingSub?.fileName}
      >
        <div className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Reviewer Comments</span>
            <textarea rows={3} value={subComment} onChange={(e) => setSubComment(e.target.value)} placeholder="Add verification note or resubmission reason..." className={INPUT_CLS} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewingSub(null)} className={BTN_OUTLINE}>Cancel</button>
            <button type="button" onClick={() => void handleConfirmSubmissionAction()} className={BTN_PRIMARY}>Confirm</button>
          </div>
        </div>
      </Modal>
    </PortalShell>
  );
}
