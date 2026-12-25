'use client';

import Link from 'next/link';
import { forwardRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import { ArrowLeftIcon } from '@/components/icons/v2';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-ghost' | 'white';
/** md is 46px, lg is 58px (the one primary action of a screen), sm is 38px. */
export type ButtonSize = 'sm' | 'md' | 'lg';

type Common = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Full width. lg is always full width. */
  block?: boolean;
  /**
   * lg primary: drawn in the sky slab, default ArrowLeftIcon (next step);
   * CheckIcon confirms, RadarIcon looks for orders. Elsewhere: before the label.
   */
  icon?: ReactNode;
  children?: ReactNode;
};

export type ButtonProps = Common &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    /** Shows the open ring (in the slab on lg primary), keeps the label and blocks presses. */
    loading?: boolean;
  };

export function buttonClass({ variant = 'primary', size = 'md', block }: Common, className?: string) {
  return cn('ui-btn', `ui-btn--${variant}`, `ui-btn--${size}`, block && 'ui-btn--block', className);
}

function content({ variant = 'primary', size, icon, children }: Common, loading?: boolean) {
  const spinner = <span className="ui-spinner" aria-hidden="true" />;
  if (size === 'lg' && variant === 'primary') {
    return (
      <>
        <span className="ui-btn-label">{children}</span>
        <span className="ui-btn-slab" aria-hidden="true">
          {loading ? spinner : (icon ?? <ArrowLeftIcon size={24} />)}
        </span>
      </>
    );
  }
  return (
    <>
      {loading ? spinner : icon}
      {children}
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, icon, loading, disabled, className, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClass({ variant, size, block }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {content({ variant, size, icon, children }, loading)}
    </button>
  );
});

/** A link that looks like a button. */
export function LinkButton({
  variant,
  size,
  block,
  icon,
  className,
  children,
  ...props
}: Common & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass({ variant, size, block }, className)} {...props}>
      {content({ variant, size, icon, children })}
    </Link>
  );
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  /** Required: the accessible name. */
  label: string;
  /** float: over a map. tint: sky-tint square (chat, call). ink: dark (send). surface: white (on the field). */
  variant?: 'ghost' | 'surface' | 'float' | 'tint' | 'ink';
  children: ReactNode;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = 'ghost', className, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn('ui-iconbtn', `ui-iconbtn--${variant}`, className)}
      {...props}
    >
      {children}
    </button>
  );
});
