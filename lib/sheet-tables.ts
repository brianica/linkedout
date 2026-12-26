import { connectionOf } from './connection';
import type { CustomField, Group, Note, Person } from './db';
import { addedOnOf } from './format';

export const TABS = ['People', 'Notes', 'Groups', 'Fields'] as const;
export type Tables = Record<(typeof TABS)[number], string[][]>;

// A Sheet cell holds at most 50,000 characters; a longer one fails the write.
const cell = (value = '') => (value.length > 50000 ? `${value.slice(0, 49999)}…` : value);

/** The rows of each tab, header first. Photos don't fit in cells and are left out. */
export function buildTables(
  people: Person[],
  notes: Note[],
  groups: Group[],
  fields: CustomField[],
): Tables {
  const oldestFirst = <T extends { id: string; createdAt: string }>(a: T, b: T) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  const custom = [...fields].sort(oldestFirst);
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const personNames = new Map(people.map((p) => [p.id, p.name]));
  const rows = (header: string[], body: (string | undefined)[][]) => [
    header.map((h) => cell(h)),
    ...body.map((row) => row.map((value) => cell(value))),
  ];

  return {
    People: rows(
      [
        'id', 'Name', 'Profile URL', 'Headline', 'Company', 'Title', 'Location', 'Emails',
        'Phone', 'Groups', 'Met on', 'Met where', 'Connected on', 'Connection', 'Added on', 'Created at', 'Updated at',
        ...custom.map((f) => f.name),
      ],
      [...people].sort(oldestFirst).map((p) => [
        p.id, p.name, p.profileUrl, p.headline, p.company, p.title, p.location,
        p.emails?.join(', '), p.phone,
        p.groupIds?.map((id) => groupNames.get(id)).filter(Boolean).sort().join(', '),
        p.metOn, p.metWhere, p.connectedOn,
        { yes: 'Yes', no: 'No', '': '' }[connectionOf(p)], addedOnOf(p), p.createdAt, p.updatedAt,
        ...custom.map((f) => p.custom?.[f.id]),
      ]),
    ),
    Notes: rows(
      ['id', 'Person id', 'Person', 'Date', 'Note', 'Updated at'],
      [...notes]
        .sort((a, b) => a.date.localeCompare(b.date) || oldestFirst(a, b))
        .map((n) => [n.id, n.personId, personNames.get(n.personId), n.date, n.text, n.updatedAt]),
    ),
    Groups: rows(
      ['id', 'Name', 'Description'],
      [...groups]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((g) => [g.id, g.name, g.description]),
    ),
    Fields: rows(['id', 'Name'], custom.map((f) => [f.id, f.name])),
  };
}
