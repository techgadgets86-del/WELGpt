import { NextResponse } from 'next/server';
import { setVapidDetails, sendNotification } from 'web-push';
import { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } from '@/lib/vapidConfig';
import { adminAuth, adminDb, adminMessaging } from '@/lib/firebaseAdmin';
import { isOfficialAdminEmail } from '@/lib/adminAuth';

setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, subscription, title, message, url, tag, channel } = body;

    // Require either CRON/admin secret or valid Firebase ID token matching target userId
    const cronHeader = req.headers.get('x-cron-secret') || req.headers.get('x-admin-key');
    const isCronAuthorized = Boolean(process.env.CRON_SECRET && cronHeader === process.env.CRON_SECRET);

    if (!isCronAuthorized) {
      const authHeader = req.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const token = authHeader.slice(7).trim();
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const isAdmin = isOfficialAdminEmail(decoded.email);
        if (!isAdmin && userId && decoded.uid !== userId) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 });
      }
    }

    const payload = JSON.stringify({
      title: title || 'WelBuddy AI • Daily Protocol',
      body: message || 'Time to check in with your routine.',
      icon: '/logo-icon.png',
      badge: '/logo-icon.png',
      tag: tag || 'welbuddy-' + (channel || 'general') + '-' + Date.now(),
      url: url || '/coach',
      timestamp: Date.now(),
    });

    // 1. Direct subscription push
    if (subscription && subscription.endpoint) {
      try {
        await sendNotification(subscription, payload, {
          TTL: 86400,
          urgency: 'high',
        });
        return NextResponse.json({ success: true, count: 1 });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Push failed';
        return NextResponse.json({ error: msg }, { status: 500 });
      }
    }

    // 2. User ID push (query Firestore for user's subscriptions and fcmToken)
    if (userId) {
      let webPushCount = 0;
      let fcmCount = 0;

      // Web push subscriptions
      try {
        const subsSnap = await adminDb
          .collection('users')
          .doc(userId)
          .collection('push_subscriptions')
          .where('active', '==', true)
          .get();

        const pushPromises = subsSnap.docs.map(async (doc) => {
          const subData = doc.data().subscription;
          if (subData && subData.endpoint) {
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
        const userDoc = await adminDb.collection('users').doc(userId).get();
        const fcmToken = userDoc.data()?.fcmToken;
        if (fcmToken) {
          await adminMessaging.send({
            token: fcmToken,
            notification: {
              title: title || 'WelBuddy AI Alert',
              body: message || 'Protocol reminder.',
            },
            data: { route: url || '/coach' },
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
    const msg = err instanceof Error ? err.message : 'Send error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
