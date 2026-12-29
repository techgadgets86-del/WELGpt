import { NextResponse } from 'next/server';
import { adminAuth, hasFirebaseAdminCredentials } from '@/lib/firebaseAdmin';
import { ensureUserReferralProfile } from '@/lib/referrals';
import { applyCorsHeaders, enforceRateLimit } from '@/lib/apiSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const rateError = enforceRateLimit(req, 'referrals_me', 30, 60 * 1000);
  if (rateError) {
    return applyCorsHeaders(req, rateError, 'GET, OPTIONS', 'Content-Type, Authorization');
  }

  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return applyCorsHeaders(
        req,
        NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 }),
        'GET, OPTIONS',
        'Content-Type, Authorization'
      );
    }

    if (!hasFirebaseAdminCredentials()) {
      return applyCorsHeaders(
        req,
        NextResponse.json({ ok: false, error: 'Referral service temporarily unavailable' }, { status: 503 }),
        'GET, OPTIONS',
        'Content-Type, Authorization'
      );
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch {
      return applyCorsHeaders(
        req,
        NextResponse.json({ ok: false, error: 'Invalid or expired session token' }, { status: 401 }),
        'GET, OPTIONS',
        'Content-Type, Authorization'
      );
    }

    // Require full account (Google or Email/Password) to unlock personal referral tracking
    if (decoded.firebase?.sign_in_provider === 'anonymous') {
      return applyCorsHeaders(
        req,
        NextResponse.json({ ok: true, requiresAccount: true }),
        'GET, OPTIONS',
        'Content-Type, Authorization'
      );
    }

    const summary = await ensureUserReferralProfile(
      decoded.uid,
      decoded.email || null,
      typeof decoded.name === 'string' ? decoded.name : null
    );

    return applyCorsHeaders(
      req,
      NextResponse.json({ ok: true, requiresAccount: false, ...summary }),
      'GET, OPTIONS',
      'Content-Type, Authorization'
    );
  } catch (err) {
    console.error('[Referrals Me API] Error:', err);
    return applyCorsHeaders(
      req,
      NextResponse.json({ ok: false, error: 'Unable to load referral progress right now.' }, { status: 500 }),
      'GET, OPTIONS',
      'Content-Type, Authorization'
    );
  }
}

export async function OPTIONS(req: Request) {
  const res = new NextResponse(null, { status: 204 });
  return applyCorsHeaders(req, res, 'GET, OPTIONS', 'Content-Type, Authorization');
}
