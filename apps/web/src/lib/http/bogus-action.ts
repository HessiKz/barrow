/** True when a request pretends to call a Server Action.
 * This app has none. Scanners POST `next-action: x` and Next logs
 * "Server Reference ID did not match" before returning 404.
 */
export function isBogusServerAction(method: string, actionId: string | null): boolean {
  return method === 'POST' && Boolean(actionId);
}
