'use client';

import {
  createContext,
  forwardRef,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDownIcon } from '@/components/icons/v2';
import { cn } from '@/lib/utils';

type FieldState = { id: string; describedBy?: string; invalid: boolean };
const FieldContext = createContext<FieldState | null>(null);

/** Ids and aria attributes for a control placed inside <Field>. */
export function useFieldProps(props: { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: unknown }) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    'aria-describedby': props['aria-describedby'] ?? field?.describedBy,
    'aria-invalid': (props['aria-invalid'] ?? (field?.invalid || undefined)) as boolean | undefined,
  };
}

/** Label, optional hint and error for one control. */
export function Field({
  label,
  hint,
  error,
  optional,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const messageId = error || hint ? `${id}-msg` : undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy: messageId, invalid: Boolean(error) }}>
      <div className={cn('ui-field', className)}>
        <label className="ui-label" htmlFor={id}>
          {label}
          {optional ? <span className="ui-label-note">اختیاری</span> : null}
        </label>
        {children}
        {error ? (
          <p id={messageId} className="ui-field-error" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p id={messageId} className="ui-field-hint">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} {...props} {...useFieldProps(props)} className={cn('ui-input', className)} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 3, ...props }, ref) {
    return (
      <textarea ref={ref} rows={rows} {...props} {...useFieldProps(props)} className={cn('ui-input', 'ui-textarea', className)} />
    );
  },
);

export type SelectOption = { value: string; label: string; disabled?: boolean };

/** Native select: the phone shows its own picker. */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { options?: SelectOption[]; placeholder?: string }
>(function Select({ className, options, placeholder, children, ...props }, ref) {
  return (
    <span className={cn('ui-select', className)}>
      <select ref={ref} {...props} {...useFieldProps(props)} className="ui-input">
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDownIcon size={20} />
    </span>
  );
});
