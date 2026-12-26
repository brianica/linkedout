import { parseCsv } from './csv';
import type { MetNotesDB, Person } from './db';
import { newPerson } from './people';
import { normalizeProfileUrl } from './profile-url';

export interface Connection {
  name: string;
  profileUrl: string;
  email: string;
  company: string;
  title: string;
  connectedOn: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** LinkedIn writes "12 Mar 2024". Anything else is left out rather than guessed. */
export function parseConnectedOn(text: string): string {
  const [, day = '', name = '', year = ''] =
    text.trim().match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{4})$/) ?? [];
  const month = MONTHS.indexOf(name.toLowerCase()) + 1;
  if (!month) return '';
  return `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/**
 * Reads LinkedIn's Connections.csv. Columns are found by name, after whatever
 * explanation LinkedIn puts first. Exports made from December 2026 have no
 * email, company or position.
 */
export function readConnections(text: string): Connection[] {
  const rows = parseCsv(text);
  const lower = (row: string[]) => row.map((cell) => cell.trim().toLowerCase());
  const start = rows.findIndex((row) =>
    ['first name', 'last name', 'url'].every((column) => lower(row).includes(column)),
  );
  if (start < 0) throw new Error("This doesn't look like LinkedIn's Connections.csv");
  const header = lower(rows[start]!);

  return rows
    .slice(start + 1)
    .filter((row) => row.some((cell) => cell.trim()))
    .map((row) => {
      const get = (column: string) => row[header.indexOf(column)]?.trim() ?? '';
      const email = get('email address');
      return {
        name: `${get('first name')} ${get('last name')}`.trim(),
        profileUrl: normalizeProfileUrl(get('url')) ?? '',
        email: /^[^\s@]+@[^\s@]+$/.test(email) ? email : '',
        company: get('company'),
        title: get('position'),
        connectedOn: parseConnectedOn(get('connected on')),
      };
    });
}

export interface ImportPlan {
  added: Person[];
  updated: { id: string; name: string; changes: Partial<Person> }[];
  unchanged: number;
  /** Rows without a name or a profile link, which is how people are matched. */
  unusable: number;
  repeated: number;
}

/** What an import would do. Only empty fields of saved people are filled. */
export function planImport(connections: Connection[], people: Person[]): ImportPlan {
  const saved = new Map(people.filter((p) => p.profileUrl).map((p) => [p.profileUrl, p]));
  const seen = new Set<string>();
  const plan: ImportPlan = { added: [], updated: [], unchanged: 0, unusable: 0, repeated: 0 };

  for (const { name, profileUrl, email, ...rest } of connections) {
    if (!name || !profileUrl) {
      plan.unusable++;
      continue;
    }
    if (seen.has(profileUrl)) {
      plan.repeated++;
      continue;
    }
    seen.add(profileUrl);

    // Everyone in the export is a connection.
    const incoming: Partial<Person> = {
      ...rest,
      connection: 'yes',
      emails: email ? [email] : [],
    };
    const existing = saved.get(profileUrl);
    if (!existing) {
      plan.added.push(newPerson(name, profileUrl, incoming));
      continue;
    }
    const changes = Object.fromEntries(
      Object.entries(incoming).filter(
        ([key, value]) => value.length && !existing[key as keyof Person]?.length,
      ),
    ) as Partial<Person>;
    if (Object.keys(changes).length) {
      plan.updated.push({ id: existing.id, name: existing.name, changes });
    } else {
      plan.unchanged++;
    }
  }
  return plan;
}

/** Plans again inside the transaction, in case something changed since the preview. */
export function importConnections(db: MetNotesDB, connections: Connection[]) {
  return db.transaction('rw', db.people, async () => {
    const plan = planImport(connections, await db.people.toArray());
    await db.people.bulkAdd(plan.added);
    const now = new Date().toISOString();
    for (const { id, changes } of plan.updated) {
      await db.people.update(id, { ...changes, updatedAt: now });
    }
    return plan;
  });
}
