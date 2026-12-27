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
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { supported: false, permission: 'unsupported', subscribed: false, endpoint: null };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: Boolean(sub),
      endpoint: sub?.endpoint ?? null,
    };
  } catch {
    return {
      supported: true,
      permission: Notification.permission,
      subscribed: false,
      endpoint: null,
    };
  }
}

export async function enableWebPush(): Promise<WebPushStatus> {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Background Web Push is not supported in this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission is blocked in browser settings. Please allow notifications for this site.'
        : 'Notification permission was dismissed.'
    );
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();

  if (!sub) {
    const { data: keyData, error: keyErr } = await supabase.functions.invoke('web-push', {
      body: { action: 'vapid-public-key' },
    });
    if (keyErr || !keyData?.publicKey) {
      throw new Error(keyErr?.message ?? 'Unable to retrieve VAPID public key from server.');
    }
    const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const { error: subErr } = await supabase.functions.invoke('web-push', {
    body: {
      action: 'subscribe',
      subscription: sub.toJSON(),
      userAgent: navigator.userAgent,
    },
  });
  if (subErr) throw new Error(subErr.message ?? 'Failed to register push subscription.');

  return getWebPushStatus();
}

export async function sendTestWebPush(): Promise<{ sent: number; failed: number }> {
  const { data, error } = await supabase.functions.invoke('web-push', {
    body: { action: 'send-test' },
  });
  if (error) throw new Error(error.message ?? 'Failed to send test push notification.');
  if (data?.error) throw new Error(data.error);
  return { sent: Number(data?.sent ?? 0), failed: Number(data?.failed ?? 0) };
}

export async function disableWebPush(): Promise<WebPushStatus> {
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    const endpoint = sub?.endpoint ?? '';
    if (sub) {
      await sub.unsubscribe().catch(() => undefined);
    }
    await supabase.functions.invoke('web-push', {
      body: { action: 'unsubscribe', endpoint },
    });
  }
  return getWebPushStatus();
}
