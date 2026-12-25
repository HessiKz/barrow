import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node does not know the '@/' alias the source uses.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier.startsWith('@/')
      ? next(new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href, context)
      : next(specifier, context),
});

const { playbackResponseHeaders } = await import('./media-headers.ts');

test('private media is never stored', () => {
  for (const name of ['national-card.jpg', 'intro.webm', 'avatar.jpg', 'sender.jpg']) {
    const upstream = new Headers({ 'Cache-Control': 'public, max-age=86400', ETag: '"a"' });
    const headers = playbackResponseHeaders(upstream, name);
    assert.equal(headers.get('Cache-Control'), 'private, no-store');
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.ok(headers.get('Content-Type'));
  }
});
