'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from '@/components/icons/v2';
import { Dialog } from '@/components/ui/dialog';
import { useFieldProps } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import {
  JALALI_MONTHS,
  JALALI_WEEKDAYS_SHORT,
  compareJalali,
  isoFromJalali,
  jalaliFromIso,
  jalaliFromOrdinal,
  jalaliMonthGrid,
  jalaliMonthLength,
  jalaliOrdinal,
  latinDigits,
  parseTypedJalali,
  persianDigits,
  tehranToday,
  gregorianToJalali,
  type JalaliDate,
} from '@/lib/courier/jalali';
import { cn } from '@/lib/utils';
import styles from './JalaliDatePicker.module.css';

export const JALALI_PICKER_MIN_YEARS_AGO = 100;

/** Today in the Jalali calendar and the earliest date the picker offers. */
export function jalaliPickerRange(now: Date = new Date()) {
  const today = tehranToday(now);
  const max = gregorianToJalali(today.gy, today.gm, today.gd);
  const min = gregorianToJalali(today.gy - JALALI_PICKER_MIN_YEARS_AGO, today.gm, today.gd);
  return { min, max };
}

function formatLong(d: JalaliDate) {
  return persianDigits(`${d.jd} ${JALALI_MONTHS[d.jm - 1]} ${d.jy}`);
}

function clampToRange(d: JalaliDate, min: JalaliDate, max: JalaliDate): JalaliDate {
  if (compareJalali(d, min) < 0) return min;
  if (compareJalali(d, max) > 0) return max;
  return d;
}

function keyOf(d: JalaliDate) {
  return `${d.jy}-${d.jm}-${d.jd}`;
}

/**
 * Jalali (Persian) date input. Tap the field, pick a year quickly, or type
 * "۱۳۷۰/۰۵/۱۲". Month lengths and leap years follow the Persian calendar.
 */
