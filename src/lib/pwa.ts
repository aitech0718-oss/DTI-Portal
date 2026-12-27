import { supabase } from './supabase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((cb) => cb());
}

export function initPwaAndServiceWorker() {
  if (typeof window === 'undefined') return;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    notifyListeners();
  });
}

export function subscribePwaState(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getPwaInstallState() {
  return {
    canInstall: Boolean(deferredPrompt) && !installed,
    isInstalled: installed,
  };
}

export async function triggerPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  await deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    deferredPrompt = null;
    installed = true;
    notifyListeners();
  }
  return choice.outcome;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const LOCAL_PUSH_KEY = 'dti_local_push_enabled';

export interface WebPushStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  endpoint: string | null;
}

export async function getWebPushStatus(): Promise<WebPushStatus> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator)
  ) {
    return { supported: false, permission: 'unsupported', subscribed: false, endpoint: null };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = 'PushManager' in window ? await reg.pushManager.getSubscription().catch(() => null) : null;
    const localEnabled =
      Notification.permission === 'granted' && localStorage.getItem(LOCAL_PUSH_KEY) === '1';
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: Boolean(sub) || localEnabled,
      endpoint: sub?.endpoint ?? (localEnabled ? 'local-sw' : null),
    };
  } catch {
    const localEnabled =
      Notification.permission === 'granted' && localStorage.getItem(LOCAL_PUSH_KEY) === '1';
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: localEnabled,
      endpoint: localEnabled ? 'local-sw' : null,
    };
  }
}

export async function enableWebPush(): Promise<WebPushStatus> {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('Notifications are not supported in this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission is blocked in browser settings. Please allow notifications for this site.'
        : 'Notification permission was dismissed.'
    );
  }

  localStorage.setItem(LOCAL_PUSH_KEY, '1');
  const reg = await navigator.serviceWorker.ready;

  // Attempt full VAPID + Supabase Edge Function subscription; fall back cleanly to Service Worker notifications if Edge Function is not yet deployed
  if ('PushManager' in window) {
    try {
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { data: keyData, error: keyErr } = await supabase.functions.invoke('web-push', {
          body: { action: 'vapid-public-key' },
        });
        if (!keyErr && keyData?.publicKey) {
          const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          });
        }
      }
      if (sub) {
        await supabase.functions.invoke('web-push', {
          body: {
            action: 'subscribe',
            subscription: sub.toJSON(),
            userAgent: navigator.userAgent,
          },
        });
      }
    } catch {
      // Edge Function unreachable; local Service Worker notification mode remains active
    }
  }

  return getWebPushStatus();
}

export async function sendTestWebPush(): Promise<{ sent: number; failed: number }> {
  try {
    const { data, error } = await supabase.functions.invoke('web-push', {
      body: { action: 'send-test' },
    });
    if (!error && !data?.error && Number(data?.sent ?? 0) > 0) {
      return { sent: Number(data.sent), failed: Number(data.failed ?? 0) };
    }
  } catch {
    // Fall through to Service Worker local notification
  }

  if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification('REC DTI Portal', {
      body: 'Notifications are active! You will receive review schedules, mark updates, and project alerts.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'dti-portal-test',
    });
    return { sent: 1, failed: 0 };
  }

  throw new Error('Please enable Push Notifications first.');
}

export async function showLocalNotification(title: string, body: string, url = '/'): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `dti-${Date.now()}`,
        data: { url },
      });
      return;
    }
    new Notification(title, { body, icon: '/pwa-192x192.png' });
  } catch {
    // ignore browser notification errors
  }
}

export async function disableWebPush(): Promise<WebPushStatus> {
  localStorage.removeItem(LOCAL_PUSH_KEY);
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = 'PushManager' in window ? await reg.pushManager.getSubscription().catch(() => null) : null;
      const endpoint = sub?.endpoint ?? '';
      if (sub) {
        await sub.unsubscribe().catch(() => undefined);
      }
      await supabase.functions.invoke('web-push', {
        body: { action: 'unsubscribe', endpoint },
      }).catch(() => undefined);
    } catch {
      // ignore if edge function unavailable
    }
  }
  return getWebPushStatus();
}
