import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  fetchPortalDatabase,
  getSubmissionPreviewUrl,
  restoreSession,
  signInWithIdentifier,
  signOutUser,
} from '../services/portalService';
import type { AuthSession, PortalDatabase } from '../types/portal';
import { PdfPreviewModal, ToastStack, type ToastItem } from '../components/ui/Primitives';

interface PortalContextValue {
  session: AuthSession | null;
  setSession: React.Dispatch<React.SetStateAction<AuthSession | null>>;
  db: PortalDatabase | null;
  loading: boolean;
  error: string | null;
  nowMs: number;
  isLiveSupabase: boolean;
  refresh: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<AuthSession>;
  logout: () => Promise<void>;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  openPdfPreview: (filePath: string, fileName: string) => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

function clearPersistedPages() {
  try {
    ['student', 'reviewer', 'admin', 'coordinator'].forEach((role) => {
      sessionStorage.removeItem(`rec_dti_page_${role}`);
      localStorage.removeItem(`rec_dti_page_${role}`);
    });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {
    // ignore
  }
}

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [db, setDb] = useState<PortalDatabase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; fileName: string } | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, tone, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchPortalDatabase();
      setDb(data);
      setError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load portal data.';
      setError(msg);
      notify(msg, 'error');
    }
  }, [notify]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const sess = await restoreSession();
        if (!mounted) return;
        setSession(sess);
        if (sess) {
          const data = await fetchPortalDatabase();
          if (mounted) setDb(data);
        }
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to connect to Supabase.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setDb(null);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  // Periodic clock tick so scheduled start & auto-restore update in real time
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  // Realtime notifications + maintenance sync across all dashboards & active PWA sessions
  useEffect(() => {
    if (!isSupabaseConfigured || !session?.auth_user_id) return;
    const channel = supabase
      .channel(`portal-sync:${session.auth_user_id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${session.auth_user_id}`,
        },
        (payload) => {
          const title = (payload.new as { title?: string })?.title ?? 'New notification';
          notify(title, 'info');
          void refresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'maintenance_settings',
        },
        () => {
          setNowMs(Date.now());
          void refresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'maintenance_allowed_users',
        },
        () => {
          setNowMs(Date.now());
          void refresh();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session?.auth_user_id, notify, refresh]);

  const login = useCallback(async (identifier: string, password: string) => {
    clearPersistedPages();
    const sess = await signInWithIdentifier(identifier, password);
    setSession(sess);
    const data = await fetchPortalDatabase();
    setDb(data);
    return sess;
  }, []);

  const logout = useCallback(async () => {
    await signOutUser(session);
    clearPersistedPages();
    setSession(null);
    setDb(null);
    notify('Signed out.', 'info');
  }, [notify, session]);

  const openPdfPreview = useCallback(
    async (filePath: string, fileName: string) => {
      try {
        const url = await getSubmissionPreviewUrl(filePath);
        setPdfPreview({ url, fileName });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to open PDF.', 'error');
      }
    },
    [notify]
  );

  return (
    <PortalContext.Provider
      value={{
        session,
        setSession,
        db,
        loading,
        error,
        nowMs,
        isLiveSupabase: isSupabaseConfigured,
        refresh,
        login,
        logout,
        notify,
        openPdfPreview,
      }}
    >
      {children}
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      <PdfPreviewModal
        open={Boolean(pdfPreview)}
        url={pdfPreview?.url ?? null}
        fileName={pdfPreview?.fileName ?? 'document.pdf'}
        onClose={() => setPdfPreview(null)}
      />
    </PortalContext.Provider>
  );
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within PortalProvider');
  return ctx;
}
