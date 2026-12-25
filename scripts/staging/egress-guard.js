// Preloaded into the staging web server. Outbound fetches from the server go
// only to loopback and public map tile hosts, always with a generic User-Agent,
// so staging never sends the project's name or domain to outside services.
const allow = /^(localhost|127\.0\.0\.1|\[::1\]|[abc]\.basemaps\.cartocdn\.com|tile\.openstreetmap\.org|[abc]\.tile\.openstreetmap\.fr|tiles\.openfreemap\.org)$/;
const realFetch = globalThis.fetch;
globalThis.fetch = function guardedFetch(input, init) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return realFetch(input, init);
  if (!allow.test(url.hostname)) return Promise.reject(new TypeError(`staging: blocked outbound ${url.hostname}`));
  const headers = new Headers((init && init.headers) || (input && input.headers) || {});
  headers.set('User-Agent', 'staging-test/1.0');
  return realFetch(input, { ...init, headers });
};
