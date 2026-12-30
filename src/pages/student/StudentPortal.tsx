import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  CloudUpload,
  Copy,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  HelpCircle,
  LayoutGrid,
  Lock,
  Mail,
  Megaphone,
  PlusCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Verified,
  X,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../../components/layout/PortalShell';
import { CriteriaScoreBreakdown } from '../../components/shared/EvaluationCriteriaForm';
import { TeamProjectTimeline } from '../../components/shared/TeamProjectTimeline';
import { PaperPublicationsPage } from '../../components/shared/PaperPublicationsPage';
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
  INPUT_CLS,
  Modal,
  SectionHeader,
  usePersistedView,
  useViewMode,
  ViewToggle,
} from '../../components/ui/Primitives';
import { usePortal } from '../../context/PortalContext';
import { formatDate, formatDateTime, getInitials } from '../../lib/exportUtils';
import { getStageMaxMarks } from '../../lib/reviewCriteria';
import {
  acknowledgeInstruction,
  attachSdgToStage,
  createProject,
  createTeam,
  deleteSubmission,
  finalizeTeam,
  getEnrichedTeams,
  getInvitableStudents,
  getMyPendingInvites,
  isFormationLocked,
  joinTeamByCode,
  replaceReviewPdf,
  requestOtherDeptMember,
  respondTeamInvite,
  sendTeamInvite,
  submitPaperPublication,
  updateProjectDetails,
  updateTaskStatus,
  uploadReviewPdf,
  uploadSdgSubmission,
  verifyTeamByCode,
} from '../../services/portalService';
import type { InvitableStudent, NotificationItem, PendingInviteDetail, Submission, TeamPreview } from '../../types/portal';

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid, keywords: ['home', 'overview'] },
  { id: 'team-formation', label: 'Team Formation', shortLabel: 'Team', icon: UserPlus, keywords: ['create', 'join', 'code', 'team', 'members'] },
  { id: 'my-project', label: 'My Project', icon: FolderOpen, keywords: ['title', 'abstract'] },
  { id: 'reviews', label: 'Reviews & Marks', shortLabel: 'Reviews', icon: ClipboardCheck, keywords: ['pdf', 'upload', 'stage', 'schedule'] },
  { id: 'uploads', label: 'Review Uploads', icon: FileText, keywords: ['pdf', 'preview', 'submissions'] },
  { id: 'sdg', label: 'SDG Upload', icon: Globe, keywords: ['sdg', 'sustainable', 'upload'] },
  { id: 'papers', label: 'Paper Publication', icon: BookOpen, keywords: ['journal', 'conference', 'paper'] },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Attendance', icon: CalendarDays, keywords: ['present', 'absent'] },
  { id: 'instructions', label: 'Instructions', icon: Megaphone, keywords: ['directive'] },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, keywords: ['deadline', 'todo'] },
  { id: 'notifications', label: 'Notifications', icon: Bell, keywords: ['alert'] },
  { id: 'profile', label: 'Profile & Account', icon: User, keywords: ['password'] },
  { id: 'support', label: 'Help & Support', icon: HelpCircle, keywords: ['ticket', 'other'] },
];

