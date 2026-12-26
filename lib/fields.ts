import type { CustomField, MetNotesDB } from './db';

// A custom field must not look like a built-in one (they become Sheet columns).
export const BUILT_IN = [
  'id', 'name', 'linkedin profile link', 'profile url', 'headline', 'company', 'title',
  'location', 'added on', 'met on', 'met where', 'emails', 'phone', 'groups', 'notes',
  'connected on', 'connection', 'created at', 'updated at',
];

/** In the order they were made. */
export async function listFields(db: MetNotesDB): Promise<CustomField[]> {
  return (await db.fields.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function checkName(db: MetNotesDB, text: string, ownId?: string) {
  const name = text.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Name the field');
  if (BUILT_IN.includes(name.toLowerCase())) throw new Error(`${name} is already a field`);
  const taken = (await db.fields.toArray()).find(
    (f) => f.id !== ownId && f.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error(`${taken.name} is already a field`);
  return name;
}

export function addField(db: MetNotesDB, text: string): Promise<CustomField> {
  return db.transaction('rw', db.fields, async () => {
    const field = {
      id: crypto.randomUUID(),
      name: await checkName(db, text),
      createdAt: new Date().toISOString(),
    };
    await db.fields.add(field);
    return field;
  });
}

export function renameField(db: MetNotesDB, id: string, text: string) {
  return db.transaction('rw', db.fields, async () => {
    await db.fields.update(id, { name: await checkName(db, text, id) });
  });
}

export function countWithField(db: MetNotesDB, id: string) {
  return db.people.filter((person) => Boolean(person.custom?.[id])).count();
}

/** Removes the field and its value from every person. There is no undo. */
export function deleteField(db: MetNotesDB, id: string) {
  return db.transaction('rw', db.people, db.fields, async () => {
    await db.people
      .filter((person) => Boolean(person.custom?.[id]))
      .modify((person) => {
        delete person.custom![id];
        person.updatedAt = new Date().toISOString();
      });
    await db.fields.delete(id);
  });
}
