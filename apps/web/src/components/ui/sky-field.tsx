'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRightIcon } from '@/components/icons/v2';
import { LogoMark } from '@/components/brand/Logo';
import { useStatusColor } from '@/lib/ui/status-color';
import { cn } from '@/lib/utils';

export type FieldTone = 'day' | 'night';

export type SkyFieldProps = {
  /** day: something is on or going well. night: off (offline, wallet disabled, no internet). */
  tone?: FieldTone;
  /** Home screens: logo and this name in the bar ("بارو", "بارو سفیر"). */
  brand?: string;
  /** Other screens: small title in the bar, with an optional line under it. */
  barTitle?: ReactNode;
  barSubtitle?: ReactNode;
  backHref?: string;
  onBack?: () => void;
  /** End of the bar: bell, login, share. */
  actions?: ReactNode;
  /** Before the title in the bar (avatar in chat). */
  leading?: ReactNode;
  title?: ReactNode;
  /** Title size: 32 (default), 28 or 23. */
  titleSize?: 32 | 28 | 23;
  lead?: ReactNode;
  /** Anything between the lead and the scene: Road, Money, a small button. */
  children?: ReactNode;
  /** The vehicle (or art) standing on the lower edge. */
  scene?: ReactNode;
  sceneAlign?: 'center' | 'left';
  /** Radar rings behind the scene: online (rings expand) or searching (pulse in turn). */
  rings?: 'online' | 'searching';
  /** The large faint logo. Off on plain bar headers. */
  mark?: boolean;
  /** Minimum height in px, as in the mockup of the screen. */
  height?: number;
  /** The page keeps one element named "sky" across screens; false for a second field on a page. */
  shared?: boolean;
  className?: string;
  style?: CSSProperties;
};

function Rings() {
  return (
    <svg className="ui-rings" viewBox="0 0 390 240" width="390" height="240" aria-hidden="true">
      <circle cx="195" cy="240" r="92" />
      <circle cx="195" cy="240" r="140" />
      <circle cx="195" cy="240" r="188" />
    </svg>
  );
}

/** The coloured top of a screen: the sky. The vehicle stands on its lower edge. */
export function SkyField({
  tone = 'day',
  brand,
  barTitle,
  barSubtitle,
  backHref,
  onBack,
  actions,
  leading,
  title,
  titleSize = 32,
  lead,
  children,
  scene,
  sceneAlign = 'center',
  rings,
  mark = true,
  height,
  shared = true,
  className,
  style,
}: SkyFieldProps) {
  useStatusColor(tone, shared);
  // Night and day change by a circle growing from the button below the field.
  // Set during render, not in an effect, so the new colour never flashes in whole first.
  const [previous, setPrevious] = useState(tone);
  const [from, setFrom] = useState<FieldTone | null>(null);
  if (previous !== tone) {
    setPrevious(tone);
    setFrom(previous);
  }
  // The rings stop while the field is off screen.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !rings || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      el.dataset.anim = entry.isIntersecting ? 'running' : 'paused';
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [rings]);

  const back = backHref ? (
    <Link href={backHref} className="ui-iconbtn ui-iconbtn--ghost ui-back" aria-label="بازگشت">
      <ArrowRightIcon size={25} />
    </Link>
  ) : onBack ? (
    <button type="button" className="ui-iconbtn ui-iconbtn--ghost ui-back" onClick={onBack} aria-label="بازگشت">
      <ArrowRightIcon size={25} />
    </button>
  ) : null;
  const bar = brand || barTitle || back || actions || leading;
  // No bar: the title sits lower, clear of the top edge.
  const bare = !bar;

  return (
    <header
      ref={ref}
      className={cn('ui-field-top', tone === 'night' && 'is-night', bare && 'is-bare', from && `is-from-${from}`, shared && 'is-shared', className)}
      style={{ minHeight: height, ...style }}
    >
      {from ? <span key={tone} className="ui-field-wipe" aria-hidden="true" onAnimationEnd={() => setFrom(null)} /> : null}
      {mark ? (
        <span className="ui-field-mark" aria-hidden="true">
          <LogoMark height={384} />
        </span>
      ) : null}
      {rings ? <span className={`ui-rings-wrap is-${rings}`}><Rings /></span> : null}
      {bar ? (
        <div className="ui-field-bar">
          {back}
          {leading}
          {brand ? (
            <span className="ui-brand">
              <LogoMark height={31} />
              <span className="ui-brand-name">{brand}</span>
            </span>
          ) : null}
          <div className="grow">
            {barTitle ? <b className="ui-bar-title">{barTitle}</b> : null}
            {barSubtitle ? <div className="ui-bar-sub">{barSubtitle}</div> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {title ? <h1 className={titleSize === 32 ? undefined : `is-${titleSize}`}>{title}</h1> : null}
      {lead ? <p className="lead">{lead}</p> : null}
      {children}
      {scene ? <div className={cn('ui-scene', sceneAlign === 'left' && 'is-left')}>{scene}</div> : null}
    </header>
  );
}
