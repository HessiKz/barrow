import { useCallback, useEffect, useRef, useState } from 'react';

interface SearchResult {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

export function useAddressSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const search = useCallback(async (q: string) => {
    if (q.length < 2) { setResults([]); return; }
    setLoading(true);
    try {
      const res = await fetch(`/api/maps/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data.results ?? []);
    } catch { setResults([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    if (!query.trim()) { setResults([]); return; }
    timer.current = setTimeout(() => search(query.trim()), 300);
    return () => clearTimeout(timer.current);
  }, [query, search]);

  return { query, setQuery, results, loading, clear: () => { setQuery(''); setResults([]); } };
}

export type { SearchResult };
