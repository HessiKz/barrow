import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { LOCAL_FONT_FALLBACK, type Body } from './proxy-core';

const PROTOBUF_TYPE = 'application/x-protobuf';

/** Resolves the directory containing prebuilt offline SDF glyph PBFs. */
export function resolveLocalGlyphRoot(): string {
  if (process.env.MAPS_GLYPHS_DIR?.trim()) return process.env.MAPS_GLYPHS_DIR.trim();
  const candidates = [
    path.join(process.cwd(), 'public', 'map-glyphs'),
    path.join(process.cwd(), 'apps', 'web', 'public', 'map-glyphs'),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0];
}

export type GlyphUpstreamFetcher = (font: string, range: string) => Promise<Body>;

/**
 * Loads offline SDF glyph PBFs for local fontstacks (Estedad Medium/Bold).
 * When a requested range is not generated locally (scripts Estedad has no
 * glyphs for), transparently falls back to the corresponding upstream stack.
 */
export function createLocalGlyphLoader(opts: {
  rootDir?: () => string;
  fallback: GlyphUpstreamFetcher;
}) {
  const getRoot = opts.rootDir ?? resolveLocalGlyphRoot;

  return async function loadGlyph(font: string, range: string): Promise<Body> {
    const fallbackFont = LOCAL_FONT_FALLBACK[font];
    if (!fallbackFont) return opts.fallback(font, range);

    const filePath = path.join(getRoot(), font, `${range}.pbf`);
    try {
      const raw = await readFile(filePath);
      return { bytes: new Uint8Array(gzipSync(raw)), type: PROTOBUF_TYPE };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return opts.fallback(fallbackFont, range);
      }
      throw err;
    }
  };
}
