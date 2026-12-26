import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteEverything, makeBackup, readBackup, restoreBackup } from '../lib/backup';
import { MetNotesDB } from '../lib/db';
import { addField } from '../lib/fields';
import { addToGroup } from '../lib/groups';
import { addNote } from '../lib/notes';
import { savePerson } from '../lib/people';

const profileUrl = 'https://www.linkedin.com/in/jane-doe';
const photo = 'data:image/jpeg;base64,AA==';
let db: MetNotesDB;
let other: MetNotesDB;
beforeEach(() => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
  other = new MetNotesDB(`test-${crypto.randomUUID()}`);
});
afterEach(() => Promise.all([db.delete(), other.delete()]));

/** One person with something of every kind. */
async function fill(target: MetNotesDB) {
  const field = await addField(target, 'WeChat ID');
  const { id } = await savePerson(target, {
    profileUrl,
    name: 'Jane Doe',
    metWhere: 'Trade fair',
    metOn: '2025-05-01',
    emails: 'jane@x.com',
    photo,
    photoSource: 'upload',
    custom: { [field.id]: 'jd' },
  });
  await addToGroup(target, id, 'Investors');
  await addNote(target, id, { date: '2025-05-01', text: 'Wants a demo' });
}
const everything = async (target: MetNotesDB) => {
  const { exportedAt, ...backup } = await makeBackup(target);
  return backup;
};
const file = async (target: MetNotesDB) => readBackup(JSON.stringify(await makeBackup(target)));

describe('backup', () => {
  it('brings everything back into an empty browser', async () => {
    await fill(db);
    expect(await restoreBackup(other, await file(db))).toEqual({ people: 1, notes: 1 });
    expect(await everything(other)).toEqual(await everything(db));
  });

  it('changes nothing that is already there, however often it is restored', async () => {
    await fill(db);
    const backup = await file(db);
    await savePerson(db, { profileUrl, name: 'Jane D', metWhere: 'Changed since' });
    const before = await everything(db);
    expect(await restoreBackup(db, backup)).toEqual({ people: 0, notes: 0 });
    expect(await everything(db)).toEqual(before);
  });

  it('merges with the same person, group and field saved separately', async () => {
    await fill(db);
    await fill(other);
    await addNote(other, (await other.people.toArray())[0]!.id, {
      date: '2025-06-01',
      text: 'Only here',
    });
    expect(await restoreBackup(db, await file(other))).toEqual({ people: 0, notes: 1 });
    expect(await db.people.count()).toBe(1);
    expect(await db.groups.count()).toBe(1);
    expect(await db.fields.count()).toBe(1);
  });

  it('refuses other files and takes nothing odd from an edited one', async () => {
    const old = JSON.stringify({ ...(await makeBackup(db)), app: 'linkedout' });
    expect(readBackup(old).app).toBe('metnotes');
    expect(() => readBackup('name,email')).toThrow("isn't a MetNotes backup");
    expect(() => readBackup('{"app":"metnotes","version":1}')).toThrow('damaged');
    const [person] = readBackup(
      JSON.stringify({
        app: 'metnotes',
        version: 1,
        people: [
          {
            id: '1',
            name: 'Eve',
            profileUrl: 'javascript:alert(1)',
            photo: 'https://tracker.example/p.png',
            metOn: 'yesterday',
            extra: 'x',
          },
        ],
        notes: [],
        groups: [],
        fields: [],
      }),
    ).people;
    expect(person).toEqual({
      id: '1',
      name: 'Eve',
      profileUrl: '',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it('deletes everything', async () => {
    await fill(db);
    await db.meta.put({ key: 'connected', value: 'sheet' });
    await deleteEverything(db);
    for (const table of db.tables) expect(await table.count()).toBe(0);
  });
});
