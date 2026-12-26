import { parseConnection } from './connection';
import type { CustomField, Group, Note, Person, TrashEntry } from './db';
import { parseEmails, parseProfileLink } from './draft';
import { today } from './notes';
import { normalizeProfileUrl } from './profile-url';
import { buildTables, TABS, type Tables } from './sheet-tables';

/*
 * The two-way merge. It compares three copies of each row: what is here now,
 * what the Sheet holds now, and what both held after the last sync ("base").
 * Nothing in this file talks to Google or the database.
 */

export interface State {
  people: Person[];
  notes: Note[];
  groups: Group[];
  fields: CustomField[];
}
type Tab = keyof Tables;
export type SheetTables = Partial<Tables>;
export interface Conflict {
  tab: Tab;
  row: string;
  column: string;
  sheetValue: string;
  outcome: string;
}
export interface Result {
  state: State;
  /** What the tabs should hold afterwards, keeping the Sheet's own ordering. */
  tables: Tables;
  write: boolean;
  trash: TrashEntry[];
  conflicts: Conflict[];
  /** Set when so many rows vanished that the user must say what that means. */
  missing?: { people: number; notes: number };
}

/** Columns worked out by the extension: edits to them are ignored. */
const READ_ONLY = ['id', 'Created at', 'Updated at', 'Person'];
const HEADERS = buildTables([], [], [], []);
const builtIn = (tab: Tab, header: string) =>
  HEADERS[tab][0]!.find((h) => h.toLowerCase() === header.trim().toLowerCase());

type Row = Record<string, string>;
interface Parsed {
  id: string;
  values: Row;
  /** The cells by lower-cased header, to put unfinished rows back untouched. */
  raw: Row;
  index: number;
}

function parse(table: string[][] | undefined, key: (header: string) => string): Parsed[] {
  if (!table?.length) return [];
  const [header, ...body] = table as [string[], ...string[][]];
  const used = new Set<string>();
  return body.flatMap((cells, index) => {
    if (!cells.some((value) => value?.trim())) return [];
    const values: Row = {};
    const raw: Row = {};
    header.forEach((heading, i) => {
      const title = heading.trim() ? heading : cells[i]?.trim() ? `Column ${i + 1}` : '';
      if (!title) return;
      values[key(title)] = cells[i] ?? '';
      raw[title.trim().toLowerCase()] = cells[i] ?? '';
    });
    // A row typed by hand has no id, and a copied row repeats one.
    let id = values.id?.trim() ?? '';
    if (!id || used.has(id)) id = crypto.randomUUID();
    used.add(id);
    values.id = id;
    return [{ id, values, raw, index }];
  });
}

const byId = (rows: Parsed[]) => new Map(rows.map((row) => [row.id, row.values]));
const differs = (a: Row, b: Row, columns: Iterable<string>) =>
  [...columns].some((c) => !READ_ONLY.includes(c) && (a[c] ?? '') !== (b[c] ?? ''));

interface MergeOptions {
  tab: Tab;
  /** Whether removing a row in the Sheet removes it here. */
  deletes: boolean;
  columnName?: (key: string) => string;
  conflicts: Conflict[];
}

function mergeTab(
  base: Map<string, Row>,
  local: Map<string, Row>,
  remote: Map<string, Row>,
  remoteColumns: Set<string>,
  { tab, deletes, columnName = (key) => key, conflicts }: MergeOptions,
) {
  const rows = new Map<string, Row>();
  const removed: string[] = [];
  const label = (row: Row) => row.Name || row.Note || row.id || '';

  for (const id of new Set([...base.keys(), ...local.keys(), ...remote.keys()])) {
    const b = base.get(id);
    const l = local.get(id);
    const r = remote.get(id);
    if (l && r) {
      const merged: Row = { ...r, ...l };
      for (const column of new Set([...Object.keys(l), ...Object.keys(r)])) {
        if (READ_ONLY.includes(column)) continue;
        const mine = l[column] ?? '';
        const before = b?.[column] ?? '';
        // A column removed from the Sheet counts as unchanged there.
        const theirs = remoteColumns.has(column) ? (r[column] ?? '') : before;
        if (mine === theirs) merged[column] = mine;
        else if (b ? mine === before : !mine) merged[column] = theirs;
        else {
          merged[column] = mine;
          if (b ? theirs !== before : theirs) {
            conflicts.push({
              tab,
              row: label(l),
              column: columnName(column),
              sheetValue: theirs,
              outcome: `Changed in both places; kept "${mine}"`,
            });
          }
        }
      }
      rows.set(id, merged);
    } else if (l) {
      // Gone from the Sheet. An edit made here since outweighs that.
      if (b && deletes && !differs(l, b, Object.keys(l))) removed.push(id);
      else rows.set(id, l);
    } else if (r) {
      if (!b) rows.set(id, r);
      else if (differs(r, b, remoteColumns)) {
        conflicts.push({
          tab,
          row: label(r),
          column: '(whole row)',
          sheetValue: JSON.stringify(r),
          outcome: 'Deleted in MetNotes, so the edit was dropped',
        });
      }
    }
  }
  return { rows, removed };
}

