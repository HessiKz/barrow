'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { toPersianDigits } from '@barrow/types';

gsap.registerPlugin(useGSAP);

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function KebabIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="4" r="1.55" fill="currentColor" />
      <circle cx="9" cy="9" r="1.55" fill="currentColor" />
      <circle cx="9" cy="14" r="1.55" fill="currentColor" />
    </svg>
  );
}

function InstallGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="3.5" width="16" height="17" rx="3.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 7.5v7.2m0 0-2.6-2.6M12 14.7l2.6-2.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShareGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3.8v10.4M12 3.8 8.6 7.2M12 3.8l3.4 3.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 12.5v5.2A2.3 2.3 0 0 0 7.8 20h8.4a2.3 2.3 0 0 0 2.3-2.3v-5.2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function InstallGuide({ onClose }: { onClose: () => void }) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const ios = typeof navigator !== 'undefined' && isIos();

  const { contextSafe } = useGSAP(
    () => {
      const overlay = overlayRef.current;
      const card = cardRef.current;
      if (!overlay || !card) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        gsap.set(overlay, { opacity: 1 });
        gsap.set(card, { opacity: 1, y: 0, scale: 1 });
        return;
      }
      const badge = card.querySelector('.bx-install-badge');
      const check = card.querySelector('.bx-install-check');
      const title = card.querySelector('.bx-install-title');
      const rule = card.querySelector('.bx-install-rule');
      const steps = card.querySelectorAll('.bx-install-step');
      const action = card.querySelector('.bx-install-ok');
      gsap.set(overlay, { opacity: 0 });
      gsap.set(card, { opacity: 0, y: 28, scale: 0.92, rotate: -0.6, transformOrigin: '50% 50%' });
      gsap.set(badge, { scale: 0.4, rotate: -18 });
      gsap.set(check, { scale: 0, transformOrigin: '50% 50%' });
      gsap.set([title, rule, steps, action], { opacity: 0, y: 10 });
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.to(overlay, { opacity: 1, duration: 0.28, ease: 'power2.out' }, 0);
      tl.to(card, { opacity: 1, y: 0, scale: 1, rotate: 0, duration: 0.48, ease: 'power3.out' }, 0.04);
      tl.to(badge, { scale: 1, rotate: 0, duration: 0.55, ease: 'back.out(1.7)' }, 0.12);
      tl.to(check, { scale: 1, duration: 0.38, ease: 'back.out(2.1)' }, 0.28);
      tl.to(title, { opacity: 1, y: 0, duration: 0.32 }, 0.34);
      tl.to(rule, { opacity: 1, y: 0, duration: 0.28 }, 0.4);
      tl.to(steps, { opacity: 1, y: 0, duration: 0.34, stagger: 0.1 }, 0.46);
      tl.to(action, { opacity: 1, y: 0, duration: 0.32 }, 0.62);
    },
    { scope: overlayRef },
  );

  const close = contextSafe(() => {
    if (closing.current) return;
    closing.current = true;
    const overlay = overlayRef.current;
    const card = cardRef.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!overlay || !card || reduce) {
      onClose();
      return;
    }
    const tl = gsap.timeline({ onComplete: onClose });
    tl.to(card, { y: 16, scale: 0.94, opacity: 0, duration: 0.22, ease: 'power2.in' }, 0);
    tl.to(overlay, { opacity: 0, duration: 0.2, ease: 'power2.in' }, 0);
  });

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [close]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={overlayRef}
      className="bx-install-ov"
      role="presentation"
      onClick={close}
    >
      <div
        ref={cardRef}
        className="bx-install-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bx-install-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bx-install-badge" aria-hidden>
          <svg className="bx-install-check" viewBox="0 0 64 64">
            <path
              d="M18 33.5 27.2 42.4 46.5 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="6.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h2 id="bx-install-title" className="bx-install-title">
          نصب نسخهٔ وب‌اپلیکیشن «بارو»
        </h2>
        <div className="bx-install-rule" />
        {ios ? (
          <>
            <p className="bx-install-step">
              <b>{toPersianDigits('1')}</b>
              <span>
                در نوار مرورگر، دکمهٔ{' '}
                <span className="bx-install-chip">
                  <ShareGlyph />
                </span>{' '}
                اشتراک‌گذاری را انتخاب کنید.
              </span>
            </p>
            <p className="bx-install-step">
              <b>{toPersianDigits('2')}</b>
              <span>
                در منوی باز شده،{' '}
                <span className="bx-install-appchip">افزودن به صفحه اصلی</span> را
                انتخاب کنید.
              </span>
            </p>
          </>
        ) : (
          <>
            <p className="bx-install-step">
              <b>{toPersianDigits('1')}</b>
              <span>
                در نوار بالای گوشی، دکمهٔ{' '}
                <span className="bx-install-chip">
                  <KebabIcon />
                </span>{' '}
                را انتخاب کنید.
              </span>
            </p>
            <p className="bx-install-step">
              <b>{toPersianDigits('2')}</b>
              <span>
                در منوی باز شده دکمهٔ{' '}
                <span className="bx-install-appchip">
                  <InstallGlyph />
                  <span>
                    Install
                    <br />
                    App
                  </span>
                </span>{' '}
                را انتخاب کنید.
              </span>
            </p>
          </>
        )}
        <button type="button" className="bx-install-ok" onClick={close} autoFocus>
          متوجه شدم
        </button>
      </div>
    </div>,
    document.body,
  );
}
