'use client';

import { useEffect, useState } from 'react';

type Theme = 'orange' | 'sky';

const STORAGE_KEY = 'barrow-color-theme';

const themes: Array<{ id: Theme; label: string; description: string }> = [
  { id: 'orange', label: 'گرم و نارنجی', description: 'رنگ اصلی بارو' },
  { id: 'sky', label: 'آبی آسمانی', description: 'روشن و آرام' },
];

function applyTheme(theme: Theme) {
  document.documentElement.dataset.colorTheme = theme;
  localStorage.setItem(STORAGE_KEY, theme);
  window.dispatchEvent(new CustomEvent<Theme>('barrow-theme-change', { detail: theme }));
}

export function ThemePicker() {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>('orange');

  useEffect(() => {
    const savedTheme = localStorage.getItem(STORAGE_KEY) as Theme | null;
    if (savedTheme === 'orange' || savedTheme === 'sky') {
      setTheme(savedTheme);
      applyTheme(savedTheme);
      return;
    }
    // Default theme immediately so landing CTAs stay clickable.
    // User can still open the picker from the floating trigger.
    applyTheme('orange');
  }, []);

  const selectTheme = (nextTheme: Theme) => {
    setTheme(nextTheme);
    applyTheme(nextTheme);
  };

  return (
    <>
      <button
        type="button"
        className="theme-trigger"
        aria-label="انتخاب رنگ برنامه"
        onClick={() => setOpen(true)}
      >
        <span className="theme-trigger-swatch" aria-hidden="true" />
        رنگ برنامه
      </button>

      {open && (
        <div className="theme-picker-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <section
            className="theme-picker"
            role="dialog"
            aria-modal="true"
            aria-labelledby="theme-picker-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="theme-picker-heading">
              <div>
                <p className="theme-picker-kicker">ظاهر بارو</p>
                <h2 id="theme-picker-title">رنگ دلخواهت را انتخاب کن</h2>
              </div>
              <button type="button" className="theme-picker-close" onClick={() => setOpen(false)} aria-label="بستن">
                ×
              </button>
            </div>
            <div className="theme-options" role="radiogroup" aria-label="رنگ برنامه">
              {themes.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`theme-option${theme === option.id ? ' is-selected' : ''}`}
                  role="radio"
                  aria-checked={theme === option.id}
                  onClick={() => selectTheme(option.id)}
                >
                  <span className={`theme-option-preview theme-option-preview--${option.id}`} aria-hidden="true">
                    <span />
                    <span />
                  </span>
                  <span className="theme-option-copy">
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </span>
                  <span className="theme-option-check" aria-hidden="true">✓</span>
                </button>
              ))}
            </div>
            <button type="button" className="theme-picker-confirm" onClick={() => setOpen(false)}>
              ادامه با این رنگ
            </button>
          </section>
        </div>
      )}
    </>
  );
}
