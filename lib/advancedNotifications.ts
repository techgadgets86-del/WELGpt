// ==============================================================================
// WelBuddy Advanced Notification & Lock-Screen Manager
// ==============================================================================
"use client";

import { Capacitor } from '@capacitor/core';
import { VAPID_PUBLIC_KEY } from './vapidConfig';

export interface NotificationPreferences {
  morningAlert: boolean;
  morningTime: string; // e.g. "07:30"
  middayFocus: boolean;
  middayTime: string; // e.g. "13:00"
  routineExercises: boolean;
  eveningDownregulation: boolean;
  eveningTime: string; // e.g. "21:30"
  hydrationNudges: boolean;
  hydrationFrequencyHours: number; // e.g. 2
  lockScreenEnabled: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  morningAlert: true,
  morningTime: "07:30",
  middayFocus: true,
  middayTime: "13:00",
  routineExercises: true,
  eveningDownregulation: true,
  eveningTime: "21:30",
  hydrationNudges: true,
  hydrationFrequencyHours: 2,
  lockScreenEnabled: true,
};

const STORAGE_KEY_PREFS = 'welbuddy_notification_preferences';
const STORAGE_KEY_SUB = 'welbuddy_webpush_subscription';
export const ANDROID_HIGH_CHANNEL_ID = 'welbuddy_protocols_high';

type PeriodicSyncManagerLike = {
  register: (tag: string, options?: { minInterval: number }) => Promise<void>;
};

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return;
  }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.createChannel({
      id: ANDROID_HIGH_CHANNEL_ID,
      name: 'WelBuddy Protocol Alerts',
      description: 'High-priority daily routine, focus sprint, and wellness reminders',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
    });
  } catch (err) {
    console.warn('[WelBuddy Notifications] Android channel setup skipped:', err);
  }
}

export async function checkAndroidExactAlarmStatus(): Promise<'granted' | 'denied' | 'prompt' | 'not_applicable'> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'not_applicable';
  }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const res = await LocalNotifications.checkExactNotificationSetting();
    if (res.exact_alarm === 'granted') return 'granted';
    if (res.exact_alarm === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'not_applicable';
  }
}

export async function openAndroidExactAlarmSettings(): Promise<'granted' | 'denied' | 'prompt' | 'not_applicable'> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'not_applicable';
  }
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const res = await LocalNotifications.changeExactNotificationSetting();
    return res.exact_alarm === 'granted' ? 'granted' : res.exact_alarm === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'not_applicable';
  }
}

/**
 * Converts a Base64-URL string to a Uint8Array for VAPID applicationServerKey
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Check if the browser or platform supports notifications & service workers
 */
export function isNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  return 'Notification' in window && 'serviceWorker' in navigator;
}

/**
 * Check if Web Push PushManager is available
 */
export function isPushManagerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'PushManager' in window && 'serviceWorker' in navigator;
}

/**
 * Check if app is running as standalone PWA
 */
export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const isNavStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return isStandalone || isNavStandalone || Capacitor.isNativePlatform();
}

/**
 * Check if user is on iOS
 */
export function isIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIOS = /iPad|iPhone|iPod/.test(ua);
  const isModernIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return (isClassicIOS || isModernIPadOS) && !(window as unknown as { MSStream?: unknown }).MSStream;
}

/**
 * Check if user is on Android
 */
export function isAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  return /Android/.test(navigator.userAgent);
}

/**
 * Get current system permission status
 */
export function getPermissionStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

/**
 * Register Service Worker
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;

    // Opportunistically register Periodic Background Sync on supported installed Android PWAs
    try {
      const regWithPeriodic = reg as ServiceWorkerRegistration & { periodicSync?: PeriodicSyncManagerLike };
      if (regWithPeriodic.periodicSync && 'permissions' in navigator) {
        const status = await navigator.permissions.query({
          name: 'periodic-background-sync' as PermissionName,
        });
        if (status.state === 'granted') {
          await regWithPeriodic.periodicSync.register('welbuddy-protocol-sync', {
            minInterval: 12 * 60 * 60 * 1000,
          });
        }
      }
    } catch {
      // Periodic Background Sync is optional and browser-dependent
    }

    return reg;
  } catch (err) {
    console.error('[WelBuddy Notifications] SW Registration failed:', err);
    return null;
  }
}

/**
 * Request notification permission from the system
 */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';

  // Native Capacitor platform
  if (Capacitor.isNativePlatform()) {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      const res = await PushNotifications.requestPermissions();
      return res.receive === 'granted' ? 'granted' : 'denied';
    } catch (e) {
      console.warn('[WelBuddy Notifications] Native request error:', e);
    }
  }

  // Web platform
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch (err) {
    console.error('[WelBuddy Notifications] Permission request error:', err);
    return 'denied';
  }
}

function parseHourMinute(timeStr: string, fallbackHour: number, fallbackMinute: number): { hour: number; minute: number } {
  const [hRaw, mRaw] = (timeStr || '').split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  return {
    hour: Number.isInteger(h) && h >= 0 && h <= 23 ? h : fallbackHour,
    minute: Number.isInteger(m) && m >= 0 && m <= 59 ? m : fallbackMinute,
  };
}

