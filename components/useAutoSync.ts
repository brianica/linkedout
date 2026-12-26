import { liveQuery } from 'dexie';
import { useEffect } from 'react';
import { db } from '../lib/db';
import { googleRequest } from '../lib/google';
import { connectedSheet, syncNow } from '../lib/sync';

const sync = () => void syncNow(db, googleRequest);

/**
 * Syncs when a page opens, a few seconds after changes here, and, to pick up
 * edits made in the Sheet, every minute and when you come back to the page.
 * Both extension pages use it.
 */
export function useAutoSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const subscription = liveQuery(async () => {
      // Reading the tables is what makes this run again when they change.
      await Promise.all([db.people, db.notes, db.groups, db.fields].map((t) => t.toArray()));
      return connectedSheet(db);
    }).subscribe((sheetId) => {
      clearTimeout(timer);
      if (sheetId) timer = setTimeout(sync, 3000);
    });

    const whenVisible = () => document.visibilityState === 'visible' && sync();
    const interval = setInterval(whenVisible, 60_000);
    addEventListener('focus', whenVisible);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      removeEventListener('focus', whenVisible);
      subscription.unsubscribe();
    };
  }, []);
}
