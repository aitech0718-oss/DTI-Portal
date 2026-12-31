export type UserRole = 'admin' | 'coordinator' | 'reviewer' | 'student';
export type AccountStatus = 'active' | 'inactive';
export type EvaluationStatus = 'draft' | 'published';
export type AttendanceStatus = 'present' | 'absent' | 'excused';
export type PriorityLevel = 'normal' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type SubmissionStatus = 'pending_verification' | 'verified' | 'resubmission_requested';
export type SchedulePublicationStatus = 'draft' | 'published';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface ReviewCriterion {
  key: string;
  label: string;
  /** null means combined stage total cap applies without a prescribed per-criterion cap */
  max_marks: number | null;
}

export interface Profile {
  id: string;
  auth_user_id: string;
  role: UserRole;
  authorized_roles?: UserRole[];
  full_name: string;
  email: string;
  phone: string;
  department: string;
  account_status: AccountStatus;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

export interface Reviewer {
  id: string;
  auth_user_id: string | null;
  faculty_id: string; // IT001..IT005
  faculty_name: string;
  email: string;
  designation: string;
  department: string;
  csv_faculty: string;
  expected_student_count: number;
  cabin_or_room: string;
  account_status: AccountStatus;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  auth_user_id: string | null;
  student_name: string;
  roll_number: string; // strictly TEXT
  email: string;
  bucket: string;
  reviewer_id: string | null;
  department: string;
  semester: number;
  section: string;
  batch: string;
  account_status: AccountStatus;
  must_change_password: boolean;
  is_external_dept?: boolean;
  source_order?: number | null;
  created_at: string;
  updated_at: string;
}

export interface Team {
  id: string;
  team_code: string; // 5-6 char alphanumeric for student joining ONLY (never shown to faculty)
  final_team_id?: string | null; // Original Team ID generated upon finalization (e.g., IT-2026-001)
  team_name: string;
  department: string;
  max_capacity: number;
  is_locked: boolean;
  is_finalized: boolean;
  finalized_at?: string | null;
  finalized_by?: string | null;
  assigned_reviewer_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  team_id: string;
  student_id: string;
  is_leader: boolean;
  is_active: boolean;
  joined_at: string;
  left_at?: string | null;
}

export interface TeamInvitation {
  id: string;
  team_id: string;
  invited_student_id: string;
  invited_by_student_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  created_at: string;
  responded_at: string | null;
}

export interface InvitableStudent {
  id: string;
  student_name: string;
  roll_number: string;
  email: string;
  section: string;
  bucket: string;
}

export interface PendingInviteDetail {
  id: string;
  team_id: string;
  team_name: string;
  invited_by_student_id: string;
  invited_by_name: string;
  invited_by_roll: string;
  created_at: string;
}

export interface Project {
  id: string;
  team_id: string;
  project_code: string; // Final Project ID: DTI-2027-XXX
  title: string;
  description: string;
  abstract: string;
  domain: string;
  project_type?: string;
  theme?: string;
  current_stage: number;
  progress_percent: number;
  status: string;
  verification_status?: 'draft' | 'pending_verification' | 'verified' | 'rejected';
  verified_by?: string | null;
  verified_at?: string | null;
  reviewer_remarks?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectVerificationHistory {
  id: string;
  project_id: string;
  team_id: string;
  event_type: 'submitted' | 'resubmitted' | 'verified' | 'rejected';
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  project_title: string;
  project_type: string;
  theme: string;
  domain: string;
  abstract: string;
  remarks: string;
  created_at: string;
}

export interface ReviewStage {
  id: string;
  stage_number: number;
  name: string;
  subtitle: string;
  max_marks: number;
  default_deadline: string | null;
  description: string;
  required_files: string[];
  file_templates?: Record<string, string>;
  is_active: boolean;
}

export interface ReviewTemplate {
  id: string;
  stage_id: string | null;
  document_label: string;
  title: string;
  description: string;
  file_name: string;
  file_path: string;
  file_size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
}

export interface SdgSubmission {
  id: string;
  team_id: string;
  sdg_goals: string[];
  title: string;
  summary: string;
  file_name: string;
  file_path: string;
  file_size_bytes: number;
  uploaded_by: string | null;
  attached_stage_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface EvaluationCriterionRow {
  id: string;
  stage_id: string;
  criterion_key: string;
  label: string;
  max_marks: number | null;
  sort_order: number;
}

export interface ReviewSchedule {
  id: string;
  reviewer_id: string;
  stage_id: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  venue: string;
  instructions: string;
  status: SchedulePublicationStatus;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Evaluation {
  id: string;
  team_id: string;
  project_id: string | null;
  stage_id: string;
  reviewer_id: string | null;
  status: EvaluationStatus;
  evaluated_at: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvaluationMark {
  id: string;
  evaluation_id: string;
  student_id: string;
  team_id: string;
  project_code: string | null;
  reviewer_id: string | null;
  stage_id: string;
  criteria_scores: Record<string, number>;
  marks_obtained: number;
  max_marks: number;
  feedback: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface EvaluationHistory {
  id: string;
  evaluation_id: string;
  student_id: string;
  previous_marks: number | null;
  new_marks: number;
  previous_criteria_scores?: Record<string, number> | null;
  new_criteria_scores?: Record<string, number>;
  previous_feedback: string | null;
  new_feedback: string;
  changed_by: string | null;
  change_reason: string;
  changed_at: string;
}

export interface AttendanceRecord {
  id: string;
  team_id: string;
  stage_id: string;
  student_id: string;
  status: AttendanceStatus;
  review_date: string;
  marked_by: string | null;
  remarks: string;
  created_at: string;
  updated_at: string;
}

export interface Instruction {
  id: string;
  team_id: string | null;
  reviewer_id: string | null;
  created_by: string | null;
  title: string;
  content: string;
  priority: PriorityLevel;
  due_date: string | null;
  is_acknowledged: boolean;
  created_at: string;
  updated_at: string;
}

export interface TaskItem {
  id: string;
  team_id: string;
  assigned_by: string | null;
  title: string;
  description: string;
  due_date: string | null;
  priority: PriorityLevel;
  status: TaskStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Submission {
  id: string;
  team_id: string;
  stage_id: string;
  document_label: string;
  uploaded_by: string | null;
  file_name: string;
  file_path: string;
  file_size_bytes: number;
  mime_type: string;
  status: SubmissionStatus;
  reviewer_comments: string;
  verified_by: string | null;
  verified_at: string | null;
  uploaded_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  reference_type?: string | null;
  reference_id?: string | null;
  target_view?: string | null;
  target_record_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  ticket_number: string;
  created_by: string;
  role: UserRole;
  category: string;
  custom_issue?: string | null;
  subject: string;
  description: string;
  priority: PriorityLevel;
  status: TicketStatus;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportTicketMessage {
  id: string;
  ticket_id: string;
  sender_id: string;
  message: string;
  is_internal: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: UserRole | null;
  user_name?: string | null;
  login_id?: string | null;
  action: string;
  module?: string | null;
  description?: string | null;
  entity_type: string;
  entity_id: string | null;
  status?: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface PortalSetting {
  id: string;
  key: string;
  value: Record<string, unknown>;
  description: string;
  updated_by: string | null;
  updated_at: string;
}

export type MaintenanceActivationMode = 'immediate' | 'scheduled' | 'emergency';

export interface MaintenanceSettings {
  id: number;
  is_enabled: boolean;
  activation_mode: MaintenanceActivationMode;
  title: string;
  message: string;
  start_at: string | null;
  restoration_at: string | null;
  auto_restore: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface MaintenanceAllowedUser {
  id: string;
  auth_user_id: string;
  expires_at: string | null;
  granted_by: string | null;
  created_at: string;
}

export interface OtherDeptMemberRequest {
  id: string;
  team_id: string;
  requested_by: string;
  student_name: string;
  roll_number: string;
  department: string;
  email: string;
  phone: string;
  semester: number;
  section: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_remarks: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_student_id: string | null;
  created_at: string;
}

export interface PaperPublication {
  id: string;
  team_id: string;
  submitted_by: string | null;
  paper_title: string;
  journal_or_conference: string;
  publication_type: 'Journal' | 'Conference' | 'Book Chapter' | 'Patent' | 'Preprint';
  publication_status: 'Submitted' | 'Under Review' | 'Accepted' | 'Published';
  doi_or_link: string;
  published_date: string | null;
  verification_status: 'pending_verification' | 'verified' | 'rejected';
  reviewer_remarks: string;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PortalDatabase {
  profiles: Profile[];
  reviewers: Reviewer[];
  students: Student[];
  teams: Team[];
  team_members: TeamMember[];
  team_invitations: TeamInvitation[];
  projects: Project[];
  project_verification_history: ProjectVerificationHistory[];
  review_stages: ReviewStage[];
  evaluation_criteria: EvaluationCriterionRow[];
  review_schedules: ReviewSchedule[];
  evaluations: Evaluation[];
  evaluation_marks: EvaluationMark[];
  evaluation_history: EvaluationHistory[];
  attendance: AttendanceRecord[];
  instructions: Instruction[];
  tasks: TaskItem[];
  submissions: Submission[];
  notifications: NotificationItem[];
  support_tickets: SupportTicket[];
  support_ticket_messages: SupportTicketMessage[];
  audit_logs: AuditLog[];
  portal_settings: PortalSetting[];
  maintenance_settings?: MaintenanceSettings[];
  maintenance_allowed_users?: MaintenanceAllowedUser[];
  other_dept_member_requests?: OtherDeptMemberRequest[];
  paper_publications?: PaperPublication[];
  review_templates?: ReviewTemplate[];
  sdg_submissions?: SdgSubmission[];
}

export interface AuthSession {
  auth_user_id: string;
  user: Profile;
  authorizedRoles: UserRole[];
  needsRoleSelection?: boolean;
  student: Student | null;
  reviewer: Reviewer | null;
}

export interface TeamPreview {
  team_id: string;
  team_code: string;
  team_name: string;
  project_title: string | null;
  project_code: string | null;
  department: string;
  max_capacity: number;
  is_locked: boolean;
  is_finalized?: boolean;
  member_count: number;
  leader_name: string;
  leader_roll_number: string;
  member_names: string[];
}

export interface EnrichedTeamMember {
  membership: TeamMember;
  student: Student;
}

export interface EnrichedTeam {
  team: Team;
  project: Project | null;
  reviewer: Reviewer | null;
  members: EnrichedTeamMember[];
  teamStatus: 'Team Created' | 'Waiting for Member' | 'Ready to Finalize' | 'Finalized';
  projectStatus: 'Project Not Created' | 'Project Created' | 'Ready for Review';
}

export interface EnrichedStudent {
  student: Student;
  reviewer: Reviewer | null;
  team: Team | null;
  membership: TeamMember | null;
  project: Project | null;
}

export interface EnrichedReviewer {
  reviewer: Reviewer;
  assignedStudentsCount: number;
  assignedTeams: Team[];
}

export interface BulkPublishSummary {
  stage_id: string;
  stage_name: string;
  eligible_team_ids: string[];
  eligible_teams_count: number;
  eligible_students_count: number;
  incomplete_teams: Array<{ team_code: string; team_name: string; reason: string }>;
  already_published_count: number;
}