/**
 * The same thing added on two computers (or before the first sync) has two ids.
 * Gives the local copy the Sheet's id, so the two merge instead of doubling.
 */
function unify(state: State, base: SheetTables, remote: SheetTables): State {
  const same = <T extends { id: string }>(
    tab: Tab,
    local: T[],
    localKey: (item: T) => string,
    remoteKey: (row: Row) => string,
  ) => {
    const inBase = new Set(parse(base[tab], (h) => h).map((row) => row.id));
    const localIds = new Set(local.map((item) => item.id));
    const rows = parse(remote[tab], (h) => builtIn(tab, h) ?? h);
    const remoteIds = new Set(rows.map((row) => row.values.id));
    const free = new Map(
      rows
        .filter((row) => !inBase.has(row.id) && !localIds.has(row.id))
        .map((row) => [remoteKey(row.values), row.id]),
    );
    free.delete('');
    const renamed = new Map<string, string>();
    for (const item of local) {
      if (inBase.has(item.id) || remoteIds.has(item.id)) continue;
      const id = free.get(localKey(item));
      if (id) {
        renamed.set(item.id, id);
        free.delete(localKey(item));
      }
    }
    return (id: string) => renamed.get(id) ?? id;
  };

  const lower = (text = '') => text.trim().toLowerCase();
  const field = same('Fields', state.fields, (f) => lower(f.name), (r) => lower(r.Name));
  const group = same('Groups', state.groups, (g) => lower(g.name), (r) => lower(r.Name));
  const person = same(
    'People',
    state.people,
    (p) => p.profileUrl,
    (r) => normalizeProfileUrl(r['Profile URL'] ?? '') ?? '',
  );
  const notes = state.notes.map((n) => ({ ...n, personId: person(n.personId) }));
  const noteKey = (personId = '', date = '', text = '') =>
    text ? `${personId}|${date}|${text}` : '';
  const note = same(
    'Notes',
    notes,
    (n) => noteKey(n.personId, n.date, n.text),
    (r) => noteKey(r['Person id'], r.Date, r.Note),
  );

  return {
    fields: state.fields.map((f) => ({ ...f, id: field(f.id) })),
    groups: state.groups.map((g) => ({ ...g, id: group(g.id) })),
    people: state.people.map((p) => ({
      ...p,
      id: person(p.id),
      ...(p.groupIds && { groupIds: p.groupIds.map(group) }),
      ...(p.custom && {
        custom: Object.fromEntries(Object.entries(p.custom).map(([id, v]) => [field(id), v])),
      }),
    })),
    notes: notes.map((n) => ({ ...n, id: note(n.id) })),
  };
}

const isoDate = (value: string) => {
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Not a date as YYYY-MM-DD');
  return value;
};
const isoTime = (value = '') => (/^\d{4}-\d{2}-\d{2}T/.test(value) ? value : '');

const PLAIN = {
  Headline: 'headline',
  Company: 'company',
  Title: 'title',
  Location: 'location',
  Phone: 'phone',
  'Met where': 'metWhere',
} as const;

const tooMany = (gone: number, total: number) =>
  (gone > 5 && gone > total * 0.1) || (total > 1 && gone === total);

