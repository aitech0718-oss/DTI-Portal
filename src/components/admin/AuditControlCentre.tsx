import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  LogIn,
  RotateCcw,
  Search,
} from 'lucide-react';
import { Badge, Card, Pagination, useViewMode, ViewToggle } from '../ui/Primitives';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import type { AuditLog, Profile } from '../../types/portal';

const TZ = 'Asia/Kolkata';
const PAGE_SIZE = 20;

const MODULE_TABS = [
  'All Activities',
  'Authentication',
  'Team Management',
  'Project Management',
  'Evaluations & Marks',
  'Admin Configuration',
  'Security and Errors',
] as const;

type DatePreset = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

/** Format YYYY-MM-DD in Asia/Kolkata */
function toIstDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function formatIstDate(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

function formatIstTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function deriveModule(log: AuditLog): string {
  if (log.module && log.module !== 'System') return log.module;
  if (log.action.startsWith('auth.')) return 'Authentication';
  if (log.action.startsWith('team.')) return 'Team Management';
  if (log.action.startsWith('project.')) return 'Project Management';
  if (log.action.startsWith('evaluation.')) return 'Evaluations & Marks';
  if (log.action.startsWith('stage.') || log.action.startsWith('settings.')) return 'Admin Configuration';
  return log.module || 'System';
}

interface AuditControlCentreProps {
  logs: AuditLog[];
  profiles: Profile[];
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AuditControlCentre({ logs, profiles, notify }: AuditControlCentreProps) {
  const [viewMode, setViewMode] = useViewMode('adm_audit_view', 'table');
  const [moduleTab, setModuleTab] = useState<(typeof MODULE_TABS)[number]>('All Activities');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [page, setPage] = useState(1);

  const enrichedLogs = useMemo(() => {
    const profileMap = new Map(profiles.map((p) => [p.auth_user_id, p]));
    return [...logs]
      // Strict default sort: newest timestamp first, stable secondary ID sort DESC
      .sort((a, b) => {
        const diff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        if (diff !== 0) return diff;
        return b.id.localeCompare(a.id);
      })
      .map((log) => {
        const prof = log.actor_id ? profileMap.get(log.actor_id) : undefined;
        const userName = log.user_name || prof?.full_name || 'System';
        const loginId = log.login_id || prof?.email || '—';
        const moduleName = deriveModule(log);
        const status = (log.status || 'success').toLowerCase();
        const dateKey = toIstDateKey(new Date(log.created_at));
        const description =
          log.description ||
          `${userName} performed ${log.action}${log.entity_type ? ` (${log.entity_type})` : ''}.`;
        return {
          ...log,
          userName,
          loginId,
          moduleName,
          status,
          dateKey,
          description,
          displayDate: formatIstDate(log.created_at),
          displayTime: formatIstTime(log.created_at),
        };
      });
  }, [logs, profiles]);

  const todayKey = useMemo(() => toIstDateKey(new Date()), []);
  const yesterdayKey = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toIstDateKey(d);
  }, []);

  const kpis = useMemo(() => {
    const todayCount = enrichedLogs.filter((l) => l.dateKey === todayKey).length;
    const loginCount = enrichedLogs.filter((l) => l.action === 'auth.login_success').length;
    const teamProjCount = enrichedLogs.filter(
      (l) => l.moduleName === 'Team Management' || l.moduleName === 'Project Management'
    ).length;
    const failedCount = enrichedLogs.filter(
      (l) => l.status === 'failed' || l.status === 'error' || l.action.includes('failed') || l.action.includes('rate_limited')
    ).length;
    return { todayCount, loginCount, teamProjCount, failedCount };
  }, [enrichedLogs, todayKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const dayMs = 86_400_000;

    // Build inclusive IST range for custom dates
    const fromKey = datePreset === 'custom' && customFrom ? customFrom : null;
    const toKey = datePreset === 'custom' && customTo ? customTo : null;

    return enrichedLogs.filter((l) => {
      if (moduleTab === 'Security and Errors') {
        const isSec =
          l.status === 'failed' ||
          l.status === 'error' ||
          l.action.includes('failed') ||
          l.action.includes('rate_limited');
        if (!isSec) return false;
      } else if (moduleTab !== 'All Activities' && l.moduleName !== moduleTab) {
        return false;
      }

      if (roleFilter !== 'ALL' && (l.actor_role ?? 'unknown') !== roleFilter) return false;

      if (datePreset === 'today' && l.dateKey !== todayKey) return false;
      if (datePreset === 'yesterday' && l.dateKey !== yesterdayKey) return false;
      if (datePreset === '7d' && now - new Date(l.created_at).getTime() > 7 * dayMs) return false;
      if (datePreset === '30d' && now - new Date(l.created_at).getTime() > 30 * dayMs) return false;
      if (datePreset === 'custom') {
        if (fromKey && l.dateKey < fromKey) return false;
        if (toKey && l.dateKey > toKey) return false; // inclusive full end date in IST
      }

      if (q) {
        const hay = `${l.userName} ${l.loginId} ${l.actor_role ?? ''} ${l.action} ${l.moduleName} ${l.description} ${l.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedLogs, moduleTab, roleFilter, datePreset, customFrom, customTo, search, todayKey, yesterdayKey]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const clearFilters = () => {
    setModuleTab('All Activities');
    setSearch('');
    setRoleFilter('ALL');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setPage(1);
  };

  const exportCols = [
    { header: 'Date (IST)', key: 'displayDate' },
    { header: 'Time (IST)', key: 'displayTime' },
    { header: 'User Name', key: 'userName' },
    { header: 'Role', key: 'role' },
    { header: 'Login ID / Email', key: 'loginId' },
    { header: 'Action', key: 'action' },
    { header: 'Module', key: 'moduleName' },
    { header: 'Description', key: 'description' },
    { header: 'Status', key: 'status' },
  ];

  const handleExport = (fmt: 'pdf' | 'excel' | 'csv') => {
    const rows = filtered.map((l) => ({
      displayDate: l.displayDate,
      displayTime: l.displayTime,
      userName: l.userName,
      role: (l.actor_role ?? 'system').toUpperCase(),
      loginId: l.loginId,
      action: l.action,
      moduleName: l.moduleName,
      description: l.description,
      status: l.status.toUpperCase(),
    }));
    if (fmt === 'excel') {
      exportToExcel('REC_GE23627_Audit_Logs', 'Audit Logs', exportCols, rows);
    } else if (fmt === 'pdf') {
      exportToPDF('REC_GE23627_Audit_Logs', 'System Activity & Audit Control Centre', 'Timezone: IST (Asia/Kolkata) • GE23627', exportCols, rows);
    } else {
      const header = exportCols.map((c) => `"${c.header}"`).join(',');
      const lines = rows.map((r) =>
        exportCols.map((c) => `"${String((r as Record<string, unknown>)[c.key] ?? '').replace(/"/g, '""')}"`).join(',')
      );
      const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'REC_GE23627_Audit_Logs.csv';
      a.click();
      URL.revokeObjectURL(url);
    }
    notify(`Exported ${filtered.length} audit record(s) as ${fmt.toUpperCase()}.`, 'success');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Purple Gradient Hero Banner matching PassProof Reference */}
      <div className="rounded-2xl bg-gradient-to-r from-[#4A0D6B] via-[#6A1C8F] to-[#521275] text-white p-5 sm:p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-label uppercase tracking-wider">
            <Activity className="w-3.5 h-3.5" /> Admin-Only Audit Control
          </span>
          <h1 className="font-headline text-display-md-mobile sm:text-headline-lg text-white">
            Centralized System Activity &amp; Audit Control Centre
          </h1>
          <p className="font-body text-body-sm text-white/80">
            Immutable, human-readable activity trail across authentication, teams, projects, marks, and configuration (IST / Asia/Kolkata).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 font-label text-[12px] text-white transition-colors"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 font-label text-[12px] text-white transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 font-label text-[12px] text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Card className="p-4 flex items-start justify-between gap-2">
          <div>
            <p className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">Today's Activities</p>
            <p className="font-headline text-display-md text-on-surface tabular-nums mt-1.5">{kpis.todayCount}</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </span>
        </Card>
        <Card className="p-4 flex items-start justify-between gap-2">
          <div>
            <p className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">Recorded Logins</p>
            <p className="font-headline text-display-md text-on-surface tabular-nums mt-1.5">{kpis.loginCount}</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
            <LogIn className="w-4 h-4" />
          </span>
        </Card>
        <Card className="p-4 flex items-start justify-between gap-2">
          <div>
            <p className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">Team &amp; Project Events</p>
            <p className="font-headline text-display-md text-on-surface tabular-nums mt-1.5">{kpis.teamProjCount}</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
            <FolderKanban className="w-4 h-4" />
          </span>
        </Card>
        <Card className="p-4 flex items-start justify-between gap-2">
          <div>
            <p className="font-label text-[11px] uppercase tracking-wider text-on-surface-muted">Failed &amp; Security</p>
            <p className="font-headline text-display-md text-on-surface tabular-nums mt-1.5">{kpis.failedCount}</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-error-container text-error flex items-center justify-center shrink-0">
            <AlertOctagon className="w-4 h-4" />
          </span>
        </Card>
      </div>

      {/* Category Pills + Filter Controls */}
      <Card className="p-4 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {MODULE_TABS.map((tab) => {
            const active = moduleTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => { setModuleTab(tab); setPage(1); }}
                className={`px-3.5 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                  active
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface hover:bg-primary-container hover:text-primary'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="relative md:col-span-4">
            <Search className="w-4 h-4 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search user, email/ID, action, description..."
              className="w-full pl-9 pr-3 py-2 bg-surface-canvas border border-outline rounded-full font-body text-body-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
            className="md:col-span-2 px-3 py-2 bg-surface border border-outline rounded-full font-body text-body-sm"
          >
            <option value="ALL">All Roles</option>
            <option value="admin">Admin</option>
            <option value="reviewer">Reviewer</option>
            <option value="student">Student</option>
          </select>

          <select
            value={datePreset}
            onChange={(e) => { setDatePreset(e.target.value as DatePreset); setPage(1); }}
            className="md:col-span-2 px-3 py-2 bg-surface border border-outline rounded-full font-body text-body-sm"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Date Range</option>
          </select>

          {datePreset === 'custom' ? (
            <div className="md:col-span-4 flex items-center gap-2">
              <input
                type="date"
                aria-label="Start date"
                value={customFrom}
                onChange={(e) => { setCustomFrom(e.target.value); setPage(1); }}
                className="flex-1 px-2.5 py-1.5 bg-surface border border-outline rounded-full font-body text-[12px]"
              />
              <span className="text-on-surface-muted text-[12px]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customTo}
                onChange={(e) => { setCustomTo(e.target.value); setPage(1); }}
                className="flex-1 px-2.5 py-1.5 bg-surface border border-outline rounded-full font-body text-[12px]"
              />
            </div>
          ) : (
            <div className="md:col-span-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-on-surface-muted hover:text-primary hover:bg-primary-container font-label text-[12px]"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear Filters
              </button>
              <ViewToggle mode={viewMode} onChange={setViewMode} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-outline-subtle">
          <p className="font-body text-[12px] text-on-surface-muted">
            Showing <strong className="text-on-surface">{paged.length}</strong> of <strong className="text-on-surface">{filtered.length}</strong> matching records (newest first • IST)
          </p>
          {datePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-on-surface-muted hover:text-primary font-label text-[12px]"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Clear Filters
              </button>
              <ViewToggle mode={viewMode} onChange={setViewMode} />
            </div>
          )}
        </div>
      </Card>

      {/* Results: Table (default) or Cards (matching PDF reference) */}
      {filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="font-headline text-title-md text-on-surface">No audit events match your filters</p>
          <p className="font-body text-body-sm text-on-surface-muted mt-1">Try selecting "All Dates" or clearing active search filters.</p>
        </Card>
      ) : viewMode === 'table' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-canvas border-b border-outline-subtle">
              <tr>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted whitespace-nowrap">Date</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted whitespace-nowrap">Time</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">User Name</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Role</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Login ID / Email</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Action</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Module</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Description</th>
                <th className="px-3 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle">
              {paged.map((log) => (
                <tr key={log.id} className="hover:bg-surface-canvas/60">
                  <td className="px-3 py-2.5 font-body text-[12px] tabular-nums whitespace-nowrap">{log.displayDate}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-on-surface-muted tabular-nums whitespace-nowrap">{log.displayTime}</td>
                  <td className="px-3 py-2.5 font-label text-[12px] font-bold text-on-surface whitespace-nowrap">{log.userName}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge tone={log.actor_role === 'admin' ? 'primary' : log.actor_role === 'reviewer' ? 'success' : 'neutral'}>
                      {(log.actor_role ?? 'system').toUpperCase()}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-on-surface-muted whitespace-nowrap">{log.loginId}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-primary whitespace-nowrap">{log.action}</td>
                  <td className="px-3 py-2.5 font-body text-[12px] whitespace-nowrap">{log.moduleName}</td>
                  <td className="px-3 py-2.5 font-body text-[12px] text-on-surface-muted min-w-[220px]">{log.description}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Badge tone={log.status === 'failed' || log.status === 'error' ? 'error' : 'success'}>
                      {log.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {paged.map((log) => (
            <Card key={log.id} className="p-4 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-headline text-title-md text-on-surface truncate">{log.userName}</p>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge tone={log.status === 'failed' || log.status === 'error' ? 'error' : 'primary'}>
                    {(log.actor_role ?? 'system').toUpperCase()}
                  </Badge>
                </div>
              </div>
              <p className="font-body text-body-sm text-on-surface-muted">{log.description}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-subtle text-[12px] text-on-surface-muted">
                <span>{log.moduleName}</span>
                <span className="tabular-nums font-mono text-[11px]">{log.displayDate}, {log.displayTime}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {filtered.length > PAGE_SIZE && (
        <Pagination page={safePage} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
      )}
    </div>
  );
}