/**
 * Schedule repeating local lock-screen reminders on native iOS/Android
 * so alerts fire daily even when the app is completely terminated.
 */
export async function scheduleNativeLocalProtocolReminders(prefs: NotificationPreferences): Promise<void> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return;
  try {
    await ensureAndroidNotificationChannel();
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;

    await LocalNotifications.cancel({
      notifications: [{ id: 1001 }, { id: 1002 }, { id: 1003 }, { id: 1004 }],
    }).catch(() => null);

    if (!prefs.lockScreenEnabled) return;

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      channelId: string;
      schedule: { on: { hour: number; minute: number }; allowWhileIdle: boolean; isExactNotification?: boolean };
      extra: { url: string };
    }> = [];

    if (prefs.morningAlert) {
      const morning = parseHourMinute(prefs.morningTime, 7, 30);
      notifications.push({
        id: 1001,
        title: 'WelBuddy • Morning Protocol Ready',
        body: 'Start your morning routine to lock in cognitive clarity.',
        channelId: ANDROID_HIGH_CHANNEL_ID,
        schedule: { on: morning, allowWhileIdle: true },
        extra: { url: '/routine' },
      });
    }

    if (prefs.middayFocus) {
      const midday = parseHourMinute(prefs.middayTime, 13, 0);
      notifications.push({
        id: 1002,
        title: 'WelBuddy • Midday Focus Sprint',
        body: 'Protect your deep-work block before distraction creeps in.',
        channelId: ANDROID_HIGH_CHANNEL_ID,
        schedule: { on: midday, allowWhileIdle: true },
        extra: { url: '/coach?tab=tasks' },
      });
    }

    if (prefs.eveningDownregulation) {
      const evening = parseHourMinute(prefs.eveningTime, 21, 30);
      notifications.push({
        id: 1003,
        title: 'WelBuddy • Evening Downregulation',
        body: 'Complete your vagus unwind protocol for restorative sleep.',
        channelId: ANDROID_HIGH_CHANNEL_ID,
        schedule: { on: evening, allowWhileIdle: true },
        extra: { url: '/coach?tab=vagus' },
      });
    }

    if (prefs.hydrationNudges) {
      notifications.push({
        id: 1004,
        title: 'WelBuddy • Hydration & NS Reset',
        body: 'Take 60 seconds to hydrate and reset your nervous system.',
        channelId: ANDROID_HIGH_CHANNEL_ID,
        schedule: { on: { hour: 15, minute: 30 }, allowWhileIdle: true },
        extra: { url: '/routine' },
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch (err) {
    console.warn('[WelBuddy Notifications] Native local reminder scheduling skipped:', err);
  }
}

/**
 * Subscribe user device to Web Push (Safari 16.4+ iOS/iPadOS APNs + Android/Desktop) or Native Capacitor
 */
export async function subscribeToWebPush(userId?: string): Promise<{ success: boolean; subscription?: PushSubscription; error?: string }> {
  // Native iOS / Android app path
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await requestNotificationPermission();
      if (perm !== 'granted') {
        return { success: false, error: 'System notification permission was not granted.' };
      }
      await scheduleNativeLocalProtocolReminders(getNotificationPreferences());
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Native notification setup failed';
      return { success: false, error: msg };
    }
  }

  // Apple iOS/iPadOS Safari only delivers Web Push (APNs) when added to Home Screen
  if (isIOS() && !isStandalonePWA()) {
    return {
      success: false,
      error: 'On iPhone/iPad Safari, tap Share -> Add to Home Screen, open WelBuddy from your Home Screen, and tap Enable for background lock-screen alerts.',
    };
  }

  if (!isPushManagerSupported()) {
    return { success: false, error: 'Web Push is not supported in this browser environment.' };
  }

  try {
    // Request permission immediately so Safari/iOS preserves the user gesture token
    const perm = getPermissionStatus() === 'granted' ? 'granted' : await requestNotificationPermission();
    if (perm !== 'granted') {
      return { success: false, error: 'Notification permission was not granted.' };
    }

    const reg = await registerServiceWorker();
    if (!reg) {
      return { success: false, error: 'Service Worker could not be activated' };
    }

    // Check existing subscription
    let sub = await reg.pushManager.getSubscription();

    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as BufferSource,
      });
    }

    // Persist subscription locally
    const subJson = sub.toJSON();
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_SUB, JSON.stringify(subJson));
      } catch {
        // Ignore storage quota / private mode failures
      }
    }

    const platform = isStandalonePWA()
      ? isIOS()
        ? 'ios_pwa_apns'
        : isAndroid()
          ? 'android_pwa'
          : 'pwa'
      : isIOS()
        ? 'ios_web'
        : isAndroid()
          ? 'android_web'
          : 'desktop_web';

    const timezone =
      typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';

    // Send subscription to server
    try {
      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subJson,
          userId: userId || 'anonymous',
          platform,
          timezone,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          preferences: getNotificationPreferences(),
        }),
      });
    } catch (apiErr) {
      console.warn('[WelBuddy Notifications] Server sync deferred:', apiErr);
    }

    return { success: true, subscription: sub };
  } catch (err: unknown) {
    console.error('[WelBuddy Notifications] Web Push subscribe failed:', err);
    const msg = err instanceof Error ? err.message : 'Subscription error';
    return { success: false, error: msg };
  }
}

