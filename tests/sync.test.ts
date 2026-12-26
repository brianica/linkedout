import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MetNotesDB } from '../lib/db';
import { toDraft } from '../lib/draft';
import { addField, listFields } from '../lib/fields';
import { GoogleError, type Request } from '../lib/google';
import { addToGroup, groupsOf, listGroups, renameGroup } from '../lib/groups';
import { addNote } from '../lib/notes';
import { createPerson, deletePerson, updatePerson } from '../lib/people';
import {
  connect,
  connectedSheet,
  disconnect,
  lastConflicts,
  syncNow,
  syncStatus,
} from '../lib/sync';
import { restore } from '../lib/trash';
// @ts-expect-error plain JavaScript, shared with the browser test
import { fakeGoogle } from './support/fake-google.mjs';

let db: MetNotesDB;
let google: ReturnType<typeof fakeGoogle>;
let failWrites = false;
const extra: MetNotesDB[] = [];
const request: Request = async (url, init) => {
  if (failWrites && url.endsWith(':batchUpdate')) throw new GoogleError(500, 'Backend error');
  try {
    return google.handle(url, init);
  } catch (error) {
    const { status, message } = error as { status: number; message: string };
    throw new GoogleError(status, message);
  }
};
const newDatabase = () => {
  const database = new MetNotesDB(`test-${crypto.randomUUID()}`);
  extra.push(database);
  return database;
};

beforeEach(() => {
  db = newDatabase();
  google = fakeGoogle();
  failWrites = false;
});
afterEach(async () => {
  await Promise.all(extra.splice(0).map((d) => d.delete()));
});

const draft = (changes: object) => ({ ...toDraft(), ...changes });
const add = (name: string, changes: object = {}, database = db) =>
  createPerson(database, draft({ name, ...changes }));
const url = (slug: string) => `https://www.linkedin.com/in/${slug}`;
const person = async (name: string, database = db) =>
  (await database.people.toArray()).find((p) => p.name === name)!;
const people = async (database = db) => (await database.people.toArray()).map((p) => p.name).sort();

// Looking at and editing the fake Sheet the way someone would.
const sheetId = async () => (await connectedSheet(db))!;
const cells = async (tab: string): Promise<string[][]> => google.tab(await sheetId(), tab).cells;
const column = async (tab: string, name: string) => {
  const rows = await cells(tab);
  const at = rows[0]!.indexOf(name);
  return rows.slice(1).map((row) => row[at] ?? '');
};
const rowOf = async (name: string) => (await column('People', 'Name')).indexOf(name) + 1;
const edit = async (tab: string, row: number, name: string, value: string) => {
  const rows = await cells(tab);
  rows[row]![rows[0]!.indexOf(name)] = value;
};
const addRow = async (tab: string, values: Record<string, string>) => {
  const rows = await cells(tab);
  rows.push(rows[0]!.map((header) => values[header] ?? ''));
};
const removeRow = async (tab: string, row: number) => (await cells(tab)).splice(row, 1);
const writes = () => google.calls.filter((c: string) => c.endsWith(':batchUpdate')).length;

describe('first copy', () => {
  it('writes everything, as text, without photos', async () => {
    const field = await addField(db, 'WeChat');
    const jane = await add('Jane', {
      phone: '+47 1',
      photo: 'data:image/jpeg;base64,AAAA',
      custom: { [field.id]: 'j_w' },
    });
    await addToGroup(db, jane.id, 'Investors');
    await addNote(db, jane.id, { date: '2026-01-02', text: '=1+1' });
    await connect(db, request);

    expect(await column('People', 'Groups')).toEqual(['Investors']);
    expect(await column('People', 'WeChat')).toEqual(['j_w']);
    expect(await column('Notes', 'Note')).toEqual(['=1+1']);
    expect(JSON.stringify([...google.files.values()])).not.toContain('base64');
    expect((await syncStatus(db))?.state).toBe('ok');
  });

  it('does not write again when nothing changed', async () => {
    await add('Amy');
    await connect(db, request);
    const before = writes();
    await syncNow(db, request);
    expect(writes()).toBe(before);
  });
});

