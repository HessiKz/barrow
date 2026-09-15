'use client';

import { AD_SLOTS, type AdCreative, type AdSlotId } from '@/lib/ads/slots';

type Props = {
  slot: AdSlotId;
  className?: string;
  /** اگر true باشد و خلاقیتی نباشد، اصلاً رندر نمی‌شود */
  hideWhenEmpty?: boolean;
};

const TONE: Record<AdCreative['tone'], string> = {
  sand: 'linear-gradient(135deg, var(--cream-100) 0%, var(--cream-200) 48%, var(--cream-300) 100%)',
  sage: 'linear-gradient(135deg, color-mix(in srgb, var(--success) 14%, var(--cream-50)) 0%, color-mix(in srgb, var(--success) 26%, var(--cream-100)) 100%)',
  ink: 'linear-gradient(135deg, #254c67 0%, #12354d 55%, #0a2233 100%)',
  rose: 'linear-gradient(135deg, color-mix(in srgb, var(--accent-400) 22%, var(--cream-50)) 0%, color-mix(in srgb, var(--accent-600) 18%, var(--cream-100)) 100%)',
};

export function AdBanner({ slot, className = '', hideWhenEmpty = true }: Props) {
  const creatives = AD_SLOTS[slot] ?? [];
  if (!creatives.length) {
    if (hideWhenEmpty) return null;
    return (
      <aside className={`bx-ad ${className}`} aria-label="جای تبلیغات">
        <div className="bx-ad-label">تبلیغات</div>
        <div className="bx-ad-empty">جای بنر تبلیغاتی</div>
      </aside>
    );
  }

  const ad = creatives[0];
  const dark = ad.tone === 'ink';
  const body = (
    <>
      <div className="bx-ad-label">تبلیغات</div>
      <div className="bx-ad-body" style={{ background: TONE[ad.tone] }}>
        <div className="bx-ad-copy" style={{ color: dark ? '#f8fcff' : 'var(--ink-900)' }}>
          <div className="bx-ad-sponsor" style={{ color: dark ? 'color-mix(in srgb, var(--cream-50) 72%, transparent)' : 'var(--ink-500)' }}>
            {ad.sponsor}
          </div>
          <div className="bx-ad-title">{ad.title}</div>
          <div className="bx-ad-sub" style={{ color: dark ? 'color-mix(in srgb, var(--cream-50) 78%, transparent)' : 'var(--ink-500)' }}>
            {ad.subtitle}
          </div>
        </div>
        <div className={`bx-ad-mark${dark ? ' is-light' : ''}`} aria-hidden>
          Ad
        </div>
      </div>
    </>
  );

  return (
    <aside className={`bx-ad ${className}`} aria-label={`تبلیغات ${ad.sponsor}`}>
      {ad.href ? (
        <a className="bx-ad-link" href={ad.href} target="_blank" rel="noopener noreferrer sponsored">
          {body}
        </a>
      ) : (
        body
      )}
    </aside>
  );
}

export default AdBanner;
