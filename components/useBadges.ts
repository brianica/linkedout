import { liveQuery } from 'dexie';
import { useEffect } from 'react';
import { markAllTabs } from '../lib/badge';
import { db } from '../lib/db';

/**
 * Updates the ✓ when contacts change. Every change is made from an extension
 * page, so the pages do this; the background only follows the tabs.
 */
export function useBadges() {
  useEffect(() => {
    const subscription = liveQuery(async () => {
      const people = await db.people.toArray();
      return people.map((p) => `${p.profileUrl} ${p.name}`).join('\n');
    }).subscribe(() => void markAllTabs(db));
    return () => subscription.unsubscribe();
  }, []);
}
