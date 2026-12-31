import { STORAGE_BUCKET, isSupabaseConfigured, supabase } from '../lib/supabase';
import { getStageMaxMarks, validateCriteriaScores } from '../lib/reviewCriteria';
import type {
  AttendanceStatus,
  AuthSession,
  BulkPublishSummary,
  EnrichedReviewer,
  EnrichedStudent,
  EnrichedTeam,
  InvitableStudent,
  MaintenanceActivationMode,
  MaintenanceAllowedUser,
  MaintenanceSettings,
  PendingInviteDetail,
  PortalDatabase,
  PriorityLevel,
  Profile,
  Reviewer,
  ReviewStage,
  SchedulePublicationStatus,
  Student,
  SubmissionStatus,
  TaskStatus,
  TeamPreview,
  TicketStatus,
} from '../types/portal';

const GENERIC_LOGIN_ERROR = 'Invalid login ID or password.';

function assertConfigured() {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
  }
}

async function fetchSessionByAuthUser(authUserId: string): Promise<AuthSession | null> {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (error || !profile) return null;
  if (profile.account_status !== 'active') return null;

  const [stuRes, revRes] = await Promise.all([
    supabase.from('students').select('*').eq('auth_user_id', authUserId).maybeSingle(),
    supabase.from('reviewers').select('*').eq('auth_user_id', authUserId).maybeSingle(),
  ]);

  const prof = profile as Profile;
  const rawRoles = Array.isArray(prof.authorized_roles) && prof.authorized_roles.length > 0
    ? prof.authorized_roles
    : [prof.role];
  const authorizedRoles = Array.from(new Set<Profile['role']>([prof.role, ...rawRoles]));

  let activeRole = prof.role;
  let needsRoleSelection = false;
  if (authorizedRoles.length > 1) {
    try {
      const savedRole = sessionStorage.getItem(`rec_dti_active_role_${authUserId}`) as Profile['role'] | null;
      if (savedRole && authorizedRoles.includes(savedRole)) {
        activeRole = savedRole;
      } else {
        needsRoleSelection = true;
      }
    } catch {
      needsRoleSelection = true;
    }
  }

  return {
    auth_user_id: authUserId,
    user: { ...prof, role: activeRole },
    authorizedRoles,
    needsRoleSelection,
    student: (stuRes.data as Student | null) ?? null,
    reviewer: (revRes.data as Reviewer | null) ?? null,
  };
}

// ============================================================================
// AUTHENTICATION (Email, Roll Number, or Faculty ID via Edge Function)
// ============================================================================
export async function restoreSession(): Promise<AuthSession | null> {
  assertConfigured();
  const { data } = await supabase.auth.getSession();
  const authUserId = data.session?.user?.id;
  if (!authUserId) return null;
  return fetchSessionByAuthUser(authUserId);
}

export async function signInWithIdentifier(identifier: string, password: string): Promise<AuthSession> {
  assertConfigured();
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    throw new Error(GENERIC_LOGIN_ERROR);
  }

  // Prefer secure server-side Edge Function (supports email, roll number, faculty ID)
  const { data: fnData, error: fnError } = await supabase.functions.invoke('resolve-login', {
    body: { identifier: cleanId, password },
  });

  if (!fnError && fnData?.access_token && fnData?.refresh_token) {
    const { data: sessionRes, error: setErr } = await supabase.auth.setSession({
      access_token: fnData.access_token,
      refresh_token: fnData.refresh_token,
    });
    if (setErr || !sessionRes.user) throw new Error(GENERIC_LOGIN_ERROR);
    const sess = await fetchSessionByAuthUser(sessionRes.user.id);
    if (!sess) throw new Error(GENERIC_LOGIN_ERROR);
    return sess;
  }

  // If identifier is an email and Edge Function isn't deployed yet, fall back safely to standard Supabase Auth email login
  if (cleanId.includes('@')) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanId.toLowerCase(),
      password,
    });
    if (error || !data.user) throw new Error(GENERIC_LOGIN_ERROR);
    const sess = await fetchSessionByAuthUser(data.user.id);
    if (!sess) {
      await supabase.auth.signOut();
      throw new Error(GENERIC_LOGIN_ERROR);
    }
    return sess;
  }

  // Roll number or Faculty ID requires the resolve-login Edge Function (no anonymous directory exposure!)
  const errMsg = (fnData as { error?: string } | null)?.error;
  throw new Error(errMsg || GENERIC_LOGIN_ERROR);
}

export async function logAuditEvent(
  action: string,
  module: string,
  description: string,
  entityType = 'system',
  entityId: string | null = null,
  status: 'success' | 'failed' = 'success',
  metadata: Record<string, unknown> = {}
): Promise<void> {
  try {
    await supabase.rpc('log_audit_event', {
      p_action: action,
      p_module: module,
      p_description: description,
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_status: status,
      p_metadata: metadata,
    });
  } catch {
    // Non-blocking audit call
  }
}

export async function signOutUser(session?: AuthSession | null): Promise<void> {
  if (session) {
    const roleLabel = session.user.role.charAt(0).toUpperCase() + session.user.role.slice(1);
    await logAuditEvent(
      'auth.logout',
      'Authentication',
      `${session.user.full_name} logged out from ${roleLabel} Portal.`,
      'auth',
      session.auth_user_id,
      'success'
    );
  }
  await supabase.auth.signOut();
}

export async function requestPasswordReset(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter your registered institutional @rajalakshmi.edu.in email address to reset your password.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: `${window.location.origin}/`,
  });
  if (error) throw new Error(error.message);
  return `Password reset instructions have been sent to ${cleanEmail} if an account exists.`;
}

export async function updateUserPassword(
  session: AuthSession,
  newPassword: string
): Promise<AuthSession> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);

  // Flip must_change_password = false across profile & role table
  await supabase
    .from('profiles')
    .update({ must_change_password: false })
    .eq('auth_user_id', session.auth_user_id);

  if (session.student) {
    await supabase
      .from('students')
      .update({ must_change_password: false })
      .eq('auth_user_id', session.auth_user_id);
  }
  if (session.reviewer) {
    await supabase
      .from('reviewers')
      .update({ must_change_password: false })
      .eq('auth_user_id', session.auth_user_id);
  }

  await logAuditEvent(
    'auth.password_change',
    'Authentication',
    `${session.user.full_name} updated their account password.`,
    'auth',
    session.auth_user_id,
    'success'
  );

  return {
    ...session,
    user: { ...session.user, must_change_password: false },
    student: session.student ? { ...session.student, must_change_password: false } : null,
    reviewer: session.reviewer ? { ...session.reviewer, must_change_password: false } : null,
  };
}

