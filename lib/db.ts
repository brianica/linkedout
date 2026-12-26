import { Dexie, type EntityTable } from 'dexie';

export interface Person {
  id: string;
  name: string;
  /** Canonical LinkedIn link, or '' for someone added without one. */
  profileUrl: string;
  // Optional: records saved by earlier versions don't have these.
  headline?: string;
  company?: string;
  /** From their profile, to suggest groups. Not synced to the Sheet. */
  schools?: string[];
  employers?: string[];
  title?: string;
  /** YYYY-MM-DD: when you connected on LinkedIn. */
  connectedOn?: string;
  /** 'yes' or 'no'; see connectionOf for people without it. */
  connection?: string;
  location?: string;
  /** YYYY-MM-DD; see addedOnOf for people without it. */
  addedOn?: string;
  /** YYYY-MM-DD */
  metOn?: string;
  metWhere?: string;
  emails?: string[];
  phone?: string;
  /** Values of the user's own fields, keyed by CustomField id. */
  custom?: Record<string, string>;
  groupIds?: string[];
  /** A small JPEG as a data URL. */
  photo?: string;
  /** 'linkedin' or 'upload': a refresh never replaces an uploaded photo. */
  photoSource?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  personId: string;
  /** The day the note is about, as YYYY-MM-DD in local time. */
  date: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
}

/** A field the user made up; every person has it, filled in or not. */
export interface CustomField {
  id: string;
  name: string;
  createdAt: string;
}

/** Something removed because its row was deleted in the Sheet; can be restored. */
export interface TrashEntry {
  id: string;
  deletedAt: string;
  person?: Person;
  /** The person's notes, or the single note that was removed. */
  notes: Note[];
}

/** The extension's own bookkeeping, such as which Sheet it writes to. */
export interface Meta {
  key: string;
  value: unknown;
}

export class MetNotesDB extends Dexie {
  people!: EntityTable<Person, 'id'>;
  notes!: EntityTable<Note, 'id'>;
  groups!: EntityTable<Group, 'id'>;
  fields!: EntityTable<CustomField, 'id'>;
  meta!: EntityTable<Meta, 'key'>;
  trash!: EntityTable<TrashEntry, 'id'>;

  // The default name predates MetNotes. Changing it would hide everything already saved.
  constructor(name = 'linkedout') {
    super(name);
    // Never edit a released version: add a new one, so saved data is upgraded.
    this.version(1).stores({ people: 'id, profileUrl, name' });
    this.version(2).stores({
      people: 'id, profileUrl, name, *groupIds',
      notes: 'id, personId',
      groups: 'id, name',
    });
    // WeChat ID stopped being built in: keep what was typed as a custom field.
    this.version(3)
      .stores({ fields: 'id' })
      .upgrade(async (tx) => {
        const field = { id: crypto.randomUUID(), name: 'WeChat ID', createdAt: new Date().toISOString() };
        let used = false;
        await tx
          .table('people')
          .toCollection()
          .modify((person) => {
            if (person.wechatId) {
              person.custom = { ...person.custom, [field.id]: person.wechatId };
              used = true;
            }
            delete person.wechatId;
          });
        if (used) await tx.table('fields').add(field);
      });
    this.version(4).stores({ meta: 'key' });
    this.version(5).stores({ trash: 'id' });
    // "Connection" became built in: a field of that name would clash with it.
    this.version(6).upgrade((tx) =>
      tx
        .table('fields')
        .toCollection()
        .modify((field) => {
          if (field.name.toLowerCase() === 'connection') field.name = 'Connection (mine)';
        }),
    );
    // Likewise "Added on".
    this.version(7).upgrade((tx) =>
      tx
        .table('fields')
        .toCollection()
        .modify((field) => {
          if (field.name.toLowerCase() === 'added on') field.name = 'Added on (mine)';
        }),
    );
  }
}

export const db = new MetNotesDB();
