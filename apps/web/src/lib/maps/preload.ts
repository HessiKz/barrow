let preload: Promise<unknown> | null = null;

/** Warms the map chunk before the user reaches a screen that shows a map. */
export function preloadMapAssets() {
  preload ??= import('@/components/shared/Map').catch(() => {
    preload = null;
  });
  return preload;
}
