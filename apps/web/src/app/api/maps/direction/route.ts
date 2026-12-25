import { forwardToApi, pick } from '../forward';

export async function GET(req: Request) {
  const params = pick(req, ['originLat', 'originLng', 'destLat', 'destLng']);
  if (params.size < 4) return Response.json({ error: 'missing params' }, { status: 400 });
  return forwardToApi(req, '/api/maps/direction', params);
}
