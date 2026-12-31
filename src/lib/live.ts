import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

const listeners = new Set<() => void>();

/** Call after writing to the database. Every mounted `useLive` reads again. */
export function dataChanged() {
  for (const l of [...listeners]) l();
}

/** Runs a query now, when `deps` change, and after every `dataChanged()`. Undefined until the first result. */
export function useLive<T>(query: () => Promise<T>, deps: DependencyList): T | undefined {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<unknown>(null);
  const run = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    const id = ++run.current;
    query().then(
      // A slow older query must not overwrite a newer one.
      (v) => { if (id === run.current) setValue(() => v); },
      (e: unknown) => { if (id === run.current) setError(() => e); },
    );
  }, deps);
  useEffect(() => {
    load();
    listeners.add(load);
    return () => { listeners.delete(load); run.current++; };
  }, [load]);
  if (error) throw error;
  return value;
}
