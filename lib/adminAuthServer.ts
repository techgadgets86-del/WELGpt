import crypto from 'crypto';
import { isOfficialAdminEmail } from './adminAuth';

/**
 * Server-side verification for API routes.
 * Inspects Authorization: Bearer <token> or returns false if unauthorized.
 */
export async function verifyAdminRequest(
  req: Request
): Promise<{ isAdmin: boolean; email?: string; error?: string }> {
  try {
    // 1. Secret cron/admin key fallback (timing-safe comparison)
    const adminKey = req.headers.get('x-admin-key');
    const cronSecret = process.env.CRON_SECRET;
    if (adminKey && cronSecret) {
      const a = Buffer.from(adminKey, 'utf8');
      const b = Buffer.from(cronSecret, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return { isAdmin: true, email: 'admin@welgpt.space' };
      }
    }

    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { isAdmin: false, error: 'Missing or invalid authorization header' };
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return { isAdmin: false, error: 'Empty authorization bearer token' };
    }

    const { adminAuth } = await import('./firebaseAdmin');
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || null;

    if (!decoded.email_verified) {
      return {
        isAdmin: false,
        email: email || undefined,
        error: 'Verified email required for administrator access',
      };
    }

    if (!isOfficialAdminEmail(email)) {
      return {
        isAdmin: false,
        email: email || undefined,
        error: 'User is not authorized as an official company administrator',
      };
    }

    return { isAdmin: true, email: email || undefined };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify admin token';
    return { isAdmin: false, error: message };
  }
}
