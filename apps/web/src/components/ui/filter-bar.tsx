'use client';

import { SearchIcon, CloseIcon } from '@/components/icons/v2';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Select, type SelectOption } from '@/components/ui/field';
import { setUrlParams, useUrlState } from '@/lib/ui/use-url-state';

export type FilterSelect = {
  /** Query parameter name; read it with useUrlState(param). */
  param: string;
  label: string;
  /** Include the "all" choice as { value: '', label: 'همه …' }. */
  options: SelectOption[];
};

/**
 * Search and select filters kept in the URL. Changing one resets `page`.
 * Read values with useUrlState('q'), useUrlState('status') and so on.
 */
export function FilterBar({
  searchParam = 'q',
  searchPlaceholder,
  filters = [],
  children,
}: {
  searchParam?: string | null;
  searchPlaceholder?: string;
  filters?: FilterSelect[];
  children?: ReactNode;
}) {
  return (
    <div className="ui-filterbar" role="search">
      {searchParam ? <SearchBox param={searchParam} placeholder={searchPlaceholder ?? 'جستجو'} /> : null}
      {filters.map((f) => (
        <FilterField key={f.param} {...f} />
      ))}
      {children}
    </div>
  );
}

function SearchBox({ param, placeholder }: { param: string; placeholder: string }) {
  const [value] = useUrlState(param);
  const [text, setText] = useState(value);
  const typed = useRef(value);

  // The URL changed from outside (back button, top search).
  useEffect(() => {
    if (value !== typed.current) {
      typed.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    if (text === typed.current) return;
    const id = window.setTimeout(() => {
      typed.current = text;
      setUrlParams({ [param]: text, page: null });
    }, 250);
    return () => window.clearTimeout(id);
  }, [text, param]);

  return (
    <div className="ui-search">
      <SearchIcon size={18} />
      <input className="ui-input" type="search" aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      {text ? (
        <button type="button" aria-label="پاک کردن جستجو" onClick={() => setText('')}>
          <CloseIcon size={16} />
        </button>
      ) : null}
    </div>
  );
}

function FilterField({ param, label, options }: FilterSelect) {
  const [value] = useUrlState(param);
  return (
    <Select aria-label={label} options={options} value={value} onChange={(e) => setUrlParams({ [param]: e.target.value, page: null })} />
  );
}
