import type { ReactNode } from 'react';
import { CheckIcon, CircleIcon, CloseIcon, HourglassIcon } from '@/components/icons/v2';
import { cn } from '@/lib/utils';

export type TimelineItem = {
  title: ReactNode;
  /** Usually <DateText />. */
  time?: ReactNode;
  detail?: ReactNode;
  state: 'done' | 'current' | 'todo' | 'failed';
  /** Replaces the state's icon. */
  icon?: ReactNode;
};

const ICON = {
  done: <CheckIcon size={23} />,
  current: <HourglassIcon size={23} />,
  todo: <CircleIcon size={23} />,
  failed: <CloseIcon size={23} />,
};

export function Timeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn('ui-timeline', className)}>
      {items.map((item, i) => (
        <li key={i} className={`is-${item.state}`} aria-current={item.state === 'current' ? 'step' : undefined}>
          <span className="ui-timeline-dot" aria-hidden="true">
            {item.icon ?? ICON[item.state]}
          </span>
          <div>
            <div className="ui-timeline-title">
              {item.title}
              <span className="sr-only">
                {item.state === 'done' ? '، انجام شد' : item.state === 'todo' ? '، هنوز انجام نشده' : ''}
              </span>
            </div>
            {item.time ? <div className="ui-timeline-meta">{item.time}</div> : null}
            {item.detail ? <div className="ui-timeline-meta">{item.detail}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
