import type { TransitionPlan } from './routes';

const PENDING_KEY = 'barrow:pending-transition';
const LAST_PATH_KEY = 'barrow:last-path';

export type PendingTransition = {
  from: string;
  to: string;
  plan: TransitionPlan;
  at: number;
};

export function setPendingTransition(pending: PendingTransition) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    /* private mode */
  }
}

export function consumePendingTransition(expectedTo?: string): PendingTransition | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    const parsed = JSON.parse(raw) as PendingTransition;
    if (Date.now() - parsed.at > 4000) return null;
    if (expectedTo && parsed.to.split('?')[0] !== expectedTo.split('?')[0]) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getLastPath(): string | null {
  try {
    return sessionStorage.getItem(LAST_PATH_KEY);
  } catch {
    return null;
  }
}

export function setLastPath(path: string) {
  try {
    sessionStorage.setItem(LAST_PATH_KEY, path);
  } catch {
    /* private mode */
  }
}