// ============================================================================
// DATABASE FETCH (Strictly RLS-Scoped Real Supabase Records — Zero Mock Data)
// ============================================================================
export async function fetchPortalDatabase(): Promise<PortalDatabase> {
  assertConfigured();
  const tables: Array<keyof PortalDatabase> = [
    'profiles',
    'reviewers',
    'students',
    'teams',
    'team_members',
    'team_invitations',
    'projects',
    'review_stages',
    'evaluation_criteria',
    'review_schedules',
    'evaluations',
    'evaluation_marks',
    'evaluation_history',
    'attendance',
    'instructions',
    'tasks',
    'submissions',
    'notifications',
    'support_tickets',
    'support_ticket_messages',
    'audit_logs',
    'portal_settings',
    'project_verification_history',
    'maintenance_settings',
    'maintenance_allowed_users',
    'other_dept_member_requests',
    'paper_publications',
    'review_templates',
    'sdg_submissions',
  ];

  // Auto-restore expired maintenance windows at DB level before reading
  await supabase.rpc('sync_maintenance_auto_restore').then(
    () => undefined,
    () => undefined
  );

  const results = await Promise.all(tables.map((t) => supabase.from(t).select('*')));
  const db = {} as Record<string, unknown>;
  tables.forEach((t, idx) => {
    if (results[idx].error) {
      console.warn(`[Supabase] Query skipped or restricted for "${t}":`, results[idx].error?.message);
    }
    const rows = results[idx].data ?? [];
    if (t === 'reviewers') {
      (rows as Reviewer[]).sort((a, b) =>
        a.faculty_id.localeCompare(b.faculty_id, undefined, { numeric: true, sensitivity: 'base' })
      );
    }
    db[t] = rows;
  });
  return db as unknown as PortalDatabase;
}

// ============================================================================
// ENRICHMENT SELECTORS
// ============================================================================
export function getEnrichedTeams(
  db: PortalDatabase,
  options?: { includeDrafts?: boolean }
): EnrichedTeam[] {
  const includeDrafts = Boolean(options?.includeDrafts);
  return db.teams.map((team) => {
    const rawProject = db.projects.find((p) => p.team_id === team.id) ?? null;
    const project =
      rawProject && !includeDrafts && rawProject.verification_status === 'draft'
        ? null
        : rawProject;
    const members = db.team_members
      .filter((m) => m.team_id === team.id && m.is_active)
      .map((membership) => {
        const student = db.students.find((s) => s.id === membership.student_id)!;
        return { membership, student };
      })
      .filter((m) => Boolean(m.student))
      .sort((a, b) => Number(b.membership.is_leader) - Number(a.membership.is_leader));

    const reviewer = team.assigned_reviewer_id
      ? db.reviewers.find((r) => r.id === team.assigned_reviewer_id) ?? null
      : members[0]?.student.reviewer_id
      ? db.reviewers.find((r) => r.id === members[0].student.reviewer_id) ?? null
      : null;

    const teamStatus: EnrichedTeam['teamStatus'] = team.is_finalized
      ? 'Finalized'
      : members.length >= 2
      ? 'Ready to Finalize'
      : members.length >= 1
      ? 'Waiting for Member'
      : 'Team Created';

    const hasPublishedSchedule = reviewer
      ? db.review_schedules.some((s) => s.reviewer_id === reviewer.id && s.status === 'published')
      : false;

    const projectStatus: EnrichedTeam['projectStatus'] = !project
      ? 'Project Not Created'
      : members.length >= team.max_capacity && reviewer && hasPublishedSchedule
      ? 'Ready for Review'
      : 'Project Created';

    return { team, project, reviewer, members, teamStatus, projectStatus };
  });
}

export function getEnrichedStudents(db: PortalDatabase): EnrichedStudent[] {
  // Strictly preserve original Excel import order (source_order ASC, then roll_number ASC)
  const ordered = [...db.students].sort((a, b) => {
    const ao = a.source_order ?? Number.MAX_SAFE_INTEGER;
    const bo = b.source_order ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return a.roll_number.localeCompare(b.roll_number);
  });
  return ordered.map((student) => {
    const reviewer = student.reviewer_id
      ? db.reviewers.find((r) => r.id === student.reviewer_id) ?? null
      : null;
    const membership =
      db.team_members.find((m) => m.student_id === student.id && m.is_active) ?? null;
    const team = membership ? db.teams.find((t) => t.id === membership.team_id) ?? null : null;
    const project = team ? db.projects.find((p) => p.team_id === team.id) ?? null : null;
    return { student, reviewer, team, membership, project };
  });
}

export function getEnrichedReviewers(db: PortalDatabase): EnrichedReviewer[] {
  return [...db.reviewers]
    .sort((a, b) => a.faculty_id.localeCompare(b.faculty_id, undefined, { numeric: true, sensitivity: 'base' }))
    .filter((reviewer) => {
      const prof = db.profiles.find((p) => p.auth_user_id === reviewer.auth_user_id);
      if (!prof) return true;
      const roles = prof.authorized_roles && prof.authorized_roles.length > 0 ? prof.authorized_roles : [prof.role];
      return prof.role === 'reviewer' || roles.includes('reviewer');
    })
    .map((reviewer) => {
      const assignedStudentsCount = db.students.filter((s) => s.reviewer_id === reviewer.id).length;
      const assignedTeams = db.teams.filter((t) => t.assigned_reviewer_id === reviewer.id);
      return { reviewer, assignedStudentsCount, assignedTeams };
    });
}

export function isFormationLocked(db: PortalDatabase): boolean {
  const setting = db.portal_settings.find((s) => s.key === 'team_formation');
  return Boolean(setting?.value?.locked);
}

// ============================================================================
// TEAM FORMATION & SEPARATE PROJECT CREATION (Supabase RPCs)
// ============================================================================
export async function createTeam(
  _actor: AuthSession,
  teamName: string
): Promise<{ team_id: string; team_code: string; team_name: string }> {
  const { data, error } = await supabase.rpc('create_team', { p_team_name: teamName.trim() });
  if (error) throw new Error(error.message);
  return data as { team_id: string; team_code: string; team_name: string };
}

