import { NextResponse } from 'next/server';
import { logSecurityEvent, COUNTRY_NAMES, type SecurityEvent } from '@/lib/analyticsStore';
import {
  enforceAllowedOrigin,
  enforceRateLimit,
  getClientIp,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

export const dynamic = 'force-dynamic';

const ALLOWED_TYPES: ReadonlySet<SecurityEvent['type']> = new Set([
  'AUTH_SUCCESS',
  'AUTH_FAILED',
  'PASSWORD_RESET',
  'RATE_LIMIT_WARNING',
  'BOT_PROBE_BLOCKED',
  'UNAUTHORIZED_ACCESS_ATTEMPT',
  'SUSPICIOUS_IP_BURST',
  'SESSION_VERIFIED',
]);

const ALLOWED_SEVERITIES: ReadonlySet<SecurityEvent['severity']> = new Set([
  'INFO',
  'LOW',
  'WARN',
  'HIGH',
  'CRITICAL',
]);

const ALLOWED_STATUSES: ReadonlySet<SecurityEvent['status']> = new Set([
  'ALLOWED',
  'BLOCKED',
  'FLAGGED',
  'INVESTIGATING',
]);

export async function POST(req: Request) {
  const originError = enforceAllowedOrigin(req);
  if (originError) return originError;

  const rateError = enforceRateLimit(req, 'security_log', 30, 60 * 1000);
  if (rateError) return rateError;

  const parsedBody = await readJsonBodyWithLimit<Record<string, unknown>>(req, 8 * 1024);
  if (!parsedBody.ok) return parsedBody.response;

  try {
    const body = parsedBody.data;
    const headers = req.headers;

    let rawIp = getClientIp(req);
    if (rawIp === '::1' || rawIp === '127.0.0.1' || rawIp === 'unknown') {
      rawIp = '74.125.190.27';
    }
    const ipParts = rawIp.split('.');
    const maskedIp = ipParts.length === 4 ? `${ipParts[0]}.${ipParts[1]}.***.***` : rawIp;

    const rawCountryCode =
      headers.get('x-vercel-ip-country') ||
      headers.get('cf-ipcountry') ||
      truncateString(body.countryCode, 8) ||
      'US';
    const countryName =
      COUNTRY_NAMES[rawCountryCode]?.name ||
      truncateString(body.country, 64) ||
      'United States';

    const rawType = truncateString(body.type, 40) as SecurityEvent['type'];
    const safeType: SecurityEvent['type'] = ALLOWED_TYPES.has(rawType) ? rawType : 'AUTH_SUCCESS';

    const rawSeverity = truncateString(body.severity, 16) as SecurityEvent['severity'];
    const safeSeverity: SecurityEvent['severity'] = ALLOWED_SEVERITIES.has(rawSeverity)
      ? rawSeverity
      : 'INFO';

    const rawStatus = truncateString(body.status, 20) as SecurityEvent['status'];
    const safeStatus: SecurityEvent['status'] = ALLOWED_STATUSES.has(rawStatus)
      ? rawStatus
      : 'ALLOWED';

    const event = logSecurityEvent({
      appId: body.appId === 'dilsev' ? 'dilsev' : 'welgpt',
      type: safeType,
      severity: safeSeverity,
      description: truncateString(body.description, 200) || 'Security audit log entry',
      ip: maskedIp,
      country: countryName,
      countryCode: rawCountryCode.slice(0, 8),
      userAgent: truncateString(headers.get('user-agent') || body.userAgent, 256),
      status: safeStatus,
    });

    return NextResponse.json({ success: true, eventId: event.id });
  } catch (err: unknown) {
    console.error('[Security Log API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to log security event' },
      { status: 500 }
    );
  }
}
