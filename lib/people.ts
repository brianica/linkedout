import type { MetNotesDB, Person } from './db';
import { parseProfileLink, toFields, type PersonDraft } from './draft';

export function findByProfileUrl(db: MetNotesDB, profileUrl: string) {
  return db.people.where('profileUrl').equals(profileUrl).first();
}

function requireName(name: string) {
  if (!name.trim()) throw new Error('Name is required');
  return name.trim();
}

/**
 * Lays new custom values over the saved ones. Blank values are dropped, as are
 * fields deleted while the form was open. Call inside a transaction.
 */
async function mergeCustom(
  db: MetNotesDB,
  saved: Person['custom'],
  changes: Record<string, string> = {},
) {
  const known = new Set(await db.fields.toCollection().primaryKeys());
  return Object.fromEntries(
    Object.entries({ ...saved, ...changes })
      .map(([id, value]) => [id, value.trim()] as const)
      .filter(([id, value]) => value && known.has(id)),
  );
}

export function newPerson(name: string, profileUrl: string, fields: Partial<Person>): Person {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), ...fields, name, profileUrl, createdAt: now, updatedAt: now };
}

async function refuseDuplicate(db: MetNotesDB, profileUrl: string, ownId?: string) {
  const other = profileUrl ? await findByProfileUrl(db, profileUrl) : undefined;
  if (other && other.id !== ownId) {
    throw new Error(`That profile link already belongs to ${other.name}`);
  }
}

/**
 * For the profile open in the browser: adds the person, or updates them if this
 * profile is already saved. A field that isn't passed keeps its saved value.
 */
export async function savePerson(
  db: MetNotesDB,
  input: { profileUrl: string; name: string } & Partial<PersonDraft>,
): Promise<Person> {
  const name = requireName(input.name);
  const fields = toFields(input);

  // One transaction, so two quick saves can't create two records.
  return db.transaction('rw', db.people, db.fields, async () => {
    const existing = await findByProfileUrl(db, input.profileUrl);
    const person: Person = existing
      ? { ...existing, ...fields, name, updatedAt: new Date().toISOString() }
      : newPerson(name, input.profileUrl, fields);
    person.custom = await mergeCustom(db, existing?.custom, input.custom);
    await db.people.put(person);
    return person;
  });
}

/** Adds someone by hand; the profile link is optional. */
export async function createPerson(db: MetNotesDB, draft: PersonDraft): Promise<Person> {
  const person = newPerson(
    requireName(draft.name),
    parseProfileLink(draft.profileUrl),
    toFields(draft),
  );
  return db.transaction('rw', db.people, db.fields, async () => {
    await refuseDuplicate(db, person.profileUrl);
    person.custom = await mergeCustom(db, {}, draft.custom);
    await db.people.add(person);
    return person;
  });
}

export async function updatePerson(
  db: MetNotesDB,
  id: string,
  draft: PersonDraft,
): Promise<Person> {
  const changes = {
    ...toFields(draft),
    name: requireName(draft.name),
    profileUrl: parseProfileLink(draft.profileUrl),
    updatedAt: new Date().toISOString(),
  };
  return db.transaction('rw', db.people, db.fields, async () => {
    const existing = await db.people.get(id);
    if (!existing) throw new Error('This person has been deleted');
    await refuseDuplicate(db, changes.profileUrl, id);
    const person = { ...existing, ...changes };
    person.custom = await mergeCustom(db, existing.custom, draft.custom);
    await db.people.put(person);
    return person;
  });
}

/** Removes the person and their notes. There is no undo. */
export function deletePerson(db: MetNotesDB, id: string) {
  return db.transaction('rw', db.people, db.notes, async () => {
    await db.notes.where('personId').equals(id).delete();
    await db.people.delete(id);
  });
}
