import type { MetNotesDB } from './db';

/** Puts back something that was removed because its Sheet row was deleted. */
export function restore(db: MetNotesDB, id: string) {
  return db.transaction('rw', db.people, db.notes, db.trash, async () => {
    const entry = await db.trash.get(id);
    if (!entry) return;
    if (entry.person) await db.people.put(entry.person);
    else if (!(await db.people.get(entry.notes[0]!.personId))) {
      throw new Error('Restore the person this note belongs to first');
    }
    await db.notes.bulkPut(entry.notes);
    await db.trash.delete(id);
  });
}