export function reconcile(
  base: SheetTables | undefined,
  current: State,
  sheet: SheetTables,
  { missing }: { missing?: 'delete' | 'restore' } = {},
): Result {
  const now = new Date().toISOString();
  const conflicts: Conflict[] = [];
  const before = base ?? {};
  // A tab that was removed counts as unchanged, so it is simply put back.
  const remote = Object.fromEntries(
    TABS.map((tab) => [tab, sheet[tab]?.length ? sheet[tab] : (before[tab] ?? HEADERS[tab])]),
  ) as Tables;
  for (const tab of TABS) {
    if (!remote[tab][0]!.some((h) => h.trim().toLowerCase() === 'id')) {
      throw new Error(`The id column is missing from the ${tab} tab. Undo that in the Sheet.`);
    }
  }

  const people = remote.People;
  const width = Math.max(...people.map((row) => row.length));
  remote.People = [
    Array.from({ length: width }, (_, i) => {
      const used = people.slice(1).some((row) => row[i]?.trim());
      return people[0]![i]?.trim() ? people[0]![i]! : used ? `Column ${i + 1}` : '';
    }),
    ...people.slice(1),
  ];

  const state = unify(current, before, remote);
  const local = buildTables(state.people, state.notes, state.groups, state.fields);
  const plain = (tab: Tab) => (table: string[][] | undefined) =>
    parse(table, (h) => builtIn(tab, h) ?? h);
  const columnsOf = (tab: Tab) => new Set(remote[tab][0]!.map((h) => builtIn(tab, h) ?? h));
  const unfinished: Record<Tab, Parsed[]> = { People: [], Notes: [], Groups: [], Fields: [] };

  /** Sets aside new rows that can't be saved yet, such as one still being typed. */
  const finished = (tab: Tab, rows: Parsed[], known: Set<string>, ready: (row: Row) => boolean) =>
    rows.filter((row) => {
      if (known.has(row.id) || ready(row.values)) return true;
      unfinished[tab].push(row);
      return false;
    });
  const knownIds = (tab: Tab) =>
    new Set([...plain(tab)(before[tab]), ...plain(tab)(local[tab])].map((row) => row.id));

  // Fields and groups. Removing their rows in the Sheet doesn't delete them.
  const simple = <T extends { id: string; name: string }>(
    tab: 'Fields' | 'Groups',
    items: T[],
    make: (id: string, row: Row) => T,
  ) => {
    const rows = finished(tab, plain(tab)(remote[tab]), knownIds(tab), (r) => !!r.Name?.trim());
    const merged = mergeTab(
      byId(plain(tab)(before[tab])),
      byId(plain(tab)(local[tab])),
      byId(rows),
      columnsOf(tab),
      { tab, deletes: false, conflicts },
    );
    const existing = new Map(items.map((item) => [item.id, item]));
    return [...merged.rows].map(([id, row]) => {
      const item = existing.get(id) ?? make(id, row);
      return { ...item, ...make(id, row), ...('createdAt' in item && { createdAt: item.createdAt }),
        name: row.Name?.trim() || item.name };
    });
  };
  const fields: CustomField[] = simple('Fields', state.fields, (id, row) => ({
    id,
    name: row.Name ?? '',
    createdAt: now,
  }));
  const groups: Group[] = simple('Groups', state.groups, (id, row) => ({
    id,
    name: row.Name ?? '',
    description: row.Description ?? '',
  }));

  // Which field each extra column of the People tab belongs to.
  const fieldIds = (table: string[][] | undefined) =>
    new Map(plain('Fields')(table).map((r) => [r.values.Name?.toLowerCase(), r.id]));
  const lookups = [before.Fields, remote.Fields, local.Fields].map(fieldIds);
  const added = new Map<string, string>();
  const columnKey = (order: typeof lookups) => (header: string) => {
    const known = builtIn('People', header);
    if (known) return known;
    const name = header.trim().toLowerCase();
    let id = order.map((map) => map.get(name)).find(Boolean) ?? added.get(name);
    if (!id) {
      // A column added by hand becomes a new field.
      id = crypto.randomUUID();
      added.set(name, id);
      fields.push({ id, name: header.trim(), createdAt: now });
    }
    return `custom:${id}`;
  };
  const localKey = columnKey([lookups[2]!]);
  const baseKey = columnKey([lookups[0]!]);
  const remoteKey = columnKey(lookups);
  const fieldName = (key: string) =>
    key.startsWith('custom:')
      ? (fields.find((f) => `custom:${f.id}` === key)?.name ?? key)
      : key;

  // People
  const peopleBase = byId(parse(before.People, baseKey));
  const peopleLocal = byId(parse(local.People, localKey));
  const peopleRows = finished(
    'People',
    parse(remote.People, remoteKey),
    new Set([...peopleBase.keys(), ...peopleLocal.keys()]),
    (r) => !!r.Name?.trim(),
  );
  const merged = mergeTab(
    peopleBase,
    peopleLocal,
    byId(peopleRows),
    new Set(remote.People[0]!.filter((h) => h.trim()).map(remoteKey)),
    { tab: 'People', deletes: missing !== 'restore', columnName: fieldName, conflicts },
  );

  const groupByName = new Map<string, string>();
  // Old names still resolve after a rename.
  for (const row of plain('Groups')(before.Groups)) {
    groupByName.set((row.values.Name ?? '').toLowerCase(), row.id);
  }
  for (const group of groups) groupByName.set(group.name.toLowerCase(), group.id);
  const groupId = (name: string) => {
    let id = groupByName.get(name.toLowerCase());
    if (!id || !groups.some((g) => g.id === id)) {
      id = crypto.randomUUID();
      groups.push({ id, name, description: '' });
      groupByName.set(name.toLowerCase(), id);
    }
    return id;
  };

  const set = (person: Person, column: string, value: string) => {
    const text = value.trim();
    if (column === 'Name') {
      if (!text) throw new Error('A name is required');
      person.name = text;
    } else if (column === 'Profile URL') person.profileUrl = parseProfileLink(text);
    else if (column === 'Emails') person.emails = parseEmails(text);
    else if (column === 'Met on') person.metOn = isoDate(text);
    else if (column === 'Added on') person.addedOn = isoDate(text);
    else if (column === 'Connected on') person.connectedOn = isoDate(text);
    else if (column === 'Connection') person.connection = parseConnection(text);
    else if (column === 'Groups') {
      person.groupIds = [...new Set(text.split(',').map((n) => n.trim()).filter(Boolean).map(groupId))];
    } else if (column.startsWith('custom:')) {
      const id = column.slice('custom:'.length);
      const custom = { ...person.custom };
      if (text) custom[id] = text;
      else delete custom[id];
      person.custom = custom;
    } else if (column in PLAIN) person[PLAIN[column as keyof typeof PLAIN]] = text;
  };

  const oldPeople = new Map(state.people.map((p) => [p.id, p]));
  const nextPeople: Person[] = [...merged.rows].map(([id, row]) => {
    const existing = oldPeople.get(id);
    const mine = peopleLocal.get(id);
    const changed = Object.keys(row).filter(
      (c) => !READ_ONLY.includes(c) && (row[c] ?? '') !== (mine?.[c] ?? ''),
    );
    if (existing && !changed.length) return existing;

    const person: Person = existing
      ? { ...existing, updatedAt: now }
      : {
          id,
          name: '',
          profileUrl: '',
          createdAt: isoTime(row['Created at']) || now,
          updatedAt: isoTime(row['Updated at']) || now,
        };
    for (const column of changed) {
      try {
        set(person, column, row[column] ?? '');
      } catch (reason) {
        conflicts.push({
          tab: 'People',
          row: person.name || row.Name || id,
          column: fieldName(column),
          sheetValue: row[column] ?? '',
          outcome: `Not accepted: ${(reason as Error).message}`,
        });
      }
    }
    return person;
  });

  // Notes
  const personIds = new Set(nextPeople.map((p) => p.id));
  const named = (name = '') => {
    const found = nextPeople.filter((p) => p.name.toLowerCase() === name.trim().toLowerCase());
    return found.length === 1 ? found[0]!.id : '';
  };
  const notesBase = byId(plain('Notes')(before.Notes));
  const notesLocal = byId(plain('Notes')(local.Notes));
  const noteRows = plain('Notes')(remote.Notes).map((row) => {
    // A note typed by hand may name the person instead of giving their id.
    if (notesBase.has(row.id) || notesLocal.has(row.id) || row.values['Person id']?.trim()) {
      return row;
    }
    return { ...row, values: { ...row.values, 'Person id': named(row.values.Person) } };
  });
  const gonePeople = new Set(merged.removed);
  const notes = mergeTab(
    notesBase,
    notesLocal,
    byId(
      finished(
        'Notes',
        noteRows,
        new Set([...notesBase.keys(), ...notesLocal.keys()]),
        (r) =>
          !!r.Note?.trim() &&
          (personIds.has(r['Person id'] ?? '') || gonePeople.has(r['Person id'] ?? '')),
      ),
    ),
    columnsOf('Notes'),
    { tab: 'Notes', deletes: missing !== 'restore', conflicts },
  );

  const oldNotes = new Map(state.notes.map((n) => [n.id, n]));
  const nextNotes: Note[] = [...notes.rows].flatMap(([id, row]) => {
    const existing = oldNotes.get(id);
    const personId = row['Person id'] ?? '';
    if (!personIds.has(existing?.personId ?? personId)) return [];
    const mine = notesLocal.get(id);
    const changed = ['Person id', 'Date', 'Note'].filter((c) => (row[c] ?? '') !== (mine?.[c] ?? ''));
    if (existing && !changed.length) return [existing];

    const note: Note = existing
      ? { ...existing, updatedAt: now }
      : { id, personId, date: today(), text: '', createdAt: now, updatedAt: now };
    for (const column of changed) {
      const value = (row[column] ?? '').trim();
      try {
        if (column === 'Note') {
          if (!value) throw new Error('A note needs some text');
          note.text = value;
        } else if (column === 'Date') {
          if (value) note.date = isoDate(value);
          else if (existing) throw new Error('A note needs a date');
        } else {
          if (!personIds.has(value)) throw new Error('No person has that id');
          note.personId = value;
        }
      } catch (reason) {
        conflicts.push({
          tab: 'Notes',
          row: note.text || id,
          column,
          sheetValue: value,
          outcome: `Not accepted: ${(reason as Error).message}`,
        });
      }
    }
    return [note];
  });

  const next: State = { people: nextPeople, notes: nextNotes, groups, fields };

  const trash: TrashEntry[] = merged.removed.map((id) => ({
    id,
    deletedAt: now,
    person: oldPeople.get(id)!,
    notes: state.notes.filter((n) => n.personId === id),
  }));
  for (const id of notes.removed) {
    const note = oldNotes.get(id)!;
    if (!gonePeople.has(note.personId)) trash.push({ id, deletedAt: now, notes: [note] });
  }

  const lostNotes = notes.removed.filter((id) => !gonePeople.has(oldNotes.get(id)!.personId));
  const vanished = { people: merged.removed.length, notes: lostNotes.length };
  const stop =
    !missing &&
    (tooMany(vanished.people, peopleBase.size) || tooMany(vanished.notes, notesBase.size));

  const tables = layout(
    buildTables(next.people, next.notes, next.groups, next.fields),
    { ...sheet, ...(sheet.People && { People: remote.People }) },
    unfinished,
  );
  return {
    state: next,
    tables,
    write: conflicts.length > 0 || meaning(tables) !== meaning(sheet),
    trash,
    conflicts,
    ...(stop && { missing: vanished }),
  };
}

