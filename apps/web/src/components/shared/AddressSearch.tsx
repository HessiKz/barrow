'use client';

import { useAddressSearch } from '@/lib/maps/search';
import type { SearchResult } from '@/lib/maps/search';

export function AddressSearch({
  onSelect,
  placeholder = 'جستجوی آدرس',
  value,
  autoFocus,
}: {
  onSelect: (result: SearchResult) => void;
  placeholder?: string;
  value?: string;
  autoFocus?: boolean;
}) {
  const { query, setQuery, results, loading, clear } = useAddressSearch();
  const displayValue = value ?? query;

  const handleSelect = (r: SearchResult) => {
    onSelect(r);
    setQuery(r.label);
    clear();
  };

  return (
    <div className="addr-search">
      <input
        type="text"
        value={displayValue}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className="addr-search-input"
      />
      {loading && <p className="addr-search-loading">در حال جستجو…</p>}
      {results.length > 0 && (
        <ul className="addr-search-results">
          {results.map((r, i) => (
            <li key={`${r.lat}-${r.lng}-${i}`}>
              <button type="button" onClick={() => handleSelect(r)} className="addr-search-item">
                <span className="addr-search-item-label">{r.label}</span>
                {r.address ? <span className="addr-search-item-sub">{r.address}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default AddressSearch;
