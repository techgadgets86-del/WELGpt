import { NextResponse } from 'next/server';
import { adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import type { Message } from 'firebase-admin/messaging';
import { sendNotification, type PushSubscription as WebPushSubscription } from 'web-push';
import { ensureVapidConfigured } from '@/lib/vapidServer';
import { isAllowedWebPushEndpoint, timingSafeEqualStr } from '@/lib/apiSecurity';

interface StoredPrefs {
  morningAlert?: boolean;
  morningTime?: string;
  middayFocus?: boolean;
  middayTime?: string;
  routineExercises?: boolean;
  eveningDownregulation?: boolean;
  eveningTime?: string;
  hydrationNudges?: boolean;
  hydrationFrequencyHours?: number;
  lockScreenEnabled?: boolean;
}

interface DueAlert {
  channel: 'morning' | 'midday' | 'evening' | 'hydration';
  title: string;
  body: string;
  url: string;
}

function getLocalClock(timeZoneRaw: unknown): {
  dateStr: string;
  hhmm: string;
  hour: number;
  minute: number;
} {
  const tzCandidate =
    typeof timeZoneRaw === 'string' && timeZoneRaw.trim() ? timeZoneRaw.trim() : 'UTC';
  const now = new Date();

  const formatWithTz = (tz: string) => {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts: Record<string, string> = {};
    for (const p of fmt.formatToParts(now)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    const rawHour = parts.hour === '24' ? '00' : parts.hour || '00';
    const rawMin = parts.minute || '00';
    const year = parts.year || '1970';
    const month = parts.month || '01';
    const day = parts.day || '01';
    return {
      dateStr: `${year}-${month}-${day}`,
      hhmm: `${rawHour}:${rawMin}`,
      hour: parseInt(rawHour, 10),
      minute: parseInt(rawMin, 10),
    };
  };

  try {
    return formatWithTz(tzCandidate);
  } catch {
    return formatWithTz('UTC');
  }
}

function getHttpStatusCode(err: unknown): number {
  return typeof err === 'object' && err !== null && 'statusCode' in err
    ? Number((err as { statusCode?: unknown }).statusCode)
    : 0;
}

export async function GET(req: Request) {
  try {
    // Fail-closed: CRON_SECRET must be configured and match in constant time
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.headers.get('authorization') || '';
    if (!cronSecret || !timingSafeEqualStr(authHeader, `Bearer ${cronSecret}`)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!ensureVapidConfigured()) {
      return NextResponse.json({ error: 'Push service not configured' }, { status: 503 });
    }

    const urlObj = new URL(req.url);
    const mode = urlObj.searchParams.get('mode') || 'schedule';

    // Mode 1: Minute-accurate timezone-aware Scheduled Protocol Channels dispatcher
    if (mode === 'schedule') {
      const subsSnapshot = await adminDb
        .collection('web_push_subscriptions')
        .where('active', '==', true)
        .limit(500)
        .get();

      let checked = 0;
      let matched = 0;
      let webPushSent = 0;
      let failed = 0;

      const tasks = subsSnapshot.docs.map(async (doc) => {
        checked++;
        const docData = doc.data();
        const sub = docData.subscription as WebPushSubscription | undefined;
        if (!sub || !isAllowedWebPushEndpoint(sub.endpoint)) return;

        const prefs = (docData.preferences || {}) as StoredPrefs;
        if (prefs.lockScreenEnabled === false) return;

        const clock = getLocalClock(docData.timezone);
        const slotKey = `${clock.dateStr} ${clock.hhmm}`;
        const lastSent = (docData.lastSent || {}) as Record<string, string>;
        const dueAlerts: DueAlert[] = [];

        const morningTime = prefs.morningTime || '07:30';
        if (prefs.morningAlert !== false && morningTime === clock.hhmm && lastSent.morning !== slotKey) {
          dueAlerts.push({
            channel: 'morning',
            title: 'WelBuddy • Morning Activation',
            body: 'Start your morning protocol to lock in executive focus and calm.',
            url: '/routine',
          });
        }

        const middayTime = prefs.middayTime || '13:00';
        if (prefs.middayFocus !== false && middayTime === clock.hhmm && lastSent.midday !== slotKey) {
          dueAlerts.push({
            channel: 'midday',
            title: 'WelBuddy • Midday Focus & Posture',
            body: 'Reset your spine and protect your afternoon deep-work block.',
            url: '/coach?tab=tasks',
          });
        }

        const eveningTime = prefs.eveningTime || '21:30';
        if (
          prefs.eveningDownregulation !== false &&
          eveningTime === clock.hhmm &&
          lastSent.evening !== slotKey
        ) {
          dueAlerts.push({
            channel: 'evening',
            title: 'WelBuddy • Evening Downregulation',
            body: 'Transition out of work mode with vagus unwind breathing.',
            url: '/meditation',
          });
        }

        const freqHours = Math.max(1, Math.min(12, Number(prefs.hydrationFrequencyHours) || 2));
        if (
          prefs.hydrationNudges !== false &&
          clock.minute === 0 &&
          clock.hour >= 8 &&
          clock.hour <= 21 &&
          clock.hour % freqHours === 0 &&
          lastSent.hydration !== slotKey
        ) {
          dueAlerts.push({
            channel: 'hydration',
            title: 'WelBuddy • Hydration & NS Reset',
            body: 'Drink water and drop your shoulders for 30 seconds.',
            url: '/routine',
          });
        }

        if (dueAlerts.length === 0) return;
        matched += dueAlerts.length;

        const sentUpdates: Record<string, string> = {};
        let deactivated = false;

        for (const alert of dueAlerts) {
          if (deactivated) break;
          const payload = JSON.stringify({
            title: alert.title,
            body: alert.body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            url: alert.url,
            tag: `welbuddy-${alert.channel}-${clock.dateStr}-${clock.hhmm}`,
            timestamp: Date.now(),
          });

          try {
            await sendNotification(sub, payload, { TTL: 86400, urgency: 'high' });
            webPushSent++;
            sentUpdates[`lastSent.${alert.channel}`] = slotKey;
          } catch (err: unknown) {
            failed++;
            const statusCode = getHttpStatusCode(err);
            if (statusCode === 410 || statusCode === 404) {
              deactivated = true;
              await doc.ref.update({ active: false }).catch(() => null);
            }
          }
        }

        if (!deactivated && Object.keys(sentUpdates).length > 0) {
          await doc.ref.update(sentUpdates).catch(() => null);
        }
      });

      await Promise.all(tasks);

      return NextResponse.json({
        success: true,
        mode: 'schedule',
        checked,
        matched,
        webPushSent,
        failed,
        timestamp: new Date().toISOString(),
      });
    }

    // Mode 2: Broadcast AI Daily Check-in across FCM + active Web Push devices
    const dynamicTitle = 'WelBuddy AI • High-Leverage Check-in ⚡';
    let dynamicBody = 'Protect your focus and crush your wellness protocol. Tap in!';

    try {
      if (process.env.OPENROUTER_API_KEY) {
        const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'meta-llama/llama-3.1-8b-instruct:free',
            messages: [
              {
                role: 'system',
                content:
                  "You are WelBuddy, the sharp AI assistant for the wellness of your user's mental and business life. Generate a very short (max 12 words), spicy, high-leverage push notification body urging the user to lock in their focus and protect their routine. Do not use quotes.",
              },
            ],
          }),
          signal: AbortSignal.timeout(4000),
        });

        const aiData = await aiResponse.json();
        if (aiData?.choices?.[0]?.message?.content) {
          dynamicBody = String(aiData.choices[0].message.content)
            .trim()
            .replace(/^["']|["']$/g, '')
            .slice(0, 140);
        }
      }
    } catch (e) {
      console.error('OpenRouter fetch failed, using default message:', e);
    }

    const usersSnapshot = await adminDb.collection('users').where('fcmToken', '!=', null).get();
    const messages: Message[] = [];
    usersSnapshot.forEach((doc) => {
      const userData = doc.data();
      const token = userData.fcmToken;
      if (token && typeof token === 'string') {
        messages.push({
          token,
          notification: {
            title: dynamicTitle,
            body: dynamicBody,
          },
          data: {
            route: '/coach',
          },
          android: {
            priority: 'high',
            ttl: 86400 * 1000,
            notification: {
              channelId: 'welbuddy_protocols_high',
              sound: 'default',
              defaultVibrateTimings: true,
              visibility: 'public',
            },
          },
          apns: {
            headers: {
              'apns-priority': '10',
            },
            payload: {
              aps: {
                sound: 'default',
              },
            },
          },
        });
      }
    });

    let fcmSent = 0;
    const chunkSize = 500;
    for (let i = 0; i < messages.length; i += chunkSize) {
      const chunk = messages.slice(i, i + chunkSize);
      const response = await adminMessaging.sendEach(chunk);
      fcmSent += response.successCount;
    }

    let webPushSent = 0;
    try {
      const webSubsSnapshot = await adminDb
        .collection('web_push_subscriptions')
        .where('active', '==', true)
        .limit(500)
        .get();

      const pushPayload = JSON.stringify({
        title: dynamicTitle,
        body: dynamicBody,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        url: '/coach?tab=tasks',
        tag: 'welbuddy-daily-nudge-' + Date.now(),
        timestamp: Date.now(),
      });

      const webPromises = webSubsSnapshot.docs.map(async (doc) => {
        const docData = doc.data();
        if (docData.preferences?.lockScreenEnabled === false) {
          return;
        }
        const sub = docData.subscription as WebPushSubscription | undefined;
        if (sub && isAllowedWebPushEndpoint(sub.endpoint)) {
          try {
            await sendNotification(sub, pushPayload, { TTL: 86400, urgency: 'high' });
            webPushSent++;
          } catch (err: unknown) {
            const statusCode = getHttpStatusCode(err);
            if (statusCode === 410 || statusCode === 404) {
              await doc.ref.update({ active: false }).catch(() => null);
            }
          }
        }
      });

      await Promise.all(webPromises);
    } catch (webErr) {
      console.warn('[Cron WebPush] Error broadcasting to web subscriptions:', webErr);
    }

    return NextResponse.json({
      success: true,
      mode: 'broadcast',
      fcmSent,
      webPushSent,
      message: dynamicBody,
    });
  } catch (error: unknown) {
    console.error('Error in cron job:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
