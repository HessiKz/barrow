import type { TransitionPlan } from './routes';

const PENDING_KEY = 'barrow:pending-transition';
const LAST_PATH_KEY = 'barrow:last-path';

export type PendingTransition = {
  from: string;
  to: string;
  plan: TransitionPlan;
  at: number;
};

/** In-memory first — survives same-tab nav even if sessionStorage is flaky. */
let memoryPending: PendingTransition | null = null;
let memoryLastPath: string | null = null;
/** Replayed for React Strict Mode double-mount (dev). */
let lastHanded: PendingTransition | null = null;
let clientNav = false;

function pathsMatch(a: string, b: string) {
  const na = (a.split('?')[0] || '/').replace(/\/$/, '') || '/';
  const nb = (b.split('?')[0] || '/').replace(/\/$/, '') || '/';
  return na === nb;
}

export function markClientNavigation() {
  clientNav = true;
}

export function setPendingTransition(pending: PendingTransition) {
  memoryPending = pending;
  lastHanded = null;
  markClientNavigation();
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    /* private mode */
  }
}

/**
 * Read pending for this destination. Safe under Strict Mode: the same
 * navigation can be handed out twice within a short window.
 */
export function consumePendingTransition(expectedTo?: string): PendingTransition | null {
  let parsed: PendingTransition | null = memoryPending;

  if (!parsed) {
    try {
      const raw = sessionStorage.getItem(PENDING_KEY);
      if (raw) parsed = JSON.parse(raw) as PendingTransition;
    } catch {
      parsed = null;
    }
  }

  // Strict Mode remount: first mount already cleared memory — replay.
  if (!parsed && lastHanded && Date.now() - lastHanded.at < 2000) {
    if (!expectedTo || pathsMatch(lastHanded.to, expectedTo)) {
      return lastHanded;
    }
  }

  if (!parsed) return null;
  if (Date.now() - parsed.at > 6000) {
    memoryPending = null;
    return null;
  }
  if (expectedTo && !pathsMatch(parsed.to, expectedTo)) return null;

  memoryPending = null;
  lastHanded = parsed;
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
  return parsed;
}

export function getLastPath(): string | null {
  if (memoryLastPath) return memoryLastPath;
  try {
    return sessionStorage.getItem(LAST_PATH_KEY);
  } catch {
    return null;
  }
}

export function setLastPath(path: string) {
  memoryLastPath = path;
  try {
    sessionStorage.setItem(LAST_PATH_KEY, path);
  } catch {
    /* private mode */
  }
}

export function wasClientNavigation(): boolean {
  // Do not treat lastHanded as live nav — that is only for Strict Mode replay
  // inside consumePendingTransition.
  return clientNav || Boolean(memoryPending);
}

export function clearClientNavigationFlag() {
  // Keep lastHanded briefly for Strict Mode; only clear the live flag.
  clientNav = false;
}
