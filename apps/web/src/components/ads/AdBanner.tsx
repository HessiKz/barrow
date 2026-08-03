'use client';

import { AD_SLOTS, type AdCreative, type AdSlotId } from '@/lib/ads/slots';

type Props = {
  slot: AdSlotId;
  className?: string;
  /** اگر true باشد و خلاقیتی نباشد، اصلاً رندر نمی‌شود */
  hideWhenEmpty?: boolean;
};

const TONE: Record<AdCreative['tone'], string> = {
  sand: 'linear-gradient(135deg, #F3E6C8 0%, #E8D4A8 48%, #DCC08A 100%)',
  sage: 'linear-gradient(135deg, #E4EDE4 0%, #D2E0D2 50%, #B9CDB9 100%)',
  ink: 'linear-gradient(135deg, #3A342C 0%, #2C2418 55%, #1A1612 100%)',
  rose: 'linear-gradient(135deg, #F0E0D8 0%, #E5C9BC 50%, #D4A994 100%)',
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
        <div className="bx-ad-copy" style={{ color: dark ? '#FDFCF8' : 'var(--ink-900)' }}>
          <div className="bx-ad-sponsor" style={{ color: dark ? 'rgba(253,252,248,0.72)' : 'var(--ink-500)' }}>
            {ad.sponsor}
          </div>
          <div className="bx-ad-title">{ad.title}</div>
          <div className="bx-ad-sub" style={{ color: dark ? 'rgba(253,252,248,0.78)' : 'var(--ink-500)' }}>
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