describe('sync rules', () => {
  it('copies a change made on one side to the other', async () => {
    await add('Amy', { company: 'Acme' });
    await add('Bo');
    await connect(db, request);
    await edit('People', await rowOf('Amy'), 'Company', 'Globex');
    await edit('People', await rowOf('Amy'), 'Emails', 'amy@x.com');
    await updatePerson(db, (await person('Bo')).id, draft({ name: 'Bo', phone: '123' }));
    await syncNow(db, request);

    expect(await person('Amy')).toMatchObject({ company: 'Globex', emails: ['amy@x.com'] });
    expect((await column('People', 'Phone'))[(await rowOf('Bo')) - 1]).toBe('123');
    expect((await column('People', 'Company'))[(await rowOf('Amy')) - 1]).toBe('Globex');
  });

  it('keeps the extension value when both changed, and logs the other', async () => {
    const amy = await add('Amy', { company: 'Acme' });
    await connect(db, request);
    await edit('People', 1, 'Company', 'From the Sheet');
    await updatePerson(db, amy.id, draft({ name: 'Amy', company: 'From here' }));
    await syncNow(db, request);

    expect((await person('Amy')).company).toBe('From here');
    expect(await column('People', 'Company')).toEqual(['From here']);
    expect((await cells('Conflicts'))[1]!.slice(1, 5)).toEqual(
      ['People', 'Amy', 'Company', 'From the Sheet'],
    );
    await syncNow(db, request);
    expect((await lastConflicts(db))?.count).toBe(1);
  });

  it('merges changes to different fields of one person', async () => {
    const amy = await add('Amy');
    await connect(db, request);
    await edit('People', 1, 'Company', 'Acme');
    await updatePerson(db, amy.id, draft({ name: 'Amy', phone: '1' }));
    await syncNow(db, request);
    expect(await person('Amy')).toMatchObject({ company: 'Acme', phone: '1' });
  });

  it('gives a row added by hand an id and imports it, with its note', async () => {
    await add('Amy');
    await connect(db, request);
    await addRow('People', { Name: 'Hand Typed', Groups: 'Friends', 'Met on': '2026-05-01' });
    await addRow('Notes', { Person: 'Hand Typed', Note: 'typed in the Sheet' });
    await syncNow(db, request);

    const added = await person('Hand Typed');
    expect((await column('People', 'id'))[1]).toBe(added.id);
    expect(added.metOn).toBe('2026-05-01');
    expect((await groupsOf(db, added.id)).map((g) => g.name)).toEqual(['Friends']);
    expect((await db.notes.toArray())[0]).toMatchObject({ personId: added.id, text: 'typed in the Sheet' });
    await syncNow(db, request);
    expect(await db.people.count()).toBe(2);
  });

  it('leaves a half-typed row where it is', async () => {
    await add('Amy');
    await connect(db, request);
    await addRow('People', { Phone: '555' });
    await add('Bo');
    await syncNow(db, request);
    expect(await people()).toEqual(['Amy', 'Bo']);
    expect(await column('People', 'Phone')).toEqual(['', '555', '']);
  });

  it('turns a new column into a new field', async () => {
    await add('Amy');
    await connect(db, request);
    const rows = await cells('People');
    rows[0]!.push('Hometown');
    rows[1]!.push('Oslo');
    await syncNow(db, request);
    const [field] = await listFields(db);
    expect(field?.name).toBe('Hometown');
    expect((await person('Amy')).custom).toEqual({ [field!.id]: 'Oslo' });
  });

  it('keeps your own columns on other tabs, and cells without a heading', async () => {
    const amy = await add('Amy');
    await addNote(db, amy.id, { date: '2026-01-01', text: 'hi' });
    await connect(db, request);
    const notes = await cells('Notes');
    notes[0]!.push('Follow up');
    notes[1]!.push('call in May');
    const rows = await cells('People');
    rows[1]![rows[0]!.length + 1] = 'stray';
    await add('Bo');
    await syncNow(db, request);
    await addNote(db, amy.id, { date: '2026-01-02', text: 'again' });
    await syncNow(db, request);

    expect(await column('Notes', 'Follow up')).toEqual(['call in May', '']);
    expect((await listFields(db)).map((f) => f.name)).toEqual([expect.stringMatching(/^Column \d+$/)]);
    expect(Object.values((await person('Amy')).custom ?? {})).toEqual(['stray']);
  });

  it('moves a row deleted in the Sheet to a trash it can come back from', async () => {
    const amy = await add('Amy');
    await add('Bo');
    await addNote(db, amy.id, { date: '2026-01-01', text: 'keep me' });
    await connect(db, request);
    await removeRow('People', await rowOf('Amy'));
    await syncNow(db, request);

    expect(await people()).toEqual(['Bo']);
    expect(await column('Notes', 'Note')).toEqual([]);
    expect(await db.trash.toArray()).toMatchObject([{ person: { name: 'Amy' }, notes: [{ text: 'keep me' }] }]);

    await restore(db, amy.id);
    await syncNow(db, request);
    expect(await column('People', 'Name')).toContain('Amy');
    expect(await column('Notes', 'Note')).toEqual(['keep me']);
  });

  it('keeps someone edited here after their row was deleted', async () => {
    const amy = await add('Amy');
    await add('Bo');
    await connect(db, request);
    await removeRow('People', await rowOf('Amy'));
    await updatePerson(db, amy.id, draft({ name: 'Amy', phone: '1' }));
    await syncNow(db, request);
    expect(await people()).toEqual(['Amy', 'Bo']);
    expect(await column('People', 'Name')).toContain('Amy');
  });

  it('stops and asks when many rows are missing at once', async () => {
    for (let i = 0; i < 8; i++) await add(`P${i}`);
    await connect(db, request);
    (await cells('People')).splice(1);
    await syncNow(db, request);
    expect(await syncStatus(db)).toMatchObject({ state: 'missing' });
    expect(await db.people.count()).toBe(8);
    expect(await column('People', 'Name')).toEqual([]);

    await syncNow(db, request, { missing: 'restore' });
    expect(await column('People', 'Name')).toHaveLength(8);

    (await cells('People')).splice(1);
    await syncNow(db, request, { missing: 'delete' });
    expect([await db.people.count(), await db.trash.count()]).toEqual([0, 8]);
  });

  it('imports a second row with the same profile link, for you to merge', async () => {
    await add('Amy', { profileUrl: url('amy') });
    await connect(db, request);
    await addRow('People', { Name: 'Amy again', 'Profile URL': url('amy') });
    await syncNow(db, request);
    expect((await db.people.where('profileUrl').equals(url('amy')).toArray()).length).toBe(2);
  });

  it('is not upset by sorting the Sheet, and keeps the order', async () => {
    await add('Amy');
    await add('Bo');
    await connect(db, request);
    const rows = await cells('People');
    [rows[1], rows[2]] = [rows[2]!, rows[1]!];
    const sorted = await column('People', 'Name');
    const before = writes();
    await syncNow(db, request);
    expect(writes()).toBe(before);
    await add('Cy');
    await syncNow(db, request);
    expect(await column('People', 'Name')).toEqual([...sorted, 'Cy']);
  });

  it('does not accept a bad value, and logs it', async () => {
    await add('Amy', { emails: 'a@x.com' });
    await connect(db, request);
    await edit('People', 1, 'Emails', 'not an email');
    await edit('People', 1, 'Name', '');
    await syncNow(db, request);
    expect(await person('Amy')).toMatchObject({ emails: ['a@x.com'] });
    expect(await column('People', 'Name')).toEqual(['Amy']);
    expect((await cells('Conflicts')).slice(1)).toHaveLength(2);
  });

  it('edits and deletes notes from the Sheet', async () => {
    const amy = await add('Amy');
    await addNote(db, amy.id, { date: '2026-01-01', text: 'one' });
    await addNote(db, amy.id, { date: '2026-01-02', text: 'two' });
    await addNote(db, amy.id, { date: '2026-01-03', text: 'three' });
    await connect(db, request);
    await edit('Notes', 1, 'Note', 'ONE');
    await removeRow('Notes', 2);
    await syncNow(db, request);
    expect((await db.notes.toArray()).map((n) => n.text).sort()).toEqual(['ONE', 'three']);
    expect(await db.trash.count()).toBe(1);
  });

  it('renames a group from either side', async () => {
    const amy = await add('Amy');
    const group = await addToGroup(db, amy.id, 'Invstors');
    await connect(db, request);
    await edit('Groups', 1, 'Name', 'Investors');
    await syncNow(db, request);
    expect((await listGroups(db)).map((g) => g.name)).toEqual(['Investors']);
    expect(await column('People', 'Groups')).toEqual(['Investors']);

    await renameGroup(db, group.id, 'Angels');
    await syncNow(db, request);
    expect(await column('People', 'Groups')).toEqual(['Angels']);
    expect(await column('Groups', 'Name')).toEqual(['Angels']);
  });
});

