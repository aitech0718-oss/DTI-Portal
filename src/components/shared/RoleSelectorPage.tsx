import React from 'react';
import {
  ArrowRight,
  CheckSquare,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import type { UserRole } from '../../types/portal';

const ROLE_META: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    description: string;
    cta: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  reviewer: {
    title: 'Reviewer',
    subtitle: 'Assigned Evaluation Role',
    description:
      'Evaluate allotted teams across 0th–3rd review stages, preview submitted PDFs, mark attendance, and submit criterion marks.',
    cta: 'Open Reviewer Dashboard',
    icon: ClipboardCheck,
  },
  coordinator: {
    title: 'Coordinator',
    subtitle: 'Assigned Coordinator Role',
    description:
      'Manage common review schedules, configure mark splits, upload templates, and monitor all reviewers’ teams, marks, and attendance.',
    cta: 'Open Coordinator Dashboard',
    icon: Users,
  },
  admin: {
    title: 'Administrator',
    subtitle: 'System Administration Role',
    description:
      'Manage faculty & student accounts, team capacities, system settings, audit logs, and maintenance controls.',
    cta: 'Open Admin Dashboard',
    icon: ShieldCheck,
  },
  student: {
    title: 'Student',
    subtitle: 'Capstone Team Role',
    description:
      'Form teams, submit project proposals, upload review & SDG PDFs, and track published marks and attendance.',
    cta: 'Open Student Dashboard',
    icon: LayoutDashboard,
  },
};

export function RoleSelectorPage() {
  const { session, switchActiveRole, logout } = usePortal();
  if (!session) return null;

  const roles = session.authorizedRoles;

  return (
    <div className="min-h-screen bg-[#FAF8FC] text-on-surface flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl flex flex-col gap-6">
        {/* Purple Header Banner matching reference */}
        <div className="rounded-3xl bg-gradient-to-r from-[#5D147F] via-[#6A1C8F] to-[#4F0E6E] text-white p-6 sm:p-8 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-2 min-w-0">
            <span className="self-start inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 font-label text-[11px] font-bold tracking-wider uppercase">
              <CheckSquare className="w-3.5 h-3.5" />
              {roles.length} Authorized Roles
            </span>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome, {session.user.full_name}
            </h1>
            <p className="font-body text-sm text-white/85 max-w-xl leading-relaxed">
              Select which institutional workspace you want to open. You can switch roles anytime from the sidebar without signing out.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="self-start sm:self-center inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white font-label text-label-sm transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>

        {/* Role Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {roles.map((role) => {
            const meta = ROLE_META[role];
            const Icon = meta.icon;
            const isActive = session.user.role === role;
            return (
              <div
                key={role}
                className={`bg-surface rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all ${
                  isActive
                    ? 'border-2 border-primary shadow-[0_6px_24px_-6px_rgba(106,28,143,0.18)]'
                    : 'border border-[#E5DBE8] shadow-[0_2px_10px_-3px_rgba(106,28,143,0.08)] hover:border-primary/40'
                }`}
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-11 h-11 rounded-2xl bg-primary-container text-primary flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <div>
                        <h2 className="font-headline text-title-lg text-on-surface font-bold">
                          {meta.title}
                        </h2>
                        <p className="font-body text-[12px] text-[#B47812] font-semibold">
                          {meta.subtitle}
                        </p>
                      </div>
                    </div>
                    {isActive && (
                      <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container border border-success/20 font-label text-[10px] font-bold uppercase tracking-wider">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body-sm text-on-surface-muted leading-relaxed">
                    {meta.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => switchActiveRole(role)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-primary text-on-primary font-label text-label-lg font-bold hover:bg-on-primary-container transition-colors"
                >
                  <span>{meta.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        <p className="text-center font-body text-[11px] text-on-surface-muted">
          Powered by <span className="font-bold text-primary tracking-wide">ZENTRO NETWORKS</span>
        </p>
      </div>
    </div>
  );
}
