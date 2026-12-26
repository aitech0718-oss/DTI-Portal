import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Bell, CheckCheck, MessageSquare, Send, TicketCheck } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { formatDateTime } from '../../lib/exportUtils';
import {
  createSupportTicket,
  markAllNotificationsRead,
  markNotificationRead,
  replySupportTicket,
  updateTicketStatus,
} from '../../services/portalService';
import type { NotificationItem, PriorityLevel, TicketStatus } from '../../types/portal';
import {
  Badge,
  BTN_OUTLINE,
  BTN_PRIMARY,
  Card,
  EmptyState,
  INPUT_CLS,
  SectionHeader,
  useViewMode,
  ViewToggle,
} from '../ui/Primitives';

// Keep ALL existing categories + append "Other" (Change 2)
const SUPPORT_CATEGORIES = [
  'Team Formation Issue',
  'Marks / Review Discrepancy',
  'Signed PDF Upload Error',
  'Schedule & Venue',
  'Account & Login',
  'Other',
];

// ============================================================================
// CHANGE 6: CLICKABLE NOTIFICATIONS PAGE (with Card/Table Toggle)
// ============================================================================
export function NotificationsPage({
  heading = 'Notifications',
  onNavigateNotification,
}: {
  heading?: string;
  onNavigateNotification?: (item: NotificationItem) => void;
}) {
  const { session, db, refresh, notify } = usePortal();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [viewMode, setViewMode] = useViewMode('notifications', 'card');

  const items = useMemo(() => {
    if (!db || !session) return [];
    return db.notifications
      .filter((n) => n.user_id === session.auth_user_id)
      .filter((n) => (filter === 'unread' ? !n.is_read : true))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [db, session, filter]);

  const unreadCount = useMemo(() => {
    if (!db || !session) return 0;
    return db.notifications.filter((n) => n.user_id === session.auth_user_id && !n.is_read).length;
  }, [db, session]);

  const typeTone = (type: string) => {
    if (
      type.includes('marks_published') ||
      type.includes('verified') ||
      type.includes('created') ||
      type.includes('joined')
    ) {
      return 'success' as const;
    }
    if (type.includes('rejected')) return 'error' as const;
    if (type.includes('deadline') || type.includes('pending') || type.includes('reminder')) {
      return 'warning' as const;
    }
    return 'primary' as const;
  };

  const handleOpen = async (item: NotificationItem) => {
    if (!item.is_read) {
      await markNotificationRead(item.id);
      await refresh();
    }
    if (onNavigateNotification && item.target_view) {
      onNavigateNotification(item);
    }
  };

  const handleMarkAll = async () => {
    if (!session) return;
    await markAllNotificationsRead(session.auth_user_id);
    await refresh();
    notify('All notifications marked as read.', 'info');
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Activity & Alerts"
        title={heading}
        subtitle="Click any notification to jump directly to its related page or record."
        actions={
          <>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3.5 py-1.5 rounded-full font-label text-label-sm ${
                filter === 'all'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-canvas text-on-surface border border-outline-subtle'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3.5 py-1.5 rounded-full font-label text-label-sm ${
                filter === 'unread'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-canvas text-on-surface border border-outline-subtle'
              }`}
            >
              Unread ({unreadCount})
            </button>
            {unreadCount > 0 && (
              <button type="button" onClick={() => void handleMarkAll()} className={BTN_OUTLINE}>
                <CheckCheck className="w-4 h-4" /> Mark All Read
              </button>
            )}
            <ViewToggle mode={viewMode} onChange={setViewMode} />
          </>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-5 h-5" />}
          title="You're all caught up"
          description={
            filter === 'unread'
              ? 'No unread notifications right now.'
              : 'Notifications for schedules, marks, documents, and team updates will appear here.'
          }
        />
      ) : viewMode === 'card' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {items.map((n) => {
            const clickable = Boolean(onNavigateNotification && n.target_view);
            return (
              <Card
                key={n.id}
                className={`p-4 flex flex-col justify-between gap-3 transition-colors ${
                  n.is_read ? 'bg-surface' : 'bg-primary-container/25 border-primary/25'
                } ${clickable ? 'cursor-pointer hover:border-primary' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => void handleOpen(n)}
                  className="text-left flex flex-col gap-2 w-full"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={typeTone(n.type)}>{n.type.replace(/_/g, ' ')}</Badge>
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-primary" title="Unread" />}
                    </div>
                    <span className="font-body text-[11px] text-on-surface-muted tabular-nums">
                      {formatDateTime(n.created_at)}
                    </span>
                  </div>
                  <p className={`font-headline text-title-md leading-snug ${n.is_read ? 'text-on-surface' : 'text-on-primary-container'}`}>
                    {n.title}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-muted">{n.message}</p>
                  {clickable && (
                    <span className="inline-flex items-center gap-1 font-label text-label-sm text-primary pt-1">
                      Open related page <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-canvas border-b border-outline-subtle">
              <tr>
                <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Type</th>
                <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Notification</th>
                <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted">Time</th>
                <th className="px-4 py-2.5 font-label text-[11px] uppercase text-on-surface-muted text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle">
              {items.map((n) => (
                <tr key={n.id} className={n.is_read ? '' : 'bg-primary-container/20'}>
                  <td className="px-4 py-2.5">
                    <Badge tone={typeTone(n.type)}>{n.type.replace(/_/g, ' ')}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="font-label text-body-sm font-bold text-on-surface">{n.title}</p>
                    <p className="font-body text-[12px] text-on-surface-muted">{n.message}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone={n.is_read ? 'neutral' : 'primary'}>{n.is_read ? 'Read' : 'Unread'}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-body text-[12px] text-on-surface-muted tabular-nums whitespace-nowrap">
                    {formatDateTime(n.created_at)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void handleOpen(n)}
                      className="font-label text-label-sm text-primary hover:underline inline-flex items-center gap-1"
                    >
                      {n.target_view && onNavigateNotification ? 'Open' : n.is_read ? 'View' : 'Mark Read'}
                      {n.target_view && onNavigateNotification && <ArrowUpRight className="w-3.5 h-3.5" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ============================================================================
// PROFILE & ACCOUNT PAGE (Shared)
// ============================================================================
export { ProfilePage } from './ProfilePageContent';

// ============================================================================
// CHANGE 2: HELP & SUPPORT WITH "OTHER" + REQUIRED "Please specify your issue"
// ============================================================================
export function SupportTicketsPage({
  isAdmin = false,
  initialTicketId = null,
}: {
  isAdmin?: boolean;
  initialTicketId?: string | null;
}) {
  const { session, db, refresh, notify } = usePortal();
  const [category, setCategory] = useState(SUPPORT_CATEGORIES[0]);
  const [customIssue, setCustomIssue] = useState('');
  const [customIssueError, setCustomIssueError] = useState<string | null>(null);
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId);
  const [replyText, setReplyText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useViewMode('support_tickets', 'card');

  useEffect(() => {
    if (initialTicketId) setSelectedTicketId(initialTicketId);
  }, [initialTicketId]);

  const tickets = useMemo(() => {
    if (!db || !session) return [];
    return db.support_tickets
      .filter((t) => (isAdmin ? true : t.created_by === session.auth_user_id))
      .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [db, session, isAdmin, statusFilter]);

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null;
  const messages = useMemo(() => {
    if (!db || !selectedTicket) return [];
    return db.support_ticket_messages
      .filter((m) => m.ticket_id === selectedTicket.id)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [db, selectedTicket]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (category === 'Other' && !customIssue.trim()) {
      setCustomIssueError('Please specify your issue before submitting.');
      return;
    }
    setCustomIssueError(null);
    try {
      const ticketNo = await createSupportTicket(session, {
        category,
        custom_issue: category === 'Other' ? customIssue.trim() : undefined,
        subject,
        description,
        priority,
      });
      setSubject('');
      setDescription('');
      setCustomIssue('');
      setCategory(SUPPORT_CATEGORIES[0]);
      await refresh();
      notify(`Support ticket #${ticketNo} submitted!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit ticket.', 'error');
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !selectedTicket || !replyText.trim()) return;
    try {
      await replySupportTicket(session, selectedTicket.id, replyText);
      setReplyText('');
      await refresh();
      notify('Reply posted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to post reply.', 'error');
    }
  };

  const handleStatusChange = async (ticketId: string, status: TicketStatus) => {
    if (!session) return;
    try {
      await updateTicketStatus(session, ticketId, status);
      await refresh();
      notify(`Ticket status updated to ${status.replace('_', ' ')}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const statusTone = (status: TicketStatus) => {
    if (status === 'resolved' || status === 'closed') return 'success' as const;
    if (status === 'in_progress') return 'warning' as const;
    return 'primary' as const;
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Help & Support"
        title={isAdmin ? 'All Student & Reviewer Support Tickets' : 'Support Tickets & History'}
        actions={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 border border-outline rounded-md bg-surface font-body text-body-sm"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {!isAdmin && (
          <Card className="lg:col-span-5 p-5 flex flex-col gap-3.5">
            <h2 className="font-headline text-headline-md text-on-surface">Raise Support Ticket</h2>
            <form onSubmit={handleSubmitTicket} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Category</span>
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setCustomIssueError(null);
                  }}
                  className={INPUT_CLS}
                >
                  {SUPPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>

              {category === 'Other' && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] uppercase text-primary">
                    Please specify your issue *
                  </span>
                  <input
                    type="text"
                    required
                    value={customIssue}
                    onChange={(e) => {
                      setCustomIssue(e.target.value);
                      if (e.target.value.trim()) setCustomIssueError(null);
                    }}
                    placeholder="Please specify your issue"
                    className={`${INPUT_CLS} ${customIssueError ? 'border-error ring-1 ring-error/25' : 'border-primary/40'}`}
                  />
                  {customIssueError && (
                    <span className="font-body text-body-sm text-error">{customIssueError}</span>
                  )}
                </label>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className={INPUT_CLS}
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Subject</span>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of your issue"
                  className={INPUT_CLS}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-muted">Description</span>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the issue clearly..."
                  className={INPUT_CLS}
                />
              </label>
              <button type="submit" className={BTN_PRIMARY}>
                <TicketCheck className="w-4 h-4" /> Submit Ticket
              </button>
            </form>
          </Card>
        )}

        <div className={`${isAdmin ? 'lg:col-span-5' : 'lg:col-span-7'} flex flex-col gap-3`}>
          {tickets.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="w-5 h-5" />}
              title="No support tickets"
              description="Submitted tickets and conversation threads will appear here."
            />
          ) : viewMode === 'card' ? (
            tickets.map((t) => {
              const creator = db?.profiles.find((p) => p.auth_user_id === t.created_by);
              const isSelected = selectedTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTicketId(t.id)}
                  className={`text-left w-full p-4 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-primary-container/45 border-primary'
                      : 'bg-surface border-outline-subtle hover:bg-surface-canvas'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      #{t.ticket_number} • {t.category}
                    </span>
                    <Badge tone={statusTone(t.status)}>{t.status.replace('_', ' ')}</Badge>
                  </div>
                  {t.category === 'Other' && t.custom_issue && (
                    <p className="font-body text-[12px] text-primary mt-1 font-bold">
                      Specified Issue: {t.custom_issue}
                    </p>
                  )}
                  <p className="font-headline text-title-md text-on-surface mt-1">{t.subject}</p>
                  <p className="font-body text-[12px] text-on-surface-muted mt-1">
                    {creator?.full_name ?? 'User'} ({t.role}) • {formatDateTime(t.created_at)}
                  </p>
                </button>
              );
            })
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-canvas border-b border-outline-subtle">
                  <tr>
                    <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Ticket</th>
                    <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Category</th>
                    <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Subject</th>
                    <th className="px-3 py-2 font-label text-[11px] uppercase text-on-surface-muted">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-subtle">
                  {tickets.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`cursor-pointer ${
                        selectedTicket?.id === t.id ? 'bg-primary-container/40' : 'hover:bg-surface-canvas'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono text-mono-sm text-primary whitespace-nowrap">
                        #{t.ticket_number}
                      </td>
                      <td className="px-3 py-2.5 font-body text-[12px] text-on-surface-muted">
                        {t.category}
                        {t.custom_issue ? `: ${t.custom_issue}` : ''}
                      </td>
                      <td className="px-3 py-2.5 font-label text-body-sm text-on-surface">{t.subject}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={statusTone(t.status)}>{t.status.replace('_', ' ')}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        {selectedTicket && (
          <Card className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} p-5 flex flex-col gap-3.5`}>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-outline-subtle">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="primary" mono>#{selectedTicket.ticket_number}</Badge>
                  <Badge tone={statusTone(selectedTicket.status)}>{selectedTicket.status.replace('_', ' ')}</Badge>
                  <Badge
                    tone={
                      selectedTicket.priority === 'urgent'
                        ? 'error'
                        : selectedTicket.priority === 'high'
                        ? 'warning'
                        : 'neutral'
                    }
                  >
                    {selectedTicket.priority}
                  </Badge>
                  <Badge tone="neutral">{selectedTicket.category}</Badge>
                </div>
                {selectedTicket.category === 'Other' && selectedTicket.custom_issue && (
                  <p className="mt-2 px-3 py-1.5 rounded-md bg-primary-container/50 border border-primary/20 font-body text-body-sm text-on-primary-container">
                    <strong>Specified Issue:</strong> {selectedTicket.custom_issue}
                  </p>
                )}
                <h2 className="font-headline text-headline-md text-on-surface mt-2">
                  {selectedTicket.subject}
                </h2>
                <p className="font-body text-body-md text-on-surface-muted mt-1">
                  {selectedTicket.description}
                </p>
              </div>
              {isAdmin && (
                <select
                  value={selectedTicket.status}
                  onChange={(e) => void handleStatusChange(selectedTicket.id, e.target.value as TicketStatus)}
                  className="px-3 py-1.5 border border-outline rounded-md bg-surface font-label text-label-sm"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              )}
            </div>

            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-muted italic">
                  No replies yet. Add a message below.
                </p>
              ) : (
                messages.map((m) => {
                  const sender = db?.profiles.find((p) => p.auth_user_id === m.sender_id);
                  const isMine = m.sender_id === session?.auth_user_id;
                  return (
                    <div
                      key={m.id}
                      className={`p-3 rounded-md border max-w-[90%] ${
                        isMine
                          ? 'self-end bg-primary-container/55 border-primary/20'
                          : 'self-start bg-surface-canvas border-outline-subtle'
                      }`}
                    >
                      <p className="font-label text-[11px] text-primary">
                        {sender?.full_name ?? 'User'} ({sender?.role ?? ''})
                      </p>
                      <p className="font-body text-body-sm text-on-surface mt-0.5">{m.message}</p>
                      <p className="font-body text-[10px] text-on-surface-muted mt-1">
                        {formatDateTime(m.created_at)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleReply} className="flex gap-2 pt-2 border-t border-outline-subtle">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply..."
                className={INPUT_CLS}
              />
              <button type="submit" className={`${BTN_PRIMARY} shrink-0`}>
                <Send className="w-4 h-4" /> Reply
              </button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
