import { forwardToApi, pick } from '../forward';

export async function GET(req: Request) {
  const params = pick(req, ['q', 'lat', 'lng', 'submit']);
  if (!params.has('q')) return Response.json({ error: 'query required' }, { status: 400 });
  return forwardToApi(req, '/api/maps/search', params);
}
