/**
 * Data hooks for the popup + side panel. All logic lives here and in
 * src/views; packages/ui components only receive props.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClientError } from "../api/client";
import { bumpDataVersion, readCache, watchDataVersion, writeCache } from "../session";

export type DataState<T> = { data: T | undefined; error: Error | undefined; loading: boolean; reload: () => void };

/** Requests already on the wire, by cache key: two views asking for the same thing share one fetch. */
const inflight = new Map<string, Promise<unknown>>();

function fetchShared<T>(key: string | undefined, fetcher: () => Promise<T>): Promise<T> {
  if (!key) return fetcher();
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = fetcher().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/**
 * Fetch on mount, when `deps` change, and whenever dataVersion is bumped
 * (after any claim/renew/release, sign-in, or the background's 60s poll).
 * Keeps showing the previous data while refreshing, so nothing flickers.
 *
 * With a `cacheKey`, the last response is kept in chrome.storage and shown
 * immediately on the next open (stale-while-revalidate), and concurrent
 * fetches for the same key are deduplicated.
 */
export function useData<T>(fetcher: () => Promise<T>, deps: unknown[], enabled = true, cacheKey?: string): DataState<T> {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<Omit<DataState<T>, "reload">>({ data: undefined, error: undefined, loading: enabled });

  useEffect(() => watchDataVersion(() => setVersion((v) => v + 1)), []);

  // Paint the cached copy first (only if nothing fresher has arrived yet).
  useEffect(() => {
    if (!enabled || !cacheKey) return;
    let cancelled = false;
    void readCache<T>(cacheKey).then((hit) => {
      if (!cancelled && hit) setState((s) => (s.data === undefined ? { ...s, data: hit.value } : s));
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    fetchShared(cacheKey, fetcher).then(
      (data) => {
        if (cacheKey) void writeCache(cacheKey, data);
        if (!cancelled) setState({ data, error: undefined, loading: false });
      },
      (error: Error) => !cancelled && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, enabled]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/**
 * Wraps a mutation (claim, renew, …): tracks busy/error and bumps dataVersion
 * on success so every open view — and the GitHub tab highlights — refresh.
 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      const result = await fn();
      await bumpDataVersion();
      return result;
    } catch (e) {
      setError(e instanceof ApiClientError || e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);

  return { run, busy, error, clearError: () => setError(null) };
}