describe('connection column', () => {
  // By name: two people made in the same millisecond can be in either order.
  const connections = async () => {
    const values = await column('People', 'Connection');
    return Object.fromEntries((await column('People', 'Name')).map((n, i) => [n, values[i]]));
  };

  it('goes both ways and is added to an older Sheet', async () => {
    await add('Amy', { connectedOn: '2024-01-01' });
    await add('Bo');
    await connect(db, request);
    expect(await connections()).toEqual({ Amy: 'Yes', Bo: '' });
    await edit('People', await rowOf('Bo'), 'Connection', 'no');
    await syncNow(db, request);
    expect((await person('Bo')).connection).toBe('no');
    expect(await connections()).toEqual({ Amy: 'Yes', Bo: 'No' });

    // A Sheet written before the column existed.
    const rows = await cells('People');
    const at = rows[0]!.indexOf('Connection');
    rows.forEach((row) => row.splice(at, 1));
    await syncNow(db, request);
    expect(await connections()).toEqual({ Amy: 'Yes', Bo: 'No' });
    expect(await listFields(db)).toEqual([]);
  });
});

describe('two computers sharing a Sheet', () => {
  const share = async () => {
    const second = newDatabase();
    await connect(second, request, await sheetId());
    return second;
  };

  it('restores everything onto an empty one', async () => {
    const amy = await add('Amy', { company: 'Acme' });
    await addToGroup(db, amy.id, 'Friends');
    await addNote(db, amy.id, { date: '2026-01-01', text: 'hi' });
    await connect(db, request);
    const second = await share();
    expect(await person('Amy', second)).toMatchObject({ id: amy.id, company: 'Acme' });
    expect(await second.notes.count()).toBe(1);
    expect((await groupsOf(second, amy.id)).map((g) => g.name)).toEqual(['Friends']);
  });

  it('does not double someone both had already saved', async () => {
    const amy = await add('Amy', { profileUrl: url('amy'), company: 'Acme' });
    await addToGroup(db, amy.id, 'Friends');
    await connect(db, request);
    const second = newDatabase();
    const theirs = await add('Amy', { profileUrl: url('amy'), phone: '1' }, second);
    await addToGroup(second, theirs.id, 'friends');
    await addNote(second, theirs.id, { date: '2026-01-01', text: 'from the laptop' });
    await connect(second, request, await sheetId());
    await syncNow(db, request);

    for (const database of [db, second]) {
      expect(await database.people.count()).toBe(1);
      expect(await database.groups.count()).toBe(1);
      expect(await person('Amy', database)).toMatchObject({ id: amy.id, company: 'Acme', phone: '1' });
      expect((await database.notes.toArray())[0]?.personId).toBe(amy.id);
    }
  });

  it('passes changes, fields and deletions across, then goes quiet', async () => {
    const amy = await add('Amy');
    await add('Bo');
    await connect(db, request);
    const second = await share();
    const field = await addField(db, 'WeChat');
    await updatePerson(db, amy.id, draft({ name: 'Amy', custom: { [field.id]: 'amy_w' } }));
    await deletePerson(db, (await person('Bo')).id);
    await syncNow(db, request);
    await syncNow(second, request);

    expect(await people(second)).toEqual(['Amy']);
    expect((await listFields(second)).map((f) => f.id)).toEqual([field.id]);
    expect((await person('Amy', second)).custom).toEqual({ [field.id]: 'amy_w' });
    const before = writes();
    await syncNow(db, request);
    await syncNow(second, request);
    await syncNow(db, request);
    expect(writes()).toBe(before);
  });
});

