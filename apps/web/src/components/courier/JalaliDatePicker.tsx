'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import {
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  formatJalaliPretty,
  gregorianISOToJalali,
  jalaliMonthDays,
  jalaliMonthStartWeekday,
  jalaliToGregorianISO,
} from '@barrow/types';
import { toPersianDigits } from '@barrow/types';

gsap.registerPlugin(useGSAP);

function todayISO() {
  const n = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

function currentJalali() {
  return gregorianISOToJalali(todayISO()) ?? { jy: 1400, jm: 1, jd: 1 };
}

function shiftYearsISO(iso: string, years: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  dt.setFullYear(dt.getFullYear() + years);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export function JalaliDatePicker({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const minISO = useMemo(() => shiftYearsISO(todayISO(), -90), []);
  const maxISO = useMemo(() => shiftYearsISO(todayISO(), -15), []);
  const pretty = value ? formatJalaliPretty(value) : '';

  return (
    <>
      <button
        id={id}
        type="button"
        className="bx-jdate"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={`bx-jdate-val${value ? '' : ' is-empty'}`}>
          {value ? toPersianDigits(pretty) : 'انتخاب تاریخ تولد'}
        </span>
        <span className="bx-jdate-ico" aria-hidden>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      {open ? (
        <JalaliSheet
          value={value}
          minISO={minISO}
          maxISO={maxISO}
          onCancel={() => setOpen(false)}
          onConfirm={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
        />
      ) : null}
      <style>{`
        .bx-jdate {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          min-height: 48px;
          padding: 0 14px;
          border-radius: 14px;
          border: 1.5px solid var(--cream-300);
          background: var(--cream-50);
          color: var(--ink-900);
          font-family: inherit;
          font-size: 0.92rem;
          font-weight: 700;
          cursor: pointer;
          text-align: right;
          transition: border-color .2s ease, box-shadow .2s ease, transform .2s ease;
        }
        .bx-jdate:hover { border-color: var(--accent-500); }
        .bx-jdate:focus-visible {
          outline: none;
          border-color: var(--accent-600);
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-600) 18%, transparent);
        }
        .bx-jdate-val.is-empty { color: var(--ink-300); font-weight: 600; }
        .bx-jdate-ico { color: var(--accent-600); display: grid; place-items: center; }
      `}</style>
    </>
  );
}

function JalaliSheet({
  value,
  minISO,
  maxISO,
  onCancel,
  onConfirm,
}: {
  value: string;
  minISO: string;
  maxISO: string;
  onCancel: () => void;
  onConfirm: (iso: string) => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const minJ = gregorianISOToJalali(minISO) ?? currentJalali();
  const maxJ = gregorianISOToJalali(maxISO) ?? currentJalali();
  const initial = gregorianISOToJalali(value) ?? {
    jy: Math.min(maxJ.jy, Math.max(minJ.jy, maxJ.jy - 3)),
    jm: 1,
    jd: 1,
  };

  const [jy, setJy] = useState(initial.jy);
  const [jm, setJm] = useState(initial.jm);
  const [jd, setJd] = useState(initial.jd);

  const years = useMemo(() => {
    const out: number[] = [];
    for (let y = maxJ.jy; y >= minJ.jy; y--) out.push(y);
    return out;
  }, [minJ.jy, maxJ.jy]);

  const dim = jalaliMonthDays(jy, jm);
  const start = jalaliMonthStartWeekday(jy, jm);

  useEffect(() => {
    if (jd > dim) setJd(dim);
  }, [dim, jd]);

  useGSAP(
    () => {
      const overlay = overlayRef.current;
      const sheet = sheetRef.current;
      if (!overlay || !sheet) return;
      gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' });
      gsap.fromTo(sheet, { y: 48, opacity: 0 }, { y: 0, opacity: 1, duration: 0.38, ease: 'power3.out' });
    },
    { scope: overlayRef },
  );

  const iso = jalaliToGregorianISO(jy, jm, jd);
  const pretty = iso ? formatJalaliPretty(iso) : '';
  const yearRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = yearRowRef.current;
    if (!row) return;
    const active = row.querySelector<HTMLButtonElement>('.is-active');
    active?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [jy]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div ref={overlayRef} className="bx-jsheet-ov" role="presentation" onClick={onCancel}>
      <div
        ref={sheetRef}
        className="bx-jsheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bx-jsheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bx-jsheet-handle" />
        <div className="bx-jsheet-head">
          <div>
            <div id="bx-jsheet-title" className="bx-jsheet-kicker">تقویم خورشیدی</div>
            <div className="bx-jsheet-title">{toPersianDigits(pretty || 'تاریخ را انتخاب کنید')}</div>
          </div>
          <button type="button" className="bx-jsheet-x" onClick={onCancel} aria-label="بستن">×</button>
        </div>

        <div ref={yearRowRef} className="bx-jsheet-years">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              className={`bx-jsheet-year${y === jy ? ' is-active' : ''}`}
              onClick={() => setJy(y)}
            >
              {toPersianDigits(String(y))}
            </button>
          ))}
        </div>

        <div className="bx-jsheet-months">
          {JALALI_MONTHS.map((name, i) => {
            const m = i + 1;
            return (
              <button
                key={name}
                type="button"
                className={`bx-jsheet-month${m === jm ? ' is-active' : ''}`}
                onClick={() => setJm(m)}
              >
                {name}
              </button>
            );
          })}
        </div>

        <div className="bx-jsheet-week">
          {JALALI_WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="bx-jsheet-grid">
          {Array.from({ length: start }, (_, i) => (
            <span key={`e-${i}`} />
          ))}
          {Array.from({ length: dim }, (_, i) => {
            const day = i + 1;
            return (
              <button
                key={day}
                type="button"
                className={`bx-jsheet-day${day === jd ? ' is-active' : ''}`}
                onClick={() => setJd(day)}
              >
                {toPersianDigits(String(day))}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="bx-jsheet-ok"
          disabled={!iso}
          onClick={() => iso && onConfirm(iso)}
        >
          تایید تاریخ تولد
        </button>
      </div>
      <style>{jalaliSheetCss}</style>
    </div>,
    document.body,
  );
}

const jalaliSheetCss = `
  .bx-jsheet-ov {
    position: fixed; inset: 0; z-index: 80;
    background: color-mix(in srgb, #12354d 46%, transparent);
    backdrop-filter: blur(8px);
    display: flex; align-items: flex-end; justify-content: center;
    padding: 12px 12px 18px;
  }
  .bx-jsheet {
    width: min(430px, 100%);
    background: var(--cream-50);
    border-radius: 28px 28px 22px 22px;
    padding: 10px 16px 16px;
    box-shadow: 0 -18px 50px color-mix(in srgb, #12354d 22%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent-600) 14%, var(--cream-200));
  }
  .bx-jsheet-handle {
    width: 42px; height: 4px; border-radius: 99px; background: var(--cream-300);
    margin: 4px auto 12px;
  }
  .bx-jsheet-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .bx-jsheet-kicker { font-size: .68rem; font-weight: 800; color: var(--accent-600); letter-spacing: .04em; }
  .bx-jsheet-title { font-size: 1.12rem; font-weight: 900; color: var(--ink-900); margin-top: 2px; }
  .bx-jsheet-x {
    width: 36px; height: 36px; border: none; border-radius: 12px; cursor: pointer;
    background: var(--cream-100); color: var(--ink-500); font-size: 1.3rem; line-height: 1;
  }
  .bx-jsheet-years {
    display: flex; gap: 8px; overflow-x: auto; padding: 12px 2px 4px;
    scrollbar-width: none;
  }
  .bx-jsheet-years::-webkit-scrollbar { display: none; }
  .bx-jsheet-year {
    flex: 0 0 auto; border: 1px solid var(--cream-300); background: var(--cream-50);
    border-radius: 999px; padding: 6px 12px; font-family: inherit; font-weight: 800;
    font-size: .78rem; color: var(--ink-700); cursor: pointer;
  }
  .bx-jsheet-year.is-active, .bx-jsheet-month.is-active, .bx-jsheet-day.is-active {
    background: var(--accent-600); color: var(--cream-50); border-color: var(--accent-600);
  }
  .bx-jsheet-months {
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 10px 0 14px;
  }
  .bx-jsheet-month {
    border: 1px solid var(--cream-300); background: var(--cream-50); border-radius: 12px;
    padding: 8px 4px; font-family: inherit; font-weight: 800; font-size: .72rem;
    color: var(--ink-700); cursor: pointer;
  }
  .bx-jsheet-week {
    display: grid; grid-template-columns: repeat(7, 1fr); margin-bottom: 6px;
    font-size: .68rem; font-weight: 800; color: var(--ink-300); text-align: center;
  }
  .bx-jsheet-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
  .bx-jsheet-day {
    aspect-ratio: 1; border: none; background: transparent; border-radius: 12px;
    font-family: inherit; font-weight: 800; font-size: .82rem; color: var(--ink-900); cursor: pointer;
  }
  .bx-jsheet-day:hover { background: color-mix(in srgb, var(--accent-600) 10%, transparent); }
  .bx-jsheet-ok {
    width: 100%; margin-top: 14px; border: none; border-radius: 14px; padding: 13px;
    background: var(--accent-600); color: var(--cream-50); font-family: inherit;
    font-weight: 800; font-size: .92rem; cursor: pointer;
    box-shadow: 0 10px 22px color-mix(in srgb, var(--accent-600) 28%, transparent);
  }
  .bx-jsheet-ok:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; }
`;
