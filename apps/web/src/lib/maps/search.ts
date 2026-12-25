import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { faAddress } from '@/lib/format/address';

interface SearchResult {
  label: string;
  address: string;
  lat: number;
  lng: number;
}

function normalizePlace(p: SearchResult): SearchResult {
  return {
    ...p,
    label: faAddress(p.label),
    address: faAddress(p.address),
  };
}

type Bias = { lat: number; lng: number } | null | undefined;

export function useAddressSearch(bias?: Bias) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const biasRef = useRef(bias);
  biasRef.current = bias;
  // The query the user explicitly asked to search harder for.
  const [submitted, setSubmitted] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      setError('');
      return;
    }
    const ctrl = new AbortController();
    const submit = submitted === q;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        if (submit) params.set('submit', '1');
        const b = biasRef.current;
        if (b) {
          params.set('lat', b.lat.toFixed(5));
          params.set('lng', b.lng.toFixed(5));
        }
        const res = await fetch(`/api/maps/search?${params.toString()}`, { signal: ctrl.signal });
        const data = (await res.json()) as { results?: SearchResult[] | null };
        if (!res.ok) throw new Error('search failed');
        setResults((data.results ?? []).map(normalizePlace));
        setError('');
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setResults([]);
        setError(e instanceof Error ? 'جستجو انجام نشد؛ دوباره تلاش کنید' : '');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, submit ? 0 : 320);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, submitted]);

  return {
    query,
    setQuery,
    results,
    loading,
    error,
    /** Wider search for this exact query; only ever on a user's action. */
    submit: () => setSubmitted(query.trim()),
    clear: () => {
      setSubmitted('');
      setQuery('');
      setResults([]);
    },
  };
}

export function reverseGeocodeKey(point: { lat: number; lng: number } | null) {
  const lat = point ? Number(point.lat.toFixed(4)) : null;
  const lng = point ? Number(point.lng.toFixed(4)) : null;
  return ['reverse-geocode', lat, lng] as const;
}

export function sameGeocodeCell(
  a: { lat: number; lng: number } | null | undefined,
  b: { lat: number; lng: number } | null | undefined,
): boolean {
  if (!a || !b) return false;
  return Number(a.lat.toFixed(4)) === Number(b.lat.toFixed(4)) && Number(a.lng.toFixed(4)) === Number(b.lng.toFixed(4));
}

/** Street-level label for a map point; cached per ~10m cell. */
export function useReverseGeocode(point: { lat: number; lng: number } | null, enabled = true) {
  const key = reverseGeocodeKey(point);
  const lat = key[1];
  const lng = key[2];
  return useQuery({
    queryKey: key,
    enabled: enabled && lat !== null && lng !== null,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
    // The signal cancels the lookup for a point the pin has already left.
    queryFn: async ({ signal }): Promise<SearchResult> => {
      const res = await fetch(`/api/maps/reverse?lat=${lat}&lng=${lng}`, { signal });
      const data = (await res.json()) as SearchResult & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'reverse failed');
      return normalizePlace(data);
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

export function clearRecentPlaces() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage blocked: nothing was saved either */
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

/** Same letter forms and digits as the server's results, one for one. */
export function foldPersian(s: string) {
  return s
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[0-9٠-٩]/g, (d) => String.fromCharCode(0x06f0 + (d.charCodeAt(0) % 16)));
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
