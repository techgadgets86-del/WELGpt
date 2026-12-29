import { NextResponse } from 'next/server';
import { adminAuth, hasFirebaseAdminCredentials } from '@/lib/firebaseAdmin';
import { recordReferralEvent } from '@/lib/referrals';
import {
  applyCorsHeaders,
  enforceAllowedOrigin,
  enforceRateLimit,
  getClientIp,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) {
    return applyCorsHeaders(req, originError, 'POST, OPTIONS', 'Content-Type, Authorization');
  }

  const rateError = enforceRateLimit(req, 'referrals_track', 20, 60 * 1000);
  if (rateError) {
    return applyCorsHeaders(req, rateError, 'POST, OPTIONS', 'Content-Type, Authorization');
  }

  const parsed = await readJsonBodyWithLimit<Record<string, unknown>>(req, 8 * 1024);
  if (!parsed.ok) {
    return applyCorsHeaders(req, parsed.response, 'POST, OPTIONS', 'Content-Type, Authorization');
  }

  try {
    const body = parsed.data;
    const rawEvent = truncateString(body.event, 32);
    const event: 'visit' | 'quiz_completed' | 'signup' =
      rawEvent === 'quiz_completed' || rawEvent === 'signup' ? rawEvent : 'visit';

    if (!hasFirebaseAdminCredentials()) {
      return applyCorsHeaders(
        req,
        NextResponse.json({ ok: true, credited: false, reason: 'unavailable' }),
        'POST, OPTIONS',
        'Content-Type, Authorization'
      );
    }

    // Only derive referredUid from a verified Firebase ID token — never trust a body-supplied UID
    let referredUid: string | null = null;
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        if (decoded.uid) referredUid = decoded.uid;
      } catch {
        // Ignore invalid optional token for anonymous quiz tracking
      }
    }

    const result = await recordReferralEvent({
      refCode: body.refCode,
      event,
      referredUid,
      visitorId: truncateString(body.visitorId, 80) || null,
      auditId: truncateString(body.auditId, 40) || null,
      clientIp: getClientIp(req),
    });

    return applyCorsHeaders(
      req,
      NextResponse.json({ ok: true, ...result }),
      'POST, OPTIONS',
      'Content-Type, Authorization'
    );
  } catch (err) {
    console.error('[Referrals Track API] Error:', err);
    return applyCorsHeaders(
      req,
      NextResponse.json({ ok: false, error: 'Could not record referral event.' }, { status: 500 }),
      'POST, OPTIONS',
      'Content-Type, Authorization'
    );
  }
}

export async function OPTIONS(req: Request) {
  const res = new NextResponse(null, { status: 204 });
  return applyCorsHeaders(req, res, 'POST, OPTIONS', 'Content-Type, Authorization');
}