export async function verifyTeamByCode(teamCode: string): Promise<TeamPreview> {
  const { data, error } = await supabase.rpc('verify_team_by_code', {
    p_team_code: teamCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
  return data as TeamPreview;
}

export async function joinTeamByCode(_actor: AuthSession, teamCode: string): Promise<void> {
  const { error } = await supabase.rpc('join_team_by_code', {
    p_team_code: teamCode.trim().toUpperCase(),
  });
  if (error) throw new Error(error.message);
}

export async function finalizeTeam(teamId: string): Promise<{ team_id: string; is_finalized: boolean; final_team_id?: string; member_count: number }> {
  const { data, error } = await supabase.rpc('finalize_team', {
    p_team_id: teamId,
  });
  if (error) throw new Error(error.message);
  return data as { team_id: string; is_finalized: boolean; final_team_id?: string; member_count: number };
}

export async function getInvitableStudents(): Promise<InvitableStudent[]> {
  const { data, error } = await supabase.rpc('get_invitable_students');
  if (error) throw new Error(error.message);
  return (data as InvitableStudent[]) ?? [];
}

export async function getMyPendingInvites(): Promise<PendingInviteDetail[]> {
  const { data, error } = await supabase.rpc('get_my_pending_invites');
  if (error) throw new Error(error.message);
  return (data as PendingInviteDetail[]) ?? [];
}

export async function sendTeamInvite(teamId: string, invitedStudentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('send_team_invite', {
    p_team_id: teamId,
    p_invited_student_id: invitedStudentId,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function respondTeamInvite(inviteId: string, accept: boolean): Promise<{ status: string; team_id?: string }> {
  const { data, error } = await supabase.rpc('respond_team_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });
  if (error) throw new Error(error.message);
  return data as { status: string; team_id?: string };
}

export async function createProject(
  _actor: AuthSession,
  teamId: string,
  payload: {
    title: string;
    description: string;
    abstract: string;
    domain?: string;
    project_type?: string;
    theme?: string;
    asDraft?: boolean;
  }
): Promise<{ project_id: string; project_code: string }> {
  const { data, error } = await supabase.rpc('create_project_for_team', {
    p_team_id: teamId,
    p_title: payload.title.trim(),
    p_description: payload.description.trim(),
    p_abstract: payload.abstract.trim(),
    p_domain: payload.domain?.trim() || 'General Innovation',
    p_project_type: payload.project_type?.trim() || 'Software',
    p_theme: payload.theme?.trim() || '',
    p_as_draft: Boolean(payload.asDraft),
  });
  if (error) throw new Error(error.message);
  return data as { project_id: string; project_code: string };
}

export async function updateProjectDetails(
  actor: AuthSession,
  teamId: string,
  payload: {
    title: string;
    description: string;
    abstract?: string;
    domain?: string;
    project_type?: string;
    theme?: string;
    resubmit?: boolean;
  }
): Promise<void> {
  const updates: Record<string, unknown> = {
    title: payload.title.trim(),
    description: payload.description.trim(),
  };
  if (payload.abstract !== undefined) updates.abstract = payload.abstract.trim();
  if (payload.domain !== undefined && payload.domain.trim()) updates.domain = payload.domain.trim();
  if (payload.project_type !== undefined && payload.project_type.trim()) updates.project_type = payload.project_type.trim();
  if (payload.theme !== undefined) updates.theme = payload.theme.trim();
  if (payload.resubmit) {
    updates.verification_status = 'pending_verification';
    updates.reviewer_remarks = '';
  }

  const { data: updatedProj, error } = await supabase
    .from('projects')
    .update(updates)
    .eq('team_id', teamId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  if (payload.resubmit && updatedProj) {
    await supabase.from('project_verification_history').insert({
      project_id: updatedProj.id,
      team_id: teamId,
      event_type: 'resubmitted',
      actor_id: actor.auth_user_id,
      actor_name: actor.user.full_name,
      actor_role: actor.user.role,
      project_title: updatedProj.title,
      project_type: updatedProj.project_type ?? 'Software',
      theme: updatedProj.theme ?? '',
      domain: updatedProj.domain ?? '',
      abstract: updatedProj.abstract ?? '',
      remarks: 'Team leader requested project verification with updated details.',
    });

    const { data: teamRow } = await supabase
      .from('teams')
      .select('team_name, team_code, final_team_id, assigned_reviewer_id')
      .eq('id', teamId)
      .maybeSingle();
    if (teamRow?.assigned_reviewer_id) {
      const { data: revRow } = await supabase
        .from('reviewers')
        .select('auth_user_id')
        .eq('id', teamRow.assigned_reviewer_id)
        .maybeSingle();
      if (revRow?.auth_user_id) {
        await supabase.from('notifications').insert({
          user_id: revRow.auth_user_id,
          title: 'Project Verification Request Received',
          message: `Team ${teamRow.team_name} (${teamRow.final_team_id ?? teamRow.team_code}) submitted "${updatedProj.title}" for verification.`,
          type: 'project_request',
          target_view: 'teams',
          target_record_id: teamId,
        });
      }
    }
  }

  await logAuditEvent(
    'project.update',
    'Project Management',
    `Updated project details for "${payload.title.trim()}".`,
    'project',
    teamId,
    'success',
    { title: payload.title.trim() }
  );
}

export async function reviewProjectRequest(
  projectId: string,
  status: 'verified' | 'rejected',
  remarks = ''
): Promise<{ project_id: string; verification_status: string }> {
  const { data, error } = await supabase.rpc('review_project_request', {
    p_project_id: projectId,
    p_status: status,
    p_remarks: remarks.trim(),
  });
  if (error) throw new Error(error.message);
  return data as { project_id: string; verification_status: string };
}

// ============================================================================
// REQUIRED FILES CONFIG PER REVIEW STAGE (Matches Marks Entry Reference Image)
// ============================================================================
export async function updateStageRequiredFiles(
  stageId: string,
  requiredFiles: string[],
  fileTemplates?: Record<string, string>
): Promise<void> {
  const { error } = await supabase.rpc('update_stage_required_files', {
    p_stage_id: stageId,
    p_required_files: requiredFiles,
  });
  if (error) throw new Error(error.message);
  if (fileTemplates) {
    const { error: tmplErr } = await supabase
      .from('review_stages')
      .update({ file_templates: fileTemplates })
      .eq('id', stageId);
    if (tmplErr) throw new Error(tmplErr.message);
  }
}

export async function createReviewStage(payload: {
  stage_number: number;
  name: string;
  subtitle: string;
  max_marks: number;
  default_deadline: string | null;
  description?: string;
  criteriaSplits?: Array<{ criterion_key: string; label: string; max_marks: number }>;
}): Promise<ReviewStage> {
  const { data: stage, error } = await supabase
    .from('review_stages')
    .insert({
      stage_number: payload.stage_number,
      name: payload.name.trim(),
      subtitle: payload.subtitle.trim(),
      max_marks: payload.max_marks,
      default_deadline: payload.default_deadline || null,
      description: payload.description?.trim() ?? '',
      required_files: ['Review PDF'],
      is_active: true,
    })
    .select('*')
    .single();
  if (error || !stage) throw new Error(error?.message ?? 'Unable to create review stage.');

  const splits =
    payload.criteriaSplits && payload.criteriaSplits.length > 0
      ? payload.criteriaSplits
      : [{ criterion_key: 'overall_assessment', label: 'Overall Assessment', max_marks: payload.max_marks }];

  const { error: critErr } = await supabase.from('evaluation_criteria').insert(
    splits.map((c, idx) => ({
      stage_id: stage.id,
      criterion_key: c.criterion_key,
      label: c.label.trim() || `Criterion ${idx + 1}`,
      max_marks: Number(c.max_marks),
      sort_order: idx + 1,
    }))
  );
  if (critErr) throw new Error(critErr.message);

  return stage as ReviewStage;
}

export async function deleteReviewStage(stageId: string): Promise<void> {
  const { error } = await supabase.from('review_stages').delete().eq('id', stageId);
  if (error) throw new Error(error.message);
}

export async function saveCommonScheduleForAllReviewers(
  actor: AuthSession,
  db: PortalDatabase,
  payload: {
    stageId: string;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    venue: string;
    instructions: string;
    publish: boolean;
  }
): Promise<{ reviewerCount: number; notifiedStudents: number }> {
  const { data: revRows } = await supabase.from('reviewers').select('id');
  const reviewerIds =
    revRows && revRows.length > 0
      ? revRows.map((r) => r.id as string)
      : db.reviewers.map((r) => r.id);

  let totalNotified = 0;
  for (const revId of reviewerIds) {
    const res = await saveCommonReviewSchedule(actor, db, {
      reviewerId: revId,
      stageId: payload.stageId,
      scheduledDate: payload.scheduledDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
      venue: payload.venue,
      instructions: payload.instructions,
      publish: payload.publish,
    });
    totalNotified += res.notifiedStudents;
  }
  return { reviewerCount: reviewerIds.length, notifiedStudents: totalNotified };
}

export async function uploadReviewTemplate(
  actor: AuthSession,
  payload: {
    stageId?: string | null;
    documentLabel: string;
    title: string;
    description?: string;
    file: File;
  }
): Promise<void> {
  if (payload.file.type !== 'application/pdf' && !payload.file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF template files are permitted.');
  }
  if (payload.file.size > 15 * 1024 * 1024) {
    throw new Error('Template PDF size must not exceed 15 MB.');
  }
  const cleanName = payload.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `templates/${Date.now()}_${cleanName}`;
  const { error: upErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, payload.file, { contentType: 'application/pdf', upsert: false });
  if (upErr) throw new Error(upErr.message);

  const { error: insErr } = await supabase.from('review_templates').insert({
    stage_id: payload.stageId || null,
    document_label: payload.documentLabel.trim() || 'Review PDF',
    title: payload.title.trim(),
    description: payload.description?.trim() ?? '',
    file_name: payload.file.name,
    file_path: filePath,
    file_size_bytes: payload.file.size,
    uploaded_by: actor.auth_user_id,
  });
  if (insErr) {
    await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
    throw new Error(insErr.message);
  }
}

export async function deleteReviewTemplate(templateId: string, filePath: string): Promise<void> {
  if (filePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([filePath]).catch(() => undefined);
  }
  const { error } = await supabase.from('review_templates').delete().eq('id', templateId);
  if (error) throw new Error(error.message);
}

export async function uploadSdgSubmission(
  actor: AuthSession,
  teamId: string,
  payload: {
    sdgGoals: string[];
    title: string;
    summary: string;
    file?: File | null;
  }
): Promise<void> {
  let fileName = '';
  let filePath = '';
  let fileSize = 0;

  if (payload.file) {
    if (payload.file.size > 15 * 1024 * 1024) {
      throw new Error('Supporting document size must not exceed 15 MB.');
    }
    const cleanName = payload.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    filePath = `${teamId}/sdg/${Date.now()}_${cleanName}`;
    fileName = payload.file.name;
    fileSize = payload.file.size;
    const { error: upErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, payload.file, { contentType: payload.file.type || 'application/pdf', upsert: false });
    if (upErr) throw new Error(upErr.message);
  }

  const { error: insErr } = await supabase.from('sdg_submissions').insert({
    team_id: teamId,
    sdg_goals: payload.sdgGoals,
    title: payload.title.trim(),
    summary: payload.summary.trim(),
    file_name: fileName,
    file_path: filePath,
    file_size_bytes: fileSize,
    uploaded_by: actor.auth_user_id,
    attached_stage_ids: [],
  });
  if (insErr) {
    if (filePath) await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
    throw new Error(insErr.message);
  }
}

export async function attachSdgToStage(sdgId: string, stageId: string, currentStageIds: string[]): Promise<void> {
  const next = Array.from(new Set([...currentStageIds, stageId]));
  const { error } = await supabase
    .from('sdg_submissions')
    .update({ attached_stage_ids: next, updated_at: new Date().toISOString() })
    .eq('id', sdgId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// EVALUATIONS, CRITERIA MARKS & ATOMIC BULK PUBLISH
// ============================================================================
export async function saveEvaluationMarks(
  _actor: AuthSession,
  db: PortalDatabase,
  payload: {
    teamId: string;
    stageId: string;
    entries: Array<{ student_id: string; criteria_scores: Record<string, string | number>; feedback: string }>;
    publish: boolean;
    changeReason?: string;
  }
): Promise<void> {
  const stage = db.review_stages.find((s) => s.id === payload.stageId);
  if (!stage) throw new Error('Invalid review stage.');

  const rpcPayload = payload.entries.map((e) => {
    const res = validateCriteriaScores(stage, e.criteria_scores, db.evaluation_criteria);
    if (!res.valid) throw new Error(res.error ?? 'Invalid marks.');
    if (payload.publish && !res.complete) {
      throw new Error('All criteria marks must be filled before publishing.');
    }
    return {
      student_id: e.student_id,
      criteria_scores: res.numericScores,
      marks_obtained: res.total,
      feedback: e.feedback.trim(),
    };
  });

  const { error } = await supabase.rpc('save_evaluation_marks', {
    p_team_id: payload.teamId,
    p_stage_id: payload.stageId,
    p_marks_payload: rpcPayload,
    p_publish: payload.publish,
    p_change_reason: payload.changeReason?.trim() || (payload.publish ? 'Published marks' : 'Draft saved'),
  });
  if (error) throw new Error(error.message);
}

export function getBulkPublishSummary(
  db: PortalDatabase,
  reviewerId: string | null,
  stageId: string
): BulkPublishSummary {
  const stage = db.review_stages.find((s) => s.id === stageId);
  const teams = getEnrichedTeams(db).filter((t) =>
    reviewerId ? t.team.assigned_reviewer_id === reviewerId || t.members.some((m) => m.student.reviewer_id === reviewerId) : true
  );
  const eligibleTeamIds: string[] = [];
  let eligibleStudentsCount = 0;
  let alreadyPublishedCount = 0;
  const incompleteTeams: BulkPublishSummary['incomplete_teams'] = [];

  for (const t of teams) {
    const ev = db.evaluations.find((e) => e.team_id === t.team.id && e.stage_id === stageId);
    if (ev && ev.status === 'published') {
      alreadyPublishedCount++;
      continue;
    }
    if (!ev || t.members.length === 0) {
      incompleteTeams.push({
        team_code: t.team.team_code,
        team_name: t.team.team_name,
        reason: t.members.length === 0 ? 'No active members' : 'No draft marks entered yet',
      });
      continue;
    }
    const marks = db.evaluation_marks.filter((m) => m.evaluation_id === ev.id);
    const complete = t.members.every((mem) => {
      const m = marks.find((em) => em.student_id === mem.student.id);
      if (!m || !stage) return false;
      const v = validateCriteriaScores(stage, m.criteria_scores);
      return v.valid && v.complete;
    });
    if (!complete) {
      incompleteTeams.push({
        team_code: t.team.team_code,
        team_name: t.team.team_name,
        reason: 'Incomplete criterion marks',
      });
    } else {
      eligibleTeamIds.push(t.team.id);
      eligibleStudentsCount += t.members.length;
    }
  }

  return {
    stage_id: stageId,
    stage_name: stage?.name ?? 'Review',
    eligible_team_ids: eligibleTeamIds,
    eligible_teams_count: eligibleTeamIds.length,
    eligible_students_count: eligibleStudentsCount,
    incomplete_teams: incompleteTeams,
    already_published_count: alreadyPublishedCount,
  };
}

export async function bulkPublishStageMarks(
  stageId: string
): Promise<{ published_teams: number; published_students: number }> {
  const { data, error } = await supabase.rpc('bulk_publish_stage_marks', { p_stage_id: stageId });
  if (error) throw new Error(error.message);
  return data as { published_teams: number; published_students: number };
}

export async function unpublishTeamMarks(teamId: string, stageId: string): Promise<void> {
  const { error: evErr } = await supabase
    .from('evaluations')
    .update({ status: 'draft', published_at: null })
    .eq('team_id', teamId)
    .eq('stage_id', stageId);
  if (evErr) throw new Error(evErr.message);

  const { error: mkErr } = await supabase
    .from('evaluation_marks')
    .update({ is_published: false })
    .eq('team_id', teamId)
    .eq('stage_id', stageId);
  if (mkErr) throw new Error(mkErr.message);
}

export async function bulkUnpublishStageMarks(
  stageId: string
): Promise<{ unpublished_teams: number; unpublished_students: number }> {
  const { data, error } = await supabase.rpc('bulk_unpublish_stage_marks', { p_stage_id: stageId });
  if (error) throw new Error(error.message);
  return data as { unpublished_teams: number; unpublished_students: number };
}

export async function adminSetStudentMarkPublished(
  markId: string,
  evaluationId: string,
  isPublished: boolean
): Promise<void> {
  const { error: mkErr } = await supabase
    .from('evaluation_marks')
    .update({ is_published: isPublished })
    .eq('id', markId);
  if (mkErr) throw new Error(mkErr.message);

  const { data: siblingMarks } = await supabase
    .from('evaluation_marks')
    .select('is_published')
    .eq('evaluation_id', evaluationId);

  const anyPublished = (siblingMarks ?? []).some((m) => Boolean(m.is_published));
  const { error: evErr } = await supabase
    .from('evaluations')
    .update({
      status: anyPublished ? 'published' : 'draft',
      published_at: anyPublished ? new Date().toISOString() : null,
    })
    .eq('id', evaluationId);
  if (evErr) throw new Error(evErr.message);
}

// ============================================================================
// COMMON REVIEW SCHEDULES (Draft / Publish)
// ============================================================================
export async function saveCommonReviewSchedule(
  actor: AuthSession,
  db: PortalDatabase,
  payload: {
    reviewerId: string;
    stageId: string;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    venue: string;
    instructions: string;
    publish: boolean;
  }
): Promise<{ notifiedTeams: number; notifiedStudents: number; status: SchedulePublicationStatus }> {
  const assignedStudents = db.students.filter((s) => s.reviewer_id === payload.reviewerId && s.auth_user_id);
  const assignedTeams = getEnrichedTeams(db).filter(
    (t) => t.team.assigned_reviewer_id === payload.reviewerId || t.members.some((m) => m.student.reviewer_id === payload.reviewerId)
  );

  const nextStatus: SchedulePublicationStatus = payload.publish ? 'published' : 'draft';
  const { error } = await supabase.from('review_schedules').upsert(
    {
      reviewer_id: payload.reviewerId,
      stage_id: payload.stageId,
      scheduled_date: payload.scheduledDate,
      start_time: payload.startTime,
      end_time: payload.endTime,
      venue: payload.venue.trim(),
      instructions: payload.instructions.trim(),
      status: nextStatus,
      published_at: payload.publish ? new Date().toISOString() : null,
      created_by: actor.auth_user_id,
    },
    { onConflict: 'reviewer_id,stage_id' }
  );
  if (error) throw new Error(error.message);

  if (payload.publish) {
    const stage = db.review_stages.find((s) => s.id === payload.stageId);
    const notifRows = assignedStudents.map((s) => ({
      user_id: s.auth_user_id!,
      title: `${stage?.name ?? 'Review'} Scheduled`,
      message: `${payload.scheduledDate} • ${payload.startTime} – ${payload.endTime} at ${payload.venue.trim()}.`,
      type: 'review_scheduled',
      target_view: 'reviews',
      target_record_id: payload.stageId,
    }));
    if (notifRows.length > 0) await supabase.from('notifications').insert(notifRows);
  }

  return {
    notifiedTeams: payload.publish ? assignedTeams.length : 0,
    notifiedStudents: payload.publish ? assignedStudents.length : 0,
    status: nextStatus,
  };
}

// ============================================================================
// ATTENDANCE, PDF SUBMISSIONS, INSTRUCTIONS, TASKS, NOTIFICATIONS, TICKETS
// ============================================================================
export async function saveAttendance(
  actor: AuthSession,
  payload: {
    teamId: string;
    stageId: string;
    reviewDate: string;
    records: Array<{ student_id: string; status: AttendanceStatus; remarks?: string }>;
  }
): Promise<void> {
  const rows = payload.records.map((r) => ({
    team_id: payload.teamId,
    stage_id: payload.stageId,
    student_id: r.student_id,
    status: r.status,
    review_date: payload.reviewDate,
    marked_by: actor.auth_user_id,
    remarks: r.remarks ?? '',
  }));
  const { error } = await supabase.from('attendance').upsert(rows, { onConflict: 'stage_id,student_id' });
  if (error) throw new Error(error.message);
}

export async function uploadReviewPdf(
  actor: AuthSession,
  teamId: string,
  stageId: string,
  stageNumber: number,
  file: File,
  documentLabel = 'Review PDF'
): Promise<void> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF files are permitted.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('PDF file size must not exceed 15 MB.');
  }
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${teamId}/${stageNumber}/${Date.now()}_${cleanName}`;

  const { error: uploadErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, { contentType: 'application/pdf', upsert: false });
  if (uploadErr) throw new Error(uploadErr.message);

  const { error: rowErr } = await supabase.from('submissions').insert({
    team_id: teamId,
    stage_id: stageId,
    document_label: documentLabel,
    uploaded_by: actor.auth_user_id,
    file_name: file.name,
    file_path: filePath,
    file_size_bytes: file.size,
    mime_type: 'application/pdf',
    status: 'pending_verification',
  });
  if (rowErr) throw new Error(rowErr.message);
}

export async function deleteSubmission(
  submissionId: string,
  filePath: string
): Promise<void> {
  if (filePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
  }
  const { error } = await supabase.from('submissions').delete().eq('id', submissionId);
  if (error) throw new Error(error.message);
}

export async function replaceReviewPdf(
  actor: AuthSession,
  existingSubmission: { id: string; file_path: string },
  teamId: string,
  stageId: string,
  stageNumber: number,
  file: File,
  documentLabel = 'Review PDF'
): Promise<void> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF files are permitted.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('PDF file size must not exceed 15 MB.');
  }
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${teamId}/${stageNumber}/${Date.now()}_${cleanName}`;

  const { error: uploadErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, { contentType: 'application/pdf', upsert: false });
  if (uploadErr) throw new Error(uploadErr.message);

  const { error: updateErr } = await supabase
    .from('submissions')
    .update({
      uploaded_by: actor.auth_user_id,
      file_name: file.name,
      file_path: filePath,
      file_size_bytes: file.size,
      mime_type: 'application/pdf',
      status: 'pending_verification',
      reviewer_comments: '',
      verified_by: null,
      verified_at: null,
      uploaded_at: new Date().toISOString(),
    })
    .eq('id', existingSubmission.id);
  if (updateErr) {
    await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
    throw new Error(updateErr.message);
  }

  if (existingSubmission.file_path && existingSubmission.file_path !== filePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([existingSubmission.file_path]);
  }
}

export async function getSubmissionPreviewUrl(filePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(filePath, 300);
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'Unable to generate signed URL.');
  return data.signedUrl;
}

export async function getSubmissionExportUrl(filePath: string): Promise<string> {
  // 1-year signed URL so exported Excel/PDF hyperlinks remain valid when opened later
  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(filePath, 31536000);
  if (error || !data?.signedUrl) throw new Error(error?.message ?? 'Unable to generate export URL.');
  return data.signedUrl;
}

export async function reviewSubmission(
  actor: AuthSession,
  submissionId: string,
  status: SubmissionStatus,
  comments: string
): Promise<void> {
  const { error } = await supabase
    .from('submissions')
    .update({
      status,
      reviewer_comments: comments.trim(),
      verified_by: actor.auth_user_id,
      verified_at: status === 'verified' ? new Date().toISOString() : null,
    })
    .eq('id', submissionId);
  if (error) throw new Error(error.message);
}

export async function createInstruction(
  actor: AuthSession,
  payload: { teamId: string | null; title: string; content: string; priority: PriorityLevel; dueDate: string | null }
): Promise<void> {
  const { error } = await supabase.from('instructions').insert({
    team_id: payload.teamId,
    reviewer_id: actor.reviewer?.id ?? null,
    created_by: actor.auth_user_id,
    title: payload.title.trim(),
    content: payload.content.trim(),
    priority: payload.priority,
    due_date: payload.dueDate || null,
  });
  if (error) throw new Error(error.message);
}

export async function acknowledgeInstruction(id: string): Promise<void> {
  const { error } = await supabase.from('instructions').update({ is_acknowledged: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function createTask(
  actor: AuthSession,
  payload: { teamId: string; title: string; description: string; dueDate: string | null; priority: PriorityLevel }
): Promise<void> {
  const { error } = await supabase.from('tasks').insert({
    team_id: payload.teamId,
    assigned_by: actor.auth_user_id,
    title: payload.title.trim(),
    description: payload.description.trim(),
    due_date: payload.dueDate || null,
    priority: payload.priority,
    status: 'pending',
  });
  if (error) throw new Error(error.message);
}

export async function updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  const { error } = await supabase
    .from('tasks')
    .update({ status, completed_at: status === 'completed' ? new Date().toISOString() : null })
    .eq('id', taskId);
  if (error) throw new Error(error.message);
}

export async function markNotificationRead(id: string): Promise<void> {
  await supabase.from('notifications').update({ is_read: true }).eq('id', id);
}

export async function markAllNotificationsRead(authUserId: string): Promise<void> {
  await supabase.from('notifications').update({ is_read: true }).eq('user_id', authUserId);
}

export async function updateOwnProfile(
  actor: AuthSession,
  payload: { full_name?: string; phone: string }
): Promise<AuthSession> {
  const updates: Record<string, string> = { phone: payload.phone.trim() };
  if (payload.full_name?.trim() && actor.user.role === 'admin') {
    updates.full_name = payload.full_name.trim();
  }
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('auth_user_id', actor.auth_user_id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return { ...actor, user: data as Profile };
}

export async function createSupportTicket(
  actor: AuthSession,
  payload: { category: string; custom_issue?: string; subject: string; description: string; priority: PriorityLevel }
): Promise<string> {
  if (payload.category === 'Other' && !payload.custom_issue?.trim()) {
    throw new Error('Please specify your issue when selecting "Other".');
  }
  const ticketNumber = `TKT-${Math.floor(2100 + Math.random() * 7800)}`;
  const { error } = await supabase.from('support_tickets').insert({
    ticket_number: ticketNumber,
    created_by: actor.auth_user_id,
    role: actor.user.role,
    category: payload.category,
    custom_issue: payload.category === 'Other' ? payload.custom_issue!.trim() : null,
    subject: payload.subject.trim(),
    description: payload.description.trim(),
    priority: payload.priority,
    status: 'open',
  });
  if (error) throw new Error(error.message);
  return ticketNumber;
}

export async function replySupportTicket(
  actor: AuthSession,
  ticketId: string,
  message: string
): Promise<void> {
  const { error } = await supabase.from('support_ticket_messages').insert({
    ticket_id: ticketId,
    sender_id: actor.auth_user_id,
    message: message.trim(),
    is_internal: false,
  });
  if (error) throw new Error(error.message);
}

export async function updateTicketStatus(
  _actor: AuthSession,
  ticketId: string,
  status: TicketStatus
): Promise<void> {
  const { error } = await supabase.from('support_tickets').update({ status }).eq('id', ticketId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// ADMIN MANAGEMENT (via Edge Function for Auth Users + RLS for Tables)
// ============================================================================
export async function adminCreateStudent(payload: {
  student_name: string;
  email: string;
  roll_number: string;
  bucket: string;
  reviewer_id: string | null;
  section?: string;
  batch?: string;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    body: { action: 'create_student', ...payload, department: 'Information Technology', semester: 6, temp_password: 'Rec@2026' },
  });
  if (error || data?.error) throw new Error(error?.message ?? data?.error ?? 'Failed to provision student.');
}

export async function adminCreateReviewer(payload: {
  faculty_id: string;
  faculty_name: string;
  email: string;
  designation: string;
  cabin_or_room?: string;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    body: { action: 'create_reviewer', ...payload, department: 'Information Technology', temp_password: 'Rec@2026' },
  });
  if (error || data?.error) throw new Error(error?.message ?? data?.error ?? 'Failed to create reviewer.');
}

export async function adminCreateCoordinator(payload: {
  full_name: string;
  email: string;
  phone?: string;
  department?: string;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    body: { action: 'create_coordinator', ...payload, department: payload.department || 'Information Technology', temp_password: 'Rec@2026' },
  });
  if (error || data?.error) throw new Error(error?.message ?? data?.error ?? 'Failed to create coordinator.');
}

export async function adminToggleUserActive(
  authUserId: string | null,
  role: 'student' | 'reviewer',
  recordId: string,
  active: boolean
): Promise<void> {
  const nextStatus = active ? 'active' : 'inactive';
  if (role === 'student') {
    await supabase.from('students').update({ account_status: nextStatus }).eq('id', recordId);
  } else {
    await supabase.from('reviewers').update({ account_status: nextStatus }).eq('id', recordId);
  }
  if (authUserId) {
    await supabase.from('profiles').update({ account_status: nextStatus }).eq('auth_user_id', authUserId);
  }
}

export async function adminResetUserPassword(authUserId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-manage-users', {
    body: { action: 'reset_password', auth_user_id: authUserId, new_password: 'Rec@2026' },
  });
  if (error || data?.error) throw new Error(error?.message ?? data?.error ?? 'Password reset failed.');
}

export async function adminUpdateTeamCapacity(teamId: string, newCapacity: number): Promise<void> {
  const { error } = await supabase.rpc('admin_update_team_capacity', {
    p_team_id: teamId,
    p_new_capacity: newCapacity,
  });
  if (error) throw new Error(error.message);
}

export async function adminToggleTeamLock(teamId: string, locked: boolean): Promise<void> {
  const { error } = await supabase.from('teams').update({ is_locked: locked }).eq('id', teamId);
  if (error) throw new Error(error.message);
}

export async function adminToggleGlobalFormationLock(actor: AuthSession, locked: boolean): Promise<void> {
  const { data: existing } = await supabase.from('portal_settings').select('value').eq('key', 'team_formation').maybeSingle();
  const nextVal = { ...(existing?.value ?? { default_capacity: 2, max_override_capacity: 6 }), locked };
  const { error } = await supabase
    .from('portal_settings')
    .upsert({ key: 'team_formation', value: nextVal, updated_by: actor.auth_user_id }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
  await logAuditEvent(
    'settings.formation_lock',
    'Admin Configuration',
    locked ? 'Locked team formation globally.' : 'Unlocked team formation globally.',
    'portal_settings',
    'team_formation',
    'success',
    { locked }
  );
}

export async function adminAssignReviewerToTeam(teamId: string, reviewerId: string | null): Promise<void> {
  const { error } = await supabase.from('teams').update({ assigned_reviewer_id: reviewerId }).eq('id', teamId);
  if (error) throw new Error(error.message);
}

export async function adminChangeTeamLeader(teamId: string, studentId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_change_team_leader', {
    p_team_id: teamId,
    p_student_id: studentId,
  });
  if (error) throw new Error(error.message);
}

export async function adminAddStudentToTeam(teamId: string, studentId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_transfer_student', {
    p_student_id: studentId,
    p_target_team_id: teamId,
  });
  if (error) throw new Error(error.message);
}

export async function adminRemoveStudentFromTeam(teamId: string, studentId: string): Promise<void> {
  const { error } = await supabase
    .from('team_members')
    .update({ is_active: false, is_leader: false, left_at: new Date().toISOString() })
    .eq('team_id', teamId)
    .eq('student_id', studentId)
    .eq('is_active', true);
  if (error) throw new Error(error.message);
}

export async function adminUpdateStageConfig(
  stageId: string,
  payload: { name: string; subtitle: string; max_marks: number; default_deadline: string | null },
  criteriaSplits?: Array<{ criterion_key: string; label?: string; max_marks: number; display_order?: number }>
): Promise<void> {
  const { error } = await supabase.from('review_stages').update(payload).eq('id', stageId);
  if (error) throw new Error(error.message);

  if (criteriaSplits) {
    const sum = criteriaSplits.reduce((acc, c) => acc + Number(c.max_marks || 0), 0);
    if (sum > payload.max_marks) {
      throw new Error(`Sum of split-up marks (${sum}) cannot exceed stage max marks (${payload.max_marks}).`);
    }
    const { error: delErr } = await supabase.from('evaluation_criteria').delete().eq('stage_id', stageId);
    if (delErr) throw new Error(delErr.message);

    if (criteriaSplits.length > 0) {
      const rows = criteriaSplits.map((c, idx) => ({
        stage_id: stageId,
        criterion_key: c.criterion_key.trim() || `criterion_${idx + 1}`,
        label: (c.label ?? c.criterion_key).trim(),
        max_marks: Number(c.max_marks || 0),
        sort_order: c.display_order ?? idx + 1,
      }));
      const { error: insErr } = await supabase.from('evaluation_criteria').insert(rows);
      if (insErr) throw new Error(insErr.message);
    }
  }
}

export async function requestOtherDeptMember(payload: {
  teamId: string;
  studentName: string;
  rollNumber: string;
  department: string;
  email?: string;
  phone?: string;
  semester?: number;
  section?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('request_other_dept_member', {
    p_team_id: payload.teamId,
    p_student_name: payload.studentName.trim(),
    p_roll_number: payload.rollNumber.trim(),
    p_department: payload.department.trim(),
    p_email: payload.email?.trim() ?? '',
    p_phone: payload.phone?.trim() ?? '',
    p_semester: payload.semester ?? 6,
    p_section: payload.section?.trim() ?? '',
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function reviewOtherDeptMemberRequest(
  requestId: string,
  status: 'approved' | 'rejected',
  remarks = ''
): Promise<void> {
  if (status === 'rejected' && !remarks.trim()) {
    throw new Error('Please enter remarks when rejecting an other-department member request.');
  }
  const { error } = await supabase.rpc('review_other_dept_member_request', {
    p_request_id: requestId,
    p_status: status,
    p_remarks: remarks.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function submitPaperPublication(
  actor: AuthSession,
  teamId: string,
  payload: {
    id?: string;
    paper_title: string;
    journal_or_conference: string;
    publication_type: 'Journal' | 'Conference' | 'Book Chapter' | 'Patent' | 'Preprint';
    publication_status: 'Submitted' | 'Under Review' | 'Accepted' | 'Published';
    doi_or_link?: string;
    published_date?: string | null;
  }
): Promise<void> {
  if (!payload.paper_title.trim() || !payload.journal_or_conference.trim()) {
    throw new Error('Paper Title and Journal / Conference Name are required.');
  }
  if (payload.id) {
    const { error } = await supabase
      .from('paper_publications')
      .update({
        paper_title: payload.paper_title.trim(),
        journal_or_conference: payload.journal_or_conference.trim(),
        publication_type: payload.publication_type,
        publication_status: payload.publication_status,
        doi_or_link: payload.doi_or_link?.trim() ?? '',
        published_date: payload.published_date || null,
        verification_status: 'pending_verification',
        reviewer_remarks: '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', payload.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('paper_publications').insert({
      team_id: teamId,
      submitted_by: actor.auth_user_id,
      paper_title: payload.paper_title.trim(),
      journal_or_conference: payload.journal_or_conference.trim(),
      publication_type: payload.publication_type,
      publication_status: payload.publication_status,
      doi_or_link: payload.doi_or_link?.trim() ?? '',
      published_date: payload.published_date || null,
      verification_status: 'pending_verification',
    });
    if (error) throw new Error(error.message);
  }

  const { data: teamRow } = await supabase
    .from('teams')
    .select('team_name, final_team_id, team_code, assigned_reviewer_id')
    .eq('id', teamId)
    .maybeSingle();
  if (teamRow?.assigned_reviewer_id) {
    const { data: revRow } = await supabase
      .from('reviewers')
      .select('auth_user_id')
      .eq('id', teamRow.assigned_reviewer_id)
      .maybeSingle();
    if (revRow?.auth_user_id) {
      await supabase.from('notifications').insert({
        user_id: revRow.auth_user_id,
        title: 'Paper Publication Verification Request',
        message: `Team ${teamRow.team_name} (${teamRow.final_team_id ?? teamRow.team_code}) submitted paper "${payload.paper_title.trim()}" for verification.`,
        type: 'paper_publish',
        target_view: 'teams',
        target_record_id: teamId,
      });
    }
  }
}

export async function reviewPaperPublication(
  actor: AuthSession,
  paperId: string,
  teamId: string,
  status: 'verified' | 'rejected',
  remarks = ''
): Promise<void> {
  if (status === 'rejected' && !remarks.trim()) {
    throw new Error('Please enter comments/remarks when rejecting a paper publication.');
  }
  const { data: paper, error } = await supabase
    .from('paper_publications')
    .update({
      verification_status: status,
      reviewer_remarks: remarks.trim(),
      verified_by: actor.auth_user_id,
      verified_at: status === 'verified' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', paperId)
    .select('paper_title')
    .single();
  if (error) throw new Error(error.message);

  const { data: members } = await supabase
    .from('team_members')
    .select('student_id')
    .eq('team_id', teamId)
    .eq('is_active', true);
  const stuIds = (members ?? []).map((m) => m.student_id);
  if (stuIds.length > 0) {
    const { data: stus } = await supabase
      .from('students')
      .select('auth_user_id')
      .in('id', stuIds)
      .not('auth_user_id', 'is', null);
    const rows = (stus ?? [])
      .filter((s) => s.auth_user_id)
      .map((s) => ({
        user_id: s.auth_user_id,
        title: status === 'verified' ? 'Paper Publication Verified' : 'Paper Publication Rejected',
        message:
          status === 'verified'
            ? `Your paper "${paper?.paper_title ?? ''}" was verified by ${actor.user.full_name}.`
            : `Your paper "${paper?.paper_title ?? ''}" needs revision. Remarks: ${remarks.trim()}`,
        type: status === 'verified' ? 'paper_verified' : 'paper_rejected',
        target_view: 'my-project',
        target_record_id: teamId,
      }));
    if (rows.length > 0) {
      await supabase.from('notifications').insert(rows);
    }
  }
}

export async function adminUpdateProfileRole(
  authUserId: string,
  role: 'admin' | 'coordinator' | 'reviewer'
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ role, authorized_roles: [role] })
    .eq('auth_user_id', authUserId);
  if (error) throw new Error(error.message);
}

export async function adminUpdateProfileRoles(
  authUserId: string,
  authorizedRoles: Array<'admin' | 'coordinator' | 'reviewer'>
): Promise<void> {
  const unique = Array.from(new Set(authorizedRoles));
  if (unique.length === 0) throw new Error('At least one role must remain assigned.');
  const primaryRole = unique.includes('reviewer') ? 'reviewer' : unique[0];
  const { error } = await supabase
    .from('profiles')
    .update({ role: primaryRole, authorized_roles: unique })
    .eq('auth_user_id', authUserId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// MAINTENANCE CONTROL CENTRE (Asia/Kolkata) & SYSTEM SETTINGS
// ============================================================================
export function formatISTDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function toISTInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

export function parseISTInputToIso(localInput: string): string | null {
  const trimmed = localInput.trim();
  if (!trimmed) return null;
  const normalized = trimmed.length === 16 ? `${trimmed}:00+05:30` : `${trimmed}+05:30`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function isMaintenanceActiveNow(settings: MaintenanceSettings | null | undefined, nowMs = Date.now()): boolean {
  if (!settings || !settings.is_enabled) return false;
  if (settings.activation_mode === 'scheduled' && settings.start_at) {
    const startMs = new Date(settings.start_at).getTime();
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (settings.auto_restore && settings.restoration_at) {
    const restoreMs = new Date(settings.restoration_at).getTime();
    if (Number.isFinite(restoreMs) && nowMs >= restoreMs) return false;
  }
  return true;
}

export function isMaintenanceScheduledPending(settings: MaintenanceSettings | null | undefined, nowMs = Date.now()): boolean {
  if (!settings || !settings.is_enabled || settings.activation_mode !== 'scheduled' || !settings.start_at) return false;
  const startMs = new Date(settings.start_at).getTime();
  return Number.isFinite(startMs) && nowMs < startMs;
}

export function isUserPermittedDuringMaintenance(
  session: AuthSession | null,
  settings: MaintenanceSettings | null | undefined,
  allowedUsers: MaintenanceAllowedUser[] = [],
  nowMs = Date.now()
): boolean {
  if (!isMaintenanceActiveNow(settings, nowMs)) return true;
  if (!session) return false;
  if (session.user.role === 'admin') return true;
  const entry = allowedUsers.find((a) => a.auth_user_id === session.auth_user_id);
  if (!entry) return false;
  if (!entry.expires_at) return true;
  const expMs = new Date(entry.expires_at).getTime();
  return Number.isFinite(expMs) && expMs > nowMs;
}

export async function setMaintenanceMode(payload: {
  is_enabled: boolean;
  activation_mode: MaintenanceActivationMode;
  title: string;
  message: string;
  start_at: string | null;
  restoration_at: string | null;
  auto_restore: boolean;
}): Promise<MaintenanceSettings> {
  const { data, error } = await supabase.rpc('set_maintenance_mode', {
    p_is_enabled: payload.is_enabled,
    p_activation_mode: payload.activation_mode,
    p_title: payload.title.trim(),
    p_message: payload.message.trim(),
    p_start_at: payload.start_at,
    p_restoration_at: payload.restoration_at,
    p_auto_restore: payload.auto_restore,
  });
  if (error) throw new Error(error.message);
  return data as MaintenanceSettings;
}

export async function grantMaintenanceAccess(
  actor: AuthSession,
  authUserIds: string[],
  expiresAtIso: string | null
): Promise<void> {
  if (authUserIds.length === 0) throw new Error('Select at least one user account.');
  const rows = authUserIds.map((uid) => ({
    auth_user_id: uid,
    expires_at: expiresAtIso,
    granted_by: actor.auth_user_id,
  }));
  const { error } = await supabase
    .from('maintenance_allowed_users')
    .upsert(rows, { onConflict: 'auth_user_id' });
  if (error) throw new Error(error.message);
  await logAuditEvent(
    'maintenance.grant_access',
    'System Settings',
    `Granted temporary maintenance access to ${authUserIds.length} account(s).`,
    'maintenance_allowed_users',
    undefined,
    'success',
    { count: authUserIds.length, expires_at: expiresAtIso }
  );
}

export async function revokeMaintenanceAccess(authUserId: string): Promise<void> {
  const { error } = await supabase
    .from('maintenance_allowed_users')
    .delete()
    .eq('auth_user_id', authUserId);
  if (error) throw new Error(error.message);
  await logAuditEvent(
    'maintenance.revoke_access',
    'System Settings',
    'Revoked temporary maintenance access for account.',
    'maintenance_allowed_users',
    authUserId,
    'success'
  );
}

export async function adminUpdateFormationSettings(
  actor: AuthSession,
  payload: { locked: boolean; default_capacity: number; max_override_capacity: number }
): Promise<void> {
  const { error } = await supabase
    .from('portal_settings')
    .upsert(
      { key: 'team_formation', value: payload, updated_by: actor.auth_user_id },
      { onConflict: 'key' }
    );
  if (error) throw new Error(error.message);
  await logAuditEvent(
    'settings.update_formation',
    'System Settings',
    `Updated team formation config (default: ${payload.default_capacity}, max: ${payload.max_override_capacity}, locked: ${payload.locked}).`,
    'portal_settings',
    'team_formation',
    'success',
    payload
  );
}

export { getStageMaxMarks };