export function StudentPortal() {
  const { session, db, refresh, notify, openPdfPreview } = usePortal();
  const [activeView, setActiveView] = usePersistedView('student', 'dashboard');
  const [dismissBanner, setDismissBanner] = useState(false);

  const [reviewsViewMode, setReviewsViewMode] = useViewMode('student_reviews', 'card');
  const [instructionsViewMode, setInstructionsViewMode] = useViewMode('student_instructions', 'card');
  const [tasksViewMode, setTasksViewMode] = useViewMode('student_tasks', 'card');

  const [teamNameInput, setTeamNameInput] = useState('');
  const [createdTeamInfo, setCreatedTeamInfo] = useState<{ team_code: string; team_name: string } | null>(null);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [verifiedPreview, setVerifiedPreview] = useState<TeamPreview | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [joiningTeam, setJoiningTeam] = useState(false);

  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projAbstract, setProjAbstract] = useState('');
  const [projDomain, setProjDomain] = useState('General Innovation');
  const [projType, setProjType] = useState('Software');
  const [projTheme, setProjTheme] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);

  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAbstract, setEditAbstract] = useState('');
  const [editDomain, setEditDomain] = useState('');
  const [editType, setEditType] = useState('Software');
  const [editTheme, setEditTheme] = useState('');
  const [editRequestVerify, setEditRequestVerify] = useState(false);

  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{
    existing: Submission;
    stageId: string;
    stageNumber: number;
    docLabel: string;
    file: File;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Submission | null>(null);
  const [managingSubmission, setManagingSubmission] = useState(false);
  const [focusedTicketId, setFocusedTicketId] = useState<string | null>(null);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [finalizingTeam, setFinalizingTeam] = useState(false);

  const [invitableStudents, setInvitableStudents] = useState<InvitableStudent[]>([]);
  const [myReceivedInvites, setMyReceivedInvites] = useState<PendingInviteDetail[]>([]);
  const [inviteSearch, setInviteSearch] = useState('');
  const [sendingInviteId, setSendingInviteId] = useState<string | null>(null);
  const [respondingInviteId, setRespondingInviteId] = useState<string | null>(null);

  // Other-department member request state (max 2 optional)
  const [extName, setExtName] = useState('');
  const [extRoll, setExtRoll] = useState('');
  const [extDept, setExtDept] = useState('');
  const [extEmail, setExtEmail] = useState('');
  const [extPhone, setExtPhone] = useState('');
  const [extSem, setExtSem] = useState(6);
  const [extSec, setExtSec] = useState('');
  const [requestingExt, setRequestingExt] = useState(false);
  const [extModalOpen, setExtModalOpen] = useState(false);

  // Review Details & Upload modal state
  const [activeReviewModalStageId, setActiveReviewModalStageId] = useState<string | null>(null);
  const [selectedUploadSlot, setSelectedUploadSlot] = useState<string>('Review PDF');

  // SDG Upload page state
  const [sdgGoals, setSdgGoals] = useState<string[]>(['SDG 9']);
  const [sdgTitle, setSdgTitle] = useState('');
  const [sdgSummary, setSdgSummary] = useState('');
  const [sdgFile, setSdgFile] = useState<File | null>(null);
  const [uploadingSdg, setUploadingSdg] = useState(false);

  // Paper Publication state
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [editingPaperId, setEditingPaperId] = useState<string | null>(null);
  const [paperTitle, setPaperTitle] = useState('');
  const [paperVenue, setPaperVenue] = useState('');
  const [paperType, setPaperType] = useState<'Journal' | 'Conference' | 'Book Chapter' | 'Patent' | 'Preprint'>('Conference');
  const [paperStatus, setPaperStatus] = useState<'Submitted' | 'Under Review' | 'Accepted' | 'Published'>('Submitted');
  const [paperDoi, setPaperDoi] = useState('');
  const [paperDate, setPaperDate] = useState('');
  const [savingPaper, setSavingPaper] = useState(false);

  const myStudent = session?.student ?? null;

  const assignedReviewer = useMemo(() => {
    if (!db || !myStudent?.reviewer_id) return null;
    return db.reviewers.find((r) => r.id === myStudent.reviewer_id) ?? null;
  }, [db, myStudent]);

  const myTeamData = useMemo(() => {
    if (!db || !myStudent) return null;
    return (
      getEnrichedTeams(db, { includeDrafts: true }).find((t) =>
        t.members.some((m) => m.student.id === myStudent.id)
      ) ?? null
    );
  }, [db, myStudent]);

  const myMembership = useMemo(() => {
    if (!myTeamData || !myStudent) return null;
    return myTeamData.members.find((m) => m.student.id === myStudent.id)?.membership ?? null;
  }, [myTeamData, myStudent]);

  useEffect(() => {
    let active = true;
    if (!myStudent || !myTeamData || !myMembership?.is_leader || myTeamData.team.is_finalized) {
      setInvitableStudents([]);
      return;
    }
    void getInvitableStudents()
      .then((list) => {
        if (active) setInvitableStudents(list);
      })
      .catch(() => {
        if (active) setInvitableStudents([]);
      });
    return () => {
      active = false;
    };
  }, [myStudent, myTeamData, myMembership?.is_leader]);

  useEffect(() => {
    let active = true;
    if (!myStudent || myTeamData) {
      setMyReceivedInvites([]);
      return;
    }
    void getMyPendingInvites()
      .then((list) => {
        if (active) setMyReceivedInvites(list);
      })
      .catch(() => {
        if (active) setMyReceivedInvites([]);
      });
    return () => {
      active = false;
    };
  }, [myStudent, myTeamData, db?.team_invitations]);

  const myTeamSentInvites = useMemo(() => {
    if (!db || !myTeamData) return [];
    return (db.team_invitations ?? []).filter(
      (inv) => inv.team_id === myTeamData.team.id && inv.status === 'pending'
    );
  }, [db, myTeamData]);

  const stages = useMemo(() => {
    if (!db) return [];
    return [...db.review_stages].sort((a, b) => a.stage_number - b.stage_number);
  }, [db]);

  const stageRows = useMemo(() => {
    if (!db || !myStudent) return [];
    const reviewerId = myStudent.reviewer_id ?? myTeamData?.team.assigned_reviewer_id ?? null;
    return stages.map((stage) => {
      const schedule = reviewerId
        ? db.review_schedules.find(
            (s) => s.reviewer_id === reviewerId && s.stage_id === stage.id && s.status === 'published'
          ) ?? null
        : null;
      const evaluation = myTeamData
        ? db.evaluations.find(
            (e) => e.team_id === myTeamData.team.id && e.stage_id === stage.id
          ) ?? null
        : null;
      const myMark =
        evaluation && evaluation.status === 'published'
          ? db.evaluation_marks.find(
              (m) => m.evaluation_id === evaluation.id && m.student_id === myStudent.id && m.is_published
            ) ?? null
          : null;
      const submissions = myTeamData
        ? [...db.submissions]
            .filter((s) => s.team_id === myTeamData.team.id && s.stage_id === stage.id)
            .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
        : [];
      const attendance = db.attendance.find((a) => a.stage_id === stage.id && a.student_id === myStudent.id) ?? null;
      return { stage, schedule, evaluation, myMark, submissions, submission: submissions[0] ?? null, attendance };
    });
  }, [db, myStudent, myTeamData, stages]);

  const myInstructions = useMemo(() => {
    if (!db) return [];
    return db.instructions
      .filter((i) => i.team_id === null || (myTeamData && i.team_id === myTeamData.team.id))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [db, myTeamData]);

  const myTasks = useMemo(() => {
    if (!db || !myTeamData) return [];
    return db.tasks
      .filter((t) => t.team_id === myTeamData.team.id)
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));
  }, [db, myTeamData]);

  const recentNotifications = useMemo(() => {
    if (!db || !session) return [];
    return db.notifications
      .filter((n) => n.user_id === session.auth_user_id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 3);
  }, [db, session]);

  if (!db || !session) return null;

  const formationLocked = isFormationLocked(db);
  const publishedStageRows = stageRows.filter((r) => Boolean(r.schedule) || Boolean(r.myMark));
  const completedReviews = stageRows.filter((r) => Boolean(r.myMark)).length;
  const pendingTasksCount = myTasks.filter((t) => t.status !== 'completed').length;
  const nextScheduled = stageRows.find((r) => !r.myMark && r.schedule);
  const pendingPdfUpload = publishedStageRows.find(
    (r) => !r.submission || r.submission.status === 'resubmission_requested'
  );

  const totalObtained = stageRows.reduce((sum, r) => sum + (r.myMark ? Number(r.myMark.marks_obtained) : 0), 0);
  const totalEvaluatedMax = stageRows.reduce((sum, r) => sum + (r.myMark ? Number(r.myMark.max_marks) : 0), 0);
  const attendanceCompleted = stageRows.filter((r) => Boolean(r.attendance));
  const presentCount = attendanceCompleted.filter((r) => r.attendance?.status === 'present').length;
  const attendancePct =
    attendanceCompleted.length > 0 ? Math.round((presentCount / attendanceCompleted.length) * 100) : 0;

  const handleNotificationNavigate = (n: NotificationItem) => {
    if (!n.target_view) return;
    if (n.target_view === 'support' && n.target_record_id) setFocusedTicketId(n.target_record_id);
    setActiveView(n.target_view);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTeam(true);
    try {
      const res = await createTeam(session, teamNameInput);
      setCreatedTeamInfo({ team_code: res.team_code, team_name: res.team_name });
      setTeamNameInput('');
      await refresh();
      notify(`Team "${res.team_name}" created! Team ID: ${res.team_code}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create team.', 'error');
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // ignore
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleVerifyCode = async () => {
    setVerifyError(null);
    setVerifiedPreview(null);
    try {
      const preview = await verifyTeamByCode(joinCodeInput);
      setVerifiedPreview(preview);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Team not found.');
    }
  };

  const handleJoinTeam = async () => {
    if (!verifiedPreview) return;
    setJoiningTeam(true);
    try {
      await joinTeamByCode(session, verifiedPreview.team_code);
      setVerifiedPreview(null);
      setJoinCodeInput('');
      await refresh();
      notify(`Joined team "${verifiedPreview.team_name}"!`, 'success');
      setActiveView('team-formation');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to join team.', 'error');
    } finally {
      setJoiningTeam(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent, asDraft = false) => {
    e.preventDefault();
    if (!myTeamData) return;
    if (!projTitle.trim()) {
      notify('Please enter a Project Title.', 'error');
      return;
    }
    setCreatingProject(true);
    try {
      const res = await createProject(session, myTeamData.team.id, {
        title: projTitle,
        description: projDesc,
        abstract: projAbstract,
        domain: projDomain,
        project_type: projType,
        theme: projTheme,
        asDraft,
      });
      setProjTitle('');
      setProjDesc('');
      setProjAbstract('');
      setProjTheme('');
      await refresh();
      notify(
        asDraft
          ? 'Project saved as draft. Submit for verification when ready!'
          : `Project submitted for reviewer verification (${myTeamData.team.final_team_id ?? myTeamData.team.team_code})!`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create project.', 'error');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleOpenEditProject = (forceRequestVerify = false) => {
    if (!myTeamData?.project) return;
    const isRejected = myTeamData.project.verification_status === 'rejected';
    if (isRejected) {
      setEditTitle('');
      setEditDesc('');
      setEditAbstract('');
      setEditDomain('');
      setEditType('Software');
      setEditTheme('');
    } else {
      setEditTitle(myTeamData.project.title);
      setEditDesc(myTeamData.project.description);
      setEditAbstract(myTeamData.project.abstract ?? '');
      setEditDomain(myTeamData.project.domain);
      setEditType(myTeamData.project.project_type || 'Software');
      setEditTheme(myTeamData.project.theme ?? '');
    }
    setEditRequestVerify(forceRequestVerify || isRejected);
    setEditProjectOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myTeamData) return;
    const isResubmit = editRequestVerify || myTeamData.project?.verification_status === 'rejected';
    try {
      await updateProjectDetails(session, myTeamData.team.id, {
        title: editTitle,
        description: editDesc,
        abstract: editAbstract,
        domain: editDomain,
        project_type: editType,
        theme: editTheme,
        resubmit: isResubmit,
      });
      setEditProjectOpen(false);
      await refresh();
      notify(
        isResubmit
          ? 'Project verification request submitted to your assigned reviewer!'
          : 'Project details updated!',
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handlePdfUpload = async (
    stageId: string,
    stageNumber: number,
    label: string,
    file: File | undefined
  ) => {
    if (!file || !myTeamData) return;
    const key = `${stageId}:${label}`;
    setUploadingKey(key);
    try {
      await uploadReviewPdf(session, myTeamData.team.id, stageId, stageNumber, file, label);
      await refresh();
      notify(`Uploaded ${file.name} (${label}) for verification.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF upload failed.', 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleConfirmReplace = async () => {
    if (!pendingReplace || !myTeamData) return;
    setManagingSubmission(true);
    try {
      await replaceReviewPdf(
        session,
        { id: pendingReplace.existing.id, file_path: pendingReplace.existing.file_path },
        myTeamData.team.id,
        pendingReplace.stageId,
        pendingReplace.stageNumber,
        pendingReplace.file,
        pendingReplace.docLabel
      );
      setPendingReplace(null);
      await refresh();
      notify(`Replaced document with ${pendingReplace.file.name} for verification.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to replace PDF.', 'error');
    } finally {
      setManagingSubmission(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setManagingSubmission(true);
    try {
      await deleteSubmission(pendingDelete.id, pendingDelete.file_path);
      setPendingDelete(null);
      await refresh();
      notify(`Deleted ${pendingDelete.file_name}.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete PDF.', 'error');
    } finally {
      setManagingSubmission(false);
    }
  };

  const handleFinalizeTeam = async () => {
    if (!myTeamData) return;
    setFinalizingTeam(true);
    try {
      const res = await finalizeTeam(myTeamData.team.id);
      setConfirmFinalizeOpen(false);
      await refresh();
      notify(
        `Team "${myTeamData.team.team_name}" finalized!${res.final_team_id ? ` Original Team ID: ${res.final_team_id}.` : ''} You can now create your project.`,
        'success'
      );
      setActiveView('my-project');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to finalize team.', 'error');
    } finally {
      setFinalizingTeam(false);
    }
  };

  const teamStatusTone = (s: string) =>
    s === 'Finalized' ? 'success' : s === 'Ready to Finalize' ? 'primary' : s === 'Waiting for Member' ? 'warning' : 'neutral';
  const projectStatusTone = (s: string) =>
    s === 'Ready for Review' || s === 'Project Created' ? 'success' : 'warning';

  return (
    <PortalShell
      workspaceLabel="Student Workspace"
      navItems={STUDENT_NAV}
      mobileBottomNavIds={['dashboard', 'team-formation', 'reviews', 'attendance']}
      activeView={activeView}
      onSelectView={setActiveView}
    >
      {/* ==================== DASHBOARD ==================== */}
      {activeView === 'dashboard' && (
        <div className="flex flex-col gap-4">
          {!dismissBanner && pendingPdfUpload && (
            <Card className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 border-primary/20">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="warning">{pendingPdfUpload.stage.name} Action</Badge>
                    <h2 className="font-headline text-title-md text-on-surface">
                      Upload Required Documents for {pendingPdfUpload.stage.name}
                    </h2>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-muted mt-0.5 truncate">
                    {pendingPdfUpload.submission?.reviewer_comments ||
                      `Signed PDF due before ${formatDate(pendingPdfUpload.stage.default_deadline)}.`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => setActiveView('reviews')} className={BTN_PRIMARY}>
                  Open Reviews <ArrowRight className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setDismissBanner(true)} className="p-1 text-on-surface-muted hover:text-on-surface">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </Card>
          )}

          <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <p className="font-label text-[11px] uppercase tracking-[0.06em] text-primary">
                Student Workspace • GE23627 • Semester {myStudent?.semester ?? 6} • 2026–2027
              </p>
              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-on-surface">
                Welcome back, {myStudent?.student_name ?? session.user.full_name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <Badge tone="neutral" mono>{myStudent?.roll_number ?? '—'}</Badge>
                {myStudent?.bucket && <Badge tone="neutral">{myStudent.bucket}</Badge>}
                {myTeamData ? (
                  <>
                    <Badge tone="primary" mono>
                      {myTeamData.team.team_name}
                      {myTeamData.team.final_team_id
                        ? ` (${myTeamData.team.final_team_id})`
                        : !myTeamData.team.is_finalized
                        ? ` (${myTeamData.team.team_code})`
                        : ''}
                    </Badge>
                    {!myTeamData.project && <Badge tone="warning">Project Not Created</Badge>}
                  </>
                ) : (
                  <Badge tone="warning">No Active Team Yet</Badge>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              {!myTeamData ? (
                <button type="button" onClick={() => setActiveView('team-formation')} className={BTN_PRIMARY}>
                  <UserPlus className="w-4 h-4" /> Create or Join Team
                </button>
              ) : !myTeamData.team.is_finalized && myMembership?.is_leader ? (
                <button type="button" onClick={() => setActiveView('team-formation')} className={BTN_PRIMARY}>
                  <Lock className="w-4 h-4" /> {myTeamData.members.length >= 2 ? 'Finalize Team' : 'View Team ID'}
                </button>
              ) : !myTeamData.project && myMembership?.is_leader ? (
                <button type="button" onClick={() => setActiveView('my-project')} className={BTN_PRIMARY}>
                  <FolderPlus className="w-4 h-4" /> Create Project
                </button>
              ) : (
                <button type="button" onClick={() => setActiveView('reviews')} className={BTN_PRIMARY}>
                  <CloudUpload className="w-4 h-4" /> Upload Review PDF
                </button>
              )}
            </div>
          </Card>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Project Status</span>
                <span className="w-8 h-8 rounded-full bg-success-container text-on-success-container flex items-center justify-center"><Verified className="w-4 h-4" /></span>
              </div>
              <div>
                <p className="font-headline text-headline-md text-on-surface">{myTeamData?.projectStatus ?? 'No Team'}</p>
                <p className="font-mono text-[11px] text-primary mt-0.5 truncate">
                  {myTeamData?.team.final_team_id ??
                    (!myTeamData?.team.is_finalized ? myTeamData?.team.team_code : 'Team Finalized') ??
                    'Create team first'}
                </p>
              </div>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Review Progress</span>
                <span className="w-8 h-8 rounded-full bg-primary-container text-primary flex items-center justify-center"><ClipboardCheck className="w-4 h-4" /></span>
              </div>
              <div>
                <p className="font-headline text-headline-md text-on-surface tabular-nums">{completedReviews} / {stages.length || 4}</p>
                <p className="font-body text-[12px] text-primary mt-0.5 tabular-nums">
                  {totalEvaluatedMax > 0 ? `Score: ${totalObtained} / ${totalEvaluatedMax}` : 'Awaiting published marks'}
                </p>
              </div>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Upcoming Review</span>
                <span className="w-8 h-8 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center"><CalendarDays className="w-4 h-4" /></span>
              </div>
              <div>
                <p className="font-headline text-headline-md text-on-surface tabular-nums">
                  {nextScheduled?.schedule ? formatDate(nextScheduled.schedule.scheduled_date) : 'TBA'}
                </p>
                <p className="font-body text-[12px] text-on-surface-muted mt-0.5 truncate">
                  {nextScheduled?.schedule
                    ? `${nextScheduled.stage.name} • ${nextScheduled.schedule.start_time} – ${nextScheduled.schedule.end_time}`
                    : 'No published schedule yet'}
                </p>
              </div>
            </Card>
            <Card className="p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-on-surface-muted">Pending Tasks</span>
                <span className="w-8 h-8 rounded-full bg-primary-container text-primary flex items-center justify-center"><CheckSquare className="w-4 h-4" /></span>
              </div>
              <div>
                <p className="font-headline text-headline-md text-on-surface tabular-nums">{pendingTasksCount} {pendingTasksCount === 1 ? 'Task' : 'Tasks'}</p>
                <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                  Attendance: {attendanceCompleted.length > 0 ? `${attendancePct}%` : '—'}
                </p>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <Card className="lg:col-span-8 p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-headline-md text-on-surface">Review Milestones &amp; Published Marks</h2>
                <button type="button" onClick={() => setActiveView('reviews')} className="font-label text-label-sm text-primary hover:underline">All Reviews →</button>
              </div>
              {stageRows.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted py-4">No review stages configured yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-outline-subtle">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-canvas border-b border-outline-subtle">
                      <tr>
                        <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Stage</th>
                        <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Common Schedule</th>
                        <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Marks</th>
                        <th className="px-3.5 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-subtle">
                      {stageRows.map(({ stage, schedule, myMark }) => (
                        <tr key={stage.id}>
                          <td className="px-3.5 py-2.5 font-label text-body-sm font-bold text-on-surface whitespace-nowrap">{stage.name}</td>
                          <td className="px-3.5 py-2.5 font-body text-[12px] text-on-surface-muted tabular-nums whitespace-nowrap">
                            {schedule ? `${formatDate(schedule.scheduled_date)} • ${schedule.start_time} – ${schedule.end_time}` : 'Not Published'}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-mono-sm text-on-surface tabular-nums whitespace-nowrap">
                            {myMark ? `${myMark.marks_obtained} / ${myMark.max_marks}` : `— / ${getStageMaxMarks(stage)}`}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {myMark ? <Badge tone="success">Published</Badge> : schedule ? <Badge tone="neutral">Scheduled</Badge> : <Badge tone="neutral">Not Started</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <div className="lg:col-span-4 flex flex-col gap-4">
              <Card className="p-4 flex flex-col gap-3">
                <h2 className="font-headline text-title-md text-on-surface">Assigned Faculty Reviewer</h2>
                <div className="bg-surface-canvas border border-outline-subtle rounded-md p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-headline text-title-md text-primary truncate">
                      {assignedReviewer?.faculty_name ?? 'Not Assigned'}
                    </p>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {assignedReviewer ? `${assignedReviewer.faculty_id} • ${assignedReviewer.designation || 'Faculty'}` : '—'}
                    </p>
                    <p className="font-body text-[11px] text-on-surface-muted truncate">{assignedReviewer?.email ?? ''}</p>
                  </div>
                  <Badge tone={assignedReviewer ? 'success' : 'warning'}>{assignedReviewer ? 'Assigned' : 'Pending'}</Badge>
                </div>
              </Card>

              <Card className="p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-title-md text-on-surface">Recent Notifications</h2>
                  <button type="button" onClick={() => setActiveView('notifications')} className="font-label text-label-sm text-primary hover:underline">View All</button>
                </div>
                {recentNotifications.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-muted">No notifications yet.</p>
                ) : (
                  recentNotifications.map((n) => (
                    <button key={n.id} type="button" onClick={() => handleNotificationNavigate(n)} className="text-left p-2.5 rounded-md bg-surface-canvas border border-outline-subtle hover:border-primary">
                      <p className="font-label text-body-sm font-bold text-on-surface truncate">{n.title}</p>
                      <p className="font-body text-[12px] text-on-surface-muted mt-0.5 line-clamp-2">{n.message}</p>
                    </button>
                  ))
                )}
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TEAM FORMATION (Unified with My Team) ==================== */}
      {activeView === 'team-formation' && (
        myTeamData ? (
          <div className="flex flex-col gap-4">
            {/* Top Summary Card (matching Image 1, hiding Team ID after finalization) */}
            <Card className="p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {!myTeamData.team.is_finalized ? (
                      <Badge tone="primary" mono>Team ID: {myTeamData.team.team_code}</Badge>
                    ) : myTeamData.team.final_team_id ? (
                      <Badge tone="primary" mono>Original Team ID: {myTeamData.team.final_team_id}</Badge>
                    ) : null}
                    {(myStudent?.section || myStudent?.bucket) && (
                      <Badge tone="neutral">
                        {myStudent.section ? `Section ${myStudent.section}` : myStudent.bucket}
                      </Badge>
                    )}
                    <Badge tone={teamStatusTone(myTeamData.teamStatus)}>{myTeamData.teamStatus}</Badge>
                    <Badge tone="success">
                      {myTeamData.members.length} / {myTeamData.team.max_capacity} Members (Min 2)
                    </Badge>
                  </div>
                  <h1 className="font-headline text-headline-lg text-on-surface mt-1">
                    {myTeamData.team.team_name}
                  </h1>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Department of {myTeamData.team.department === 'Information Technology' ? 'IT' : myTeamData.team.department}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!myTeamData.team.is_finalized && (
                    <button type="button" onClick={() => void handleCopyCode(myTeamData.team.team_code)} className={BTN_OUTLINE}>
                      <Copy className="w-4 h-4" /> {copiedCode ? 'Copied!' : 'Copy Team ID'}
                    </button>
                  )}
                  {myMembership?.is_leader && !myTeamData.team.is_finalized && myTeamData.members.length >= 2 && (() => {
                    const hasPendingExt = (db.other_dept_member_requests ?? []).some(
                      (r) => r.team_id === myTeamData.team.id && r.status === 'pending'
                    );
                    const itCount = myTeamData.members.filter((m) => !m.student.is_external_dept).length;
                    const canFinalize = itCount >= 2 && !hasPendingExt;
                    return (
                      <button
                        type="button"
                        disabled={!canFinalize}
                        title={
                          hasPendingExt
                            ? 'Resolve pending other-department member request before finalizing'
                            : itCount < 2
                            ? 'At least 2 IT students (1 Leader + 1 Member) are mandatory'
                            : 'Finalize Team'
                        }
                        onClick={() => setConfirmFinalizeOpen(true)}
                        className={BTN_PRIMARY}
                      >
                        <ShieldCheck className="w-4 h-4" /> Finalize Team
                      </button>
                    );
                  })()}
                  {myTeamData.team.is_finalized && !myTeamData.project && myMembership?.is_leader && (
                    <button type="button" onClick={() => setActiveView('my-project')} className={BTN_PRIMARY}>
                      <FolderPlus className="w-4 h-4" /> Create Project
                    </button>
                  )}
                </div>
              </div>
              <TeamProjectTimeline team={myTeamData.team} project={myTeamData.project} />

              <div className="pt-3 border-t border-outline-subtle flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-body text-on-surface-muted">Team Formation Progress</span>
                  <span className={`font-label font-semibold ${myTeamData.team.is_finalized ? 'text-success' : 'text-primary'}`}>
                    {myTeamData.team.is_finalized
                      ? 'Team Finalized & Locked'
                      : myTeamData.members.length >= 2
                      ? 'Ready to Finalize'
                      : 'Waiting for Member (Min 2)'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface-canvas overflow-hidden border border-outline-subtle">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      myTeamData.team.is_finalized ? 'bg-success w-full' : myTeamData.members.length >= 2 ? 'bg-primary w-3/4' : 'bg-warning w-1/2'
                    }`}
                  />
                </div>
              </div>
            </Card>

            {/* Bottom 2-Column Grid: Team Members + Assigned Reviewer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <Card className="lg:col-span-8 p-5 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-title-md text-on-surface">
                    Team Members ({myTeamData.members.length})
                  </h2>
                  <span className="font-body text-[12px] text-on-surface-muted">
                    Max {myTeamData.team.max_capacity} members
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {myTeamData.members.map(({ membership, student }) => (
                    <div
                      key={membership.id}
                      className="p-4 rounded-xl bg-surface-canvas/50 border border-outline-subtle flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-primary-container text-primary font-label text-label-sm flex items-center justify-center shrink-0">
                            {getInitials(student.student_name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-headline text-title-md text-on-surface truncate">{student.student_name}</p>
                              <DeptBadge dept={student.department} />
                            </div>
                            <p className="font-mono text-[12px] text-primary font-semibold">{student.roll_number}</p>
                          </div>
                        </div>
                        {membership.is_leader && <Badge tone="success">Leader</Badge>}
                      </div>
                      <div className="pt-2 border-t border-outline-subtle flex flex-col gap-1 text-[12px] text-on-surface-muted">
                        <span>
                          {student.department === 'Information Technology' ? 'IT' : student.department} • Year 3 / Sem {student.semester}
                        </span>
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{student.email}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <div className="lg:col-span-4 flex flex-col gap-4">
                <Card className="p-5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-headline text-title-md text-on-surface">Assigned Reviewer</h2>
                      <p className="font-body text-[12px] text-on-surface-muted">
                        {assignedReviewer ? `${assignedReviewer.faculty_id} • ${assignedReviewer.designation || 'Faculty'}` : 'Faculty Verifier'}
                      </p>
                    </div>
                    <Badge tone={assignedReviewer ? 'success' : 'warning'}>
                      {assignedReviewer ? 'Assigned' : 'Pending'}
                    </Badge>
                  </div>
                  {assignedReviewer ? (
                    <div className="p-3.5 rounded-xl bg-primary-container/25 border border-primary/20 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center shrink-0">
                        {getInitials(assignedReviewer.faculty_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-headline text-title-md text-on-surface truncate">{assignedReviewer.faculty_name}</p>
                        <p className="font-body text-[12px] text-primary truncate">{assignedReviewer.email}</p>
                      </div>
                    </div>
                  ) : (
                    <p className="font-body text-body-sm text-on-surface-muted">No reviewer assigned yet.</p>
                  )}
                </Card>
              </div>
            </div>

            {/* Invite Teammate (Strict Rule: Same Assigned Reviewer Only) */}
            {myMembership?.is_leader && !myTeamData.team.is_finalized && myTeamData.members.length < myTeamData.team.max_capacity && (
              <Card className="p-5 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-title-md text-on-surface">Invite Teammate</h2>
                    <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                      Strict rule: you can only invite ungrouped students assigned to your faculty/reviewer
                      {assignedReviewer ? ` (${assignedReviewer.faculty_name})` : ''}.
                    </p>
                  </div>
                  <Badge tone="primary">{invitableStudents.length} Eligible</Badge>
                </div>
                <input
                  type="search"
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                  placeholder="Search eligible student by name or roll number..."
                  className={INPUT_CLS}
                />
                {invitableStudents.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-muted">
                    No ungrouped students available under your assigned reviewer right now.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {invitableStudents
                      .filter((st) => {
                        const q = inviteSearch.trim().toLowerCase();
                        return (
                          !q ||
                          st.student_name.toLowerCase().includes(q) ||
                          st.roll_number.toLowerCase().includes(q)
                        );
                      })
                      .map((st) => {
                        const alreadyInvited = myTeamSentInvites.some((i) => i.invited_student_id === st.id);
                        return (
                          <div
                            key={st.id}
                            className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-label text-body-sm font-bold text-on-surface truncate">{st.student_name}</p>
                              <p className="font-mono text-[11px] text-primary">{st.roll_number}</p>
                            </div>
                            {alreadyInvited ? (
                              <Badge tone="warning">Invited</Badge>
                            ) : (
                              <button
                                type="button"
                                disabled={sendingInviteId === st.id}
                                onClick={async () => {
                                  setSendingInviteId(st.id);
                                  try {
                                    await sendTeamInvite(myTeamData.team.id, st.id);
                                    await refresh();
                                    notify(`Invitation sent to ${st.student_name}!`, 'success');
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'Unable to send invite.', 'error');
                                  } finally {
                                    setSendingInviteId(null);
                                  }
                                }}
                                className="px-3 py-1 rounded-full bg-primary text-on-primary font-label text-[11px] hover:bg-on-primary-container shrink-0"
                              >
                                {sendingInviteId === st.id ? 'Sending...' : 'Invite'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </Card>
            )}

            {/* Other-Department Student Request (Optional, Max 2 — Before Finalization Only) */}
            {(() => {
              const myExtRequests = (db.other_dept_member_requests ?? []).filter(
                (r) => r.team_id === myTeamData.team.id
              );
              const approvedExtCount = myTeamData.members.filter((m) => m.student.is_external_dept).length;
              const pendingExtCount = myExtRequests.filter((r) => r.status === 'pending').length;
              return (
                <Card className="p-5 flex flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-[10px] uppercase tracking-wider text-primary">Interdisciplinary Option</p>
                      <h2 className="font-headline text-title-md text-on-surface">
                        Other-Department Members ({approvedExtCount} / 2 Optional)
                      </h2>
                      <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                        2 IT students (1 Leader + 1 Member) are mandatory. Request up to 2 other-department students before finalizing the team.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{approvedExtCount}/2 Added</Badge>
                      {!myTeamData.team.is_finalized && myMembership?.is_leader && approvedExtCount < 2 && (
                        <button
                          type="button"
                          onClick={() => setExtModalOpen(true)}
                          className={BTN_PRIMARY}
                        >
                          <UserPlus className="w-4 h-4" /> Request Other-Dept Member
                        </button>
                      )}
                    </div>
                  </div>

                  {pendingExtCount > 0 && !myTeamData.team.is_finalized && (
                    <div className="p-3 rounded-xl bg-warning-container/60 border border-warning/30 text-[12px] text-on-warning-container">
                      Team finalization is paused until your reviewer approves or rejects the pending other-department member request.
                    </div>
                  )}

                  {myExtRequests.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {myExtRequests.map((req) => (
                        <div key={req.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-label text-body-sm font-bold text-on-surface">{req.student_name}</span>
                            <Badge tone={req.status === 'approved' ? 'success' : req.status === 'rejected' ? 'error' : 'warning'}>
                              {req.status}
                            </Badge>
                          </div>
                          <p className="font-mono text-[11px] text-primary">{req.roll_number} • {req.department}</p>
                          {req.email && (
                            <p className="font-body text-[11px] text-on-surface-muted break-all">
                              {req.email}
                            </p>
                          )}
                          {req.reviewer_remarks && (
                            <p className="font-body text-[11px] text-on-surface">
                              <strong>Remarks:</strong> {req.reviewer_remarks}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })()}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Team Formation • GE23627"
              title="Create or Join a Team"
              subtitle="Step 1: Create your team using only a Team Name, join via Team ID, or accept an invitation. Step 2: Finalize your team to unlock Project Creation."
              actions={formationLocked ? <Badge tone="warning">Formation Locked</Badge> : <Badge tone="success">Open</Badge>}
            />
            {myReceivedInvites.length > 0 && (
              <Card className="p-4 sm:p-5 flex flex-col gap-3 border-primary/30 bg-primary-container/20">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-title-md text-on-surface">Pending Team Invitations</h2>
                  <Badge tone="primary">{myReceivedInvites.length} Pending</Badge>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {myReceivedInvites.map((inv) => (
                    <div key={inv.id} className="p-3.5 rounded-xl bg-surface border border-outline-subtle flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-headline text-title-md text-on-surface truncate">
                          {inv.team_name}
                        </p>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          Invited by <strong className="text-on-surface">{inv.invited_by_name}</strong> ({inv.invited_by_roll})
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={respondingInviteId === inv.id}
                          onClick={async () => {
                            setRespondingInviteId(inv.id);
                            try {
                              await respondTeamInvite(inv.id, true);
                              await refresh();
                              notify(`Joined team "${inv.team_name}"!`, 'success');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Unable to accept invite.', 'error');
                            } finally {
                              setRespondingInviteId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-success text-on-success font-label text-[11px]"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={respondingInviteId === inv.id}
                          onClick={async () => {
                            setRespondingInviteId(inv.id);
                            try {
                              await respondTeamInvite(inv.id, false);
                              await refresh();
                              notify('Invitation declined.', 'info');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Unable to decline invite.', 'error');
                            } finally {
                              setRespondingInviteId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-error-container text-error font-label text-[11px]"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-5 flex flex-col gap-4">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">Create New Team</h2>
                  <p className="font-body text-body-sm text-on-surface-muted mt-0.5">Enter only a Team Name. A unique 6-character Team ID is generated automatically.</p>
                </div>
                <form onSubmit={handleCreateTeam} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-[11px] uppercase text-on-surface-muted">Team Name *</span>
                    <input type="text" required disabled={formationLocked} value={teamNameInput} onChange={(e) => setTeamNameInput(e.target.value)} placeholder="e.g., Syntax Squad" className={INPUT_CLS} />
                  </label>
                  <button type="submit" disabled={creatingTeam || formationLocked} className={BTN_PRIMARY}>
                    <PlusCircle className="w-4 h-4" /> {creatingTeam ? 'Creating...' : 'Create Team & Generate Team ID'}
                  </button>
                </form>
                {createdTeamInfo && (
                  <div className="p-4 rounded-md bg-primary-container/60 border border-primary/20 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-[11px] uppercase text-on-primary-container">{createdTeamInfo.team_name}</p>
                      <p className="font-mono text-headline-md text-primary mt-0.5">{createdTeamInfo.team_code}</p>
                    </div>
                    <button type="button" onClick={() => void handleCopyCode(createdTeamInfo.team_code)} className={BTN_OUTLINE}>
                      <Copy className="w-4 h-4" /> {copiedCode ? 'Copied!' : 'Copy Team ID'}
                    </button>
                  </div>
                )}
              </Card>

              <Card className="p-5 flex flex-col gap-4">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">Join Existing Team</h2>
                  <p className="font-body text-body-sm text-on-surface-muted mt-0.5">Verify a 5–6 character Team ID to view team details and confirm joining.</p>
                </div>
                <div className="flex gap-2">
                  <input type="text" maxLength={6} disabled={formationLocked} value={joinCodeInput} onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())} placeholder="Enter Team ID" className={`${INPUT_CLS} font-mono uppercase`} />
                  <button type="button" disabled={formationLocked || !joinCodeInput.trim()} onClick={() => void handleVerifyCode()} className={`${BTN_SECONDARY} shrink-0`}>Verify Team</button>
                </div>
                {verifyError && <div className="p-3 rounded-md bg-error-container text-on-error-container text-body-sm">{verifyError}</div>}
                {verifiedPreview && (
                  <div className="p-4 rounded-md bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-md text-primary">{verifiedPreview.team_code}</span>
                      <Badge tone={verifiedPreview.is_locked || verifiedPreview.member_count >= verifiedPreview.max_capacity ? 'error' : 'success'}>
                        {verifiedPreview.member_count} / {verifiedPreview.max_capacity} Members
                      </Badge>
                    </div>
                    <p className="font-headline text-title-md text-on-surface">{verifiedPreview.team_name}</p>
                    <p className="font-body text-body-sm text-on-surface-muted">Leader: {verifiedPreview.leader_name} ({verifiedPreview.leader_roll_number})</p>
                    <p className="font-body text-[12px] text-on-surface-muted">Members: {verifiedPreview.member_names.join(', ')}</p>
                    {verifiedPreview.is_finalized ? (
                      <Badge tone="error">Team Finalized — Joining Closed</Badge>
                    ) : !verifiedPreview.is_locked && verifiedPreview.member_count < verifiedPreview.max_capacity && (
                      <button type="button" disabled={joiningTeam} onClick={() => void handleJoinTeam()} className={`${BTN_PRIMARY} mt-1`}>
                        <UserCheck className="w-4 h-4" /> {joiningTeam ? 'Joining...' : 'Confirm Joining'}
                      </button>
                    )}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )
      )}

      {/* ==================== MY PROJECT (Improved UI/UX) ==================== */}
      {activeView === 'my-project' && (
        !myTeamData ? (
          <EmptyState icon={<FolderOpen className="w-5 h-5" />} title="Create or join a team first" description="Form a team before creating a project." action={<button type="button" onClick={() => setActiveView('team-formation')} className={BTN_PRIMARY}>Team Formation</button>} />
        ) : myTeamData.project ? (
          <div className="flex flex-col gap-4">
            <Card className="p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {myTeamData.team.final_team_id && (
                      <Badge tone="primary" mono>Team ID: {myTeamData.team.final_team_id}</Badge>
                    )}
                    <Badge tone="neutral">{myTeamData.project.project_type || 'Software'}</Badge>
                    {myTeamData.project.theme && <Badge tone="primary">{myTeamData.project.theme}</Badge>}
                    <Badge tone="primary">{myTeamData.project.domain || 'General Innovation'}</Badge>
                    <Badge
                      tone={
                        myTeamData.project.verification_status === 'verified'
                          ? 'success'
                          : myTeamData.project.verification_status === 'rejected'
                          ? 'error'
                          : myTeamData.project.verification_status === 'draft'
                          ? 'neutral'
                          : 'warning'
                      }
                    >
                      {myTeamData.project.verification_status === 'verified'
                        ? 'Confirmed by Reviewer'
                        : myTeamData.project.verification_status === 'rejected'
                        ? 'Revision Requested'
                        : myTeamData.project.verification_status === 'draft'
                        ? 'Draft (Not Submitted)'
                        : 'Pending Reviewer Verification'}
                    </Badge>
                  </div>
                  <h1 className="font-headline text-display-md-mobile sm:text-headline-lg text-on-surface">
                    {myTeamData.project.title}
                  </h1>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Team: <strong className="text-on-surface">{myTeamData.team.team_name}</strong> • Updated {formatDate(myTeamData.project.updated_at)}
                  </p>
                  {myTeamData.project.reviewer_remarks && (
                    <p className="font-body text-body-sm text-on-surface bg-surface-canvas px-3 py-2 rounded-lg border border-outline-subtle">
                      <strong>Reviewer Remarks:</strong> {myTeamData.project.reviewer_remarks}
                    </p>
                  )}
                </div>
                {myMembership?.is_leader ? (
                  myTeamData.project.verification_status === 'verified' ? (
                    <Badge tone="success">Verified &amp; Locked</Badge>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => handleOpenEditProject(false)} className={BTN_OUTLINE}>
                        <Edit3 className="w-4 h-4" /> Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditProject(true)}
                        className={myTeamData.project.verification_status === 'rejected' ? BTN_PRIMARY : BTN_SECONDARY}
                      >
                        <Send className="w-4 h-4" />{' '}
                        {myTeamData.project.verification_status === 'rejected'
                          ? 'Submit New Idea for Verification'
                          : 'Request Verification'}
                      </button>
                    </div>
                  )
                ) : (
                  <Badge tone="neutral">View Only</Badge>
                )}
              </div>

              <TeamProjectTimeline team={myTeamData.team} project={myTeamData.project} />

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-outline-subtle">
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Category</p>
                  <p className="font-label text-body-sm font-bold text-primary mt-0.5 truncate">
                    {myTeamData.project.project_type || 'Software'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Theme</p>
                  <p className="font-label text-body-sm font-bold text-on-surface mt-0.5 truncate">
                    {myTeamData.project.theme || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Domain</p>
                  <p className="font-label text-body-sm font-bold text-on-surface mt-0.5 truncate">
                    {myTeamData.project.domain || 'General Innovation'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Reviews Completed</p>
                  <p className="font-headline text-title-md text-primary mt-0.5 tabular-nums">
                    {completedReviews} / {stages.length || 4}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Team Members</p>
                  <p className="font-headline text-title-md text-on-surface mt-0.5 tabular-nums">
                    {myTeamData.members.length} / {myTeamData.team.max_capacity}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                  <p className="font-label text-[11px] uppercase text-on-surface-muted">Reviewer</p>
                  <p className="font-label text-body-sm font-bold text-on-surface mt-0.5 truncate">
                    {assignedReviewer?.faculty_name ?? 'Pending'}
                  </p>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <Card className="lg:col-span-5 p-5 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-primary-container text-primary flex items-center justify-center shrink-0">
                    <FolderOpen className="w-4 h-4" />
                  </span>
                  <h2 className="font-headline text-title-md text-on-surface">Project Description</h2>
                </div>
                <p className="font-body text-body-md text-on-surface leading-relaxed whitespace-pre-wrap">
                  {myTeamData.project.description}
                </p>
              </Card>

              <Card className="lg:col-span-7 p-5 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-primary-container text-primary flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </span>
                  <h2 className="font-headline text-title-md text-on-surface">Project Abstract</h2>
                </div>
                <div className="p-4 rounded-xl bg-surface-canvas border border-outline-subtle flex-1">
                  <p className="font-body text-body-md text-on-surface leading-relaxed whitespace-pre-wrap">
                    {myTeamData.project.abstract}
                  </p>
                </div>
              </Card>
            </div>

            {(() => {
              const verHistory = (db.project_verification_history ?? [])
                .filter((h) => h.project_id === myTeamData.project!.id)
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
              return (
                <Card className="p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-[10px] uppercase tracking-wider text-primary">Verification Audit Trail</p>
                      <h2 className="font-headline text-title-md text-on-surface">Accept &amp; Rejection History</h2>
                    </div>
                    <Badge tone="neutral">{verHistory.length} Event(s)</Badge>
                  </div>
                  {verHistory.length === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-muted">No verification events recorded yet.</p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {verHistory.map((h) => {
                        const tone =
                          h.event_type === 'verified'
                            ? 'success'
                            : h.event_type === 'rejected'
                            ? 'error'
                            : h.event_type === 'resubmitted'
                            ? 'primary'
                            : 'warning';
                        const label =
                          h.event_type === 'verified'
                            ? 'Accepted / Verified'
                            : h.event_type === 'rejected'
                            ? 'Rejected / Revision Requested'
                            : h.event_type === 'resubmitted'
                            ? 'Resubmitted Idea'
                            : 'Submitted';
                        return (
                          <div key={h.id} className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone={tone}>{label}</Badge>
                                <span className="font-label text-body-sm font-bold text-on-surface">{h.actor_name}</span>
                                <span className="font-label text-[11px] text-on-surface-muted uppercase">({h.actor_role})</span>
                              </div>
                              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                                {formatDateTime(h.created_at)}
                              </span>
                            </div>
                            <p className="font-body text-[12px] text-on-surface">
                              <strong>Idea:</strong> {h.project_title}
                              {h.project_type ? ` • ${h.project_type}` : ''}
                              {h.theme ? ` • ${h.theme}` : ''}
                            </p>
                            {h.remarks && (
                              <p className="font-body text-[12px] text-on-surface-muted">
                                <strong>Remarks:</strong> {h.remarks}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })()}
            {(() => {
              const myPapers = (db.paper_publications ?? []).filter((p) => p.team_id === myTeamData.team.id);
              return (
                <Card className="p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-[10px] uppercase tracking-wider text-primary">Research Deliverable</p>
                      <h2 className="font-headline text-title-md text-on-surface">Paper Publication</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPaperId(null);
                        setPaperTitle('');
                        setPaperVenue('');
                        setPaperType('Conference');
                        setPaperStatus('Submitted');
                        setPaperDoi('');
                        setPaperDate('');
                        setPaperModalOpen(true);
                      }}
                      className={BTN_PRIMARY}
                    >
                      <PlusCircle className="w-4 h-4" /> Add Paper Publication
                    </button>
                  </div>
                  {myPapers.length === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-muted">
                      No paper publication submitted yet. Add your conference/journal paper details for reviewer verification.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {myPapers.map((p) => (
                        <div key={p.id} className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="primary">{p.publication_type}</Badge>
                              <Badge tone="neutral">{p.publication_status}</Badge>
                            </div>
                            <Badge tone={p.verification_status === 'verified' ? 'success' : p.verification_status === 'rejected' ? 'error' : 'warning'}>
                              {p.verification_status === 'verified' ? 'Verified by Reviewer' : p.verification_status === 'rejected' ? 'Revision Requested' : 'Pending Verification'}
                            </Badge>
                          </div>
                          <p className="font-headline text-title-md text-on-surface">{p.paper_title}</p>
                          <p className="font-body text-[12px] text-on-surface-muted">{p.journal_or_conference}</p>
                          {p.doi_or_link && (
                            <p className="font-mono text-[11px] text-primary break-all">{p.doi_or_link}</p>
                          )}
                          {p.reviewer_remarks && (
                            <p className="font-body text-[12px] text-on-surface bg-white px-2.5 py-1.5 rounded-lg border border-outline-subtle">
                              <strong>Reviewer Remarks:</strong> {p.reviewer_remarks}
                            </p>
                          )}
                          {p.verification_status !== 'verified' && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPaperId(p.id);
                                  setPaperTitle(p.paper_title);
                                  setPaperVenue(p.journal_or_conference);
                                  setPaperType(p.publication_type);
                                  setPaperStatus(p.publication_status);
                                  setPaperDoi(p.doi_or_link);
                                  setPaperDate(p.published_date ?? '');
                                  setPaperModalOpen(true);
                                }}
                                className={BTN_OUTLINE}
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Edit / Resubmit
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })()}
          </div>
        ) : myMembership?.is_leader && !myTeamData.team.is_finalized ? (
          <EmptyState
            icon={<Lock className="w-5 h-5" />}
            title="Finalize Your Team Before Creating a Project"
            description={
              myTeamData.members.length < 2
                ? `Your team currently has ${myTeamData.members.length} member. Share your Team ID (${myTeamData.team.team_code}) so at least one more student joins, then click "Finalize Team" inside Team Formation.`
                : 'You now have at least 2 members! Go to Team Formation and click "Finalize Team" to lock membership and unlock project creation.'
            }
            action={
              <button type="button" onClick={() => setActiveView('team-formation')} className={BTN_PRIMARY}>
                Go to Team Formation
              </button>
            }
          />
        ) : myMembership?.is_leader ? (
          <Card className="p-5 sm:p-6 flex flex-col gap-4 max-w-3xl">
            <div>
              <Badge tone="warning">Project Not Created</Badge>
              <h1 className="font-headline text-headline-lg text-on-surface mt-1.5">Create Project</h1>
              <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
                Submit your project details for reviewer verification{myTeamData.team.final_team_id ? ` under Team ID ${myTeamData.team.final_team_id}` : ''}.
              </p>
            </div>
            <form onSubmit={handleCreateProject} className="flex flex-col gap-3.5">
              {creatingProject && <AppBrandLoader variant="verify" overlay />}
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Title *</span>
                <input required placeholder="Enter a clear, descriptive project title" value={projTitle} onChange={(e) => setProjTitle(e.target.value)} className={INPUT_CLS} />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Category *</span>
                  <select value={projType} onChange={(e) => setProjType(e.target.value)} className={INPUT_CLS}>
                    <option value="Software">Software</option>
                    <option value="Hardware">Hardware</option>
                    <option value="Software + Hardware (IoT)">Software + Hardware (IoT)</option>
                    <option value="Design / Service Innovation">Design / Service Innovation</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Theme *</span>
                  <input required placeholder="e.g., Smart Cities, MedTech, AI" value={projTheme} onChange={(e) => setProjTheme(e.target.value)} className={INPUT_CLS} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Domain</span>
                  <input placeholder="e.g., IoT & Sustainability" value={projDomain} onChange={(e) => setProjDomain(e.target.value)} className={INPUT_CLS} />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Description *</span>
                <textarea required rows={3} placeholder="Summarize the problem statement and solution approach" value={projDesc} onChange={(e) => setProjDesc(e.target.value)} className={INPUT_CLS} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Abstract *</span>
                <textarea required rows={6} placeholder="Detailed overview, methodology, novelty, and SDG impact" value={projAbstract} onChange={(e) => setProjAbstract(e.target.value)} className={INPUT_CLS} />
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <button type="submit" disabled={creatingProject} className={BTN_PRIMARY}>
                  <Send className="w-4 h-4" /> {creatingProject ? 'Submitting...' : 'Project Request for Verification'}
                </button>
                <button
                  type="button"
                  disabled={creatingProject}
                  onClick={(e) => void handleCreateProject(e, true)}
                  className={BTN_OUTLINE}
                >
                  <FileText className="w-4 h-4" /> Save as Draft
                </button>
              </div>
            </form>
          </Card>
        ) : (
          <EmptyState icon={<FolderOpen className="w-5 h-5" />} title="Project Not Created Yet" description="Your Team Leader can create the project from this page." />
        )
      )}

      {/* ==================== REVIEWS & MARKS (Published Only + Replace/Delete Confirmation) ==================== */}
      {activeView === 'reviews' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Four-Stage Evaluation"
            title="Reviews, Marks Split-Up & Signed PDFs"
            subtitle={`Roll No: ${myStudent?.roll_number ?? '—'}${myTeamData?.team.final_team_id ? ` • Team ID: ${myTeamData.team.final_team_id}` : ''}`}
            actions={<ViewToggle mode={reviewsViewMode} onChange={setReviewsViewMode} />}
          />
          {publishedStageRows.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="No published reviews yet"
              description="Once your reviewer publishes a review schedule or marks, it will appear here for document upload and mark viewing."
            />
          ) : reviewsViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {publishedStageRows.map(({ stage, schedule, evaluation, myMark, submissions }) => {
                const slots = stage.required_files ?? ['Review PDF'];
                const allVerified = submissions.length > 0 && slots.every((lbl) => {
                  const sub = submissions.find((s) => s.document_label === lbl) ?? (lbl === 'Review PDF' ? submissions[0] : undefined);
                  return sub?.status === 'verified';
                });
                const latestVerifiedSub = submissions.find((s) => s.status === 'verified' && s.verified_at);
                return (
                  <Card key={stage.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3.5">
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1.5 min-w-0">
                          <Badge tone="primary" className="self-start">{stage.name}</Badge>
                          <h2 className="font-headline text-title-md text-on-surface">{stage.name} — {stage.subtitle}</h2>
                          <p className="font-body text-[12px] text-on-surface-muted flex items-center gap-1.5">
                            <CalendarDays className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span>
                              {schedule
                                ? `${formatDate(schedule.scheduled_date)} • ${schedule.venue}`
                                : 'Schedule not published yet'}
                            </span>
                          </p>
                        </div>
                        <Badge tone={allVerified || myMark ? 'success' : 'warning'}>
                          {allVerified || myMark ? 'Completed' : 'Pending'}
                        </Badge>
                      </div>

                      <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-wrap items-center gap-2">
                        {slots.map((lbl) => {
                          const existing = submissions.find((s) => s.document_label === lbl) ?? (lbl === 'Review PDF' ? submissions[0] : undefined);
                          return (
                            <span
                              key={lbl}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-label border ${
                                existing?.status === 'verified'
                                  ? 'bg-success-container text-on-success-container border-success/20'
                                  : existing
                                  ? 'bg-primary-container text-primary border-primary/20'
                                  : 'bg-warning-container/70 text-on-warning-container border-warning/25'
                              }`}
                            >
                              <FileText className="w-3 h-3" />
                              {lbl}: {existing ? (existing.status === 'verified' ? 'Verified' : 'Uploaded') : 'Missing'}
                            </span>
                          );
                        })}
                      </div>

                      <div className={`p-3 rounded-xl border ${allVerified ? 'bg-success-container/40 border-success/25' : 'bg-surface-canvas border-outline-subtle'}`}>
                        <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Reviewer Verification</p>
                        <p className={`font-label text-body-sm font-bold mt-0.5 ${allVerified ? 'text-success' : 'text-on-warning-container'}`}>
                          {allVerified
                            ? `Verified • ${formatDate(latestVerifiedSub?.verified_at)}`
                            : evaluation?.status === 'draft'
                            ? 'Marks Entered (Awaiting Publish)'
                            : myMark
                            ? `Marks Published (${myMark.marks_obtained} / ${myMark.max_marks})`
                            : 'Pending'}
                        </p>
                      </div>

                      {myMark && (
                        <CriteriaScoreBreakdown stage={stage} criteriaScores={myMark.criteria_scores} total={Number(myMark.marks_obtained)} maxMarks={Number(myMark.max_marks)} />
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-outline-subtle flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-on-surface-muted">
                        {myMark ? `Score: ${myMark.marks_obtained} / ${myMark.max_marks}` : `Max: ${getStageMaxMarks(stage)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUploadSlot(slots[0] ?? 'Review PDF');
                          setActiveReviewModalStageId(stage.id);
                        }}
                        className="inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline"
                      >
                        Open Details &amp; Upload <ArrowRight className="w-3.5 h-3.5" />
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
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Schedule</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Venue</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Marks</th>
                    <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {publishedStageRows.map(({ stage, schedule, myMark }) => (
                    <tr key={stage.id}>
                      <td className="px-4 py-3 font-label text-body-sm font-bold">{stage.name}</td>
                      <td className="px-4 py-3 font-body text-[12px] tabular-nums">{schedule ? `${formatDate(schedule.scheduled_date)} (${schedule.start_time} – ${schedule.end_time})` : 'Not Published'}</td>
                      <td className="px-4 py-3 font-body text-[12px]">{schedule?.venue ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-mono-sm text-primary">{myMark ? `${myMark.marks_obtained} / ${myMark.max_marks}` : `— / ${getStageMaxMarks(stage)}`}</td>
                      <td className="px-4 py-3"><Badge tone={myMark ? 'success' : 'neutral'}>{myMark ? 'Published' : 'Scheduled'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== ATTENDANCE ==================== */}
      {activeView === 'attendance' && (
        <div className="flex flex-col gap-4">
          <SectionHeader eyebrow="Review Attendance" title="Individual Attendance Record" actions={<Badge tone="success">{attendanceCompleted.length > 0 ? `${attendancePct}% (${presentCount}/${attendanceCompleted.length})` : 'No records yet'}</Badge>} />
          <Card className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-canvas border-b border-outline-subtle">
                <tr>
                  <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Stage</th>
                  <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Date</th>
                  <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Remarks</th>
                  <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-subtle">
                {stageRows.map(({ stage, schedule, attendance }) => (
                  <tr key={stage.id}>
                    <td className="px-4 py-3 font-label text-body-sm font-bold">{stage.name}</td>
                    <td className="px-4 py-3 font-body text-[12px] tabular-nums">{formatDate(attendance?.review_date ?? schedule?.scheduled_date)}</td>
                    <td className="px-4 py-3 font-body text-[12px] text-on-surface-muted">{attendance?.remarks || '—'}</td>
                    <td className="px-4 py-3">
                      <Badge tone={attendance?.status === 'present' ? 'success' : attendance?.status === 'absent' ? 'error' : attendance?.status === 'excused' ? 'warning' : 'neutral'}>
                        {attendance ? attendance.status : 'Not Started'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* ==================== INSTRUCTIONS ==================== */}
      {activeView === 'instructions' && (
        <div className="flex flex-col gap-4">
          <SectionHeader eyebrow="Faculty Directives" title="Reviewer Instructions" actions={<ViewToggle mode={instructionsViewMode} onChange={setInstructionsViewMode} />} />
          {myInstructions.length === 0 ? (
            <EmptyState icon={<Megaphone className="w-5 h-5" />} title="No instructions yet" description="Instructions issued by your reviewer or admin will appear here." />
          ) : instructionsViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myInstructions.map((ins) => (
                <Card key={ins.id} className="p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={ins.priority === 'urgent' ? 'error' : ins.priority === 'high' ? 'warning' : 'primary'}>
                        {ins.priority}
                      </Badge>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted tabular-nums">
                        <CalendarDays className="w-3.5 h-3.5" /> Due: {formatDate(ins.due_date)}
                      </span>
                    </div>
                    <h2 className="font-headline text-title-md text-on-surface">{ins.title}</h2>
                    <p className="font-body text-body-sm text-on-surface-muted leading-relaxed">{ins.content}</p>
                  </div>
                  <div className="pt-3 border-t border-outline-subtle flex items-center justify-between gap-2">
                    <Badge tone={ins.is_acknowledged ? 'success' : 'warning'}>
                      {ins.is_acknowledged ? 'Acknowledged' : 'Action Required'}
                    </Badge>
                    {!ins.is_acknowledged && (
                      <button
                        type="button"
                        onClick={async () => { await acknowledgeInstruction(ins.id); await refresh(); }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-label text-[11px] hover:bg-on-primary-container transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Acknowledge
                      </button>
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
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Title</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Priority</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Due</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {myInstructions.map((ins) => (
                    <tr key={ins.id}>
                      <td className="px-4 py-2.5"><p className="font-label text-body-sm font-bold">{ins.title}</p><p className="text-[12px] text-on-surface-muted">{ins.content}</p></td>
                      <td className="px-4 py-2.5"><Badge tone="primary">{ins.priority}</Badge></td>
                      <td className="px-4 py-2.5 text-[12px] tabular-nums">{formatDate(ins.due_date)}</td>
                      <td className="px-4 py-2.5">{ins.is_acknowledged ? <Badge tone="success">Acknowledged</Badge> : <button type="button" onClick={async () => { await acknowledgeInstruction(ins.id); await refresh(); }} className="font-label text-label-sm text-primary hover:underline">Acknowledge</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== TASKS ==================== */}
      {activeView === 'tasks' && (
        <div className="flex flex-col gap-4">
          <SectionHeader eyebrow="Deliverables" title="Assigned Tasks" actions={<ViewToggle mode={tasksViewMode} onChange={setTasksViewMode} />} />
          {myTasks.length === 0 ? (
            <EmptyState icon={<CheckSquare className="w-5 h-5" />} title="No tasks assigned" description="Tasks assigned to your team by your reviewer will appear here." />
          ) : tasksViewMode === 'card' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myTasks.map((t) => {
                const done = t.status === 'completed';
                return (
                  <Card key={t.id} className={`p-4 sm:p-5 flex flex-col justify-between gap-3 ${done ? 'bg-surface-canvas/60' : ''}`}>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={t.priority === 'urgent' ? 'error' : t.priority === 'high' ? 'warning' : 'primary'}>
                          {t.priority}
                        </Badge>
                        <Badge tone={done ? 'success' : 'warning'}>{done ? 'Completed' : t.status.replace('_', ' ')}</Badge>
                      </div>
                      <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={async () => { await updateTaskStatus(t.id, done ? 'in_progress' : 'completed'); await refresh(); }}
                          className="mt-1 rounded-sm border-outline text-primary"
                        />
                        <div className="min-w-0">
                          <p className={`font-headline text-title-md ${done ? 'line-through text-on-surface-muted' : 'text-on-surface'}`}>{t.title}</p>
                          <p className="font-body text-body-sm text-on-surface-muted mt-1 leading-relaxed">{t.description}</p>
                        </div>
                      </label>
                    </div>
                    <div className="flex items-center justify-between pt-2.5 border-t border-outline-subtle">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted tabular-nums">
                        <CalendarDays className="w-3.5 h-3.5" /> Due: {formatDate(t.due_date)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => { await updateTaskStatus(t.id, done ? 'in_progress' : 'completed'); await refresh(); }}
                        className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                          done ? 'bg-surface border border-outline text-on-surface-muted hover:text-primary' : 'bg-primary-container text-primary hover:bg-primary hover:text-on-primary'
                        }`}
                      >
                        {done ? 'Reopen' : 'Mark Done'}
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
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Done</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Task</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Due</th>
                    <th className="px-4 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {myTasks.map((t) => {
                    const done = t.status === 'completed';
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5"><input type="checkbox" checked={done} onChange={async () => { await updateTaskStatus(t.id, done ? 'in_progress' : 'completed'); await refresh(); }} className="rounded-sm border-outline text-primary" /></td>
                        <td className="px-4 py-2.5 font-label text-body-sm font-bold">{t.title}</td>
                        <td className="px-4 py-2.5 text-[12px] tabular-nums">{formatDate(t.due_date)}</td>
                        <td className="px-4 py-2.5"><Badge tone={done ? 'success' : 'warning'}>{done ? 'Completed' : t.status.replace('_', ' ')}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* ==================== REVIEW UPLOADS (Preview All Review PDFs) ==================== */}
      {activeView === 'uploads' && (
        <div className="flex flex-col gap-4">
          <SectionHeader
            eyebrow="Submitted Documents"
            title="Review Uploads"
            subtitle="View and preview all PDFs uploaded across each published review."
          />
          {!myTeamData ? (
            <EmptyState icon={<FileText className="w-5 h-5" />} title="No Team Yet" description="Create or join a team to see uploaded review files." />
          ) : (() => {
            const teamSubs = db.submissions.filter((s) => s.team_id === myTeamData.team.id);
            if (teamSubs.length === 0) {
              return (
                <EmptyState
                  icon={<FileText className="w-5 h-5" />}
                  title="No Review PDFs Uploaded Yet"
                  description="Upload your review documents from Reviews & Marks."
                  action={<button type="button" onClick={() => setActiveView('reviews')} className={BTN_PRIMARY}>Go to Reviews &amp; Marks</button>}
                />
              );
            }
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {stages.map((stg) => {
                  const stgSubs = teamSubs.filter((s) => s.stage_id === stg.id);
                  if (stgSubs.length === 0) return null;
                  return (
                    <Card key={stg.id} className="p-4 sm:p-5 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-subtle">
                        <div>
                          <Badge tone="primary">{stg.name}</Badge>
                          <h2 className="font-headline text-title-md text-on-surface mt-1">{stg.subtitle}</h2>
                        </div>
                        <Badge tone="neutral">{stgSubs.length} File(s)</Badge>
                      </div>
                      <div className="flex flex-col gap-2.5">
                        {stgSubs.map((sub) => (
                          <div key={sub.id} className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="font-label text-[11px] uppercase text-on-surface-muted">{sub.document_label}</p>
                              <p className="font-mono text-[12px] text-primary font-semibold truncate">{sub.file_name}</p>
                              <p className="font-body text-[11px] text-on-surface-muted">{formatDateTime(sub.uploaded_at)}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Badge tone={sub.status === 'verified' ? 'success' : sub.status === 'resubmission_requested' ? 'error' : 'warning'}>
                                {sub.status === 'pending_verification' ? 'Pending' : sub.status.replace(/_/g, ' ')}
                              </Badge>
                              <button type="button" onClick={() => void openPdfPreview(sub.file_path, sub.file_name)} className={BTN_OUTLINE}>
                                <Eye className="w-3.5 h-3.5" /> Preview
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* ==================== SDG SUBMISSION (Matches 1st Pasted Image) ==================== */}
      {activeView === 'sdg' && (
        <div className="flex flex-col gap-4">
          <div>
            <h1 className="font-headline text-headline-lg text-primary">SDG Submission</h1>
            <p className="font-body text-body-sm text-on-surface-muted mt-0.5">
              Map your capstone project to a UN Sustainable Development Goal and upload supporting justification.
            </p>
          </div>
          {!myTeamData ? (
            <EmptyState icon={<Globe className="w-5 h-5" />} title="Form a Team First" description="Create or join a team before submitting your SDG record." />
          ) : (() => {
            const mySdgs = (db.sdg_submissions ?? []).filter((s) => s.team_id === myTeamData.team.id);
            const UN_SDGS = [
              'SDG 1: No Poverty',
              'SDG 2: Zero Hunger',
              'SDG 3: Good Health and Well-Being',
              'SDG 4: Quality Education',
              'SDG 5: Gender Equality',
              'SDG 6: Clean Water and Sanitation',
              'SDG 7: Affordable and Clean Energy',
              'SDG 8: Decent Work and Economic Growth',
              'SDG 9: Industry, Innovation and Infrastructure',
              'SDG 10: Reduced Inequalities',
              'SDG 11: Sustainable Cities and Communities',
              'SDG 12: Responsible Consumption and Production',
              'SDG 13: Climate Action',
              'SDG 14: Life Below Water',
              'SDG 15: Life on Land',
              'SDG 16: Peace, Justice and Strong Institutions',
              'SDG 17: Partnerships for the Goals',
            ];
            const selectedGoal = sdgGoals[0] || 'SDG 9: Industry, Innovation and Infrastructure';
            return (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <Card className="lg:col-span-6 p-5 flex flex-col gap-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!sdgSummary.trim()) {
                        notify('Please enter the SDG Impact Description.', 'error');
                        return;
                      }
                      setUploadingSdg(true);
                      try {
                        await uploadSdgSubmission(session, myTeamData.team.id, {
                          sdgGoals: [selectedGoal],
                          title: sdgTitle.trim() || selectedGoal,
                          summary: sdgSummary,
                          file: sdgFile,
                        });
                        setSdgTitle('');
                        setSdgSummary('');
                        setSdgFile(null);
                        await refresh();
                        notify('SDG record submitted!', 'success');
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'SDG submission failed.', 'error');
                      } finally {
                        setUploadingSdg(false);
                      }
                    }}
                    className="flex flex-col gap-4"
                  >
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[13px] font-bold text-on-surface">Select UN SDG</span>
                      <select
                        value={selectedGoal}
                        onChange={(e) => setSdgGoals([e.target.value])}
                        className={INPUT_CLS}
                      >
                        {UN_SDGS.map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[13px] font-bold text-on-surface">SDG Impact Description</span>
                      <textarea
                        rows={3}
                        required
                        value={sdgSummary}
                        onChange={(e) => setSdgSummary(e.target.value)}
                        placeholder="Explain how your project contributes to the selected SDG targets..."
                        className={INPUT_CLS}
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-[13px] font-bold text-on-surface">Alignment Notes / Metrics (Optional)</span>
                      <input
                        value={sdgTitle}
                        onChange={(e) => setSdgTitle(e.target.value)}
                        placeholder="e.g. Target 9.c — Affordable ICT access"
                        className={INPUT_CLS}
                      />
                    </label>

                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-[12px] font-bold text-primary">Supporting Document (Optional PDF/Image)</span>
                      <label className="p-3.5 rounded-xl border border-dashed border-outline bg-surface-canvas flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:border-primary transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                            <CloudUpload className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-label text-body-sm font-bold text-on-surface truncate">
                              {sdgFile ? sdgFile.name : 'Choose file to upload'}
                            </p>
                            <p className="font-body text-[11px] text-on-surface-muted">.pdf,.png,.jpg,.jpeg • Max 15 MB</p>
                          </div>
                        </div>
                        <span className={BTN_OUTLINE}>Browse File</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/*"
                          onChange={(e) => setSdgFile(e.target.files?.[0] ?? null)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <button type="submit" disabled={uploadingSdg} className={`${BTN_PRIMARY} w-full py-2.5`}>
                      <Send className="w-4 h-4" /> {uploadingSdg ? 'Submitting...' : 'Submit SDG Record'}
                    </button>
                  </form>
                </Card>

                <Card className="lg:col-span-6 p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Globe className="w-5 h-5 text-primary shrink-0" />
                    <h2 className="font-headline text-title-md text-on-surface">Submitted SDG Records</h2>
                  </div>
                  {mySdgs.length === 0 ? (
                    <p className="font-body text-body-sm text-on-surface-muted">No SDG submissions yet.</p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {mySdgs.map((sdg) => (
                        <div key={sdg.id} className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1">
                              {sdg.sdg_goals.map((g) => (
                                <Badge key={g} tone="primary">{g}</Badge>
                              ))}
                            </div>
                            {sdg.file_path && (
                              <button type="button" onClick={() => void openPdfPreview(sdg.file_path, sdg.file_name)} className={BTN_OUTLINE}>
                                <Eye className="w-3.5 h-3.5" /> Preview
                              </button>
                            )}
                          </div>
                          {sdg.title && <p className="font-label text-body-sm font-bold text-on-surface">{sdg.title}</p>}
                          <p className="font-body text-[12px] text-on-surface-muted">{sdg.summary}</p>
                          {sdg.file_name && <p className="font-mono text-[11px] text-primary truncate">{sdg.file_name}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            );
          })()}
        </div>
      )}

      {/* ==================== PAPER PUBLICATION ==================== */}
      {activeView === 'papers' && <PaperPublicationsPage role="student" />}

      {activeView === 'notifications' && <NotificationsPage heading="Student Notifications" onNavigateNotification={handleNotificationNavigate} />}
      {activeView === 'profile' && <ProfilePage />}
      {activeView === 'support' && <SupportTicketsPage initialTicketId={focusedTicketId} />}

      {/* Other-Dept Member Request Pop-up Modal */}
      <Modal
        open={extModalOpen}
        onClose={() => setExtModalOpen(false)}
        title="Request Other-Department Student"
        subtitle="Add up to 2 students from other departments before finalizing your team. Your reviewer must approve."
      >
        {myTeamData && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setRequestingExt(true);
              try {
                await requestOtherDeptMember({
                  teamId: myTeamData.team.id,
                  studentName: extName,
                  rollNumber: extRoll,
                  department: extDept,
                  email: extEmail,
                  phone: '',
                  semester: extSem,
                  section: extSec,
                });
                setExtName('');
                setExtRoll('');
                setExtDept('');
                setExtEmail('');
                setExtPhone('');
                setExtSec('');
                setExtModalOpen(false);
                await refresh();
                notify('Other-department student request sent to your reviewer!', 'success');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Request failed.', 'error');
              } finally {
                setRequestingExt(false);
              }
            }}
            className="flex flex-col gap-3"
          >
            <input required value={extName} onChange={(e) => setExtName(e.target.value)} placeholder="Student Full Name *" className={INPUT_CLS} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required value={extRoll} onChange={(e) => setExtRoll(e.target.value)} placeholder="Roll Number *" className={INPUT_CLS} />
              <input required value={extDept} onChange={(e) => setExtDept(e.target.value)} placeholder="Department (e.g., CSE, ECE) *" className={INPUT_CLS} />
            </div>
            <input type="email" required value={extEmail} onChange={(e) => setExtEmail(e.target.value)} placeholder="Institutional Email *" className={INPUT_CLS} />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={1} max={8} value={extSem} onChange={(e) => setExtSem(Number(e.target.value))} placeholder="Semester" className={INPUT_CLS} />
              <input value={extSec} onChange={(e) => setExtSec(e.target.value)} placeholder="Section (optional)" className={INPUT_CLS} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExtModalOpen(false)} className={BTN_OUTLINE}>Cancel</button>
              <button type="submit" disabled={requestingExt} className={BTN_PRIMARY}>
                <UserPlus className="w-4 h-4" /> {requestingExt ? 'Sending...' : 'Send Request to Reviewer'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Review Details & Upload Pop-Up Modal (matches 3rd pasted image) */}
      {(() => {
        const modalRow = activeReviewModalStageId
          ? publishedStageRows.find((r) => r.stage.id === activeReviewModalStageId) ?? null
          : null;
        if (!modalRow) return null;
        const { stage, schedule, evaluation, myMark, submissions } = modalRow;
        const slots = stage.required_files ?? ['Review PDF'];
        const allVerified = submissions.length > 0 && slots.every((lbl) => {
          const sub = submissions.find((s) => s.document_label === lbl) ?? (lbl === 'Review PDF' ? submissions[0] : undefined);
          return sub?.status === 'verified';
        });
        const latestVerifiedSub = submissions.find((s) => s.status === 'verified' && s.verified_at);
        const canUpload = Boolean(myTeamData && myTeamData.team.is_finalized && myTeamData.project?.verification_status === 'verified');
        const mySdgs = myTeamData ? (db.sdg_submissions ?? []).filter((s) => s.team_id === myTeamData.team.id) : [];
        const attachedSdg = mySdgs.find((s) => (s.attached_stage_ids ?? []).includes(stage.id));
        const resolveTemplateForSlot = (slotLabel: string) => {
          const allTmpls = db.review_templates ?? [];
          const normalized = slotLabel.replace(/\s*\((required|optional)\)\s*$/i, '').trim();
          const explicitId = stage.file_templates?.[slotLabel] ?? stage.file_templates?.[normalized];
          if (explicitId) {
            const found = allTmpls.find((t) => t.id === explicitId);
            if (found) return found;
          }
          const lower = normalized.toLowerCase();
          return (
            allTmpls.find((t) => t.stage_id === stage.id && t.document_label.trim().toLowerCase() === lower) ??
            allTmpls.find((t) => !t.stage_id && t.document_label.trim().toLowerCase() === lower) ??
            (lower === 'review pdf' ? allTmpls.find((t) => t.stage_id === stage.id) : undefined)
          );
        };
        const stageTemplates = (db.review_templates ?? []).filter(
          (t) => t.stage_id === stage.id || !t.stage_id
        );
        const activeTemplate = resolveTemplateForSlot(selectedUploadSlot);
        const activeSub = submissions.find((s) => s.document_label === selectedUploadSlot) ?? (selectedUploadSlot === 'Review PDF' ? submissions[0] : undefined);
        const upKey = `${stage.id}:${selectedUploadSlot}`;

        return (
          <Modal
            open={Boolean(modalRow)}
            onClose={() => setActiveReviewModalStageId(null)}
            title={`Stage ${stage.stage_number} — ${stage.name} — ${stage.subtitle}`}
            subtitle={schedule ? `Scheduled: ${formatDate(schedule.scheduled_date)} • ${schedule.venue}` : 'Schedule not published yet'}
            maxWidth="max-w-2xl"
          >
            <div className="flex flex-col gap-4">
              {/* Reviewer Verification Box */}
              <div className={`p-3.5 rounded-xl border ${allVerified ? 'bg-success-container/40 border-success/25' : 'bg-surface-canvas border-outline-subtle'}`}>
                <p className="font-label text-[11px] uppercase text-on-surface-muted">Reviewer Verification</p>
                <p className={`font-label text-body-sm font-bold mt-0.5 ${allVerified ? 'text-success' : 'text-primary'}`}>
                  {allVerified
                    ? `Completed Verification • ${formatDateTime(latestVerifiedSub?.verified_at)}`
                    : myMark
                    ? `Marks Published (${myMark.marks_obtained} / ${myMark.max_marks})`
                    : evaluation?.status === 'draft'
                    ? 'Marks Entered (Awaiting Publish)'
                    : 'Pending Verification'}
                </p>
              </div>

              {/* Attached SDG Submission */}
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-label text-body-sm font-bold text-primary">
                  <Globe className="w-4 h-4" /> Attached SDG Submission
                </div>
                {attachedSdg ? (
                  <div className="p-3 rounded-lg bg-success-container/40 border border-success/25 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-label text-body-sm font-bold text-on-surface">{attachedSdg.title}</p>
                      <p className="font-mono text-[11px] text-primary truncate">{attachedSdg.file_name}</p>
                    </div>
                    <button type="button" onClick={() => void openPdfPreview(attachedSdg.file_path, attachedSdg.file_name)} className={BTN_OUTLINE}>
                      <Eye className="w-3.5 h-3.5" /> Preview SDG
                    </button>
                  </div>
                ) : mySdgs.length === 0 ? (
                  <div className="p-3 rounded-lg bg-warning-container/60 border border-warning/25 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-body text-[12px] text-on-warning-container">
                      Upload your SDG submission separately first, then attach it here.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveReviewModalStageId(null);
                        setActiveView('sdg');
                      }}
                      className={BTN_PRIMARY}
                    >
                      Go to SDG Upload
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        const sdgId = e.target.value;
                        if (!sdgId) return;
                        const sdg = mySdgs.find((x) => x.id === sdgId);
                        if (!sdg) return;
                        try {
                          await attachSdgToStage(sdg.id, stage.id, sdg.attached_stage_ids ?? []);
                          await refresh();
                          notify('SDG submission attached to this review!', 'success');
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Unable to attach SDG.', 'error');
                        }
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">Select an uploaded SDG submission to attach...</option>
                      {mySdgs.map((s) => (
                        <option key={s.id} value={s.id}>{s.title} ({s.sdg_goals.join(', ')})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Required Upload Slots */}
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-primary">Required Upload Slots</span>
                  <span className="font-body text-[11px] text-on-surface-muted">Click a slot to upload or view</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {slots.map((lbl) => {
                    const existing = submissions.find((s) => s.document_label === lbl) ?? (lbl === 'Review PDF' ? submissions[0] : undefined);
                    const isSelected = selectedUploadSlot === lbl;
                    const tmpl = resolveTemplateForSlot(lbl);
                    return (
                      <div
                        key={lbl}
                        onClick={() => setSelectedUploadSlot(lbl)}
                        className={`p-3 rounded-xl border cursor-pointer transition-colors flex flex-col gap-1.5 ${
                          isSelected ? 'bg-white border-primary ring-2 ring-primary/15' : 'bg-white border-outline-subtle'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-body-sm font-bold text-on-surface">{lbl}</span>
                          <Badge tone={existing?.status === 'verified' ? 'success' : existing ? 'primary' : 'warning'}>
                            {existing ? (existing.status === 'verified' ? 'Verified' : 'Uploaded') : 'Missing'}
                          </Badge>
                        </div>
                        <p className="font-body text-[11px] text-on-surface-muted truncate">
                          {existing ? existing.file_name : 'Missing — click to upload'}
                        </p>
                        {tmpl && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openPdfPreview(tmpl.file_path, tmpl.file_name);
                            }}
                            className="self-start inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline"
                          >
                            <Eye className="w-3 h-3" /> View Template: {tmpl.title}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Stage Templates (always accessible if uploaded for this stage or general) */}
              {stageTemplates.length > 0 && (
                <div className="p-3 rounded-xl bg-primary-container/25 border border-primary/20 flex flex-col gap-2">
                  <span className="font-label text-[11px] uppercase tracking-wider text-primary font-bold">
                    Available Templates ({stageTemplates.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {stageTemplates.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void openPdfPreview(t.file_path, t.file_name)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-primary/30 text-primary font-label text-[12px] hover:bg-primary-container/50 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" /> {t.title} ({t.document_label})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Upload / Manage Selected Slot */}
              {!canUpload ? (
                <div className="p-3 rounded-xl bg-warning-container/60 border border-warning/25 text-[12px] text-on-warning-container">
                  {!myTeamData?.team.is_finalized
                    ? 'Finalize your team & create your project to unlock PDF uploads.'
                    : !myTeamData?.project
                    ? 'Create your project and wait for reviewer confirmation to unlock PDF uploads.'
                    : 'Waiting for your reviewer to verify & confirm your project.'}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label text-body-sm font-bold text-on-surface">
                      Upload {selectedUploadSlot} PDF (Max 15 MB)
                    </span>
                    {activeTemplate && (
                      <button
                        type="button"
                        onClick={() => void openPdfPreview(activeTemplate.file_path, activeTemplate.file_name)}
                        className={BTN_OUTLINE}
                      >
                        <Eye className="w-3.5 h-3.5" /> View Template
                      </button>
                    )}
                  </div>

                  {activeSub ? (
                    <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[12px] text-primary font-semibold truncate">{activeSub.file_name}</p>
                        <p className="font-body text-[11px] text-on-surface-muted">{formatDateTime(activeSub.uploaded_at)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeSub.status !== 'verified' && (
                          <>
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-container text-primary font-label text-[11px] cursor-pointer">
                              <RefreshCw className="w-3.5 h-3.5" /> Replace
                              <input
                                type="file"
                                accept="application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) setPendingReplace({ existing: activeSub, stageId: stage.id, stageNumber: stage.stage_number, docLabel: selectedUploadSlot, file: f });
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button type="button" onClick={() => setPendingDelete(activeSub)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-error-container text-error font-label text-[11px]">
                              <Trash2 className="w-3.5 h-3.5" /> Delete
                            </button>
                          </>
                        )}
                        <button type="button" onClick={() => void openPdfPreview(activeSub.file_path, activeSub.file_name)} className={BTN_OUTLINE}>
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="p-4 rounded-xl border-2 border-dashed border-outline bg-surface-canvas flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:border-primary transition-colors">
                      {uploadingKey === upKey && <AppBrandLoader variant="upload" overlay />}
                      <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                          <CloudUpload className="w-5 h-5" />
                        </span>
                        <div>
                          <p className="font-label text-body-sm font-bold text-on-surface">Choose file to upload</p>
                          <p className="font-body text-[11px] text-on-surface-muted">application/pdf, .pdf • Max 15 MB</p>
                        </div>
                      </div>
                      <span className={BTN_PRIMARY}>{uploadingKey === upKey ? 'Uploading...' : 'Browse & Upload PDF'}</span>
                      <input
                        type="file"
                        accept="application/pdf"
                        className="hidden"
                        disabled={uploadingKey === upKey}
                        onChange={(e) => {
                          void handlePdfUpload(stage.id, stage.stage_number, selectedUploadSlot, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

      <Modal
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        title={
          myTeamData?.project?.verification_status === 'rejected'
            ? 'Submit New Project Idea for Verification'
            : editRequestVerify
            ? 'Request Project Verification'
            : 'Edit Project Details'
        }
        subtitle={`Team ID: ${myTeamData?.team.final_team_id ?? myTeamData?.team.team_code ?? ''}`}
        maxWidth="max-w-2xl"
      >
        {myTeamData?.project?.verification_status === 'rejected' && (
          <div className="mb-3 p-3 rounded-xl bg-error-container/60 border border-error/25 text-[12px] text-error">
            Your previous project idea was rejected. Please re-enter all project details cleanly before submitting for verification.
          </div>
        )}
        <form onSubmit={handleSaveProject} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Title *</span>
            <input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className={INPUT_CLS} placeholder="Project Title" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Category *</span>
              <select value={editType} onChange={(e) => setEditType(e.target.value)} className={INPUT_CLS}>
                <option value="Software">Software</option>
                <option value="Hardware">Hardware</option>
                <option value="Software + Hardware (IoT)">Software + Hardware (IoT)</option>
                <option value="Design / Service Innovation">Design / Service Innovation</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Theme *</span>
              <input required value={editTheme} onChange={(e) => setEditTheme(e.target.value)} className={INPUT_CLS} placeholder="e.g., Smart Cities, MedTech" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] uppercase text-on-surface-muted">Domain</span>
              <input value={editDomain} onChange={(e) => setEditDomain(e.target.value)} className={INPUT_CLS} placeholder="Domain" />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Description *</span>
            <textarea required rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className={INPUT_CLS} placeholder="Project Description" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Project Abstract *</span>
            <textarea required rows={6} value={editAbstract} onChange={(e) => setEditAbstract(e.target.value)} className={INPUT_CLS} placeholder="Project Abstract" />
          </label>
          <label className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-canvas border border-outline-subtle cursor-pointer">
            <input
              type="checkbox"
              checked={editRequestVerify || myTeamData?.project?.verification_status === 'rejected'}
              disabled={myTeamData?.project?.verification_status === 'rejected'}
              onChange={(e) => setEditRequestVerify(e.target.checked)}
              className="rounded border-outline text-primary"
            />
            <span className="font-body text-[12px] text-on-surface">
              Submit / Request Reviewer Verification for this project idea
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditProjectOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" className={BTN_PRIMARY}>
              {editRequestVerify || myTeamData?.project?.verification_status === 'rejected'
                ? 'Submit for Verification'
                : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
      <Modal
        open={paperModalOpen}
        onClose={() => setPaperModalOpen(false)}
        title={editingPaperId ? 'Update Paper Publication' : 'Submit Paper Publication'}
        subtitle={`Team: ${myTeamData?.team.team_name ?? ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!myTeamData) return;
            setSavingPaper(true);
            try {
              await submitPaperPublication(session, myTeamData.team.id, {
                id: editingPaperId ?? undefined,
                paper_title: paperTitle,
                journal_or_conference: paperVenue,
                publication_type: paperType,
                publication_status: paperStatus,
                doi_or_link: paperDoi,
                published_date: paperDate || null,
              });
              setPaperModalOpen(false);
              await refresh();
              notify('Paper publication submitted for reviewer verification!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to save paper publication.', 'error');
            } finally {
              setSavingPaper(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <input required value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} placeholder="Paper Title *" className={INPUT_CLS} />
          <input required value={paperVenue} onChange={(e) => setPaperVenue(e.target.value)} placeholder="Journal / Conference Name *" className={INPUT_CLS} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={paperType} onChange={(e) => setPaperType(e.target.value as typeof paperType)} className={INPUT_CLS}>
              <option value="Conference">Conference</option>
              <option value="Journal">Journal</option>
              <option value="Book Chapter">Book Chapter</option>
              <option value="Patent">Patent</option>
              <option value="Preprint">Preprint</option>
            </select>
            <select value={paperStatus} onChange={(e) => setPaperStatus(e.target.value as typeof paperStatus)} className={INPUT_CLS}>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Accepted">Accepted</option>
              <option value="Published">Published</option>
            </select>
          </div>
          <input value={paperDoi} onChange={(e) => setPaperDoi(e.target.value)} placeholder="DOI / Publication Link (optional)" className={INPUT_CLS} />
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Published / Expected Date</span>
            <input type="date" value={paperDate} onChange={(e) => setPaperDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPaperModalOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={savingPaper} className={BTN_PRIMARY}>
              {savingPaper ? 'Submitting...' : 'Submit for Verification'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirmFinalizeOpen}
        title="Finalize Team Membership?"
        description={`Once finalized, membership for "${myTeamData?.team.team_name ?? ''}" (${myTeamData?.members.length ?? 0} members) will be permanently locked.`}
        confirmLabel={finalizingTeam ? 'Finalizing...' : 'Yes, Finalize Team'}
        onCancel={() => setConfirmFinalizeOpen(false)}
        onConfirm={() => void handleFinalizeTeam()}
      >
        <div className="p-3 rounded-md bg-warning-container/60 border border-warning/25 text-[12px] text-on-warning-container space-y-1">
          <p>• New members will no longer be able to join using the Team ID.</p>
          <p>• Current members cannot leave through student actions.</p>
          <p>• Project creation will immediately unlock for the Team Leader.</p>
        </div>
      </ConfirmDialog>
      <Modal
        open={paperModalOpen}
        onClose={() => setPaperModalOpen(false)}
        title={editingPaperId ? 'Update Paper Publication' : 'Submit Paper Publication'}
        subtitle={`Team: ${myTeamData?.team.team_name ?? ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!myTeamData) return;
            setSavingPaper(true);
            try {
              await submitPaperPublication(session, myTeamData.team.id, {
                id: editingPaperId ?? undefined,
                paper_title: paperTitle,
                journal_or_conference: paperVenue,
                publication_type: paperType,
                publication_status: paperStatus,
                doi_or_link: paperDoi,
                published_date: paperDate || null,
              });
              setPaperModalOpen(false);
              await refresh();
              notify('Paper publication submitted for reviewer verification!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to save paper publication.', 'error');
            } finally {
              setSavingPaper(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <input required value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} placeholder="Paper Title *" className={INPUT_CLS} />
          <input required value={paperVenue} onChange={(e) => setPaperVenue(e.target.value)} placeholder="Journal / Conference Name *" className={INPUT_CLS} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={paperType} onChange={(e) => setPaperType(e.target.value as typeof paperType)} className={INPUT_CLS}>
              <option value="Conference">Conference</option>
              <option value="Journal">Journal</option>
              <option value="Book Chapter">Book Chapter</option>
              <option value="Patent">Patent</option>
              <option value="Preprint">Preprint</option>
            </select>
            <select value={paperStatus} onChange={(e) => setPaperStatus(e.target.value as typeof paperStatus)} className={INPUT_CLS}>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Accepted">Accepted</option>
              <option value="Published">Published</option>
            </select>
          </div>
          <input value={paperDoi} onChange={(e) => setPaperDoi(e.target.value)} placeholder="DOI / Publication Link (optional)" className={INPUT_CLS} />
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Published / Expected Date</span>
            <input type="date" value={paperDate} onChange={(e) => setPaperDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPaperModalOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={savingPaper} className={BTN_PRIMARY}>
              {savingPaper ? 'Submitting...' : 'Submit for Verification'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(pendingReplace)}
        title="Replace Uploaded PDF?"
        description={`Are you sure you want to replace "${pendingReplace?.existing.file_name ?? ''}" with "${pendingReplace?.file.name ?? ''}"?`}
        confirmLabel={managingSubmission ? 'Replacing...' : 'Yes, Replace File'}
        onCancel={() => setPendingReplace(null)}
        onConfirm={() => void handleConfirmReplace()}
      >
        <p className="font-body text-body-sm text-on-surface-muted">
          The previous file will be removed and the new PDF will be submitted for reviewer verification.
        </p>
      </ConfirmDialog>
      <Modal
        open={paperModalOpen}
        onClose={() => setPaperModalOpen(false)}
        title={editingPaperId ? 'Update Paper Publication' : 'Submit Paper Publication'}
        subtitle={`Team: ${myTeamData?.team.team_name ?? ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!myTeamData) return;
            setSavingPaper(true);
            try {
              await submitPaperPublication(session, myTeamData.team.id, {
                id: editingPaperId ?? undefined,
                paper_title: paperTitle,
                journal_or_conference: paperVenue,
                publication_type: paperType,
                publication_status: paperStatus,
                doi_or_link: paperDoi,
                published_date: paperDate || null,
              });
              setPaperModalOpen(false);
              await refresh();
              notify('Paper publication submitted for reviewer verification!', 'success');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to save paper publication.', 'error');
            } finally {
              setSavingPaper(false);
            }
          }}
          className="flex flex-col gap-3"
        >
          <input required value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} placeholder="Paper Title *" className={INPUT_CLS} />
          <input required value={paperVenue} onChange={(e) => setPaperVenue(e.target.value)} placeholder="Journal / Conference Name *" className={INPUT_CLS} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={paperType} onChange={(e) => setPaperType(e.target.value as typeof paperType)} className={INPUT_CLS}>
              <option value="Conference">Conference</option>
              <option value="Journal">Journal</option>
              <option value="Book Chapter">Book Chapter</option>
              <option value="Patent">Patent</option>
              <option value="Preprint">Preprint</option>
            </select>
            <select value={paperStatus} onChange={(e) => setPaperStatus(e.target.value as typeof paperStatus)} className={INPUT_CLS}>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Accepted">Accepted</option>
              <option value="Published">Published</option>
            </select>
          </div>
          <input value={paperDoi} onChange={(e) => setPaperDoi(e.target.value)} placeholder="DOI / Publication Link (optional)" className={INPUT_CLS} />
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Published / Expected Date</span>
            <input type="date" value={paperDate} onChange={(e) => setPaperDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPaperModalOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={savingPaper} className={BTN_PRIMARY}>
              {savingPaper ? 'Submitting...' : 'Submit for Verification'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Uploaded PDF?"
        description={`Are you sure you want to permanently delete "${pendingDelete?.file_name ?? ''}"?`}
        confirmLabel={managingSubmission ? 'Deleting...' : 'Yes, Delete File'}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      >
        <p className="font-body text-body-sm text-on-surface-muted">
          You can upload a new PDF for this document slot anytime before it is verified.
        </p>
      </ConfirmDialog>
    </PortalShell>
  );
}
