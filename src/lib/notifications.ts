import type { NotificationItem } from '../types';

const NOTIF_STORAGE_KEY = 'wb_notifications_v1';

export function getStoredNotifications(): NotificationItem[] {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as NotificationItem[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredNotifications(items: NotificationItem[]): void {
  try {
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return await Notification.requestPermission();
}

export async function triggerLockscreenNotification(
  title: string,
  body: string
): Promise<NotificationItem> {
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    body,
    createdAt: new Date().toISOString(),
    read: false,
  };

  const existing = getStoredNotifications();
  saveStoredNotifications([item, ...existing]);

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: 'wunschbote-shipment',
          });
          return item;
        }
      }
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
      });
    } catch {
      // ignore notification errors in restricted iframes
    }
  }

  return item;
}
