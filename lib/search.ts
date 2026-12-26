import { connectionOf } from './connection';
import type { Group, Note, Person } from './db';

/**
 * People whose details, group names or notes contain every word of the query,
 * optionally limited to one group. Sorted by name.
 */
export function searchPeople(
  people: Person[],
  notes: Note[],
  groups: Group[],
  query: string,
  groupId = '',
  /** 'yes', 'no', 'unknown', or '' for everyone. */
  connection = '',
): Person[] {
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const noteText = new Map<string, string>();
  for (const note of notes) {
    noteText.set(note.personId, `${noteText.get(note.personId) ?? ''}\n${note.text}`);
  }
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return people
    .filter((person) => {
      if (groupId && !person.groupIds?.includes(groupId)) return false;
      if (connection && (connectionOf(person) || 'unknown') !== connection) return false;
      const haystack = [
        person.name,
        person.headline,
        person.company,
        person.title,
        person.location,
        person.metWhere,
        person.phone,
        ...Object.values(person.custom ?? {}),
        person.profileUrl,
        ...(person.emails ?? []),
        ...(person.groupIds ?? []).map((id) => groupNames.get(id)),
        noteText.get(person.id),
      ]
        .join('\n')
        .toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
