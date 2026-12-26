import 'fake-indexeddb/auto';
import { Dexie } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MetNotesDB } from '../lib/db';
import { isChanged, mergeDraft, toDraft } from '../lib/draft';
import { addField, countWithField, deleteField, listFields, renameField } from '../lib/fields';
import { createPerson, savePerson, updatePerson } from '../lib/people';
import { searchPeople } from '../lib/search';

let db: MetNotesDB;
beforeEach(() => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
});
afterEach(() => db.delete());

const profileUrl = 'https://www.linkedin.com/in/jane-doe';

describe('custom fields', () => {
  it('refuses blank, repeated and built-in names', async () => {
    await addField(db, ' WeChat ');
    await expect(addField(db, 'wechat')).rejects.toThrow('already');
    await expect(addField(db, 'Phone')).rejects.toThrow('already');
    await expect(addField(db, ' ')).rejects.toThrow('Name');
    expect((await listFields(db)).map((f) => f.name)).toEqual(['WeChat']);
  });

  it('saves values, keeps ones not passed and clears blank ones', async () => {
    const chat = await addField(db, 'WeChat');
    const city = await addField(db, 'Hometown');
    const custom = { [chat.id]: ' jane_w ', [city.id]: 'Oslo' };
    await savePerson(db, { profileUrl, name: 'Jane', custom });
    const same = await savePerson(db, { profileUrl, name: 'Jane' });
    expect(same.custom).toEqual({ [chat.id]: 'jane_w', [city.id]: 'Oslo' });
    const cleared = await savePerson(db, { profileUrl, name: 'Jane', custom: { [city.id]: '' } });
    expect(cleared.custom).toEqual({ [chat.id]: 'jane_w' });
    const people = await db.people.toArray();
    expect(searchPeople(people, [], [], 'jane_w')).toHaveLength(1);
  });

  it('keeps values through a rename and removes them on delete', async () => {
    const field = await addField(db, 'WeChta');
    const person = await createPerson(db, { ...toDraft(), name: 'A', custom: { [field.id]: 'a1' } });
    await renameField(db, field.id, 'WeChat');
    expect(await countWithField(db, field.id)).toBe(1);
    await deleteField(db, field.id);
    expect((await db.people.get(person.id))?.custom).toEqual({});
    // A form that was open during the delete must not bring the value back.
    const draft = { ...toDraft(person), custom: { [field.id]: 'a1' } };
    expect((await updatePerson(db, person.id, draft)).custom).toEqual({});
  });

  it('counts a custom value as an edit and merges it', () => {
    const base = toDraft();
    const typed = { ...base, custom: { a: 'mine' } };
    expect(isChanged(typed, base)).toBe(true);
    expect(isChanged({ ...base, custom: { a: '' } }, base)).toBe(false);
    const saved = { ...base, custom: { a: 'theirs', b: 'new' } };
    expect(mergeDraft(base, typed, saved).custom).toEqual({ a: 'mine', b: 'new' });
  });
});

describe('upgrade from built-in WeChat ID', () => {
  async function oldDatabase(people: object[]) {
    const name = `test-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({ people: 'id, profileUrl, name' });
    old.version(2).stores({
      people: 'id, profileUrl, name, *groupIds',
      notes: 'id, personId',
      groups: 'id, name',
    });
    await old.table('people').bulkAdd(people);
    old.close();
    return new MetNotesDB(name);
  }

  it('moves typed IDs into a custom field', async () => {
    const upgraded = await oldDatabase([
      { id: '1', name: 'A', profileUrl: '', wechatId: 'a_w' },
      { id: '2', name: 'B', profileUrl: '', wechatId: '' },
    ]);
    const [field] = await listFields(upgraded);
    expect(field?.name).toBe('WeChat ID');
    expect((await upgraded.people.get('1'))?.custom).toEqual({ [field!.id]: 'a_w' });
    expect(await upgraded.people.get('2')).not.toHaveProperty('wechatId');
    await upgraded.delete();
  });

  it('adds no field if nobody had one', async () => {
    const upgraded = await oldDatabase([{ id: '1', name: 'A', profileUrl: '' }]);
    expect(await listFields(upgraded)).toEqual([]);
    await upgraded.delete();
  });
});
