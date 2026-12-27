import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { getInitials, validatePasswordStrength } from '../../lib/exportUtils';
import {
  disableWebPush,
  enableWebPush,
  getPwaInstallState,
  getWebPushStatus,
  sendTestWebPush,
  subscribePwaState,
  triggerPwaInstall,
  type WebPushStatus,
} from '../../lib/pwa';
import { updateOwnProfile, updateUserPassword } from '../../services/portalService';
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, INPUT_CLS, Modal } from '../ui/Primitives';
import { AppBrandLoader } from './AppBrandLoader';

export function ProfilePage() {
  const { session, setSession, refresh, notify } = usePortal();
  const [phone, setPhone] = useState(session?.user.phone ?? '');
  const [fullName, setFullName] = useState(session?.user.full_name ?? '');
  const [editOpen, setEditOpen] = useState(false);

  const [pwdOpen, setPwdOpen] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState<WebPushStatus>({
    supported: true,
    permission: typeof Notification !== 'undefined' ? Notification.permission : 'default',
    subscribed: false,
    endpoint: null,
  });
  const [pwaState, setPwaState] = useState(() => getPwaInstallState());

  useEffect(() => {
    void getWebPushStatus().then(setPushStatus);
    return subscribePwaState(() => setPwaState(getPwaInstallState()));
  }, []);

  if (!session) return null;

  const role = session.user.role;
  const roleLabel =
    role === 'admin'
      ? 'Administrator'
      : role === 'coordinator'
      ? 'Coordinator'
      : role === 'reviewer'
      ? 'Faculty Reviewer'
      : 'Student';

  const idValue =
    session.student?.roll_number ??
    session.reviewer?.faculty_id ??
    (role === 'admin' ? 'ADMIN' : 'COORD');

  const designationOrSem = session.student
    ? `Year 3 / Sem ${session.student.semester}${session.student.section ? ` • Sec ${session.student.section}` : ''}`
    : session.reviewer?.designation || (role === 'admin' ? 'System Administrator' : 'DTI Coordinator');

  const responsibilityText =
    role === 'admin'
      ? 'System Administration: IT Users, Academic Setup, Review Config, Support & Audit Control'
      : role === 'coordinator'
      ? 'Program Oversight: Read-only monitoring across all reviewers, students, marks, attendance & uploaded PDFs'
      : role === 'reviewer'
      ? 'Faculty Evaluation: Common review scheduling, criterion-wise mark entry, attendance & PDF verification'
      : `Team & Project Deliverables: GE23627 team formation, project submission & review PDF uploads${session.student?.bucket ? ` (${session.student.bucket})` : ''}`;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateOwnProfile(session, {
        phone,
        full_name: role === 'admin' ? fullName : undefined,
      });
      setSession(updated);
      setEditOpen(false);
      await refresh();
      notify('Profile updated successfully!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validatePasswordStrength(newPwd);
    if (err) {
      notify(err, 'error');
      return;
    }
    if (newPwd !== confirmPwd) {
      notify('New passwords do not match.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateUserPassword(session, newPwd);
      setSession(updated);
      setNewPwd('');
      setConfirmPwd('');
      setPwdOpen(false);
      notify('Password changed successfully!', 'success');
    } catch (e2) {
      notify(e2 instanceof Error ? e2.message : 'Password change failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Left Card: Identity & Account Status */}
        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-16 h-16 rounded-full bg-primary text-on-primary font-headline text-headline-md flex items-center justify-center shrink-0 shadow-sm">
                  {getInitials(session.user.full_name)}
                </div>
                <div className="min-w-0">
                  <Badge tone="primary">{roleLabel}</Badge>
                  <p className="font-mono text-[12px] text-primary font-semibold mt-1">{idValue}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPhone(session.user.phone ?? '');
                  setFullName(session.user.full_name ?? '');
                  setEditOpen(true);
                }}
                className={BTN_OUTLINE}
              >
                <Edit3 className="w-4 h-4" /> Edit Profile
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Full Name</p>
                <p className="font-headline text-title-md text-on-surface mt-0.5 truncate">{session.user.full_name}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Institutional Email</p>
                <p className="font-body text-body-sm font-bold text-on-surface mt-0.5 truncate">{session.user.email}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Department</p>
                <p className="font-body text-body-sm font-bold text-on-surface mt-0.5">{session.user.department || 'Information Technology'}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Phone Number</p>
                <p className="font-mono text-body-sm font-semibold text-on-surface mt-0.5">{session.user.phone || 'Not provided'}</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
              <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted mb-1.5">Assigned Roles</p>
              <Badge tone="warning">{roleLabel}</Badge>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-body-sm font-bold text-success">
              <CheckCircle2 className="w-4 h-4" /> Account {session.user.account_status === 'active' ? 'Active' : 'Inactive'}
            </span>
            <button type="button" onClick={() => setPwdOpen(true)} className={BTN_OUTLINE}>
              <KeyRound className="w-4 h-4" /> Change Password
            </button>
          </div>
        </Card>

        {/* Right Card: Professional / Academic Details & Responsibilities */}
        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-primary shrink-0" />
                <h2 className="font-headline text-title-md text-on-surface">
                  {role === 'student' ? 'Academic Details & Responsibilities' : 'Professional Details & Responsibilities'}
                </h2>
              </div>
              <Badge tone="warning">{roleLabel}</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">
                  {role === 'student' ? 'Roll Number' : 'Staff ID'}
                </p>
                <p className="font-mono text-body-sm font-bold text-primary mt-0.5">{idValue}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">
                  {role === 'student' ? 'Year / Semester' : 'Designation'}
                </p>
                <p className="font-body text-body-sm font-bold text-on-surface mt-0.5">{designationOrSem}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle sm:col-span-2">
                <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Department</p>
                <p className="font-body text-body-sm font-bold text-on-surface mt-0.5">{session.user.department || 'Information Technology'}</p>
              </div>
            </div>

            <div>
              <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted mb-1.5">
                Assigned System Role
              </p>
              <Badge tone="success">{roleLabel} (Active)</Badge>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
              <p className="font-label text-[10px] uppercase tracking-wider text-primary mb-1">
                Active Academic Responsibilities
              </p>
              <p className="font-body text-body-sm text-on-surface leading-relaxed">
                • {responsibilityText}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-outline-subtle flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => setPwdOpen(true)} className={BTN_OUTLINE}>
              <KeyRound className="w-4 h-4" /> Change Password
            </button>
          </div>
        </Card>
      </div>

      {pushBusy && <AppBrandLoader variant="push" overlay />}

      {/* Background Web Push & Install DTI Portal App (PWA) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-5 h-5 text-primary shrink-0" />
                <h2 className="font-headline text-title-md text-on-surface">Background Web Push</h2>
              </div>
              <Badge
                tone={
                  pushStatus.subscribed && pushStatus.permission === 'granted'
                    ? 'success'
                    : pushStatus.permission === 'denied'
                    ? 'error'
                    : 'neutral'
                }
              >
                {pushStatus.subscribed && pushStatus.permission === 'granted'
                  ? 'active'
                  : pushStatus.permission}
              </Badge>
            </div>
            <p className="font-body text-body-sm text-on-surface-muted leading-relaxed">
              Receive real-time review schedules, mark publications, and project verification alerts even when DTI Portal is closed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={!pushStatus.supported || pushBusy}
              onClick={async () => {
                setPushBusy(true);
                try {
                  const next = await enableWebPush();
                  setPushStatus(next);
                  notify('Background Web Push enabled for this device!', 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Unable to enable Web Push.', 'error');
                } finally {
                  setPushBusy(false);
                }
              }}
              className={BTN_PRIMARY}
            >
              Enable Push Notifications
            </button>
            <button
              type="button"
              disabled={!pushStatus.supported || pushBusy || (!pushStatus.subscribed && pushStatus.permission !== 'granted')}
              onClick={async () => {
                setPushBusy(true);
                try {
                  const res = await sendTestWebPush();
                  if (res.sent > 0) {
                    notify('Test push notification sent!', 'success');
                  } else {
                    notify('No active push delivery succeeded. Try re-enabling push.', 'info');
                  }
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Unable to send test notification.', 'error');
                } finally {
                  setPushBusy(false);
                }
              }}
              className={`${BTN_OUTLINE} border-outline bg-white text-on-surface disabled:opacity-70 disabled:bg-surface-canvas disabled:text-on-surface-muted`}
            >
              Send Test Notification
            </button>
            <button
              type="button"
              disabled={!pushStatus.supported || pushBusy || (!pushStatus.subscribed && pushStatus.permission !== 'granted')}
              onClick={async () => {
                setPushBusy(true);
                try {
                  const next = await disableWebPush();
                  setPushStatus(next);
                  notify('Background Web Push disabled on this device.', 'info');
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Unable to disable Web Push.', 'error');
                } finally {
                  setPushBusy(false);
                }
              }}
              className={`${BTN_OUTLINE} border-outline bg-white text-on-surface disabled:opacity-70 disabled:bg-surface-canvas disabled:text-on-surface-muted`}
            >
              Disable
            </button>
          </div>
        </Card>

        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl border border-outline-subtle bg-white p-1 shadow-sm shrink-0 flex items-center justify-center overflow-hidden">
                <img
                  src="/dti-app-logo.jpg"
                  alt="DTI Portal App Logo"
                  className="w-full h-full object-contain rounded-xl"
                />
              </div>
              <div className="min-w-0">
                <h2 className="font-headline text-title-md text-primary">Install DTI Portal App (PWA)</h2>
                <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                  Rajalakshmi Engineering College • Fast home-screen access &amp; offline portal viewing
                </p>
              </div>
            </div>
            {pwaState.isInstalled ? (
              <Badge tone="success">Installed</Badge>
            ) : pwaState.canInstall ? (
              <button
                type="button"
                onClick={async () => {
                  const outcome = await triggerPwaInstall();
                  if (outcome === 'accepted') {
                    notify('DTI Portal App installed!', 'success');
                  }
                }}
                className={BTN_PRIMARY}
              >
                <Download className="w-4 h-4" /> Install App
              </button>
            ) : null}
          </div>

          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 font-label text-[12px] font-bold text-on-surface">
              <Smartphone className="w-4 h-4 text-primary" />
              <span>Browser Installation Guide</span>
            </div>
            <p className="font-body text-[12px] text-on-surface-muted leading-relaxed">
              In Chrome, Edge, or Brave, click the <strong className="text-on-surface">Install icon</strong> in the address bar or open browser menu →{' '}
              <strong className="text-on-surface">Install DTI Portal / Add to Home screen</strong>.
            </p>
          </div>
        </Card>
      </div>

      {/* Edit Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile"
        subtitle="Update your contact details."
      >
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Full Name</span>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={role !== 'admin'}
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Phone Number</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Enter 10-digit mobile number"
              className={INPUT_CLS}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        open={pwdOpen}
        onClose={() => setPwdOpen(false)}
        title="Change Password"
        subtitle="Minimum 8 characters with uppercase, number, and special character."
      >
        <form onSubmit={handleChangePassword} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">New Password</span>
            <div className="relative flex items-center">
              <input
                type={showNewPwd ? 'text' : 'password'}
                required
                minLength={8}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Enter new password"
                className={`${INPUT_CLS} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowNewPwd((s) => !s)}
                className="absolute right-3 text-on-surface-muted hover:text-primary"
              >
                {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Confirm New Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Confirm new password"
              className={INPUT_CLS}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPwdOpen(false)} className={BTN_OUTLINE}>Cancel</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              <ShieldCheck className="w-4 h-4" /> {saving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