/**
 * Retrieve saved local push subscription
 */
export function getSavedSubscription(): PushSubscriptionJSON | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUB);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Get notification preferences
 */
export function getNotificationPreferences(): NotificationPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFS);
    return raw ? { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) } : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Save notification preferences
 */
export function saveNotificationPreferences(prefs: Partial<NotificationPreferences>): NotificationPreferences {
  const current = getNotificationPreferences();
  const updated = { ...current, ...prefs };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(updated));
    } catch {
      // Ignore storage quota / private mode failures
    }
    window.dispatchEvent(new CustomEvent('welbuddy_notification_prefs_updated', { detail: updated }));
    scheduleNativeLocalProtocolReminders(updated).catch(() => null);

    // Sync updated preferences & timezone to Web Push server record when subscribed
    const savedSub = getSavedSubscription();
    if (savedSub && savedSub.endpoint) {
      const timezone =
        typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';
      fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: savedSub,
          timezone,
          preferences: updated,
        }),
      }).catch(() => null);
    }
  }
  return updated;
}

/**
 * Test Lock-Screen Notification with 5-second countdown
 * Works by scheduling via the active Service Worker background thread
 * AND dispatching a high-urgency delayed push from the server so the screen wakes up!
 */
export async function testLockScreenNotification(options?: {
  delaySeconds?: number;
  title?: string;
  message?: string;
  url?: string;
  userId?: string;
}): Promise<{ success: boolean; message: string }> {
  const delaySeconds = options?.delaySeconds ?? 5;
  const delayMs = delaySeconds * 1000;
  const title = options?.title || 'WelBuddy AI • Lock Screen Active 🔒';
  const body = options?.message || 'Tap to review your executive tasks & routine exercises.';
  const url = options?.url || '/coach?tab=tasks';

  // 1. Ensure permission is granted
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') {
    return {
      success: false,
      message: 'System notification permission is required. Please enable notifications in your browser settings.',
    };
  }

  // 2. Trigger Haptic Vibration warning so user knows the countdown started
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([100, 50, 100]);
    } catch {
      // Ignore vibration errors
    }
  }

  // 3. Native Capacitor Local Notification Schedule
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureAndroidNotificationChannel();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({
        notifications: [
          {
            title: title,
            body: body,
            id: Math.floor(Math.random() * 100000),
            channelId: ANDROID_HIGH_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + delayMs), allowWhileIdle: true },
            extra: { url },
          },
        ],
      });
      return {
        success: true,
        message: `Scheduled! Lock your screen now. The notification will arrive in ${delaySeconds} seconds.`,
      };
    } catch (e) {
      console.warn('[WelBuddy] Native local notification error:', e);
    }
  }

  const testTag = 'welbuddy-lockscreen-test-' + Date.now();

  // 4. Web Service Worker Background Promise (shared tag deduplicates with server push)
  const reg = await registerServiceWorker();
  if (reg && reg.active) {
    reg.active.postMessage({
      type: 'SCHEDULE_LOCKSCREEN_NOTIFICATION',
      delayMs: delayMs,
      title: title,
      body: body,
      url: url,
      tag: testTag,
    });
  }

  // 5. Remote Web Push Server Delay Trigger (Fail-safe for closed apps + automatic 410 recovery)
  let activeSub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!activeSub && !Capacitor.isNativePlatform() && isPushManagerSupported()) {
    const res = await subscribeToWebPush(options?.userId).catch(() => null);
    if (res?.success && res.subscription) {
      activeSub = res.subscription;
    }
  }
  const subPayload = activeSub ? activeSub.toJSON() : getSavedSubscription();

  if (subPayload && subPayload.endpoint) {
    try {
      const testRes = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subPayload,
          delaySeconds: delaySeconds,
          title: title,
          message: body,
          url: url,
          tag: testTag,
        }),
      });

      if (testRes.status === 410 && activeSub) {
        await activeSub.unsubscribe().catch(() => null);
        const renewed = await subscribeToWebPush(options?.userId).catch(() => null);
        if (renewed?.success && renewed.subscription) {
          await fetch('/api/notifications/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: renewed.subscription.toJSON(),
              delaySeconds: delaySeconds,
              title: title,
              message: body,
              url: url,
              tag: testTag,
            }),
          }).catch(() => null);
        }
      }
    } catch (e) {
      console.warn('[WelBuddy] Server test push error:', e);
    }
  }

  return {
    success: true,
    message: `Lock your phone screen now! Your WelBuddy alert will light up your screen in ${delaySeconds} seconds.`,
  };
}
