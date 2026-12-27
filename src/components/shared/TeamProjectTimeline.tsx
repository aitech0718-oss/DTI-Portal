import React from 'react';
import { CheckCircle2, Clock, FolderPlus, ShieldCheck, Users } from 'lucide-react';
import { formatDateTime } from '../../lib/exportUtils';
import type { Project, Team } from '../../types/portal';

export function TeamProjectTimeline({
  team,
  project,
  compact = false,
}: {
  team: Team;
  project: Project | null;
  compact?: boolean;
}) {
  const isDraft = project?.verification_status === 'draft';
  const isVerified = project?.verification_status === 'verified';
  const isRejected = project?.verification_status === 'rejected';

  const steps = [
    {
      label: 'Team Created',
      time: formatDateTime(team.created_at),
      done: true,
      icon: Users,
      detail: team.team_name,
    },
    {
      label: 'Team Finalized',
      time: team.finalized_at ? formatDateTime(team.finalized_at) : 'Pending',
      done: Boolean(team.is_finalized),
      icon: ShieldCheck,
      detail: team.final_team_id ? `Original ID: ${team.final_team_id}` : undefined,
    },
    {
      label: isDraft ? 'Project Draft' : 'Project Created',
      time: project ? formatDateTime(project.created_at) : 'Pending',
      done: Boolean(project),
      icon: FolderPlus,
      detail: project ? (isDraft ? 'Draft Saved' : project.project_code) : undefined,
    },
    {
      label: isRejected ? 'Revision Requested' : 'Project Verified',
      time: project?.verified_at ? formatDateTime(project.verified_at) : isDraft ? 'Not Submitted' : project ? 'Awaiting Reviewer' : 'Pending',
      done: isVerified,
      icon: isVerified ? CheckCircle2 : Clock,
      detail: isVerified ? 'Confirmed' : isRejected ? 'Rejected' : undefined,
    },
  ];

  return (
    <div className={`rounded-xl bg-surface-canvas border border-outline-subtle ${compact ? 'p-3' : 'p-4'}`}>
      <p className="font-label text-[10px] uppercase tracking-wider text-primary mb-2.5">
        Team &amp; Project Timeline
      </p>
      <div className={`grid ${compact ? 'grid-cols-2 gap-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}`}>
        {steps.map((st) => {
          const Icon = st.icon;
          return (
            <div
              key={st.label}
              className={`p-2.5 rounded-lg border ${
                st.done
                  ? 'bg-white border-primary/25 shadow-[0_1px_4px_rgba(106,28,143,0.06)]'
                  : 'bg-white/70 border-outline-subtle opacity-85'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${st.done ? 'text-primary' : 'text-on-surface-muted'}`} />
                <span className="font-label text-[11px] font-bold text-on-surface leading-tight">{st.label}</span>
              </div>
              <p className="font-mono text-[10px] text-on-surface-muted mt-1 tabular-nums leading-snug">{st.time}</p>
              {st.detail && (
                <p className="font-mono text-[10px] text-primary font-semibold mt-0.5 break-words">{st.detail}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
