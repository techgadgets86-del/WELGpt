import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { subscription, userId, platform, preferences, userAgent, timezone } = body;

    if (!subscription || !subscription.endpoint) {
      return NextResponse.json(
        { success: false, persisted: false, error: 'Missing push subscription endpoint' },
        { status: 400 }
      );
    }

    const safeTimezone =
      typeof timezone === 'string' && timezone.trim() ? timezone.trim() : 'UTC';
    const savedAt = new Date().toISOString();

    // Hash or encode endpoint to create a unique, safe document ID
    const endpointHash = Buffer.from(subscription.endpoint)
      .toString('base64url')
      .slice(0, 64);

    const docData = {
      subscription,
      userId: userId || 'anonymous',
      platform: platform || 'web',
      userAgent: userAgent || 'unknown',
      timezone: safeTimezone,
      preferences: preferences || {
        morningAlert: true,
        morningTime: '07:30',
        middayFocus: true,
        middayTime: '13:00',
        routineExercises: true,
        eveningDownregulation: true,
        eveningTime: '21:30',
        hydrationNudges: true,
        hydrationFrequencyHours: 2,
        lockScreenEnabled: true,
      },
      updatedAt: savedAt,
      active: true,
    };

    try {
      await adminDb
        .collection('web_push_subscriptions')
        .doc(endpointHash)
        .set(docData, { merge: true });

      // If user is authenticated (or Day-1 guest with uid), also link under their user record
      if (userId && userId !== 'anonymous') {
        await adminDb
          .collection('users')
          .doc(userId)
          .collection('push_subscriptions')
          .doc(endpointHash)
          .set(docData, { merge: true });
        await adminDb
          .collection('users')
          .doc(userId)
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
            error:
              'Cloud Firestore (default) database is not created yet in Firebase project welgpt-c7d90.',
          },
          { status: 503 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          persisted: false,
          error: errMsg || 'Failed to save push subscription',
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
    const msg = err instanceof Error ? err.message : 'Subscription error';
    return NextResponse.json({ success: false, persisted: false, error: msg }, { status: 500 });
  }
}