export function JalaliDatePicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  placeholder = 'انتخاب تاریخ',
}: {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? jalaliFromIso(value) : null;
  const field = useFieldProps({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined });
  return (
    <>
      <button
        id={field.id}
        type="button"
        className={cn(styles.trigger, invalid && styles.invalid)}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={field['aria-invalid']}
        aria-describedby={field['aria-describedby']}
      >
        <span className={cn(styles.triggerValue, !selected && styles.empty)}>
          {selected ? formatLong(selected) : placeholder}
        </span>
        <CalendarIcon size={20} />
      </button>
      {open ? (
        <JalaliSheet
          initial={value}
          onCancel={() => setOpen(false)}
          onConfirm={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function JalaliSheet({
  initial,
  onCancel,
  onConfirm,
}: {
  initial: string;
  onCancel: () => void;
  onConfirm: (iso: string) => void;
}) {
  const range = useMemo(() => jalaliPickerRange(), []);
  const start = jalaliFromIso(initial) ?? range.max;
  const [focus, setFocus] = useState<JalaliDate>(clampToRange(start, range.min, range.max));
  const [picked, setPicked] = useState<JalaliDate | null>(jalaliFromIso(initial));
  const [view, setView] = useState<{ jy: number; jm: number }>({ jy: focus.jy, jm: focus.jm });
  const [mode, setMode] = useState<'days' | 'years'>('days');
  const [typed, setTyped] = useState(initial ? formatTyped(jalaliFromIso(initial)) : '');
  const [typedError, setTypedError] = useState('');
  const gridRef = useRef<HTMLDivElement>(null);
  const selectedYearRef = useRef<HTMLButtonElement>(null);
  const grabFocusRef = useRef(false);

  const cells = useMemo(() => jalaliMonthGrid(view.jy, view.jm), [view]);
  const pickedIso = picked ? isoFromJalali(picked.jy, picked.jm, picked.jd) : null;

  useEffect(() => {
    if (mode === 'years') selectedYearRef.current?.scrollIntoView({ block: 'center' });
  }, [mode]);

  // Move DOM focus to the day only after a keyboard move, so opening the sheet keeps focus on the typed field.
  useEffect(() => {
    if (mode !== 'days' || !grabFocusRef.current) return;
    grabFocusRef.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus({ preventScroll: true });
  }, [focus, view, mode]);

  const inRange = (d: JalaliDate) => compareJalali(d, range.min) >= 0 && compareJalali(d, range.max) <= 0;

  const moveFocus = (d: JalaliDate) => {
    grabFocusRef.current = true;
    const next = clampToRange(d, range.min, range.max);
    setFocus(next);
    if (next.jy !== view.jy || next.jm !== view.jm) setView({ jy: next.jy, jm: next.jm });
  };

  const shiftMonth = (delta: number) => {
    let jm = view.jm + delta;
    let jy = view.jy;
    while (jm < 1) { jm += 12; jy -= 1; }
    while (jm > 12) { jm -= 12; jy += 1; }
    const days = jalaliMonthLength(jy, jm);
    const jd = Math.min(focus.jd, days);
    moveFocus({ jy, jm, jd });
    setView({ jy, jm });
  };

  const choose = (d: JalaliDate) => {
    if (!inRange(d)) return;
    setPicked(d);
    setFocus(d);
    setTyped(formatTyped(d));
    setTypedError('');
  };

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = (days: number) => {
      e.preventDefault();
      moveFocus(jalaliFromOrdinal(jalaliOrdinal(focus) + days));
    };
    switch (e.key) {
      case 'ArrowLeft':
        return step(1);
      case 'ArrowRight':
        return step(-1);
      case 'ArrowDown':
        return step(7);
      case 'ArrowUp':
        return step(-7);
      case 'PageDown':
        e.preventDefault();
        return shiftMonth(1);
      case 'PageUp':
        e.preventDefault();
        return shiftMonth(-1);
      case 'Home':
        e.preventDefault();
        return moveFocus({ jy: view.jy, jm: view.jm, jd: 1 });
      case 'End':
        e.preventDefault();
        return moveFocus({ jy: view.jy, jm: view.jm, jd: jalaliMonthLength(view.jy, view.jm) });
      default:
        return undefined;
    }
  };

  const onTyped = (raw: string) => {
    const clean = latinDigits(raw).replace(/[^0-9/\-\s]/g, '');
    setTyped(raw);
    setTypedError('');
    const parsed = parseTypedJalali(clean);
    if (!parsed) return;
    if (!inRange(parsed)) {
      setTypedError(`تاریخ باید بین ${formatLong(range.min)} و ${formatLong(range.max)} باشد`);
      return;
    }
    setPicked(parsed);
    setFocus(parsed);
    setView({ jy: parsed.jy, jm: parsed.jm });
  };

  const years: number[] = [];
  for (let y = range.max.jy; y >= range.min.jy; y--) years.push(y);

  return (
    <Dialog
      open
      onClose={onCancel}
      title="تاریخ تولد"
      description="از تقویم شمسی انتخاب کنید یا تاریخ را تایپ کنید."
      size="md"
      actions={
        <>
          <Button variant="outline" onClick={onCancel}>
            انصراف
          </Button>
          <Button
            disabled={!pickedIso}
            onClick={() => pickedIso && onConfirm(pickedIso)}
          >
            تأیید تاریخ
          </Button>
        </>
      }
    >
      <div className={styles.sheet}>
        <div className={styles.typedRow}>
          <label className={styles.typedLabel} htmlFor="jdp-typed">
            تایپ تاریخ (سال/ماه/روز)
          </label>
          <input
            id="jdp-typed"
            className={cn('ui-input', styles.typed)}
            inputMode="numeric"
            dir="ltr"
            placeholder="۱۳۷۰/۰۵/۱۲"
            value={typed}
            onChange={(e) => onTyped(e.target.value)}
            aria-invalid={Boolean(typedError) || undefined}
            aria-describedby={typedError ? 'jdp-typed-err' : undefined}
          />
          {typedError ? (
            <p id="jdp-typed-err" className={styles.error} role="alert">
              {typedError}
            </p>
          ) : null}
        </div>

        <p className={styles.picked} aria-live="polite">
          {picked ? formatLong(picked) : 'تاریخی انتخاب نشده'}
        </p>

        <div className={styles.toolbar}>
          <button
            type="button"
            className={styles.yearBtn}
            onClick={() => setMode(mode === 'years' ? 'days' : 'years')}
            aria-expanded={mode === 'years'}
          >
            {persianDigits(view.jy)}
            <span aria-hidden="true">{mode === 'years' ? '▴' : '▾'}</span>
            <span className="sr-only">انتخاب سریع سال</span>
          </button>
          {mode === 'days' ? (
            <div className={styles.monthNav}>
              <button type="button" className={styles.navBtn} onClick={() => shiftMonth(-1)} aria-label="ماه قبل">
                <ChevronRightIcon size={20} />
              </button>
              <span className={styles.monthName} aria-live="polite">
                {JALALI_MONTHS[view.jm - 1]}
              </span>
              <button type="button" className={styles.navBtn} onClick={() => shiftMonth(1)} aria-label="ماه بعد">
                <ChevronLeftIcon size={20} />
              </button>
            </div>
          ) : null}
        </div>

        {mode === 'years' ? (
          <div className={styles.years} role="listbox" aria-label="سال">
            {years.map((y) => {
              const on = y === view.jy;
              return (
                <button
                  key={y}
                  ref={on ? selectedYearRef : undefined}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={cn(styles.year, on && styles.yearOn)}
                  onClick={() => {
                    setView({ jy: y, jm: view.jm });
                    setFocus({ jy: y, jm: view.jm, jd: Math.min(focus.jd, jalaliMonthLength(y, view.jm)) });
                    setMode('days');
                  }}
                >
                  {persianDigits(y)}
                </button>
              );
            })}
          </div>
        ) : (
          <div ref={gridRef} className={styles.grid} role="grid" aria-label={`${JALALI_MONTHS[view.jm - 1]} ${persianDigits(view.jy)}`} onKeyDown={onGridKey}>
            <div className={styles.weekRow} role="row">
              {JALALI_WEEKDAYS_SHORT.map((w) => (
                <span key={w} role="columnheader" className={styles.weekday}>
                  {w}
                </span>
              ))}
            </div>
            <div className={styles.days}>
              {cells.map((day, i) => {
                if (day === null) return <span key={`b${i}`} className={styles.blank} aria-hidden="true" />;
                const d = { jy: view.jy, jm: view.jm, jd: day };
                const enabled = inRange(d);
                const isPicked = picked ? keyOf(picked) === keyOf(d) : false;
                const isFocus = keyOf(focus) === keyOf(d);
                const isToday = keyOf(range.max) === keyOf(d);
                return (
                  <button
                    key={keyOf(d)}
                    type="button"
                    role="gridcell"
                    aria-selected={isPicked}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={formatLong(d)}
                    disabled={!enabled}
                    tabIndex={isFocus ? 0 : -1}
                    data-autofocus={isFocus || undefined}
                    className={cn(styles.day, isPicked && styles.dayOn, isToday && styles.today)}
                    onFocus={() => setFocus(d)}
                    onClick={() => choose(d)}
                  >
                    {persianDigits(day)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <p className={styles.hint}>
          محدوده: {formatLong(range.min)} تا {formatLong(range.max)}. تاریخ‌های زیر ۱۵ سال هنگام ثبت بررسی می‌شوند.
        </p>
      </div>
    </Dialog>
  );
}

function formatTyped(d: JalaliDate | null) {
  if (!d) return '';
  return persianDigits(`${d.jy}/${String(d.jm).padStart(2, '0')}/${String(d.jd).padStart(2, '0')}`);
}

