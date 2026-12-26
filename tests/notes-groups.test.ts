import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MetNotesDB } from '../lib/db';
import {
  addToGroup,
  groupsOf,
  listGroups,
  removeFromGroup,
  suggestedGroups,
} from '../lib/groups';
import { addNote, deleteNote, listNotes, today, updateNote } from '../lib/notes';
import { savePerson } from '../lib/people';

const profileUrl = 'https://www.linkedin.com/in/jane-doe';
let db: MetNotesDB;
let personId: string;

beforeEach(async () => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
  personId = (await savePerson(db, { profileUrl, name: 'Jane Doe' })).id;
});
afterEach(() => db.delete());

describe('notes', () => {
  it('lists newest first', async () => {
    await addNote(db, personId, { date: '2026-01-05', text: 'older' });
    await addNote(db, personId, { date: '2026-12-01', text: '  newer  ' });
    expect((await listNotes(db, personId)).map((n) => n.text)).toEqual(['newer', 'older']);
  });

  it('can be edited and deleted', async () => {
    const note = await addNote(db, personId, { date: '2026-01-05', text: 'tpyo' });
    await updateNote(db, note.id, { date: '2026-01-06', text: 'typo' });
    expect((await listNotes(db, personId))[0]).toMatchObject({ date: '2026-01-06', text: 'typo' });
    await deleteNote(db, note.id);
    expect(await listNotes(db, personId)).toEqual([]);
  });

  it('refuses blank text, a missing date and an unsaved person', async () => {
    await expect(addNote(db, personId, { date: '2026-01-05', text: ' ' })).rejects.toThrow('Write');
    await expect(addNote(db, personId, { date: '', text: 'hi' })).rejects.toThrow('date');
    await expect(addNote(db, 'nobody', { date: '2026-01-05', text: 'hi' })).rejects.toThrow('Save');
  });

  it('dates notes by the local day', () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('groups', () => {
  it('holds a person in several groups without duplicates', async () => {
    await addToGroup(db, personId, 'Investors');
    await addToGroup(db, personId, ' investors ');
    await addToGroup(db, personId, 'Met  at a conference');
    expect((await groupsOf(db, personId)).map((g) => g.name)).toEqual([
      'Investors',
      'Met at a conference',
    ]);
    expect(await listGroups(db)).toHaveLength(2);
  });

  it('removes a person from one group only', async () => {
    const first = await addToGroup(db, personId, 'A');
    await addToGroup(db, personId, 'B');
    await removeFromGroup(db, personId, first.id);
    expect((await groupsOf(db, personId)).map((g) => g.name)).toEqual(['B']);
  });

  it('survives an edit to the person', async () => {
    await addToGroup(db, personId, 'Investors');
    await savePerson(db, { profileUrl, name: 'Jane D', company: 'Acme' });
    expect(await groupsOf(db, personId)).toHaveLength(1);
  });
});

describe('group suggestions', () => {
  it('offers employers and school until the person is in them', async () => {
    const person = await savePerson(db, {
      profileUrl,
      name: 'Jane Doe',
      company: 'Acme',
      employers: 'Acme\nInitech',
      schools: 'University of California, Berkeley',
    });
    expect(suggestedGroups(person, [])).toEqual([
      'Acme',
      'Initech',
      'University of California Berkeley',
    ]);

    await addToGroup(db, personId, 'acme');
    await addToGroup(db, personId, 'University of California Berkeley');
    await addToGroup(db, personId, 'Initech');
    const saved = await db.people.get(personId);
    expect(suggestedGroups(saved, await groupsOf(db, personId))).toEqual([]);
  });
});

describe('upgrade', () => {
  it('keeps people saved by the previous version', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({ people: 'id, profileUrl, name' });
    await old.table('people').add({ id: '1', name: 'Old Friend', profileUrl });
    old.close();

    const upgraded = new MetNotesDB(name);
    expect((await upgraded.people.get('1'))?.name).toBe('Old Friend');
    await addToGroup(upgraded, '1', 'Friends');
    expect(await groupsOf(upgraded, '1')).toHaveLength(1);
    await upgraded.delete();
  });
});
