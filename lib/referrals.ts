import crypto from 'crypto';
import { adminDb } from './firebaseAdmin';

const USERS_COLLECTION = 'users';
const REFERRAL_CODES_COLLECTION = 'referral_codes';
const REFERRAL_EVENTS_COLLECTION = 'referral_events';
const REFERRAL_CONVERSIONS_COLLECTION = 'referral_conversions';

export const REFERRAL_GOAL_COUNT = 3;
export const REFERRAL_REWARD_DAYS = 30;
export const REFERRAL_COMMISSION_RATE = 0.25;

const REF_CODE_RE = /^[A-Z0-9_-]{3,40}$/;

function getSalt(): string {
  return process.env.FIREBASE_PROJECT_ID || 'welgpt-ref-v1';
}

function hashValue(raw: string): string {
  return crypto
    .createHash('sha256')
    .update(`${getSalt()}:${raw.trim().toLowerCase()}`, 'utf8')
    .digest('hex')
    .slice(0, 24);
}

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toUpperCase();
  if (!REF_CODE_RE.test(cleaned)) return '';
  return cleaned;
}

export function buildReferralShareUrl(code: string): string {
  return `https://welgpt.space/quiz?ref=${encodeURIComponent(code)}`;
}

export interface ReferralProfileSummary {
  referralCode: string;
  shareUrl: string;
  referralCount: number;
  goalCount: number;
  isRewardUnlocked: boolean;
  referralProExpiresAt: string | null;
  referredBy: string | null;
  recentReferrals: Array<{
    id: string;
    event: string;
    createdAt: string;
  }>;
}

/**
 * Ensures the signed-in user has a unique, server-persisted referralCode and
 * a reverse lookup document in `referral_codes/{code}`.
 * Also cleanly expires an ended referral reward pass if no Paddle sub is active.
 */
