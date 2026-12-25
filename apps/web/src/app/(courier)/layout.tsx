'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CourierBottomNav } from '@/components/layouts/CourierBottomNav';
import { ConnectionNotice } from '@/components/layouts/ConnectionNotice';
import { CourierPresence } from '@/components/geo/CourierPresence';
import { CourierOffer } from '@/components/courier/offer/CourierOffer';
import { ME_QUERY_KEY } from '@/lib/auth/me';
import { sessionMissing } from '@/lib/auth/personal-data';
import { loginReturnQuery, requiredRoleForPath } from '@/lib/auth/session-guard';
import { loadCourierKycDraft } from '@/lib/courier/kyc-draft';
import { useRouter } from '@/lib/motion/navigation';
import '@/styles/courier.css';

const REGISTER_FORM_PREFIX = '/courier/register/';
const REGISTER_DONE_PATH = '/courier/register/sent';

function hasUnsavedRegistrationInput(path: string, root: HTMLElement | null): boolean {
  if (!path.startsWith(REGISTER_FORM_PREFIX) || path === REGISTER_DONE_PATH) return false;
  const draft = loadCourierKycDraft();
  if (
    draft &&
    Boolean(
      draft.fullName?.trim() ||
        draft.nationalIdNumber?.trim() ||
        draft.foreignNationalCode?.trim() ||
        draft.birthDate?.trim() ||
        draft.vehicleNotes?.trim() ||
        draft.guardian?.guardianFullName?.trim() ||
        draft.guardian?.guardianMobile?.trim() ||
        draft.guardian?.guardianNationalId?.trim() ||
        draft.guardian?.letterUrl,
    )
  ) {
    return true;
  }
  const scope = root ?? (typeof document !== 'undefined' ? document : null);
  if (!scope) return false;
  for (const el of scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
    if (el instanceof HTMLInputElement) {
      if (el.type === 'hidden' || el.type === 'radio') continue;
      if (el.type === 'checkbox') {
        if (el.checked) return true;
        continue;
      }
      if (el.type === 'file') {
        if (el.files && el.files.length > 0) return true;
        continue;
      }
    }
    if (el.value.trim().length > 0) return true;
  }
  if (typeof document !== 'undefined' && document.querySelector('[role="dialog"], [role="progressbar"]')) {
    return true;
  }
  return false;
}

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const mainRef = useRef<HTMLElement>(null);
  const pathRef = useRef(path);
  pathRef.current = path;
  const checkingRef = useRef(false);
  const redirectedRef = useRef(false);

  useEffect(() => {
    redirectedRef.current = false;
  }, [path]);

  // After sign-out, Back can restore a cached courier screen whose /api/auth/me returns 401.
  // Confirm a real 401 (never 5xx or offline) before replacing to /courier-login?next=<path>.
  useEffect(() => {
    if (requiredRoleForPath(path) !== 'courier') return;
    let cancelled = false;
    let lastCheckedFailure = 0;

    const verifySession = async () => {
      if (cancelled || checkingRef.current || redirectedRef.current) return;
      const currentPath = pathRef.current;
      if (requiredRoleForPath(currentPath) !== 'courier') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      checkingRef.current = true;
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (cancelled || redirectedRef.current) return;
        if (res.status !== 401) return;
        const latestPath = pathRef.current;
        if (requiredRoleForPath(latestPath) !== 'courier') return;
        if (hasUnsavedRegistrationInput(latestPath, mainRef.current)) return;
        redirectedRef.current = true;
        sessionMissing(qc);
        const nextQuery = loginReturnQuery('/courier-login', latestPath, window.location.search);
        router.replace(`/courier-login${nextQuery}`);
      } catch {
        /* offline or network failure: never redirect */
      } finally {
        checkingRef.current = false;
      }
    };

    const existing = qc.getQueryCache().find({ queryKey: ME_QUERY_KEY });
    if (existing?.state.status === 'error') {
      lastCheckedFailure = existing.state.errorUpdatedAt || Date.now();
      void verifySession();
    }

    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return;
      if (event.query.queryKey[0] !== ME_QUERY_KEY[0]) return;
      const state = event.query.state;
      if (event.action.type === 'failed' || state.status === 'error') {
        const stamp = state.errorUpdatedAt || state.fetchFailureCount;
        if (stamp === lastCheckedFailure) return;
        lastCheckedFailure = stamp;
        void verifySession();
      } else if (state.status === 'success') {
        lastCheckedFailure = 0;
        redirectedRef.current = false;
      }
    });

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void verifySession();
    };
    window.addEventListener('pageshow', onPageShow);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [path, qc, router]);

  // Focused flows have their own bottom actions, so no dock there.
  const hideNav =
    path.startsWith('/courier/register') ||
    path.startsWith('/courier/kyc') ||
    path.startsWith('/courier/radar') ||
    /^\/courier\/orders\/[^/]+/.test(path) ||
    // A ticket thread has its own composer at the bottom edge. The new-ticket page keeps the dock.
    (/^\/courier\/support\/[^/]+$/.test(path) && !path.endsWith('/new'));

  return (
    <>
      <CourierPresence />
      <CourierOffer />
      <main ref={mainRef} className={`courier-shell${hideNav ? '' : ' has-dock'}`} dir="rtl">
        <ConnectionNotice />
        {children}
        {!hideNav ? <CourierBottomNav /> : null}
      </main>
    </>
  );
}
