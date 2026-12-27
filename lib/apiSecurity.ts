import crypto from 'crypto';
import { NextResponse } from 'next/server';

const PROD_ALLOWED_ORIGINS = [
  'https://app.welgpt.space',
  'https://welgpt.space',
  'https://welgpt.com',
  'https://interviews.welgpt.com',
  'https://dilsev.com',
  'https://app.dilsev.com',
];

const DEV_ALLOWED_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

export const ALLOWED_APP_ORIGINS: string[] =
  process.env.NODE_ENV !== 'production'
    ? [...PROD_ALLOWED_ORIGINS, ...DEV_ALLOWED_ORIGINS]
    : [...PROD_ALLOWED_ORIGINS];

const MAX_RATE_LIMIT_ENTRIES = 5000;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

function pruneRateLimitStore(now: number): void {
  if (rateLimitStore.size < MAX_RATE_LIMIT_ENTRIES) return;
  for (const [k, v] of rateLimitStore.entries()) {
    if (v.resetAt <= now) {
      rateLimitStore.delete(k);
    }
  }
  if (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    // Drop oldest entries to bound memory usage
    const overflow = rateLimitStore.size - Math.floor(MAX_RATE_LIMIT_ENTRIES * 0.8);
    let removed = 0;
    for (const k of rateLimitStore.keys()) {
      rateLimitStore.delete(k);
      removed++;
      if (removed >= overflow) break;
    }
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  pruneRateLimitStore(now);

  const existing = rateLimitStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function enforceRateLimit(
  req: Request,
  bucket: string,
  maxRequests: number,
  windowMs: number
): NextResponse | null {
  const ip = getClientIp(req);
  const result = checkRateLimit(`${bucket}:${ip}`, maxRequests, windowMs);
  if (!result.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please slow down and try again shortly.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(result.retryAfterSeconds),
        },
      }
    );
  }
  return null;
}

export function isOriginAllowed(origin: string | null, extraAllowed: string[] = []): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/$/, '');
  return (
    ALLOWED_APP_ORIGINS.includes(normalized) ||
    extraAllowed.includes(normalized)
  );
}

export function enforceAllowedOrigin(
  req: Request,
  extraAllowed: string[] = []
): NextResponse | null {
  const origin = req.headers.get('origin');
  if (!origin) return null;
  if (!isOriginAllowed(origin, extraAllowed)) {
    return NextResponse.json(
      { error: 'Forbidden origin' },
      { status: 403 }
    );
  }
  return null;
}

export function applyCorsHeaders(
  req: Request,
  res: NextResponse,
  methods: string,
  headers: string,
  extraAllowed: string[] = []
): NextResponse {
  const origin = req.headers.get('origin')?.trim().replace(/\/$/, '') || '';
  if (origin && (ALLOWED_APP_ORIGINS.includes(origin) || extraAllowed.includes(origin))) {
    res.headers.set('Access-Control-Allow-Origin', origin);
    res.headers.set('Vary', 'Origin');
  }
  res.headers.set('Access-Control-Allow-Methods', methods);
  res.headers.set('Access-Control-Allow-Headers', headers);
  return res;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function readJsonBodyWithLimit<T = Record<string, unknown>>(
  req: Request,
  maxBytes: number,
  options?: { allowEmpty?: boolean }
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Payload too large' }, { status: 413 }),
      };
    }
  }

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unable to read request body' }, { status: 400 }),
    };
  }

  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Payload too large' }, { status: 413 }),
    };
  }

  if (!raw.trim()) {
    if (options?.allowEmpty) {
      return { ok: true, data: {} as T };
    }
    return {
      ok: false,
      response: NextResponse.json({ error: 'Request body is required' }, { status: 400 }),
    };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Invalid JSON object' }, { status: 400 }),
      };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 }),
    };
  }
}

const EXACT_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'jmt17.google.com',
]);

const SUFFIX_PUSH_HOSTS = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.opera.com',
];

export function isAllowedWebPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== '' && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (EXACT_PUSH_HOSTS.has(host)) return true;
  return SUFFIX_PUSH_HOSTS.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

const BASE64URL_KEY_RE = /^[A-Za-z0-9\-_+/=]+$/;

export function isValidPushSubscription(
  sub: unknown
): sub is { endpoint: string; keys: { p256dh: string; auth: string }; expirationTime?: number | null } {
  if (!sub || typeof sub !== 'object') return false;
  const record = sub as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };

  if (!isAllowedWebPushEndpoint(record.endpoint)) return false;
  if (!record.keys || typeof record.keys !== 'object') return false;

  const { p256dh, auth } = record.keys;
  if (
    typeof p256dh !== 'string' ||
    p256dh.length < 10 ||
    p256dh.length > 512 ||
    !BASE64URL_KEY_RE.test(p256dh)
  ) {
    return false;
  }
  if (
    typeof auth !== 'string' ||
    auth.length < 8 ||
    auth.length > 512 ||
    !BASE64URL_KEY_RE.test(auth)
  ) {
    return false;
  }

  return true;
}

export function sanitizeRelativeUrl(raw: unknown, fallback = '/coach'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 256 ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

export function truncateString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}
