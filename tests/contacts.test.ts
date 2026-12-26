import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MetNotesDB } from '../lib/db';
import { isChanged, mergeDraft, parseEmails, parseProfileLink, toDraft } from '../lib/draft';
import { addToGroup, deleteGroup, listGroups, renameGroup } from '../lib/groups';
import { addNote } from '../lib/notes';
import { localDate } from '../lib/format';
import { createPerson, deletePerson, savePerson, updatePerson } from '../lib/people';
import { searchPeople } from '../lib/search';

let db: MetNotesDB;
beforeEach(() => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
});
afterEach(() => db.delete());

const draft = (changes: Partial<ReturnType<typeof toDraft>>) => ({ ...toDraft(), ...changes });
const profileUrl = 'https://www.linkedin.com/in/jane-doe';

describe('fields', () => {
  it('stores the meeting and contact fields', async () => {
    const person = await savePerson(db, {
      profileUrl,
      name: 'Jane',
      metOn: '2026-03-04',
      metWhere: ' Oslo meetup ',
      emails: 'a@x.com; B@y.com, a@X.com',
      phone: '+47 123',
    });
    expect(person).toMatchObject({
      metOn: '2026-03-04',
      metWhere: 'Oslo meetup',
      emails: ['a@X.com', 'B@y.com'],
      phone: '+47 123',
    });
    expect(toDraft(person).emails).toBe('a@X.com, B@y.com');
  });

  it('keeps an added date you choose, else the day the record was made', async () => {
    const jane = await savePerson(db, { profileUrl, name: 'Jane' });
    expect(toDraft(jane).addedOn).toBe(localDate(new Date(jane.createdAt)));
    const moved = await savePerson(db, { profileUrl, name: 'Jane', addedOn: '2025-02-03' });
    expect(toDraft(moved).addedOn).toBe('2025-02-03');
  });

  it('rejects a bad email or link', () => {
    expect(() => parseEmails('jane at x.com')).toThrow('email');
    expect(() => parseProfileLink('https://example.com/jane')).toThrow('LinkedIn');
    expect(parseProfileLink('linkedin.com/in/Jane-Doe/')).toBe(profileUrl);
    expect(parseProfileLink('  ')).toBe('');
  });

  it('keeps edited fields when the saved record changes', () => {
    const base = draft({ name: 'Jane', phone: '1' });
    const merged = mergeDraft(base, { ...base, phone: '2' }, { ...base, name: 'Jane D', phone: '3' });
    expect(merged).toMatchObject({ name: 'Jane D', phone: '2' });
    expect(isChanged(base, base)).toBe(false);
  });
});

describe('by hand', () => {
  it('adds several people without a profile link', async () => {
    await createPerson(db, draft({ name: 'A' }));
    await createPerson(db, draft({ name: 'B' }));
    expect(await db.people.count()).toBe(2);
  });

  it('refuses two people with the same link', async () => {
    await createPerson(db, draft({ name: 'Jane', profileUrl }));
    await expect(createPerson(db, draft({ name: 'Other', profileUrl }))).rejects.toThrow('Jane');
    const other = await createPerson(db, draft({ name: 'Other' }));
    await expect(updatePerson(db, other.id, draft({ name: 'Other', profileUrl }))).rejects.toThrow(
      'Jane',
    );
  });

  it('deletes a person together with their notes only', async () => {
    const a = await createPerson(db, draft({ name: 'A' }));
    const b = await createPerson(db, draft({ name: 'B' }));
    await addNote(db, a.id, { date: '2026-01-01', text: 'a' });
    await addNote(db, b.id, { date: '2026-01-01', text: 'b' });
    await deletePerson(db, a.id);
    expect((await db.people.toArray()).map((p) => p.name)).toEqual(['B']);
    expect((await db.notes.toArray()).map((n) => n.text)).toEqual(['b']);
  });
});

describe('search and groups', () => {
  it('matches every word across details, groups and notes', async () => {
    const zoe = await createPerson(db, draft({ name: 'Zoe', company: 'Acme' }));
    const amy = await createPerson(db, draft({ name: 'Amy', phone: '555-88' }));
    await addNote(db, zoe.id, { date: '2026-01-01', text: 'talked about robotics' });
    const group = await addToGroup(db, amy.id, 'Investors');
    const find = async (query: string, groupId = '') =>
      searchPeople(
        await db.people.toArray(),
        await db.notes.toArray(),
        await listGroups(db),
        query,
        groupId,
      ).map((p) => p.name);

    expect(await find('')).toEqual(['Amy', 'Zoe']);
    expect(await find('ACME robotics')).toEqual(['Zoe']);
    expect(await find('investors')).toEqual(['Amy']);
    expect(await find('555-88')).toEqual(['Amy']);
    expect(await find('', group.id)).toEqual(['Amy']);
    expect(await find('acme', group.id)).toEqual([]);
  });

  it('filters by connection, counting a connection date as connected', async () => {
    await createPerson(db, draft({ name: 'Yes', connectedOn: '2024-01-01' }));
    await createPerson(db, draft({ name: 'No', connection: 'no', connectedOn: '2024-01-01' }));
    await createPerson(db, draft({ name: 'Unsure' }));
    const people = await db.people.toArray();
    const only = (value: string) => searchPeople(people, [], [], '', '', value).map((p) => p.name);
    expect([only('yes'), only('no'), only('unknown')]).toEqual([['Yes'], ['No'], ['Unsure']]);
    expect(only('')).toHaveLength(3);
  });

  it('renames a group, and deleting it keeps the people', async () => {
    const amy = await createPerson(db, draft({ name: 'Amy' }));
    const a = await addToGroup(db, amy.id, 'Invstors');
    const b = await addToGroup(db, amy.id, 'Friends');
    await expect(renameGroup(db, a.id, 'friends')).rejects.toThrow('already');
    await renameGroup(db, a.id, 'Investors');
    expect((await listGroups(db)).map((g) => g.name)).toEqual(['Friends', 'Investors']);
    await deleteGroup(db, a.id);
    expect((await db.people.get(amy.id))?.groupIds).toEqual([b.id]);
    expect(await listGroups(db)).toHaveLength(1);
  });
});
