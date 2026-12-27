// ==============================================================================
// WelBuddy Advanced Notification & Lock-Screen Manager
// ==============================================================================
"use client";

import { Capacitor } from '@capacitor/core';
import { signInAnonymously } from 'firebase/auth';
import { auth } from './firebase';
import { VAPID_PUBLIC_KEY } from './vapidConfig';

async function getNotificationAuthHeaders(ensureSession = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    let currentUser = auth.currentUser;
    if (!currentUser && ensureSession) {
      const cred = await signInAnonymously(auth);
      currentUser = cred.user;
    }
    if (currentUser) {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Proceed without Authorization header when optional (e.g. subscribe fallback)
  }
  return headers;
}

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

    const platform = getPlatformLabel();
    const timezone = getUserTimezone();

    // Send subscription to server (attach Firebase ID token when available; never trust body.userId)
    try {
      const authHeaders = await getNotificationAuthHeaders(false);
      const apiRes = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          subscription: subJson,
          platform,
          timezone,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          preferences: getNotificationPreferences(),
        }),
      });
      if (!apiRes.ok) {
        const errJson = (await apiRes.json().catch(() => null)) as { error?: string } | null;
        console.warn('[WelBuddy Notifications] Server sync warning:', errJson?.error || apiRes.status);
      }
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

export function getUserTimezone(): string {
  try {
    if (typeof Intl !== 'undefined') {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    }
  } catch {
    // Ignore Intl errors
  }
  return 'UTC';
}

function getPlatformLabel(): string {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'ios' ? 'ios_native' : 'android_native';
  }
  if (isStandalonePWA()) {
    return isIOS() ? 'ios_pwa_apns' : isAndroid() ? 'android_pwa' : 'pwa';
  }
  return isIOS() ? 'ios_web' : isAndroid() ? 'android_web' : 'desktop_web';
}

export async function syncPreferencesToServer(
  prefs: NotificationPreferences,
  userId?: string
): Promise<{ synced: boolean; timezone: string; error?: string }> {
  const timezone = getUserTimezone();
  if (typeof window === 'undefined') {
    return { synced: false, timezone, error: 'Window unavailable' };
  }

  if (Capacitor.isNativePlatform()) {
    await scheduleNativeLocalProtocolReminders(prefs);
    return { synced: true, timezone };
  }

  if (getPermissionStatus() !== 'granted') {
    return { synced: false, timezone, error: 'Enable notifications first to sync to cloud.' };
  }

  try {
    const reg = await registerServiceWorker();
    let activeSub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    if (!activeSub && isPushManagerSupported()) {
      const subRes = await subscribeToWebPush(userId).catch(() => null);
      if (subRes?.success && subRes.subscription) {
        activeSub = subRes.subscription;
      }
    }

    const subJson = activeSub ? activeSub.toJSON() : getSavedSubscription();
    if (!subJson || !subJson.endpoint) {
      return { synced: false, timezone, error: 'No active push subscription found on this device.' };
    }

    const authHeaders = await getNotificationAuthHeaders(false);
    const res = await fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: authHeaders,
      keepalive: true,
      body: JSON.stringify({
        subscription: subJson,
        platform: getPlatformLabel(),
        timezone,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        preferences: prefs,
      }),
    });

    const data = (await res.json().catch(() => null)) as { persisted?: boolean; error?: string } | null;
    if (res.ok && data?.persisted) {
      return { synced: true, timezone };
    }
    return {
      synced: false,
      timezone,
      error: data?.error || `Server sync failed (${res.status})`,
    };
  } catch (err: unknown) {
    return {
      synced: false,
      timezone,
      error: err instanceof Error ? err.message : 'Network error syncing schedule',
    };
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
export function saveNotificationPreferences(
  prefs: Partial<NotificationPreferences>,
  userId?: string
): NotificationPreferences {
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
    syncPreferencesToServer(updated, userId).catch(() => null);
  }
  return updated;
}

/**
 * Display an OS/system notification immediately via Service Worker (or native LocalNotifications / Notification API fallback)
 */
export async function showInstantNotification(options: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<{ success: boolean; method?: string; error?: string }> {
  const title = options.title || 'WelBuddy AI Alert';
  const body = options.body || 'Protocol reminder.';
  const url = options.url || '/coach';
  const tag = options.tag || 'welbuddy-instant-' + Date.now();

  if (typeof window === 'undefined') {
    return { success: false, error: 'Window unavailable' };
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await ensureAndroidNotificationChannel();
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') {
        return { success: false, error: 'Native notification permission denied.' };
      }
      await LocalNotifications.schedule({
        notifications: [
          {
            title,
            body,
            id: Math.floor(Math.random() * 100000) + 2000,
            channelId: ANDROID_HIGH_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 200), allowWhileIdle: true },
            extra: { url },
          },
        ],
      });
      return { success: true, method: 'capacitor_local' };
    } catch (e: unknown) {
      return { success: false, error: e instanceof Error ? e.message : 'Native alert failed' };
    }
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return { success: false, error: 'System notification permission is not granted.' };
  }

  // Prefer Service Worker registration so OS notification works cleanly on Android Chrome, iOS PWA, & Desktop
  if ('serviceWorker' in navigator) {
    try {
      const reg = await registerServiceWorker();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag,
          data: { url },
        });
        return { success: true, method: 'service_worker' };
      }
    } catch (swErr) {
      console.warn('[WelBuddy] reg.showNotification failed, falling back to Notification API:', swErr);
    }
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/icon-192.png',
      tag,
    });
    n.onclick = () => {
      window.focus();
      if (url) window.location.assign(url);
    };
    return { success: true, method: 'window_notification' };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to display browser notification',
    };
  }
}

