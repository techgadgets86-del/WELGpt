import { NextResponse } from 'next/server';
import { sendNotification } from 'web-push';
import { ensureVapidConfigured } from '@/lib/vapidServer';
import { adminAuth } from '@/lib/firebaseAdmin';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  isValidPushSubscription,
  readJsonBodyWithLimit,
  sanitizeRelativeUrl,
  truncateString,
} from '@/lib/apiSecurity';

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'notif_test', 8, 5 * 60 * 1000);
  if (rateError) return rateError;

  // Require valid Firebase ID token (supports Google, Email, and Anonymous Guest users)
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
  } catch {
    return NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 });
  }

  if (!ensureVapidConfigured()) {
    return NextResponse.json({ error: 'Push service not configured' }, { status: 503 });
  }

  const parsedBody = await readJsonBodyWithLimit<{
    subscription?: unknown;
    delaySeconds?: number;
    title?: string;
    message?: string;
    url?: string;
    tag?: string;
  }>(req, 16 * 1024);
  if (!parsedBody.ok) return parsedBody.response;

  try {
    const { subscription, delaySeconds = 0, title, message, url, tag } = parsedBody.data;

    if (!isValidPushSubscription(subscription)) {
      return NextResponse.json(
        { error: 'Invalid or unsupported push subscription endpoint' },
        { status: 400 }
      );
    }

    const delayMs = Math.min(8000, Math.max(0, Number(delaySeconds) * 1000 || 0));

    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    const safeTitle = truncateString(title, 100) || 'WelBuddy AI • Lock Screen Verification 🔒';
    const safeBody =
      truncateString(message, 240) ||
      'Your phone received this notification while locked! WelBuddy background notifications are fully active.';
    const safeTag = truncateString(tag, 80) || 'welbuddy-lockscreen-test';
    const safeUrl = sanitizeRelativeUrl(url, '/coach?tab=tasks');

    const payload = JSON.stringify({
      title: safeTitle,
      body: safeBody,
      icon: '/logo-icon.png',
      badge: '/logo-icon.png',
      tag: safeTag,
      url: safeUrl,
      timestamp: Date.now(),
    });

    try {
      await sendNotification(subscription, payload, {
        TTL: 300,
        urgency: 'high',
      });

      return NextResponse.json({
        success: true,
        message: 'Push notification delivered to device',
        delayedSeconds: delayMs / 1000,
      });
    } catch (pushErr: unknown) {
      console.error('[WebPush Test Error]', pushErr);
      const statusCode =
        typeof pushErr === 'object' && pushErr !== null && 'statusCode' in pushErr
          ? Number((pushErr as { statusCode?: number }).statusCode)
          : 0;
      if (statusCode === 410 || statusCode === 404) {
        return NextResponse.json(
          { error: 'Subscription expired or unregistered', code: 'EXPIRED' },
          { status: 410 }
        );
      }
      return NextResponse.json(
        { error: 'Push service rejected notification' },
        { status: 502 }
      );
    }
  } catch (err: unknown) {
    console.error('[Notification Test Endpoint Error]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
