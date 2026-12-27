import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebaseAdmin';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  isValidPushSubscription,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

const ALLOWED_PLATFORMS = new Set([
  'ios_native',
  'android_native',
  'ios_pwa_apns',
  'android_pwa',
  'pwa',
  'pwa_auto_renewed',
  'ios_web',
  'android_web',
  'desktop_web',
  'web',
]);

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function sanitizePreferences(raw: unknown) {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const freqRaw = Number(src.hydrationFrequencyHours);
  const hydrationFrequencyHours =
    Number.isFinite(freqRaw) && freqRaw >= 1 && freqRaw <= 12 ? Math.round(freqRaw) : 2;

  return {
    morningAlert: src.morningAlert !== false,
    morningTime: typeof src.morningTime === 'string' && HHMM_RE.test(src.morningTime) ? src.morningTime : '07:30',
    middayFocus: src.middayFocus !== false,
    middayTime: typeof src.middayTime === 'string' && HHMM_RE.test(src.middayTime) ? src.middayTime : '13:00',
    routineExercises: src.routineExercises !== false,
    eveningDownregulation: src.eveningDownregulation !== false,
    eveningTime: typeof src.eveningTime === 'string' && HHMM_RE.test(src.eveningTime) ? src.eveningTime : '21:30',
    hydrationNudges: src.hydrationNudges !== false,
    hydrationFrequencyHours,
    lockScreenEnabled: src.lockScreenEnabled !== false,
  };
}

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'notif_sub', 20, 10 * 60 * 1000);
  if (rateError) return rateError;

  const parsedBody = await readJsonBodyWithLimit<{
    subscription?: unknown;
    platform?: unknown;
    preferences?: unknown;
    userAgent?: unknown;
    timezone?: unknown;
  }>(req, 16 * 1024);
  if (!parsedBody.ok) return parsedBody.response;

  // Verify optional Firebase ID token — NEVER trust client-supplied userId!
  let verifiedUid: string | null = null;
  const authHeader = req.headers.get('authorization') || '';
  if (authHeader) {
    if (!authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, persisted: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return NextResponse.json(
        { success: false, persisted: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded?.uid) {
        return NextResponse.json(
          { success: false, persisted: false, error: 'Unauthorized' },
          { status: 401 }
        );
      }
      verifiedUid = decoded.uid;
    } catch {
      return NextResponse.json(
        { success: false, persisted: false, error: 'Invalid authentication token' },
        { status: 401 }
      );
    }
  }

  try {
    const { subscription, platform, preferences, userAgent, timezone } = parsedBody.data;

    if (!isValidPushSubscription(subscription)) {
      return NextResponse.json(
        { success: false, persisted: false, error: 'Invalid or unsupported push subscription endpoint' },
        { status: 400 }
      );
    }

    const safeTimezone = truncateString(timezone, 64) || 'UTC';
    const rawPlatform = truncateString(platform, 32);
    const safePlatform = ALLOWED_PLATFORMS.has(rawPlatform) ? rawPlatform : 'web';
    const safeUserAgent = truncateString(userAgent, 256) || 'unknown';
    const savedAt = new Date().toISOString();

    // Collision-resistant SHA-256 document ID derived from the validated endpoint
    const endpointHash = crypto
      .createHash('sha256')
      .update(subscription.endpoint, 'utf8')
      .digest('hex')
      .slice(0, 48);

    const docData = {
      subscription: {
        endpoint: subscription.endpoint,
        expirationTime:
          typeof subscription.expirationTime === 'number' ? subscription.expirationTime : null,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
      },
      userId: verifiedUid || 'anonymous',
      platform: safePlatform,
      userAgent: safeUserAgent,
      timezone: safeTimezone,
      preferences: sanitizePreferences(preferences),
      updatedAt: savedAt,
      active: true,
    };

    try {
      await adminDb
        .collection('web_push_subscriptions')
        .doc(endpointHash)
        .set(docData, { merge: true });

      // Only link under a user record when cryptographically verified via Firebase ID token
      if (verifiedUid) {
        await adminDb
          .collection('users')
          .doc(verifiedUid)
          .collection('push_subscriptions')
          .doc(endpointHash)
          .set(docData, { merge: true });
        await adminDb
          .collection('users')
          .doc(verifiedUid)
          .set(
            {
              hasWebPush: true,
              webPushLastRegistered: savedAt,
            },
            { merge: true }
          );
      }
    } catch (dbErr: unknown) {
      const codeNum =
        typeof dbErr === 'object' && dbErr !== null && 'code' in dbErr
          ? Number((dbErr as { code?: unknown }).code)
          : NaN;
      const errMsg = dbErr instanceof Error ? dbErr.message : String(dbErr);
      const isNotProvisioned =
        codeNum === 5 || /NOT_FOUND|database \(default\) does not exist/i.test(errMsg);

      if (isNotProvisioned) {
        return NextResponse.json(
          {
            success: false,
            persisted: false,
            code: 'FIRESTORE_NOT_PROVISIONED',
            error: 'Push storage service is temporarily unavailable.',
          },
          { status: 503 }
        );
      }

      console.error('[WebPush Subscribe DB Error]', dbErr);
      return NextResponse.json(
        {
          success: false,
          persisted: false,
          error: 'Failed to save push subscription',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      persisted: true,
      id: endpointHash,
      timezone: safeTimezone,
      savedAt,
    });
  } catch (err: unknown) {
    console.error('[WebPush Subscribe Error]', err);
    return NextResponse.json(
      { success: false, persisted: false, error: 'Subscription error' },
      { status: 500 }
    );
  }
}
