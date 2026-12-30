import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Info,
  LayoutGrid,
  Table2,
  X,
} from 'lucide-react';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-surface border border-[#E5DBE8] rounded-xl shadow-[0_2px_10px_-3px_rgba(106,28,143,0.08)] ${className}`}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'primary' | 'success' | 'warning' | 'error' | 'neutral';

export function Badge({
  children,
  tone = 'neutral',
  mono = false,
  className = '',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    primary: 'bg-primary-container text-on-primary-container border border-primary/15',
    success: 'bg-success-container text-on-success-container border border-success/20',
    warning: 'bg-warning-container text-on-warning-container border border-warning/25',
    error: 'bg-error-container text-on-error-container border border-error/20',
    neutral: 'bg-surface-canvas text-on-surface-muted border border-outline',
  };
  return (
    <span
      className={`inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full leading-tight whitespace-nowrap align-middle shrink-0 ${
        mono ? 'font-mono text-[11px] font-semibold tracking-wide' : 'font-label text-[11px] font-bold tracking-[0.02em]'
      } ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function getDeptShortCode(dept: string | null | undefined): string {
  const raw = (dept ?? '').trim();
  if (!raw) return 'IT';
  const lower = raw.toLowerCase();
  if (lower.includes('information technology') || lower === 'it') return 'IT';
  if (lower.includes('artificial intelligence') && lower.includes('machine')) return 'AIML';
  if (lower.includes('artificial intelligence') && lower.includes('data')) return 'AIDS';
  if (lower.includes('computer science') && lower.includes('business')) return 'CSBS';
  if (lower.includes('computer science') && lower.includes('cyber')) return 'CSC';
  if (lower.includes('computer science') && lower.includes('design')) return 'CSD';
  if (lower.includes('computer science') || lower === 'cse') return 'CSE';
  if (lower.includes('electronics') && lower.includes('communication')) return 'ECE';
  if (lower.includes('electrical') && lower.includes('electronics')) return 'EEE';
  if (lower.includes('mechanical') || lower === 'mech') return 'MECH';
  if (lower.includes('civil')) return 'CIVIL';
  if (lower.includes('biomedical') || lower === 'bme') return 'BME';
  if (lower.includes('biotechnology') || lower === 'bt') return 'BT';
  if (lower.includes('chemical') || lower === 'chem') return 'CHEM';
  if (lower.includes('mechatronics') || lower === 'mct') return 'MCT';
  if (lower.includes('automobile') || lower === 'auto') return 'AUTO';
  if (lower.includes('aeronautical') || lower === 'aero') return 'AERO';
  if (lower.includes('robotics')) return 'RA';
  if (lower.includes('food')) return 'FT';
  if (raw.length <= 6) return raw.toUpperCase();
  return raw
    .split(/\s+/)
    .filter((w) => !['of', 'and', '&', 'in', 'department', 'engineering'].includes(w.toLowerCase()))
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 6) || raw.slice(0, 6).toUpperCase();
}

export function DeptBadge({
  dept,
  className = '',
}: {
  dept: string | null | undefined;
  className?: string;
}) {
  const code = getDeptShortCode(dept);
  const isIT = code === 'IT';
  return (
    <Badge tone={isIT ? 'primary' : 'warning'} mono className={className}>
      {code}
    </Badge>
  );
}

// ============================================================================
// PERSISTED ACTIVE VIEW HOOK (stays on current page across browser reloads)
// ============================================================================
export function usePersistedView(storageKey: string, defaultView = 'dashboard'): [string, (v: string) => void] {
  const fullKey = `rec_dti_page_${storageKey}`;
  const [view, setViewState] = useState<string>(() => {
    try {
      const hash = window.location.hash.replace(/^#/, '');
      if (hash) return hash;
      const saved = sessionStorage.getItem(fullKey) || localStorage.getItem(fullKey);
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
    return defaultView;
  });

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const stateView = (e.state as { view?: string } | null)?.view;
      const hashView = window.location.hash.replace(/^#/, '');
      const next = stateView || hashView || defaultView;
      setViewState(next);
      try {
        sessionStorage.setItem(fullKey, next);
        localStorage.setItem(fullKey, next);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', onPopState);
    if (!window.history.state?.view) {
      window.history.replaceState({ view }, '', `#${view}`);
    }
    return () => window.removeEventListener('popstate', onPopState);
  }, [defaultView, fullKey]);

  const setView = (next: string) => {
    if (next === view) return;
    setViewState(next);
    try {
      sessionStorage.setItem(fullKey, next);
      localStorage.setItem(fullKey, next);
      window.history.pushState({ view: next }, '', `#${next}`);
    } catch {
      // ignore storage errors
    }
  };

  return [view, setView];
}

// ============================================================================
// CHANGE 8: REUSABLE CARD / TABLE VIEW TOGGLE (persisted per session key)
// ============================================================================
export type ViewMode = 'card' | 'table';

export function useViewMode(storageKey: string, initial: ViewMode = 'card'): [ViewMode, (m: ViewMode) => void] {
  const fullKey = `rec_dti_view_${storageKey}`;
  const [mode, setModeState] = useState<ViewMode>(() => {
    try {
      const saved = sessionStorage.getItem(fullKey);
      if (saved === 'card' || saved === 'table') return saved;
    } catch {
      // ignore storage errors
    }
    return initial;
  });

  const setMode = (next: ViewMode) => {
    setModeState(next);
    try {
      sessionStorage.setItem(fullKey, next);
    } catch {
      // ignore storage errors
    }
  };

  return [mode, setMode];
}

