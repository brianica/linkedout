import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importConnections, parseConnectedOn, readConnections } from '../lib/connections';
import { parseCsv } from '../lib/csv';
import { MetNotesDB } from '../lib/db';
import { addField } from '../lib/fields';
import { addToGroup } from '../lib/groups';
import { addNote } from '../lib/notes';
import { savePerson } from '../lib/people';

// Invented people, in the two layouts LinkedIn has used.
const preamble = `﻿Notes:\r
"When exporting your connection data, you may notice missing emails, or a ""blank"" one."\r
\r
`;
const oldExport = `${preamble}First Name,Last Name,URL,Email Address,Company,Position,Connected On\r
Jane,Doe,https://www.linkedin.com/in/jane-doe,jane@x.com,"Acme, Inc.",Engineer,12 Mar 2024\r
Wei,Zhang,https://www.linkedin.com/in/%E5%BC%A0%E4%BC%9F,,Globex,CTO,3 Jan 2023\r
Jane,Doe,https://www.linkedin.com/in/jane-doe/,,,,12 Mar 2024\r
,,,,,,05 May 2022\r
`;
const newExport = `${preamble}First Name,Last Name,URL,Connected On\r
Jane,Doe,https://www.linkedin.com/in/jane-doe,12 Mar 2024\r
`;

let db: MetNotesDB;
beforeEach(() => {
  db = new MetNotesDB(`test-${crypto.randomUUID()}`);
});
afterEach(() => db.delete());

describe('reading the file', () => {
  it('handles quotes, commas and line breaks', () => {
    expect(parseCsv('a,"b, ""c""\nd",\r\ne')).toEqual([['a', 'b, "c"\nd', ''], ['e']]);
  });

  it('finds the header after the explanation', () => {
    expect(readConnections(oldExport)[0]).toEqual({
      name: 'Jane Doe',
      profileUrl: 'https://www.linkedin.com/in/jane-doe',
      email: 'jane@x.com',
      company: 'Acme, Inc.',
      title: 'Engineer',
      connectedOn: '2024-03-12',
    });
    expect(readConnections(newExport)[0]).toMatchObject({ company: '', title: '', email: '' });
  });

  it('rejects other files', () => {
    expect(() => readConnections('name,email\nJane,j@x.com')).toThrow('Connections.csv');
  });

  it('leaves an unknown date out', () => {
    expect(parseConnectedOn('03/12/2024')).toBe('');
    expect(parseConnectedOn('5-Sep-2021')).toBe('2021-09-05');
  });
});

describe('importing', () => {
  it('imports twice without duplicates', async () => {
    const first = await importConnections(db, readConnections(oldExport));
    expect([first.added.length, first.repeated, first.unusable]).toEqual([2, 1, 1]);
    const second = await importConnections(db, readConnections(oldExport));
    expect([second.added.length, second.updated.length, second.unchanged]).toEqual([0, 0, 2]);
    expect(await db.people.count()).toBe(2);
  });

  it('fills empty fields and never overwrites typed ones', async () => {
    const profileUrl = 'https://www.linkedin.com/in/jane-doe';
    await savePerson(db, { profileUrl, name: 'Janie', company: 'Initech' });
    const plan = await importConnections(db, readConnections(oldExport));
    expect(plan.updated).toHaveLength(1);
    expect(await db.people.where('profileUrl').equals(profileUrl).first()).toMatchObject({
      name: 'Janie',
      company: 'Initech',
      title: 'Engineer',
      emails: ['jane@x.com'],
      connection: 'yes',
      connectedOn: '2024-03-12',
    });
  });

  it('leaves everything you saved yourself as it was', async () => {
    const profileUrl = 'https://www.linkedin.com/in/jane-doe';
    const field = await addField(db, 'WeChat ID');
    const { id } = await savePerson(db, {
      profileUrl,
      name: 'Janie',
      headline: 'My headline',
      location: 'Oslo',
      metOn: '2025-05-01',
      metWhere: 'Trade fair',
      addedOn: '2025-05-02',
      emails: 'mine@x.com',
      phone: '123',
      photo: 'data:image/jpeg;base64,AA==',
      photoSource: 'upload',
      custom: { [field.id]: 'jd_wechat' },
    });
    await addToGroup(db, id, 'Investors');
    await addNote(db, id, { date: '2025-05-01', text: 'Wants a demo' });
    const before = (await db.people.get(id))!;
    const notes = await db.notes.toArray();
    const groups = await db.groups.toArray();

    await importConnections(db, readConnections(oldExport));

    // Only what was empty is added: the company, title and connection.
    const { updatedAt, ...after } = (await db.people.get(id))!;
    const { updatedAt: _, ...kept } = before;
    expect(after).toEqual({
      ...kept,
      company: 'Acme, Inc.',
      title: 'Engineer',
      connectedOn: '2024-03-12',
      connection: 'yes',
    });
    expect(await db.notes.toArray()).toEqual(notes);
    expect(await db.groups.toArray()).toEqual(groups);
  });

  it("doesn't touch someone with nothing left to fill", async () => {
    const profileUrl = 'https://www.linkedin.com/in/jane-doe';
    await savePerson(db, {
      profileUrl,
      name: 'Janie',
      company: 'Initech',
      title: 'Boss',
      emails: 'mine@x.com',
      connectedOn: '2020-01-01',
      connection: 'no',
    });
    const before = await db.people.where('profileUrl').equals(profileUrl).first();
    const plan = await importConnections(db, readConnections(oldExport));
    expect(plan.unchanged).toBe(1);
    expect(await db.people.where('profileUrl').equals(profileUrl).first()).toEqual(before);
  });

  it('keeps old-export details when a new one is imported later', async () => {
    await importConnections(db, readConnections(oldExport));
    await importConnections(db, readConnections(newExport));
    expect((await db.people.toArray()).find((p) => p.name === 'Jane Doe')?.company).toBe(
      'Acme, Inc.',
    );
  });
});