/**
 * Send an immediate notification AND verify live server Web Push connectivity
 */
export async function sendInstantTestNotification(
  userId?: string
): Promise<{ success: boolean; message: string }> {
  const perm = getPermissionStatus() === 'granted' ? 'granted' : await requestNotificationPermission();
  if (perm !== 'granted') {
    return {
      success: false,
      message: 'Notification permission is blocked or not granted yet.',
    };
  }

  const tag = 'welbuddy-instant-test-' + Date.now();
  const title = 'WelBuddy AI • Notifications Active';
  const body = 'System notifications are working! Scheduled protocols will alert you on time.';

  const localRes = await showInstantNotification({
    title,
    body,
    url: '/coach?tab=tasks',
    tag,
  });

  if (Capacitor.isNativePlatform()) {
    return localRes.success
      ? { success: true, message: 'Instant alert sent! If no banner appeared, check phone Do Not Disturb.' }
      : { success: false, message: localRes.error || 'Could not display native notification.' };
  }

  // Also test remote Web Push endpoint if subscribed
  const reg = await registerServiceWorker();
  let activeSub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (!activeSub && isPushManagerSupported()) {
    const subRes = await subscribeToWebPush(userId).catch(() => null);
    if (subRes?.success && subRes.subscription) {
      activeSub = subRes.subscription;
    }
  }

  const subPayload = activeSub ? activeSub.toJSON() : getSavedSubscription();
  if (subPayload && subPayload.endpoint) {
    try {
      const authHeaders = await getNotificationAuthHeaders(true);
      const serverRes = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: authHeaders,
        keepalive: true,
        body: JSON.stringify({
          subscription: subPayload,
          delaySeconds: 0,
          title,
          message: body,
          url: '/coach?tab=tasks',
          tag,
        }),
      });
      if (serverRes.ok) {
        return {
          success: true,
          message: 'Instant alert sent (Local + Web Push server verified)!',
        };
      }
    } catch {
      // Fallback below
    }
  }

  return localRes.success
    ? {
        success: true,
        message: 'Instant local alert sent! Check OS Do Not Disturb / browser notification settings if hidden.',
      }
    : {
        success: false,
        message: localRes.error || 'Browser blocked notification display.',
      };
}

/**
 * Test Lock-Screen Notification with 5-second countdown
 * Schedules a local SW/client timer fallback AND dispatches a keepalive server Web Push
 * deduplicated by a shared tag so the screen wakes reliably even when locked.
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
  const title = options?.title || 'WelBuddy AI • Lock Screen Active';
  const body = options?.message || 'Tap to review your executive tasks & routine exercises.';
  const url = options?.url || '/coach?tab=tasks';

  // 1. Ensure permission is granted
  const perm = getPermissionStatus() === 'granted' ? 'granted' : await requestNotificationPermission();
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
        message: `Scheduled! Lock your screen now — alert arrives in ${delaySeconds} seconds.`,
      };
    } catch (e: unknown) {
      return {
        success: false,
        message: e instanceof Error ? e.message : 'Native local notification failed.',
      };
    }
  }

  const testTag = 'welbuddy-lockscreen-test-' + Date.now();
  const reg = await registerServiceWorker();
  const readyReg =
    reg ||
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? await navigator.serviceWorker.ready.catch(() => null)
      : null);

  // 4. Web Service Worker Background Timer + Client Fallback (deduplicated via testTag)
  if (readyReg?.active) {
    readyReg.active.postMessage({
      type: 'SCHEDULE_LOCKSCREEN_NOTIFICATION',
      delayMs: delayMs,
      title: title,
      body: body,
      url: url,
      tag: testTag,
    });
  }

  setTimeout(() => {
    showInstantNotification({ title, body, url, tag: testTag }).catch(() => null);
  }, delayMs + 250);

  // 5. Remote Web Push Server Delay Trigger (keepalive survives immediate screen lock / app switch)
  let activeSub = readyReg ? await readyReg.pushManager.getSubscription().catch(() => null) : null;
  if (!activeSub && isPushManagerSupported()) {
    const res = await subscribeToWebPush(options?.userId).catch(() => null);
    if (res?.success && res.subscription) {
      activeSub = res.subscription;
    }
  }
  const subPayload = activeSub ? activeSub.toJSON() : getSavedSubscription();

  if (subPayload && subPayload.endpoint) {
    try {
      const authHeaders = await getNotificationAuthHeaders(true);
      const testRes = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: authHeaders,
        keepalive: true,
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
          const retryRes = await fetch('/api/notifications/test', {
            method: 'POST',
            headers: authHeaders,
            keepalive: true,
            body: JSON.stringify({
              subscription: renewed.subscription.toJSON(),
              delaySeconds: delaySeconds,
              title: title,
              message: body,
              url: url,
              tag: testTag,
            }),
          });
          if (retryRes.ok) {
            return {
              success: true,
              message: `Alert delivered via Web Push!`,
            };
          }
        }
      } else if (testRes.ok) {
        return {
          success: true,
          message: `Alert delivered! If hidden, check OS Do Not Disturb / notification settings.`,
        };
      } else {
        const errData = (await testRes.json().catch(() => null)) as { error?: string } | null;
        return {
          success: true,
          message: `Local timer alert fired (server push note: ${errData?.error || testRes.status}).`,
        };
      }
    } catch (e) {
      console.warn('[WelBuddy] Server test push error:', e);
    }
  }

  return {
    success: true,
    message: `Local background alert triggered! (Subscribe with "Enable" for offline Web Push wake.)`,
  };
}
