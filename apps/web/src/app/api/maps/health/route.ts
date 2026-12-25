import { NextResponse } from 'next/server';
import { tileProviderStates } from '@/lib/maps/server/tiles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** State of the tile upstreams; routing and search are on the API's /api/health. */
export function GET() {
  return NextResponse.json({ providers: tileProviderStates() }, { headers: { 'Cache-Control': 'no-store' } });
}