/**
 * Keeps the Sheet's column and row order, so sorting it survives, leaves
 * unfinished rows where they were typed, and keeps columns you added to the
 * other tabs. (Extra columns on People become fields.)
 */
function layout(tables: Tables, sheet: SheetTables, unfinished: Record<Tab, Parsed[]>): Tables {
  return Object.fromEntries(
    TABS.map((tab) => {
      const [header, ...body] = tables[tab] as [string[], ...string[][]];
      const theirs = (sheet[tab]?.[0] ?? []).map((h) => h.trim());
      const lower = theirs.map((h) => h.toLowerCase());
      const ours = new Set(header.map((h) => h.toLowerCase()));
      const extra =
        tab === 'People' ? [] : theirs.filter((h) => h && !ours.has(h.toLowerCase()));
      const at = (h: string) => {
        const i = lower.indexOf(h.toLowerCase());
        return i < 0 ? lower.length : i;
      };
      const columns = [...header, ...extra].sort((a, b) => at(a) - at(b));

      const rows = parse(sheet[tab], (h) => builtIn(tab, h) ?? h);
      const existing = new Map(rows.map((row) => [row.id, row]));
      const idColumn = header.indexOf('id');
      const cell = (row: string[], title: string, raw?: Row) => {
        const i = header.indexOf(title);
        return i < 0 ? (raw?.[title.toLowerCase()] ?? '') : (row[i] ?? '');
      };

      const output = [
        ...body.map((row) => {
          const old = existing.get(row[idColumn]!);
          return { at: old?.index ?? Infinity, cells: columns.map((h) => cell(row, h, old?.raw)) };
        }),
        ...unfinished[tab].map((row) => ({
          at: row.index,
          cells: columns.map((h) => row.raw[h.toLowerCase()] ?? ''),
        })),
      ].sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));

      return [tab, [columns, ...output.map((r) => r.cells)]];
    }),
  ) as Tables;
}

/** The tables without the columns that don't count, for "is a write needed?". */
function meaning(tables: SheetTables): string {
  return JSON.stringify(
    TABS.map((tab) => {
      const [header = [], ...body] = tables[tab] ?? [];
      const keep = header.map((h, i) => [h, i] as const).filter(([h]) => !READ_ONLY.slice(1).includes(h));
      return [
        keep.map(([h]) => h),
        body
          .filter((row) => row.some((v) => v?.trim()))
          .map((row) => keep.map(([, i]) => row[i] ?? '')),
      ];
    }),
  );
}
