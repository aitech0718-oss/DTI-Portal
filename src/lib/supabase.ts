import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project')
);

if (!isSupabaseConfigured) {
  console.error(
    '[REC DTI Portal] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.'
  );
}

// Track in-flight Supabase requests so UI can show a small loading indicator automatically
let activeNetworkCount = 0;
const busyListeners = new Set<(busy: boolean) => void>();

export function onNetworkBusyChange(cb: (busy: boolean) => void): () => void {
  busyListeners.add(cb);
  cb(activeNetworkCount > 0);
  return () => {
    busyListeners.delete(cb);
  };
}

const trackedFetch: typeof fetch = async (input, init) => {
  activeNetworkCount += 1;
  if (activeNetworkCount === 1) {
    busyListeners.forEach((cb) => cb(true));
  }
  try {
    return await fetch(input, init);
  } finally {
    activeNetworkCount = Math.max(0, activeNetworkCount - 1);
    if (activeNetworkCount === 0) {
      busyListeners.forEach((cb) => cb(false));
    }
  }
};

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: trackedFetch,
    },
  }
);

export const STORAGE_BUCKET = 'review-documents';
