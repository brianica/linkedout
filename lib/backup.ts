import type { CustomField, Group, MetNotesDB, Note, Person } from './db';
import { BUILT_IN } from './fields';
import { normalizeProfileUrl } from './profile-url';
import { oneAtATime } from './sync';

export interface Backup {
  app: 'metnotes';
  version: 1;
  exportedAt: string;
  people: Person[];
  notes: Note[];
  groups: Group[];
  fields: CustomField[];
}

/** Everything you saved, photos included. */
export function makeBackup(db: MetNotesDB): Promise<Backup> {
  return db.transaction('r', [db.people, db.notes, db.groups, db.fields], async () => ({
    app: 'metnotes',
    version: 1,
    exportedAt: new Date().toISOString(),
    people: await db.people.toArray(),
    notes: await db.notes.toArray(),
    groups: await db.groups.toArray(),
    fields: await db.fields.toArray(),
  }));
}

// A backup is a file anyone could have edited, so only what is expected, in the
// shape expected, is taken from it.
type Raw = Record<string, unknown>;
const record = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const texts = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const date = (value: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(text(value)) ? text(value) : '');
const time = (value: unknown) =>
  /^\d{4}-\d{2}-\d{2}T/.test(text(value)) ? text(value) : new Date().toISOString();
const required = (value: unknown) => {
  if (!text(value).trim()) throw new Error('This backup file is damaged');
  return text(value).trim();
};

function readPerson(value: unknown): Person {
  const raw = record(value);
  const person: Person = {
    id: required(raw.id),
    name: required(raw.name),
    profileUrl: normalizeProfileUrl(text(raw.profileUrl)) ?? '',
    createdAt: time(raw.createdAt),
    updatedAt: time(raw.updatedAt),
  };
  for (const key of ['headline', 'company', 'title', 'location', 'metWhere', 'phone'] as const) {
    if (text(raw[key])) person[key] = text(raw[key]);
  }
  for (const key of ['connectedOn', 'addedOn', 'metOn'] as const) {
    if (date(raw[key])) person[key] = date(raw[key]);
  }
  for (const key of ['emails', 'schools', 'employers', 'groupIds'] as const) {
    if (texts(raw[key]).length) person[key] = texts(raw[key]);
  }
  if (raw.connection === 'yes' || raw.connection === 'no') person.connection = raw.connection;
  const custom = Object.entries(record(raw.custom)).filter(([, v]) => text(v));
  if (custom.length) person.custom = Object.fromEntries(custom) as Record<string, string>;
  // Only a picture held in the file itself, never a link to fetch.
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(text(raw.photo))) {
    person.photo = text(raw.photo);
    person.photoSource = text(raw.photoSource);
  }
  return person;
}

export function readBackup(json: string): Backup {
  let raw: Raw;
  try {
    raw = record(JSON.parse(json));
  } catch {
    raw = {};
  }
  // 'linkedout' is what backups made under the earlier name say.
  if ((raw.app !== 'metnotes' && raw.app !== 'linkedout') || raw.version !== 1) {
    throw new Error("This isn't a MetNotes backup file");
  }
  const list = (value: unknown) => {
    if (!Array.isArray(value)) throw new Error('This backup file is damaged');
    return value.map(record);
  };
  return {
    app: 'metnotes',
    version: 1,
    exportedAt: time(raw.exportedAt),
    people: list(raw.people).map(readPerson),
    notes: list(raw.notes).map((n) => ({
      id: required(n.id),
      personId: required(n.personId),
      date: date(n.date) || time(n.createdAt).slice(0, 10),
      text: required(n.text),
      createdAt: time(n.createdAt),
      updatedAt: time(n.updatedAt),
    })),
    groups: list(raw.groups).map((g) => ({
      id: required(g.id),
      // A group name can't contain a comma.
      name: required(g.name).replaceAll(',', ' '),
      description: text(g.description),
    })),
    fields: list(raw.fields).map((f) => {
      const name = required(f.name);
      return {
        id: required(f.id),
        name: BUILT_IN.includes(name.toLowerCase()) ? `${name} (mine)` : name,
        createdAt: time(f.createdAt),
      };
    }),
  };
}

/**
 * Adds what the backup has and this browser doesn't. Nothing already here is
 * changed, so restoring an old file can't undo newer edits.
 */
export function restoreBackup(db: MetNotesDB, backup: Backup) {
  return db.transaction('rw', [db.people, db.notes, db.groups, db.fields], async () => {
    // A field or group made again has a new id: match it by name too.
    const matchByName = async <T extends { id: string; name: string }>(
      saved: T[],
      incoming: T[],
      add: (item: T) => Promise<unknown>,
    ) => {
      const ids = new Map<string, string>();
      for (const item of incoming) {
        const same =
          saved.find((s) => s.id === item.id) ??
          saved.find((s) => s.name.toLowerCase() === item.name.toLowerCase());
        if (same) ids.set(item.id, same.id);
        else {
          await add(item);
          saved.push(item);
        }
      }
      return (id: string) => ids.get(id) ?? id;
    };
    const fieldId = await matchByName(await db.fields.toArray(), backup.fields, (f) =>
      db.fields.add(f),
    );
    const groupId = await matchByName(await db.groups.toArray(), backup.groups, (g) =>
      db.groups.add(g),
    );

    let people = 0;
    const personIds = new Map<string, string>();
    for (const person of backup.people) {
      const same =
        (await db.people.get(person.id)) ??
        (person.profileUrl
          ? await db.people.where('profileUrl').equals(person.profileUrl).first()
          : undefined);
      if (same) {
        personIds.set(person.id, same.id);
        continue;
      }
      await db.people.add({
        ...person,
        ...(person.groupIds && { groupIds: person.groupIds.map(groupId) }),
        ...(person.custom && {
          custom: Object.fromEntries(
            Object.entries(person.custom).map(([id, value]) => [fieldId(id), value]),
          ),
        }),
      });
      people++;
    }

    let notes = 0;
    for (const note of backup.notes) {
      const personId = personIds.get(note.personId) ?? note.personId;
      if (!(await db.people.get(personId)) || (await db.notes.get(note.id))) continue;
      const theirs = await db.notes.where('personId').equals(personId).toArray();
      if (theirs.some((n) => n.date === note.date && n.text === note.text)) continue;
      await db.notes.add({ ...note, personId });
      notes++;
    }
    return { people, notes };
  });
}

/**
 * Empties this browser's copy, including the link to a Google Sheet, which
 * itself stays in Drive. Waits for a sync in progress, which would otherwise
 * carry the emptiness to the Sheet.
 */
export function deleteEverything(db: MetNotesDB) {
  return oneAtATime(() =>
    db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) await table.clear();
    }),
  );
}
