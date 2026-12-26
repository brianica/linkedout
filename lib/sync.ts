import type { MetNotesDB } from './db';
import type { Request } from './google';
import { reconcile, type SheetTables, type State } from './reconcile';
import { buildTables } from './sheet-tables';
import { createSheet, findSheet, isGone, readSheet, writeSheet } from './sheets';

export interface SyncStatus {
  state: 'ok' | 'error' | 'missing' | 'gone';
  message: string;
  at: string;
}

interface Written {
  sheetId: string;
  /** The tabs as both sides had them after the last sync. */
  base?: SheetTables;
  /** Saved by the one-way version instead of `base`: how the Sheet then looked. */
  sheet?: string;
}

const get = async <T>(db: MetNotesDB, key: string) =>
  (await db.meta.get(key))?.value as T | undefined;

export const connectedSheet = (db: MetNotesDB) => get<string>(db, 'connected');
export const syncStatus = (db: MetNotesDB) => get<SyncStatus>(db, 'status');
/** Kept apart from the status, which the next quiet sync replaces. */
export const lastConflicts = (db: MetNotesDB) =>
  get<{ count: number; at: string }>(db, 'conflicts');

async function fingerprint(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The side panel and the contacts tab must not sync at the same time.
export const oneAtATime = <T>(task: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? navigator.locks.request('linkedout-sync', task) : task();

async function deviceId(db: MetNotesDB) {
  let device = await get<string>(db, 'device');
  if (!device) {
    device = crypto.randomUUID();
    await db.meta.put({ key: 'device', value: device });
  }
  return device;
}

/** The Sheet this installation used before, or made itself, if it still exists. */
export async function ownSheet(db: MetNotesDB, request: Request): Promise<string | undefined> {
  const last = (await get<Written>(db, 'written'))?.sheetId;
  if (last && !(await isGone(request, last))) return last;
  return findSheet(request, await deviceId(db));
}

/**
 * Call after signing in. Pass `sheetId` to share a Sheet another computer made;
 * otherwise this installation's own is reused, or a new one made.
 */
export async function connect(db: MetNotesDB, request: Request, sheetId?: string) {
  await oneAtATime(async () => {
    const id =
      sheetId ??
      (await ownSheet(db, request)) ??
      (await createSheet(request, await deviceId(db)));
    await db.meta.put({ key: 'connected', value: id });
  });
  await syncNow(db, request);
}

/** Stops syncing. The Sheet stays in Google Drive. */
export function disconnect(db: MetNotesDB) {
  return db.meta.bulkDelete(['connected', 'status', 'conflicts']);
}

const readState = (db: MetNotesDB): Promise<State> =>
  db.transaction('r', [db.people, db.notes, db.groups, db.fields], async () => ({
    people: await db.people.toArray(),
    notes: await db.notes.toArray(),
    groups: await db.groups.toArray(),
    fields: await db.fields.toArray(),
  }));

const tablesOf = (s: State) => JSON.stringify(buildTables(s.people, s.notes, s.groups, s.fields));

/**
 * Makes the extension and the Sheet agree. `missing` answers the question asked
 * when many rows have vanished from the Sheet.
 */
export function syncNow(
  db: MetNotesDB,
  request: Request,
  { missing }: { missing?: 'delete' | 'restore' } = {},
) {
  return oneAtATime(async () => {
    const sheetId = await connectedSheet(db);
    if (!sheetId) return;
    const report = (state: SyncStatus['state'], message = '') =>
      db.meta.put({ key: 'status', value: { state, message, at: new Date().toISOString() } });

    try {
      if (await isGone(request, sheetId)) {
        await report('gone', 'The Sheet was deleted or moved to the bin.');
        return;
      }
      // Starts again if either side changes while we're working.
      for (let attempt = 0; attempt < 3; attempt++) {
        const state = await readState(db);
        const last = await get<Written>(db, 'written');
        const written = last?.sheetId === sheetId ? last : undefined;
        const sheet = await readSheet(request, sheetId);
        const untouched =
          written?.sheet && written.sheet === (await fingerprint(sheet.raw)) ? sheet.tables : undefined;

        const result = reconcile(written?.base ?? untouched, state, sheet.tables, { missing });
        if (result.missing) {
          const { people, notes } = result.missing;
          await report(
            'missing',
            `${people} people and ${notes} notes are no longer in the Sheet. Nothing has changed yet.`,
          );
          return;
        }
        if (result.write) {
          if ((await readSheet(request, sheetId)).raw !== sheet.raw) continue;
          await writeSheet(request, sheetId, result.tables, {
            isNew: !Object.keys(sheet.tables).length,
            conflicts: result.conflicts,
            previous: sheet.tables,
          });
        }

        const committed = await db.transaction(
          'rw',
          [db.people, db.notes, db.groups, db.fields, db.trash, db.meta],
          async () => {
            if (tablesOf(await readState(db)) !== tablesOf(state)) return false;
            for (const name of ['people', 'notes', 'groups', 'fields'] as const) {
              const table = db.table(name);
              const keep = new Set(result.state[name].map((item) => item.id));
              const old = new Map(state[name].map((item) => [item.id, JSON.stringify(item)]));
              await table.bulkDelete([...old.keys()].filter((id) => !keep.has(id)));
              await table.bulkPut(
                result.state[name].filter((item) => old.get(item.id) !== JSON.stringify(item)),
              );
            }
            await db.trash.bulkPut(result.trash);
            if (result.conflicts.length) {
              const value = { count: result.conflicts.length, at: new Date().toISOString() };
              await db.meta.put({ key: 'conflicts', value });
            }
            await db.meta.put({
              key: 'written',
              value: { sheetId, base: result.write ? result.tables : sheet.tables },
            });
            return true;
          },
        );
        if (!committed) continue;

        await report('ok');
        return;
      }
      await report('error', 'Things kept changing during the sync. It will try again.');
    } catch (error) {
      await report('error', (error as Error).message);
    }
  });
}
