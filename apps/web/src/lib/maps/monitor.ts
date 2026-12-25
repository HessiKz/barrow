/**
 * Decides when a tile source has really failed: nothing arrives in time, or
 * errors pile up. A single missing tile is normal and ignored.
 */
export type TileMonitor = { ok: () => void; error: () => void; stop: () => void };

// Long enough for a slow phone on a slow network to fetch and parse a tile.
export const TILE_TIMEOUT_MS = 15_000;
const WINDOW = 12;
const MAX_ERRORS = 6;

export function monitorTiles(
  onFail: () => void,
  timeoutMs: number = TILE_TIMEOUT_MS,
  /** True while silence proves nothing, e.g. the map has no size yet. */
  idle: () => boolean = () => false,
): TileMonitor {
  let loaded = 0;
  let recent: boolean[] = [];
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const fail = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    onFail();
  };
  const arm = () => {
    timer = setTimeout(() => {
      // A hidden tab or a collapsed panel requests no tiles.
      if ((typeof document !== 'undefined' && document.hidden) || idle()) arm();
      else if (loaded === 0) fail();
    }, timeoutMs);
  };
  arm();

  const push = (isError: boolean) => {
    if (done) return;
    recent = [...recent, isError].slice(-WINDOW);
    const errors = recent.filter(Boolean).length;
    // With nothing loaded at all, a few errors are already conclusive.
    if (errors >= MAX_ERRORS || (loaded === 0 && errors >= 3)) fail();
  };

  return {
    ok: () => {
      loaded += 1;
      push(false);
    },
    error: () => push(true),
    stop: () => {
      done = true;
      clearTimeout(timer);
    },
  };
}
