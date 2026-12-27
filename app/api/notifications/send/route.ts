import { NextResponse } from 'next/server';
import { sendNotification } from 'web-push';
import { ensureVapidConfigured } from '@/lib/vapidServer';
import { adminAuth, adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import { isOfficialAdminEmail } from '@/lib/adminAuth';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  isAllowedWebPushEndpoint,
  isValidPushSubscription,
  readJsonBodyWithLimit,
  sanitizeRelativeUrl,
  timingSafeEqualStr,
  truncateString,
} from '@/lib/apiSecurity';

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'notif_send', 20, 60 * 1000);
  if (rateError) return rateError;

  const parsedBody = await readJsonBodyWithLimit<{
    userId?: unknown;
    subscription?: unknown;
    title?: unknown;
    message?: unknown;
    url?: unknown;
    tag?: unknown;
    channel?: unknown;
  }>(req, 16 * 1024);
  if (!parsedBody.ok) return parsedBody.response;

  try {
    const { userId, subscription, title, message, url, tag, channel } = parsedBody.data;
    const requestedUserId = truncateString(userId, 128);

    // Require either CRON/admin secret (fail-closed, timing-safe) or verified Firebase ID token
    const cronSecret = process.env.CRON_SECRET?.trim();
    const cronHeader = req.headers.get('x-cron-secret') || req.headers.get('x-admin-key') || '';
    const isCronAuthorized = Boolean(cronSecret && cronHeader && timingSafeEqualStr(cronHeader, cronSecret));

    let isAdmin = isCronAuthorized;
    let verifiedUid: string | null = null;

    if (!isCronAuthorized) {
      const authHeader = req.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const token = authHeader.slice(7).trim();
      if (!token) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        if (!decoded?.uid) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        verifiedUid = decoded.uid;
        isAdmin = decoded.email_verified === true && isOfficialAdminEmail(decoded.email);

        if (!isAdmin) {
          // Non-admins may only send to their own verified UID and never to raw arbitrary subscription objects
          if (subscription) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
          }
          if (requestedUserId && requestedUserId !== decoded.uid) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
          }
        }
      } catch {
        return NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 });
      }
    }

    if (!ensureVapidConfigured()) {
      return NextResponse.json({ error: 'Push service not configured' }, { status: 503 });
    }

    const safeTitle = truncateString(title, 100) || 'WelBuddy AI • Daily Protocol';
    const safeBody = truncateString(message, 240) || 'Time to check in with your routine.';
    const safeChannel = truncateString(channel, 32) || 'general';
    const safeTag = truncateString(tag, 80) || 'welbuddy-' + safeChannel + '-' + Date.now();
    const safeUrl = sanitizeRelativeUrl(url, '/coach');

    const payload = JSON.stringify({
      title: safeTitle,
      body: safeBody,
      icon: '/logo-icon.png',
      badge: '/logo-icon.png',
      tag: safeTag,
      url: safeUrl,
      timestamp: Date.now(),
    });

    // 1. Direct subscription push (admin/cron only + strict endpoint allowlist)
    if (subscription) {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!isValidPushSubscription(subscription)) {
        return NextResponse.json(
          { error: 'Invalid or unsupported push subscription endpoint' },
          { status: 400 }
        );
      }
      try {
        await sendNotification(subscription, payload, {
          TTL: 86400,
          urgency: 'high',
        });
        return NextResponse.json({ success: true, count: 1 });
      } catch (err: unknown) {
        console.error('[Notifications Send Direct Error]', err);
        return NextResponse.json({ error: 'Push delivery failed' }, { status: 502 });
      }
    }

    // 2. User ID push (admin may target requestedUserId; regular user always scoped to verifiedUid)
    const targetUserId = isAdmin ? requestedUserId : verifiedUid;
    if (targetUserId) {
      let webPushCount = 0;
      let fcmCount = 0;

      // Web push subscriptions
      try {
        const subsSnap = await adminDb
          .collection('users')
          .doc(targetUserId)
          .collection('push_subscriptions')
          .where('active', '==', true)
          .get();

        const pushPromises = subsSnap.docs.map(async (doc) => {
          const subData = doc.data().subscription;
          if (subData && isAllowedWebPushEndpoint(subData.endpoint)) {
            try {
              await sendNotification(subData, payload, { TTL: 86400, urgency: 'high' });
              webPushCount++;
            } catch (err: unknown) {
              const statusCode =
                typeof err === 'object' && err !== null && 'statusCode' in err
                  ? Number((err as { statusCode?: number }).statusCode)
                  : 0;
              if (statusCode === 410 || statusCode === 404) {
                await doc.ref.update({ active: false });
              }
            }
          }
        });
        await Promise.all(pushPromises);
      } catch (e) {
        console.warn('[WebPush] Error fetching user push subscriptions:', e);
      }

      // Native FCM token
      try {
        const userDoc = await adminDb.collection('users').doc(targetUserId).get();
        const fcmToken = userDoc.data()?.fcmToken;
        if (fcmToken && typeof fcmToken === 'string') {
          await adminMessaging.send({
            token: fcmToken,
            notification: {
              title: safeTitle,
              body: safeBody,
            },
            data: { route: safeUrl },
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
          fcmCount++;
        }
      } catch (e) {
        console.warn('[FCM] Error sending to user FCM token:', e);
      }

      return NextResponse.json({
        success: true,
        sentWebPush: webPushCount,
        sentFcm: fcmCount,
      });
    }

    return NextResponse.json({ error: 'Provide either subscription or userId' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[Notifications Send Error]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
