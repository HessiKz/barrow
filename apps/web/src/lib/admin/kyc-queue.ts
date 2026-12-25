/**
 * The KYC queue as the admin page shows it. The API now keeps unfinished
 * registrations out of `pending`; the page lists them there (marked «ناقص»).
 */
type Queue = { items: { userId: string; updatedAt: string }[]; pendingCount: number };

export async function pendingWithUnfinished(load: (query: string) => Promise<Response>): Promise<Response> {
  const [pending, unfinished] = await Promise.all([load('?status=pending'), load('?status=incomplete')]);
  if (!pending.ok || !unfinished.ok) return pending.ok ? unfinished : pending;
  const a = (await pending.json()) as Queue;
  const b = (await unfinished.json()) as Queue;
  // One row per courier even if the API ignores `incomplete` and answers with the pending list.
  const unique = new Map([...a.items, ...b.items].map((item) => [item.userId, item]));
  const items = [...unique.values()].sort((x, y) => Date.parse(y.updatedAt) - Date.parse(x.updatedAt));
  return Response.json({ ...a, items });
}
