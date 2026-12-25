import { forwardToApi, pick } from '../forward';

export async function GET(req: Request) {
  const params = pick(req, ['lat', 'lng']);
  if (params.size < 2) return Response.json({ error: 'lat and lng required' }, { status: 400 });
  return forwardToApi(req, '/api/maps/reverse', params);
}
