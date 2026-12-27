import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Power,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  adminUpdateFormationSettings,
  formatISTDateTime,
  grantMaintenanceAccess,
  isMaintenanceActiveNow,
  isMaintenanceScheduledPending,
  parseISTInputToIso,
  revokeMaintenanceAccess,
  setMaintenanceMode,
  toISTInputValue,
} from '../../services/portalService';
import type { MaintenanceActivationMode } from '../../types/portal';
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, INPUT_CLS, SectionHeader } from '../ui/Primitives';

export function SystemSettingsPage() {
  const { session, db, refresh, notify } = usePortal();
  const settings = db?.maintenance_settings?.[0] ?? null;
  const allowedUsers = db?.maintenance_allowed_users ?? [];

  const [mode, setMode] = useState<MaintenanceActivationMode>('immediate');
  const [title, setTitle] = useState('Scheduled System Maintenance');
  const [message, setMessage] = useState(
    'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.'
  );
  const [startInput, setStartInput] = useState('');
  const [restoreInput, setRestoreInput] = useState('');
  const [autoRestore, setAutoRestore] = useState(true);
  const [savingMaint, setSavingMaint] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);

  // Allowed users picker state
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'student' | 'reviewer' | 'coordinator'>('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [expiryInput, setExpiryInput] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [granting, setGranting] = useState(false);

  // Extra System Settings: Team Formation Governance
  const formationSetting = db?.portal_settings.find((s) => s.key === 'team_formation')?.value as
    | { locked?: boolean; default_capacity?: number; max_override_capacity?: number }
    | undefined;
  const [formLocked, setFormLocked] = useState(Boolean(formationSetting?.locked));
  const [defaultCap, setDefaultCap] = useState(Number(formationSetting?.default_capacity ?? 2));
  const [maxOverrideCap, setMaxOverrideCap] = useState(Number(formationSetting?.max_override_capacity ?? 6));
  const [savingFormation, setSavingFormation] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setMode(settings.activation_mode === 'emergency' ? 'immediate' : settings.activation_mode);
    setTitle(settings.title || 'Scheduled System Maintenance');
    setMessage(
      settings.message ||
        'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.'
    );
    setStartInput(toISTInputValue(settings.start_at) || toISTInputValue(new Date().toISOString()));
    setRestoreInput(
      toISTInputValue(settings.restoration_at) ||
        toISTInputValue(new Date(Date.now() + 30 * 60_000).toISOString())
    );
    setAutoRestore(Boolean(settings.auto_restore));
  }, [settings?.updated_at, settings?.is_enabled]);

  useEffect(() => {
    setFormLocked(Boolean(formationSetting?.locked));
    setDefaultCap(Number(formationSetting?.default_capacity ?? 2));
    setMaxOverrideCap(Number(formationSetting?.max_override_capacity ?? 6));
  }, [formationSetting?.locked, formationSetting?.default_capacity, formationSetting?.max_override_capacity]);

  const activeNow = isMaintenanceActiveNow(settings);
  const scheduledPending = isMaintenanceScheduledPending(settings);

  const sectionOptions = useMemo(() => {
    const secs = new Set<string>();
    (db?.students ?? []).forEach((s) => {
      if (s.section) secs.add(s.section);
    });
    return Array.from(secs).sort();
  }, [db?.students]);

  const candidateUsers = useMemo(() => {
    if (!db) return [];
    const allowedSet = new Set(allowedUsers.map((a) => a.auth_user_id));
    const q = userSearch.trim().toLowerCase();
    return db.profiles
      .filter((p) => p.role !== 'admin' && p.account_status === 'active' && !allowedSet.has(p.auth_user_id))
      .map((p) => {
        const stu = db.students.find((s) => s.auth_user_id === p.auth_user_id);
        const rev = db.reviewers.find((r) => r.auth_user_id === p.auth_user_id);
        const code = stu?.roll_number ?? rev?.faculty_id ?? p.role.toUpperCase();
        const section = stu?.section ?? '';
        return { profile: p, code, section };
      })
      .filter((item) => {
        if (roleFilter !== 'ALL' && item.profile.role !== roleFilter) return false;
        if (sectionFilter !== 'ALL' && item.section !== sectionFilter) return false;
        if (!q) return true;
        return (
          item.profile.full_name.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.profile.email.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [db, allowedUsers, userSearch, roleFilter, sectionFilter]);

  if (!session || !db) return null;

  const handleEnableOrUpdateMaintenance = async () => {
    setMaintError(null);
    const trimmedTitle = title.trim();
    const trimmedMsg = message.trim();
    if (trimmedTitle.length < 3) {
      setMaintError('Maintenance Title must be at least 3 characters.');
      return;
    }
    if (trimmedMsg.length < 5) {
      setMaintError('Maintenance Message / Reason must be at least 5 characters.');
      return;
    }
    const startIso =
      mode === 'scheduled'
        ? parseISTInputToIso(startInput)
        : parseISTInputToIso(startInput) ?? new Date().toISOString();
    const restoreIso = parseISTInputToIso(restoreInput);

    if (mode === 'scheduled' && !startIso) {
      setMaintError('Please select a valid Start Date & Time (Asia/Kolkata IST).');
      return;
    }
    if (autoRestore && !restoreIso) {
      setMaintError('Please select an Expected Restoration Date & Time (Asia/Kolkata IST) when Auto-Restore is enabled.');
      return;
    }
    if (startIso && restoreIso && new Date(restoreIso).getTime() <= new Date(startIso).getTime()) {
      setMaintError('Expected Restoration Date & Time must be strictly after Start Date & Time (Asia/Kolkata IST).');
      return;
    }

    setSavingMaint(true);
    try {
      await setMaintenanceMode({
        is_enabled: true,
        activation_mode: mode,
        title: trimmedTitle,
        message: trimmedMsg,
        start_at: startIso,
        restoration_at: restoreIso,
        auto_restore: autoRestore,
      });
      await refresh();
      notify(
        mode === 'scheduled'
          ? 'Scheduled maintenance window saved (Asia/Kolkata IST).'
          : 'Maintenance mode enabled across all portal sessions.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update maintenance settings.';
      setMaintError(msg);
      notify(msg, 'error');
    } finally {
      setSavingMaint(false);
    }
  };

  const handleEmergencyMaintenance = async () => {
    setMaintError(null);
    const nowIso = new Date().toISOString();
    const restoreIso =
      parseISTInputToIso(restoreInput) ?? new Date(Date.now() + 30 * 60_000).toISOString();
    const validRestore =
      new Date(restoreIso).getTime() > Date.now()
        ? restoreIso
        : new Date(Date.now() + 30 * 60_000).toISOString();

    setSavingMaint(true);
    try {
      await setMaintenanceMode({
        is_enabled: true,
        activation_mode: 'emergency',
        title: title.trim() || 'Emergency System Maintenance',
        message:
          message.trim() ||
          'REC DTI Portal is undergoing emergency maintenance. Access will resume shortly.',
        start_at: nowIso,
        restoration_at: validRestore,
        auto_restore: autoRestore,
      });
      await refresh();
      notify('Emergency Maintenance activated immediately!', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Emergency maintenance activation failed.';
      setMaintError(msg);
      notify(msg, 'error');
    } finally {
      setSavingMaint(false);
    }
  };

  const handleDisableMaintenance = async () => {
    setMaintError(null);
    setSavingMaint(true);
    try {
      await setMaintenanceMode({
        is_enabled: false,
        activation_mode: 'immediate',
        title: title.trim() || 'Scheduled System Maintenance',
        message: message.trim() || 'REC DTI Portal is operational.',
        start_at: null,
        restoration_at: null,
        auto_restore: true,
      });
      await refresh();
      notify('Maintenance mode disabled. Normal portal access restored.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to disable maintenance mode.';
      setMaintError(msg);
      notify(msg, 'error');
    } finally {
      setSavingMaint(false);
    }
  };

  const handleGrantAccess = async () => {
    if (selectedUids.length === 0) return;
    setGranting(true);
    try {
      const expIso = expiryInput ? parseISTInputToIso(expiryInput) : null;
      await grantMaintenanceAccess(session, selectedUids, expIso);
      setSelectedUids([]);
      setExpiryInput('');
      await refresh();
      notify(`Granted temporary maintenance access to ${selectedUids.length} account(s).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to grant access.', 'error');
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeAccess = async (uid: string) => {
    try {
      await revokeMaintenanceAccess(uid);
      await refresh();
      notify('Revoked temporary maintenance access.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to revoke access.', 'error');
    }
  };

  const handleSaveFormation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (defaultCap < 2 || defaultCap > maxOverrideCap) {
      notify('Default capacity must be between 2 and Max Override Capacity.', 'error');
      return;
    }
    setSavingFormation(true);
    try {
      await adminUpdateFormationSettings(session, {
        locked: formLocked,
        default_capacity: defaultCap,
        max_override_capacity: maxOverrideCap,
      });
      await refresh();
      notify('Team formation settings updated!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save formation settings.', 'error');
    } finally {
      setSavingFormation(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader
        eyebrow="Administration & Governance"
        title="System Settings"
        subtitle="Manage Maintenance Mode (Asia/Kolkata), temporary bypass accounts, and portal configuration."
      />

      {/* 1. Maintenance Control Centre (Asia/Kolkata) */}
      <Card className="p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wrench className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h2 className="font-headline text-title-md text-on-surface">
                Maintenance Control Centre (Asia/Kolkata)
              </h2>
              <p className="font-body text-[12px] text-on-surface-muted">
                Control system-wide maintenance mode, scheduled windows, and selective user access.
              </p>
            </div>
          </div>
          <Badge tone={activeNow ? 'error' : scheduledPending ? 'warning' : 'success'}>
            {activeNow ? 'Maintenance Active' : scheduledPending ? 'Scheduled' : 'Operational'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
            <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">System Status</p>
            <p className={`font-headline text-title-md mt-0.5 ${activeNow ? 'text-error' : scheduledPending ? 'text-warning' : 'text-on-surface'}`}>
              {activeNow ? 'Maintenance Active' : scheduledPending ? 'Scheduled' : 'Operational'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
            <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Start Time (IST)</p>
            <p className="font-mono text-body-sm font-semibold text-on-surface mt-0.5">
              {formatISTDateTime(settings?.start_at)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
            <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Expected Restoration</p>
            <p className="font-mono text-body-sm font-semibold text-on-surface mt-0.5">
              {formatISTDateTime(settings?.restoration_at)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle">
            <p className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted">Permitted Accounts</p>
            <p className="font-headline text-title-md text-primary mt-0.5">
              {allowedUsers.length} (+ Admin)
            </p>
          </div>
        </div>

        {maintError && (
          <div className="p-3 rounded-xl bg-error-container border border-error/30 text-error font-body text-body-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{maintError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Activation Mode</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as MaintenanceActivationMode)}
              className={INPUT_CLS}
            >
              <option value="immediate">Immediate Maintenance</option>
              <option value="scheduled">Scheduled Maintenance</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Maintenance Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Scheduled System Maintenance"
              className={INPUT_CLS}
            />
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-label text-[11px] uppercase text-on-surface-muted">Maintenance Message / Reason</span>
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly."
            className={INPUT_CLS}
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Start Date &amp; Time (IST)</span>
            <input
              type="datetime-local"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Expected Restoration Date &amp; Time (IST)</span>
            <input
              type="datetime-local"
              value={restoreInput}
              onChange={(e) => setRestoreInput(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoRestore}
            onChange={(e) => setAutoRestore(e.target.checked)}
            className="rounded border-outline text-primary"
          />
          <span className="font-body text-body-sm text-on-surface">
            Automatically restore normal access when Expected Restoration time is reached
          </span>
        </label>

        <div className="pt-2 border-t border-outline-subtle flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={savingMaint}
            onClick={() => void handleEnableOrUpdateMaintenance()}
            className={BTN_PRIMARY}
          >
            <ShieldAlert className="w-4 h-4" />
            {savingMaint
              ? 'Applying...'
              : settings?.is_enabled
              ? 'Update Maintenance Window'
              : 'Enable Maintenance Mode'}
          </button>

          <button
            type="button"
            disabled={savingMaint}
            onClick={() => void handleEmergencyMaintenance()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#C62828] hover:bg-[#B71C1C] text-white font-label text-label-sm shadow-sm transition-colors disabled:opacity-60"
          >
            <AlertTriangle className="w-4 h-4" />
            Emergency Maintenance Now
          </button>

          {settings?.is_enabled && (
            <button
              type="button"
              disabled={savingMaint}
              onClick={() => void handleDisableMaintenance()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-success text-on-success font-label text-label-sm shadow-sm transition-colors disabled:opacity-60"
            >
              <Power className="w-4 h-4" />
              Restore Normal Access Now
            </button>
          )}
        </div>
      </Card>

      {/* 2. Allowed Users During Maintenance */}
      <Card className="p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h2 className="font-headline text-title-md text-on-surface">Allowed Users During Maintenance</h2>
              <p className="font-body text-[12px] text-on-surface-muted">
                Admin always retains access. Select individual or multiple accounts to grant temporary access during maintenance.
              </p>
            </div>
          </div>
          <Badge tone="primary">{allowedUsers.length} Permitted</Badge>
        </div>

        {allowedUsers.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="font-label text-[10px] uppercase tracking-wider text-primary">Currently Permitted Users</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {allowedUsers.map((entry) => {
                const prof = db.profiles.find((p) => p.auth_user_id === entry.auth_user_id);
                return (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-label text-body-sm font-bold text-on-surface truncate">
                        {prof?.full_name ?? entry.auth_user_id}
                      </p>
                      <p className="font-body text-[11px] text-on-surface-muted">
                        {entry.expires_at ? `Expires: ${formatISTDateTime(entry.expires_at)}` : 'No expiry'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeAccess(entry.auth_user_id)}
                      className={BTN_OUTLINE}
                    >
                      <UserMinus className="w-3.5 h-3.5 text-error" /> Revoke
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search name, Roll No, Faculty ID..."
            className={INPUT_CLS}
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | 'student' | 'reviewer' | 'coordinator')}
            className={INPUT_CLS}
          >
            <option value="ALL">All Roles</option>
            <option value="student">Student</option>
            <option value="reviewer">Faculty / Reviewer</option>
            <option value="coordinator">Coordinator</option>
          </select>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className={INPUT_CLS}
          >
            <option value="ALL">All Sections</option>
            {sectionOptions.map((sec) => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase text-on-surface-muted">Optional Access Expiry (IST)</span>
            <input
              type="datetime-local"
              value={expiryInput}
              onChange={(e) => setExpiryInput(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
          <button
            type="button"
            disabled={selectedUids.length === 0 || granting}
            onClick={() => void handleGrantAccess()}
            className={BTN_PRIMARY}
          >
            <UserPlus className="w-4 h-4" />
            {granting ? 'Granting...' : `Grant Temporary Access (${selectedUids.length})`}
          </button>
        </div>

        <div className="rounded-xl border border-outline-subtle divide-y divide-outline-subtle max-h-72 overflow-y-auto bg-surface">
          {candidateUsers.length === 0 ? (
            <p className="p-4 text-center font-body text-body-sm text-on-surface-muted">
              No matching users found.
            </p>
          ) : (
            candidateUsers.map(({ profile, code }) => {
              const checked = selectedUids.includes(profile.auth_user_id);
              return (
                <label
                  key={profile.auth_user_id}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-canvas cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setSelectedUids((prev) =>
                        e.target.checked
                          ? [...prev, profile.auth_user_id]
                          : prev.filter((id) => id !== profile.auth_user_id)
                      );
                    }}
                    className="rounded border-outline text-primary"
                  />
                  <div className="min-w-0">
                    <p className="font-label text-body-sm font-bold text-on-surface truncate">
                      {profile.full_name}
                    </p>
                    <p className="font-mono text-[11px] text-on-surface-muted">
                      {code} • {profile.role}
                    </p>
                  </div>
                </label>
              );
            })
          )}
        </div>
      </Card>

      {/* 3. Extra System Settings (Team Formation Governance & Portal Info) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-primary" />
                <h2 className="font-headline text-title-md text-on-surface">Team Formation Governance</h2>
              </div>
              <Badge tone={formLocked ? 'error' : 'success'}>
                {formLocked ? 'Globally Locked' : 'Open'}
              </Badge>
            </div>
            <form id="formation-settings-form" onSubmit={handleSaveFormation} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Default Team Capacity</span>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={defaultCap}
                    onChange={(e) => setDefaultCap(Number(e.target.value))}
                    className={INPUT_CLS}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-on-surface-muted">Max Override Capacity</span>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={maxOverrideCap}
                    onChange={(e) => setMaxOverrideCap(Number(e.target.value))}
                    className={INPUT_CLS}
                  />
                </label>
              </div>
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-surface-canvas border border-outline-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={formLocked}
                  onChange={(e) => setFormLocked(e.target.checked)}
                  className="rounded border-outline text-primary"
                />
                <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-on-surface">
                  {formLocked ? <Lock className="w-4 h-4 text-error" /> : <Unlock className="w-4 h-4 text-success" />}
                  Lock new team creation &amp; joining globally
                </span>
              </label>
            </form>
          </div>
          <div className="flex justify-end pt-2 border-t border-outline-subtle">
            <button
              type="submit"
              form="formation-settings-form"
              disabled={savingFormation}
              className={BTN_PRIMARY}
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingFormation ? 'Saving...' : 'Save Formation Settings'}
            </button>
          </div>
        </Card>

        <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-primary" />
                <h2 className="font-headline text-title-md text-on-surface">Academic &amp; System Diagnostics</h2>
              </div>
              <Badge tone="primary">GE23627</Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase text-on-surface-muted">Institution</p>
                <p className="font-label text-body-sm font-bold text-on-surface mt-0.5">Rajalakshmi Engineering College</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase text-on-surface-muted">Course &amp; Academic Year</p>
                <p className="font-mono text-body-sm font-bold text-primary mt-0.5">GE23627 • 2026–2027</p>
              </div>
              <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase text-on-surface-muted">System Timezone</p>
                <p className="font-mono text-body-sm font-bold text-on-surface mt-0.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-primary" /> Asia/Kolkata (IST)
                </p>
              </div>
              <div className="p-3 rounded-xl bg-surface-canvas border border-outline-subtle">
                <p className="font-label text-[10px] uppercase text-on-surface-muted">Active Database Records</p>
                <p className="font-mono text-body-sm font-bold text-on-surface mt-0.5">
                  {db.students.length} Students • {db.teams.length} Teams
                </p>
              </div>
            </div>
          </div>
          <div className="flex justify-end pt-2 border-t border-outline-subtle">
            <button type="button" onClick={() => void refresh()} className={BTN_OUTLINE}>
              <RefreshCw className="w-4 h-4" /> Sync Live State
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
