import { NextResponse } from 'next/server';
import { recordSession, COUNTRY_NAMES } from '@/lib/analyticsStore';
import {
  applyCorsHeaders,
  enforceRateLimit,
  getClientIp,
  readJsonBodyWithLimit,
  truncateString,
} from '@/lib/apiSecurity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function deduceCountryFromTimezone(tz?: string): { code: string; name: string } {
  if (!tz) return { code: 'US', name: 'United States' };

  if (tz.includes('New_York') || tz.includes('Los_Angeles') || tz.includes('Chicago') || tz.includes('Denver')) {
    return { code: 'US', name: 'United States' };
  }
  if (tz.includes('London') || tz.includes('Belfast')) {
    return { code: 'GB', name: 'United Kingdom' };
  }
  if (tz.includes('Toronto') || tz.includes('Vancouver') || tz.includes('Montreal')) {
    return { code: 'CA', name: 'Canada' };
  }
  if (tz.includes('Berlin') || tz.includes('Frankfurt')) {
    return { code: 'DE', name: 'Germany' };
  }
  if (tz.includes('Sydney') || tz.includes('Melbourne') || tz.includes('Brisbane') || tz.includes('Perth')) {
    return { code: 'AU', name: 'Australia' };
  }
  if (tz.includes('Karachi') || tz.includes('Islamabad') || tz.includes('Lahore')) {
    return { code: 'PK', name: 'Pakistan' };
  }
  if (tz.includes('Kolkata') || tz.includes('Calcutta') || tz.includes('Mumbai') || tz.includes('Delhi')) {
    return { code: 'IN', name: 'India' };
  }
  if (tz.includes('Paris')) return { code: 'FR', name: 'France' };
  if (tz.includes('Tokyo')) return { code: 'JP', name: 'Japan' };
  if (tz.includes('Dubai')) return { code: 'AE', name: 'United Arab Emirates' };
  if (tz.includes('Singapore')) return { code: 'SG', name: 'Singapore' };
  if (tz.includes('Amsterdam')) return { code: 'NL', name: 'Netherlands' };

  return { code: 'US', name: 'United States' };
}

export async function POST(req: Request) {
  const rateError = enforceRateLimit(req, 'analytics_track', 60, 60 * 1000);
  if (rateError) return applyCorsHeaders(req, rateError, 'POST, OPTIONS', 'Content-Type');

  const parsedBody = await readJsonBodyWithLimit<Record<string, unknown>>(req, 16 * 1024, {
    allowEmpty: true,
  });
  if (!parsedBody.ok) return applyCorsHeaders(req, parsedBody.response, 'POST, OPTIONS', 'Content-Type');

  try {
    const body = parsedBody.data;
    const headers = req.headers;

    // 1. Extract & mask IP
    let rawIp = getClientIp(req);
    if (rawIp === '::1' || rawIp === '127.0.0.1' || rawIp === 'unknown') {
      rawIp = '74.125.190.27';
    }
    const ipParts = rawIp.split('.');
    const maskedIp = ipParts.length === 4 ? `${ipParts[0]}.${ipParts[1]}.***.***` : rawIp;

    // 2. Extract Country & City from headers or timezone fallback
    let countryCode =
      headers.get('x-vercel-ip-country') ||
      headers.get('cf-ipcountry') ||
      headers.get('x-country-code');
    let countryName =
      countryCode && COUNTRY_NAMES[countryCode] ? COUNTRY_NAMES[countryCode].name : undefined;
    const city = truncateString(headers.get('x-vercel-ip-city') || body.city, 64) || 'Local Area';

    if (!countryCode || countryCode === 'XX') {
      const deduced = deduceCountryFromTimezone(truncateString(body.timezone, 64));
      countryCode = deduced.code;
      countryName = deduced.name;
    }

    if (!countryName && countryCode && COUNTRY_NAMES[countryCode]) {
      countryName = COUNTRY_NAMES[countryCode].name;
    }

    // 3. Device detection
    const userAgent = truncateString(headers.get('user-agent') || body.userAgent, 256);
    let device: 'mobile' | 'desktop' | 'tablet' = 'desktop';
    if (/tablet|ipad/i.test(userAgent)) {
      device = 'tablet';
    } else if (/mobile|iphone|android/i.test(userAgent)) {
      device = 'mobile';
    }

    let browser = 'Chrome';
    if (/safari/i.test(userAgent) && !/chrome/i.test(userAgent)) browser = 'Safari';
    else if (/firefox/i.test(userAgent)) browser = 'Firefox';
    else if (/edg/i.test(userAgent)) browser = 'Edge';

    let os = 'macOS';
    if (/windows/i.test(userAgent)) os = 'Windows';
    else if (/android/i.test(userAgent)) os = 'Android';
    else if (/iphone|ipad|ios/i.test(userAgent)) os = 'iOS';
    else if (/linux/i.test(userAgent)) os = 'Linux';

    const requestedDevice = truncateString(body.device, 16);
    const safeDevice: 'mobile' | 'desktop' | 'tablet' =
      requestedDevice === 'mobile' || requestedDevice === 'tablet' || requestedDevice === 'desktop'
        ? requestedDevice
        : device;

    const rawDuration = Number(body.durationSeconds);
    const safeDuration =
      Number.isFinite(rawDuration) && rawDuration >= 0 ? Math.min(86400, Math.round(rawDuration)) : undefined;

    // 4. Record session with strictly bounded fields
    const session = recordSession({
      sessionId:
        truncateString(body.sessionId, 80) ||
        `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      visitorId: truncateString(body.visitorId, 80) || `vis_${Date.now()}`,
      appId: body.appId === 'dilsev' ? 'dilsev' : 'welgpt',
      userId: truncateString(body.userId, 128) || null,
      userEmail: truncateString(body.userEmail, 160) || null,
      durationSeconds: safeDuration,
      country: countryName || 'United States',
      countryCode: truncateString(countryCode, 8) || 'US',
      city,
      device: safeDevice,
      browser: truncateString(body.browser, 32) || browser,
      os: truncateString(body.os, 32) || os,
      ip: maskedIp,
      page: truncateString(body.page, 128) || undefined,
      feature: truncateString(body.feature, 64) || undefined,
      source: body.source === 'landing' ? 'landing' : 'app',
    });

    const res = NextResponse.json({
      success: true,
      sessionId: session.sessionId,
      duration: session.durationSeconds,
    });
    return applyCorsHeaders(req, res, 'POST, OPTIONS', 'Content-Type');
  } catch (err: unknown) {
    console.error('[Analytics Track API] Error:', err);
    const fallbackRes = NextResponse.json(
      { success: true, offline: true },
      { status: 200 }
    );
    return applyCorsHeaders(req, fallbackRes, 'POST, OPTIONS', 'Content-Type');
  }
}

export async function OPTIONS(req: Request) {
  const res = new NextResponse(null, { status: 204 });
  return applyCorsHeaders(req, res, 'POST, OPTIONS', 'Content-Type');
}