describe('when things go wrong', () => {
  it('leaves both sides alone after a failed write, then catches up', async () => {
    await add('Amy');
    await connect(db, request);
    await addRow('People', { Name: 'Typed' });
    await add('Bo');
    failWrites = true;
    await syncNow(db, request);
    expect(await syncStatus(db)).toMatchObject({ state: 'error', message: 'Backend error' });
    expect(await people()).toEqual(['Amy', 'Bo']);
    failWrites = false;
    await syncNow(db, request);
    expect(await people()).toEqual(['Amy', 'Bo', 'Typed']);
  });

  it('refuses to guess if the id column is gone', async () => {
    await add('Amy');
    await connect(db, request);
    (await cells('People'))[0]![0] = 'ident';
    await syncNow(db, request);
    expect((await syncStatus(db))?.message).toContain('id column');
    expect(await db.people.count()).toBe(1);
  });

  it('puts a removed tab back without deleting anything', async () => {
    const amy = await add('Amy');
    await addNote(db, amy.id, { date: '2026-01-01', text: 'hi' });
    await connect(db, request);
    const file = google.files.get(await sheetId());
    file.tabs = file.tabs.filter((t: { title: string }) => t.title !== 'Notes');
    await syncNow(db, request);
    expect(await column('Notes', 'Note')).toEqual(['hi']);
  });

  it('reports a binned Sheet', async () => {
    await add('Amy');
    await connect(db, request);
    google.files.get(await sheetId()).trashed = true;
    await syncNow(db, request);
    expect((await syncStatus(db))?.state).toBe('gone');
  });

  it('reuses its Sheet after disconnecting, keeping edits made meanwhile', async () => {
    await add('Amy');
    await connect(db, request);
    const id = await sheetId();
    await disconnect(db);
    await edit_(id);
    await connect(db, request);
    expect(await sheetId()).toBe(id);
    expect((await person('Amy')).company).toBe('While away');
  });
  const edit_ = async (id: string) => {
    const rows = google.tab(id, 'People').cells;
    rows[1][rows[0].indexOf('Company')] = 'While away';
  };
});

describe('upgrading from one-way sync', () => {
  async function pretendOneWay() {
    // What the one-way version stored: a fingerprint of the Sheet, no base.
    const { readSheet } = await import('../lib/sheets');
    const raw = (await readSheet(request, await sheetId())).raw;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    const sheet = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await db.meta.put({ key: 'written', value: { sheetId: await sheetId(), data: 'x', sheet } });
  }

  it('sends deletions made before the upgrade instead of bringing people back', async () => {
    await add('Amy');
    const bo = await add('Bo');
    await connect(db, request);
    await pretendOneWay();
    await deletePerson(db, bo.id);
    await syncNow(db, request);
    expect(await people()).toEqual(['Amy']);
    expect(await column('People', 'Name')).toEqual(['Amy']);
  });
});
