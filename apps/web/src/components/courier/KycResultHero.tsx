import type { ReactNode } from 'react';
import { SkyField } from '@/components/ui/sky-field';
import { Road } from '@/components/ui/route-line';
import styles from './KycResultHero.module.css';

/**
 * The top of every registration result page (mockup 23): the sky field with the
 * brand, the result in one line, and the walker on the road. A rejection is night.
 */
export function KycResultHero({
  tone = 'day',
  tier = 'on_foot',
  progress = 0.55,
  title,
  lead,
  children,
}: {
  tone?: 'day' | 'night';
  tier?: string;
  progress?: number;
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SkyField
      tone={tone}
      brand="بارو سفیر"
      title={title}
      titleSize={28}
      lead={lead}
      height={400}
      scene={
        <div className={styles.road}>
          <Road progress={progress} tier={tier} size={124} inverted={tone === 'night'} />
        </div>
      }
      sceneAlign="left"
    >
      {children}
    </SkyField>
  );
}
