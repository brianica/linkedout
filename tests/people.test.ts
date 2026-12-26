import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MetNotesDB } from '../lib/db';
import { findByProfileUrl, savePerson } from '../lib/people';

const profileUrl = 'https://www.linkedin.com/in/jane-doe';
let db: MetNotesDB;

beforeEach(() => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
});
afterEach(() => db.delete());

describe('savePerson', () => {
  it('saves a trimmed name that is still there after reopening', async () => {
    await savePerson(db, { profileUrl, name: '  Jane Doe ' });
    db.close();
    await db.open();
    expect((await findByProfileUrl(db, profileUrl))?.name).toBe('Jane Doe');
  });

  it('renames instead of duplicating', async () => {
    const first = await savePerson(db, { profileUrl, name: 'Jane' });
    const second = await savePerson(db, { profileUrl, name: 'Jane Doe' });
    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    expect(await db.people.count()).toBe(1);
  });

  it('keeps one record when two saves race', async () => {
    await Promise.all([
      savePerson(db, { profileUrl, name: 'Jane' }),
      savePerson(db, { profileUrl, name: 'Jane' }),
    ]);
    expect(await db.people.count()).toBe(1);
  });

  it('keeps details that are not passed and clears empty ones', async () => {
    await savePerson(db, { profileUrl, name: 'Jane', company: ' Acme ', location: 'Oslo' });
    const updated = await savePerson(db, { profileUrl, name: 'Jane', location: '' });
    expect(updated.company).toBe('Acme');
    expect(updated.location).toBe('');
  });

  it('refuses a blank name', async () => {
    await expect(savePerson(db, { profileUrl, name: '   ' })).rejects.toThrow('Name');
  });
});
