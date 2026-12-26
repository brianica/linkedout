import { liveQuery } from 'dexie';
import { useEffect, useState, type DependencyList } from 'react';

/**
 * Runs a database query again whenever its data changes, including changes made
 * by the other extension page (side panel or contacts tab).
 */
export function useLive<T>(query: () => Promise<T>, deps: DependencyList) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (next) => {
        setValue(() => next);
        setError('');
      },
      error: (reason) => setError(`Could not read your contacts: ${reason.message}`),
    });
    return () => subscription.unsubscribe();
  }, deps);

  return [value, error] as const;
}
