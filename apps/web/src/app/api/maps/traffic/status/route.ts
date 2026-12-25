import { trafficStatus } from '@/lib/maps/server/traffic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(trafficStatus(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
