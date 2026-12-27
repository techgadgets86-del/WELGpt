import { NextResponse } from 'next/server';
import { getAnalyticsReport } from '@/lib/analyticsStore';
import { verifyAdminRequest } from '@/lib/adminAuthServer';
import { applyCorsHeaders, enforceRateLimit } from '@/lib/apiSecurity';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const rateError = enforceRateLimit(req, 'admin_stats', 30, 60 * 1000);
  if (rateError) return applyCorsHeaders(req, rateError, 'GET, OPTIONS', 'Content-Type, Authorization, x-admin-key');

  try {
    const authResult = await verifyAdminRequest(req);
    if (!authResult.isAdmin) {
      return applyCorsHeaders(
        req,
        NextResponse.json(
          { error: 'Unauthorized: Admin access required with official company email' },
          { status: 403 }
        ),
        'GET, OPTIONS',
        'Content-Type, Authorization, x-admin-key'
      );
    }

    const { searchParams } = new URL(req.url);
    const app = searchParams.get('app') || 'welgpt';
    const safeApp = app === 'dilsev' || app === 'all' ? app : 'welgpt';
    const report = await getAnalyticsReport(safeApp);
    return applyCorsHeaders(
      req,
      NextResponse.json({
        success: true,
        timestamp: new Date().toISOString(),
        security: report.security,
        activeUsers: report.overview.weeklyActiveUsers,
      }),
      'GET, OPTIONS',
      'Content-Type, Authorization, x-admin-key'
    );
  } catch (err: unknown) {
    console.error('[Security Reports API] Error:', err);
    return NextResponse.json(
      { error: 'Failed to retrieve security reports' },
      { status: 500 }
    );
  }
}

export async function OPTIONS(req: Request) {
  const res = new NextResponse(null, { status: 204 });
  return applyCorsHeaders(req, res, 'GET, OPTIONS', 'Content-Type, Authorization, x-admin-key');
}
