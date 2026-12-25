'use client';

import { useState, type ReactNode } from 'react';

/** Animates in-page step swaps (phone to code). 1 is forward, -1 is back. */
export function StepTransition({
  stepKey,
  direction = 1,
  children,
  className,
}: {
  stepKey: string;
  direction?: 1 | -1;
  children: ReactNode;
  className?: string;
}) {
  const [first] = useState(stepKey);
  const [changed, setChanged] = useState(false);
  if (!changed && stepKey !== first) setChanged(true);

  return (
    <div
      key={stepKey}
      className={className ? `ui-step ${className}` : 'ui-step'}
      data-dir={changed ? direction : undefined}
      data-step-transition={stepKey}
      style={{ width: '100%' }}
    >
      {children}
    </div>
  );
}
