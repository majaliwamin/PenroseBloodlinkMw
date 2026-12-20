import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, errorMessage } from './api';

interface CacheEntry { data: unknown; ts: number; }
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

export interface ApiState<T> {
  data: T | null;
  loading: boolean;
  error: string;
  reload: () => void;
  setData: (d: T | null) => void;
}

/** Loads a GET endpoint with stale-while-revalidate caching for instant navigation. Pass null to skip. */
export function useApi<T>(path: string | null): ApiState<T> {
  const pathRef = useRef(path);
  pathRef.current = path;

  const [data, setDataState] = useState<T | null>(() => (path ? ((cache.get(path)?.data as T) ?? null) : null));
  const [loading, setLoading] = useState<boolean>(() => !!path && !cache.has(path));
  const [error, setError] = useState<string>('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) {
      setDataState(null);
      setLoading(false);
      setError('');
      return;
    }
    let alive = true;
    const existing = cache.get(path);
    if (existing) {
      // Show cached data instantly, then refresh in background.
      setDataState(existing.data as T);
      setLoading(false);
      setError('');
    } else {
      setDataState(null);
      setLoading(true);
      setError('');
    }

    const req = (inflight.get(path) as Promise<T> | undefined) ?? apiGet<T>(path).finally(() => {
      if (inflight.get(path) === req) inflight.delete(path);
    });
    inflight.set(path, req as Promise<unknown>);

    req
      .then((d) => {
        cache.set(path, { data: d, ts: Date.now() });
        if (!alive || pathRef.current !== path) return;
        setDataState(d as T);
        setLoading(false);
      })
      .catch((e) => {
        if (!alive || pathRef.current !== path) return;
        // Keep stale data visible if present; only surface error when there's no data.
        if (!cache.has(path)) {
          setError(errorMessage(e));
          setDataState(null);
        }
        setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [path, tick]);

  const reload = useCallback(() => {
    const p = pathRef.current;
    // Revalidate but keep stale data visible for instant UI.
    if (p) inflight.delete(p);
    setTick((t) => t + 1);
  }, []);

  const setData = useCallback((d: T | null) => {
    setDataState(d);
    const p = pathRef.current;
    if (p && d !== null) cache.set(p, { data: d, ts: Date.now() });
  }, []);

  return { data, loading, error, reload, setData };
}
