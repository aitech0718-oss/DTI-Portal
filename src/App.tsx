import React from 'react';
import { AlertCircle, Clock, LogOut, RefreshCcw, Wrench } from 'lucide-react';
import { PortalProvider, usePortal } from './context/PortalContext';
import { AppBrandLoader } from './components/shared/AppBrandLoader';
import { formatISTDateTime, isUserPermittedDuringMaintenance } from './services/portalService';
import { LoginPage } from './pages/LoginPage';
import { StudentPortal } from './pages/student/StudentPortal';
import { ReviewerPortal } from './pages/reviewer/ReviewerPortal';
import { AdminPortal } from './pages/admin/AdminPortal';
import { CoordinatorPortal } from './pages/coordinator/CoordinatorPortal';

function PortalRouter() {
  const { session, db, loading, error, nowMs, refresh, logout } = usePortal();

  if (loading) {
    return <AppBrandLoader variant="boot" fullscreen />;
  }

  if (!session) {
    return <LoginPage />;
  }

  if (session.user.must_change_password) {
    return <LoginPage forcePasswordChange />;
  }

  const maintSettings = db?.maintenance_settings?.[0] ?? null;
  const maintAllowed = db?.maintenance_allowed_users ?? [];
  if (!isUserPermittedDuringMaintenance(session, maintSettings, maintAllowed, nowMs)) {
    return (
      <div className="min-h-screen bg-surface-canvas flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white border border-outline-subtle rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col items-center text-center gap-4">
          <div className="w-20 h-20 rounded-2xl p-1.5 bg-gradient-to-tr from-primary via-accent to-primary shadow-md flex items-center justify-center">
            <div className="w-full h-full rounded-xl bg-white flex items-center justify-center overflow-hidden">
              <img src="/dti-app-logo.jpg" alt="REC DTI Portal" className="w-[85%] h-[85%] object-contain" />
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-[11px] font-bold">
            <Wrench className="w-3.5 h-3.5" /> Maintenance Mode Active
          </span>

          <h1 className="font-headline text-headline-lg text-primary">
            {maintSettings?.title || 'Scheduled System Maintenance'}
          </h1>
          <p className="font-body text-body-md text-on-surface-muted leading-relaxed">
            {maintSettings?.message ||
              'REC DTI Portal is temporarily undergoing scheduled maintenance. Please check back shortly.'}
          </p>

          <div className="w-full p-3.5 rounded-xl bg-surface-canvas border border-outline-subtle flex flex-col gap-1">
            <span className="font-label text-[10px] uppercase tracking-wider text-on-surface-muted flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-primary" /> Expected Restoration (Asia/Kolkata IST)
            </span>
            <span className="font-mono text-body-sm font-bold text-on-surface">
              {maintSettings?.restoration_at
                ? formatISTDateTime(maintSettings.restoration_at)
                : 'Will be restored shortly by Administrator'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm shadow-sm"
            >
              <RefreshCcw className="w-4 h-4" /> Check Status
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-outline bg-white text-on-surface font-label text-label-sm"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (error && !db) {
    return (
      <div className="min-h-screen bg-surface-canvas flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-surface border border-error/30 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2.5 text-error">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <h1 className="font-headline text-title-md">Database Connection Issue</h1>
          </div>
          <p className="font-body text-body-sm text-on-surface-muted">{error}</p>
          <p className="font-body text-[12px] text-on-surface-muted">
            Ensure <code className="font-mono text-primary">supabase/migrations/001_initial_schema.sql</code> and{' '}
            <code className="font-mono text-primary">supabase/seed.sql</code> have been executed in your Supabase project.
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="self-start inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm"
          >
            <RefreshCcw className="w-4 h-4" /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (session.user.role === 'admin') {
    return <AdminPortal />;
  }

  if (session.user.role === 'coordinator') {
    return <CoordinatorPortal />;
  }

  if (session.user.role === 'reviewer') {
    return <ReviewerPortal />;
  }

  return <StudentPortal />;
}

export default function App() {
  return (
    <PortalProvider>
      <PortalRouter />
    </PortalProvider>
  );
}
