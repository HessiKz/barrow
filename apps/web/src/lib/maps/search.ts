import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

interface SearchResult {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

type Bias = { lat: number; lng: number } | null | undefined;

export function useAddressSearch(bias?: Bias) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const biasRef = useRef(bias);
  biasRef.current = bias;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      setError('');
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        const b = biasRef.current;
        if (b) {
          params.set('lat', b.lat.toFixed(5));
          params.set('lng', b.lng.toFixed(5));
        }
        const res = await fetch(`/api/maps/search?${params.toString()}`, { signal: ctrl.signal });
        const data = (await res.json()) as { results?: SearchResult[] | null };
        if (!res.ok) throw new Error('search failed');
        setResults(data.results ?? []);
        setError('');
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setResults([]);
        setError(e instanceof Error ? 'جستجو انجام نشد؛ دوباره تلاش کنید' : '');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  return {
    query,
    setQuery,
    results,
    loading,
    error,
    clear: () => {
      setQuery('');
      setResults([]);
    },
  };
}

/** Street-level label for a map point; cached per ~10m cell. */
export function useReverseGeocode(point: { lat: number; lng: number } | null, enabled = true) {
  const lat = point ? Number(point.lat.toFixed(4)) : null;
  const lng = point ? Number(point.lng.toFixed(4)) : null;
  return useQuery({
    queryKey: ['reverse-geocode', lat, lng],
    enabled: enabled && lat !== null && lng !== null,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
    queryFn: async (): Promise<SearchResult> => {
      const res = await fetch(`/api/maps/reverse?lat=${lat}&lng=${lng}`);
      const data = (await res.json()) as SearchResult & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'reverse failed');
      return data;
    },
  });
}

const RECENT_KEY = 'barrow.places.recent';

export function loadRecentPlaces(): SearchResult[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? (JSON.parse(raw) as SearchResult[]) : [];
    return Array.isArray(list) ? list.slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function rememberPlace(place: SearchResult) {
  if (typeof window === 'undefined') return;
  const next = [place, ...loadRecentPlaces().filter((p) => p.label !== place.label || p.address !== place.address)].slice(0, 5);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage full or disabled: recents are a convenience only */
  }
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type { SearchResult };
