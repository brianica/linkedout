import type { MetNotesDB, Note } from './db';
import { localDate } from './format';

type NoteInput = { date: string; text: string };

/** Today in local time. (toISOString would give the UTC day.) */
export const today = localDate;

function clean({ date, text }: NoteInput): NoteInput {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Pick a date');
  if (!text.trim()) throw new Error('Write something first');
  return { date, text: text.trim() };
}

/** Newest day first; within a day, the latest written first. */
export async function listNotes(db: MetNotesDB, personId: string): Promise<Note[]> {
  const notes = await db.notes.where('personId').equals(personId).toArray();
  return notes.sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
  );
}

export async function addNote(db: MetNotesDB, personId: string, input: NoteInput) {
  const now = new Date().toISOString();
  const note: Note = {
    id: crypto.randomUUID(),
    personId,
    ...clean(input),
    createdAt: now,
    updatedAt: now,
  };
  await db.transaction('rw', db.people, db.notes, async () => {
    if (!(await db.people.get(personId))) throw new Error('Save this person first');
    await db.notes.add(note);
  });
  return note;
}

export async function updateNote(db: MetNotesDB, id: string, input: NoteInput) {
  const changes = { ...clean(input), updatedAt: new Date().toISOString() };
  if (!(await db.notes.update(id, changes))) throw new Error('This note no longer exists');
}

export function deleteNote(db: MetNotesDB, id: string) {
  return db.notes.delete(id);
}