export async function ensureUserReferralProfile(
  uid: string,
  email?: string | null,
  displayName?: string | null
): Promise<ReferralProfileSummary> {
  const userRef = adminDb.collection(USERS_COLLECTION).doc(uid);
  const userSnap = await userRef.get();
  const data = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  let code = normalizeReferralCode(data.referralCode);

  if (!code) {
    // Deterministically prefer first 8 chars of UID so any previously shared links keep working
    const base = uid.replace(/[^A-Za-z0-9]/g, '').substring(0, 8).toUpperCase().padEnd(6, 'X');
    let candidate = base;
    for (let attempt = 0; attempt < 6; attempt++) {
      const codeDoc = await adminDb.collection(REFERRAL_CODES_COLLECTION).doc(candidate).get();
      if (!codeDoc.exists || codeDoc.data()?.uid === uid) {
        code = candidate;
        break;
      }
      const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
      candidate = `${base.substring(0, 6)}${suffix}`;
    }
    if (!code) {
      code = `WG${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    }
  }

  // Ensure reverse-lookup document exists
  const codeRef = adminDb.collection(REFERRAL_CODES_COLLECTION).doc(code);
  const codeSnap = await codeRef.get();
  if (!codeSnap.exists || codeSnap.data()?.uid !== uid) {
    if (!codeSnap.exists) {
      await codeRef.set({
        code,
        uid,
        displayName: displayName ? String(displayName).slice(0, 80) : null,
        createdAt: nowIso,
      });
    }
  }

  const userUpdates: Record<string, unknown> = {};
  if (data.referralCode !== code) {
    userUpdates.referralCode = code;
  }
  if (email && !data.email) {
    userUpdates.email = email.toLowerCase();
  }

  // Expire referral reward pass cleanly if past expiry and no active Paddle subscription
  const subStatus = typeof data.subscriptionStatus === 'string' ? data.subscriptionStatus : '';
  const expiresAt = typeof data.referralProExpiresAt === 'string' ? data.referralProExpiresAt : null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const rewardActive = Number.isFinite(expiresMs) && expiresMs > Date.now();

  if (subStatus === 'referral_reward' && expiresAt && !rewardActive) {
    userUpdates.isPremium = false;
    userUpdates.subscriptionStatus = 'expired';
    userUpdates.updatedAt = nowIso;
  }

  if (Object.keys(userUpdates).length > 0) {
    userUpdates.updatedAt = nowIso;
    await userRef.set(userUpdates, { merge: true });
  }

  // Query recent qualifying referral events (sort in JS to avoid requiring composite Firestore indexes)
  let recentReferrals: Array<{ id: string; event: string; createdAt: string }> = [];
  try {
    const eventsSnap = await adminDb
      .collection(REFERRAL_EVENTS_COLLECTION)
      .where('referrerUid', '==', uid)
      .limit(50)
      .get();

    recentReferrals = eventsSnap.docs
      .map((doc) => {
        const ev = doc.data() || {};
        return {
          id: doc.id,
          event: String(ev.event || 'quiz_completed'),
          createdAt: String(ev.createdAt || ''),
        };
      })
      .sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'))
      .slice(0, 10);
  } catch (err) {
    console.warn('[Referrals] Could not load recent events:', err);
  }

  const storedCount = typeof data.referralCount === 'number' && Number.isFinite(data.referralCount)
    ? Math.max(0, Math.floor(data.referralCount))
    : 0;
  const effectiveCount = Math.max(storedCount, recentReferrals.length > 0 && storedCount === 0 ? recentReferrals.length : storedCount);
  const isRewardUnlocked = Boolean(
    data.referralRewardGrantedAt || effectiveCount >= REFERRAL_GOAL_COUNT
  );

  return {
    referralCode: code,
    shareUrl: buildReferralShareUrl(code),
    referralCount: effectiveCount,
    goalCount: REFERRAL_GOAL_COUNT,
    isRewardUnlocked,
    referralProExpiresAt: expiresAt,
    referredBy: typeof data.referredBy === 'string' ? data.referredBy : null,
    recentReferrals,
  };
}

export interface RecordReferralEventInput {
  refCode: unknown;
  event: 'visit' | 'quiz_completed' | 'signup';
  referredUid?: string | null;
  visitorId?: string | null;
  auditId?: string | null;
  clientIp?: string | null;
}

export interface RecordReferralEventResult {
  credited: boolean;
  reason?: string;
  code?: string;
  isPartnerCode?: boolean;
  referralCount?: number;
  rewardUnlocked?: boolean;
}

/**
 * Records a referral event idempotently with self-referral blocking, IP rate limits,
 * and atomic 3-friend Pro reward unlocking (30 days complimentary).
 */
export async function recordReferralEvent(
  input: RecordReferralEventInput
): Promise<RecordReferralEventResult> {
  const code = normalizeReferralCode(input.refCode);
  if (!code) {
    return { credited: false, reason: 'invalid_code' };
  }

  const nowIso = new Date().toISOString();
  const safeReferredUid = input.referredUid ? String(input.referredUid).trim().slice(0, 128) : null;
  const safeVisitorId = input.visitorId ? String(input.visitorId).trim().slice(0, 80) : null;
  const safeAuditId = input.auditId ? String(input.auditId).trim().slice(0, 40) : null;
  const safeIp = input.clientIp && input.clientIp !== 'unknown' ? String(input.clientIp).trim().slice(0, 64) : 'unknown';
  const ipHash = hashValue(`ip:${safeIp}`);

  // Resolve code owner (null = intern/creator UTM or partner handle, still valid for attribution!)
  const codeSnap = await adminDb.collection(REFERRAL_CODES_COLLECTION).doc(code).get();
  const referrerUid = codeSnap.exists ? (String(codeSnap.data()?.uid || '') || null) : null;

  // Block self-referrals immediately
  if (referrerUid && safeReferredUid && referrerUid === safeReferredUid) {
    return { credited: false, reason: 'self_referral', code };
  }

  // First-touch attribution on the referred user's profile
  if (safeReferredUid) {
    const referredRef = adminDb.collection(USERS_COLLECTION).doc(safeReferredUid);
    const referredSnap = await referredRef.get();
    const referredData = (referredSnap.exists ? referredSnap.data() : {}) as Record<string, unknown>;
    if (!referredData.referredBy) {
      await referredRef.set(
        {
          referredBy: code,
          referredAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
  }

  // Only quiz_completed and signup count toward rewards / partner events
  if (input.event === 'visit') {
    return { credited: false, reason: 'visit_only', code, isPartnerCode: !referrerUid };
  }

  // Deterministic idempotency key per (code, actor)
  const dedupeKey = safeReferredUid
    ? `${code}_uid_${safeReferredUid}`
    : safeVisitorId
      ? `${code}_vis_${hashValue(`vis:${safeVisitorId}`)}`
      : `${code}_ip_${ipHash}`;

  const eventRef = adminDb.collection(REFERRAL_EVENTS_COLLECTION).doc(dedupeKey);

  // Partner / intern UTM code (no user reward pass to unlock, still record event for tracking)
  if (!referrerUid) {
    const existing = await eventRef.get();
    if (existing.exists) {
      return { credited: false, reason: 'already_credited', code, isPartnerCode: true };
    }
    await eventRef.set({
      code,
      referrerUid: null,
      referredUid: safeReferredUid,
      event: input.event,
      auditId: safeAuditId,
      ipHash,
      createdAt: nowIso,
    });
    return { credited: true, code, isPartnerCode: true };
  }

  // Anti-abuse check: prevent incognito self-farming from the same IP (allow max 2 per referrer+IP)
  if (safeIp !== 'unknown') {
    const existing = await eventRef.get();
    if (existing.exists) {
      return { credited: false, reason: 'already_credited', code };
    }
    try {
      const sameIpSnap = await adminDb
        .collection(REFERRAL_EVENTS_COLLECTION)
        .where('referrerUid', '==', referrerUid)
        .get();
      let sameIpCount = 0;
      for (const doc of sameIpSnap.docs) {
        if (doc.data()?.ipHash === ipHash) sameIpCount++;
      }
      if (sameIpCount >= 2) {
        return { credited: false, reason: 'ip_limit', code };
      }
    } catch (err) {
      console.warn('[Referrals] IP abuse check skipped:', err);
    }
  }

  // Atomic transaction: record event + increment referrer count + unlock 30-day Pro at 3
  const referrerRef = adminDb.collection(USERS_COLLECTION).doc(referrerUid);
  const txResult = await adminDb.runTransaction(async (tx) => {
    const evSnap = await tx.get(eventRef);
    if (evSnap.exists) {
      return { credited: false, reason: 'already_credited' as const };
    }

    const refSnap = await tx.get(referrerRef);
    const refData = (refSnap.exists ? refSnap.data() : {}) as Record<string, unknown>;
    const currentCount = typeof refData.referralCount === 'number' && Number.isFinite(refData.referralCount)
      ? Math.max(0, Math.floor(refData.referralCount))
      : 0;
    const newCount = currentCount + 1;

    tx.set(eventRef, {
      code,
      referrerUid,
      referredUid: safeReferredUid,
      event: input.event,
      auditId: safeAuditId,
      ipHash,
      createdAt: nowIso,
    });

    const updates: Record<string, unknown> = {
      referralCount: newCount,
      updatedAt: nowIso,
    };

    let rewardUnlocked = Boolean(refData.referralRewardGrantedAt);
    if (newCount >= REFERRAL_GOAL_COUNT && !refData.referralRewardGrantedAt) {
      const expiresAt = new Date(Date.now() + REFERRAL_REWARD_DAYS * 86400 * 1000).toISOString();
      const curStatus = typeof refData.subscriptionStatus === 'string' ? refData.subscriptionStatus.toLowerCase() : '';
      updates.isPremium = true;
      updates.referralProExpiresAt = expiresAt;
      updates.referralRewardGrantedAt = nowIso;
      updates.aiChatTokens = 9999;
      updates.aiPlanTokens = 999;
      if (curStatus !== 'active' && curStatus !== 'trialing') {
        updates.subscriptionStatus = 'referral_reward';
      }
      rewardUnlocked = true;
    }

    tx.set(referrerRef, updates, { merge: true });
    return { credited: true, referralCount: newCount, rewardUnlocked };
  });

  return {
    ...txResult,
    code,
    isPartnerCode: false,
  };
}

export interface RecordReferralConversionInput {
  code?: unknown;
  referredUid?: string | null;
  customerId?: string | null;
  customerEmail?: string | null;
  transactionId?: string | null;
  subscriptionId?: string | null;
  amountCents?: number | null;
  currency?: string | null;
}

/**
 * Records a paid Paddle conversion for 25% partner / intern / creator commission tracking.
 * Idempotently keyed on transactionId or subscriptionId.
 */
export async function recordReferralConversion(
  input: RecordReferralConversionInput
): Promise<void> {
  let code = normalizeReferralCode(input.code);
  const safeUid = input.referredUid ? String(input.referredUid).trim().slice(0, 128) : null;

  // Fallback to first-touch `referredBy` on the user's Firestore profile
  if (!code && safeUid) {
    try {
      const userSnap = await adminDb.collection(USERS_COLLECTION).doc(safeUid).get();
      if (userSnap.exists) {
        code = normalizeReferralCode(userSnap.data()?.referredBy);
      }
    } catch {}
  }

  if (!code) return;

  const docKeyRaw = input.transactionId || input.subscriptionId || '';
  const docKey = docKeyRaw ? String(docKeyRaw).trim().slice(0, 120) : '';
  if (!docKey) return;

  const convRef = adminDb.collection(REFERRAL_CONVERSIONS_COLLECTION).doc(docKey);
  const existing = await convRef.get();
  if (existing.exists) return;

  let referrerUid: string | null = null;
  try {
    const codeSnap = await adminDb.collection(REFERRAL_CODES_COLLECTION).doc(code).get();
    if (codeSnap.exists) {
      referrerUid = String(codeSnap.data()?.uid || '') || null;
    }
  } catch {}

  const amountCents = typeof input.amountCents === 'number' && Number.isFinite(input.amountCents)
    ? Math.max(0, Math.round(input.amountCents))
    : 0;
  const commissionCents = Math.round(amountCents * REFERRAL_COMMISSION_RATE);

  await convRef.set({
    code,
    referrerUid,
    referredUid: safeUid,
    customerId: input.customerId || null,
    customerEmail: input.customerEmail ? String(input.customerEmail).toLowerCase() : null,
    transactionId: input.transactionId || null,
    subscriptionId: input.subscriptionId || null,
    amountCents,
    commissionRate: REFERRAL_COMMISSION_RATE,
    commissionCents,
    currency: (input.currency || 'USD').toUpperCase(),
    createdAt: new Date().toISOString(),
  });
}
