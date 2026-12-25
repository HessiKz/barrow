/**
 * The only address the e2e specs may talk to. This host also runs production
 * (web 3000, API 8080, the public domain), and the specs create and change data.
 */
const DEFAULT_BASE_URL = 'http://localhost:13000';
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Production web and API, and the ports the reverse proxy answers on ('' is 80 or 443). */
const PRODUCTION_PORTS = new Set(['', '80', '443', '3000', '8080']);

export function e2eBaseUrl(raw: string = process.env.E2E_BASE_URL || DEFAULT_BASE_URL): string {
  const url = new URL(raw);
  if (!LOOPBACK.has(url.hostname) || PRODUCTION_PORTS.has(url.port)) {
    throw new Error(`e2e refuses ${url.origin}: use a staging server on loopback (default ${DEFAULT_BASE_URL})`);
  }
  return url.origin;
}