export function ViewToggle({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange: (m: ViewMode) => void;
}) {
  return (
    <div
      className="inline-flex items-center bg-surface-canvas border border-outline-subtle rounded-full p-0.5 shrink-0"
      role="group"
      aria-label="Toggle view mode"
    >
      <button
        type="button"
        onClick={() => onChange('card')}
        title="Card View"
        aria-label="Card View"
        aria-pressed={mode === 'card'}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
          mode === 'card'
            ? 'bg-primary text-on-primary shadow-sm'
            : 'text-on-surface-muted hover:text-primary'
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Cards</span>
      </button>
      <button
        type="button"
        onClick={() => onChange('table')}
        title="Table View"
        aria-label="Table View"
        aria-pressed={mode === 'table'}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
          mode === 'table'
            ? 'bg-primary text-on-primary shadow-sm'
            : 'text-on-surface-muted hover:text-primary'
        }`}
      >
        <Table2 className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Table</span>
      </button>
    </div>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && (
          <p className="font-label text-[11px] uppercase tracking-[0.06em] text-primary">
            {eyebrow}
          </p>
        )}
        <h1 className="font-headline text-headline-md sm:text-headline-lg text-on-surface leading-snug mt-0.5">
          {title}
        </h1>
        {subtitle && (
          <p className="font-body text-body-sm sm:text-body-md text-on-surface-muted mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">{actions}</div>}
    </Card>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
  zIndexClass = 'z-50',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  zIndexClass?: string;
}) {
  if (!open) return null;
  return (
    <div className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-on-surface/40 p-4 backdrop-blur-[2px]`}>
      <div
        className={`w-full ${maxWidth} bg-surface border border-outline-subtle rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-3.5 border-b border-outline-subtle">
          <div className="min-w-0">
            <h2 className="font-headline text-headline-md text-on-surface truncate">{title}</h2>
            {subtitle && (
              <p className="font-body text-body-sm text-on-surface-muted mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-full text-on-surface-muted hover:bg-primary-container hover:text-primary transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-on-surface/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md bg-surface border border-outline-subtle rounded-lg shadow-xl p-5 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              danger ? 'bg-error-container text-error' : 'bg-primary-container text-primary'
            }`}
          >
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-headline text-headline-md text-on-surface">{title}</h3>
            {description && (
              <p className="font-body text-body-md text-on-surface-muted mt-1">{description}</p>
            )}
            {children && <div className="mt-3">{children}</div>}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-subtle">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 rounded-full bg-surface border border-outline text-on-surface font-label text-label-sm hover:bg-surface-canvas"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-full font-label text-label-sm transition-colors ${
              danger
                ? 'bg-error text-on-error hover:bg-on-error-container'
                : 'bg-primary text-on-primary hover:bg-on-primary-container'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-surface border border-outline-subtle rounded-lg p-7 flex flex-col items-center justify-center text-center gap-2.5">
      <div className="w-11 h-11 rounded-full bg-primary-container text-primary flex items-center justify-center">
        {icon}
      </div>
      <h3 className="font-headline text-headline-md text-on-surface">{title}</h3>
      <p className="font-body text-body-md text-on-surface-muted max-w-md">{description}</p>
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-subtle">
      <span className="font-body text-body-sm text-on-surface-muted">
        Page <strong className="text-on-surface">{page}</strong> of{' '}
        <strong className="text-on-surface">{totalPages}</strong> ({totalItems} records)
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-outline bg-surface font-label text-label-sm text-on-surface disabled:opacity-40 hover:bg-primary-container"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-outline bg-surface font-label text-label-sm text-on-surface disabled:opacity-40 hover:bg-primary-container"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function ToastStack(_props: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return null;
}

export function PdfPreviewModal({
  open,
  url,
  fileName,
  onClose,
}: {
  open: boolean;
  url: string | null;
  fileName: string;
  onClose: () => void;
}) {
  if (!open || !url) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={fileName}
      subtitle="Private Signed Review Document Preview"
      maxWidth="max-w-4xl"
      zIndexClass="z-[65]"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-canvas border border-outline-subtle rounded-md px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-on-surface min-w-0 flex-1">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            <span className="font-mono text-mono-sm truncate">{fileName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-outline bg-surface text-primary font-label text-label-sm hover:bg-primary-container"
            >
              Open Full View
            </a>
            <a
              href={url}
              download={fileName}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-label text-label-sm hover:bg-on-primary-container"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </a>
          </div>
        </div>
        <p className="sm:hidden font-body text-[12px] text-on-surface-muted bg-primary-container/30 border border-primary/15 rounded-md px-3 py-2">
          On mobile devices, tap <strong>Open Full View</strong> or <strong>Download PDF</strong> if the inline preview appears blank.
        </p>
        <div className="w-full h-[55vh] sm:h-[65vh] rounded-md border border-outline-subtle overflow-hidden bg-surface-canvas">
          <iframe src={`${url}#toolbar=1&navpanes=0`} title={fileName} className="w-full h-full" />
        </div>
      </div>
    </Modal>
  );
}

export const INPUT_CLS =
  'w-full px-3 py-2 bg-surface border border-outline rounded-md font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:bg-surface-canvas disabled:text-on-surface-muted';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary font-label text-label-sm sm:text-label-lg transition-colors duration-state-change hover:bg-on-primary-container disabled:opacity-50 whitespace-nowrap';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-primary-container text-on-primary-container font-label text-label-sm sm:text-label-lg transition-colors duration-state-change hover:bg-outline-subtle disabled:opacity-50 whitespace-nowrap';

export const BTN_OUTLINE =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface border border-outline text-on-surface font-label text-label-sm transition-colors duration-state-change hover:bg-primary-container hover:text-primary disabled:opacity-50 whitespace-nowrap';
