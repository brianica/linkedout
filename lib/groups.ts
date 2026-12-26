import type { Group, MetNotesDB, Person } from './db';

export function groupName(text: string) {
  const name = text.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Name the group');
  if (name.includes(',')) throw new Error("A group name can't contain a comma");
  return name;
}

export async function listGroups(db: MetNotesDB): Promise<Group[]> {
  return (await db.groups.toArray()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function groupsOf(db: MetNotesDB, personId: string): Promise<Group[]> {
  const ids = new Set((await db.people.get(personId))?.groupIds);
  return (await listGroups(db)).filter((group) => ids.has(group.id));
}

/** Their employers and schools, as names of groups they aren't in yet. */
export function suggestedGroups(
  person: Pick<Person, 'company' | 'employers' | 'schools'> | undefined,
  mine: Pick<Group, 'name'>[],
): string[] {
  const names = new Map<string, string>();
  const found = [person?.company, ...(person?.employers ?? []), ...(person?.schools ?? [])];
  for (const text of found) {
    // A group name can't have a comma: "University of California, Berkeley".
    const name = (text ?? '').replaceAll(',', ' ').trim().replace(/\s+/g, ' ');
    if (name) names.set(name.toLowerCase(), name);
  }
  for (const group of mine) names.delete(group.name.toLowerCase());
  return [...names.values()];
}

/** Puts the person in the named group, creating the group if it's new. */
export async function addToGroup(db: MetNotesDB, personId: string, text: string) {
  const name = groupName(text);

  return db.transaction('rw', db.people, db.groups, async () => {
    const person = await db.people.get(personId);
    if (!person) throw new Error('Save this person first');

    // "investors" and "Investors" are the same group.
    let group = (await db.groups.toArray()).find(
      (g) => g.name.toLowerCase() === name.toLowerCase(),
    );
    if (!group) {
      group = { id: crypto.randomUUID(), name, description: '' };
      await db.groups.add(group);
    }

    if (!person.groupIds?.includes(group.id)) {
      await db.people.update(personId, {
        groupIds: [...(person.groupIds ?? []), group.id],
        updatedAt: new Date().toISOString(),
      });
    }
    return group;
  });
}

export function removeFromGroup(db: MetNotesDB, personId: string, groupId: string) {
  return db.transaction('rw', db.people, async () => {
    const person = await db.people.get(personId);
    if (!person) return;
    await db.people.update(personId, {
      groupIds: (person.groupIds ?? []).filter((id) => id !== groupId),
      updatedAt: new Date().toISOString(),
    });
  });
}

export async function renameGroup(db: MetNotesDB, id: string, newName: string) {
  const name = groupName(newName);

  await db.transaction('rw', db.groups, async () => {
    const taken = (await db.groups.toArray()).some(
      (g) => g.id !== id && g.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new Error(`There is already a group called ${name}`);
    await db.groups.update(id, { name });
  });
}

/** Removes the group and takes everyone out of it; the people stay. */
export function deleteGroup(db: MetNotesDB, id: string) {
  return db.transaction('rw', db.people, db.groups, async () => {
    await db.people
      .where('groupIds')
      .equals(id)
      .modify((person) => {
        person.groupIds = person.groupIds?.filter((groupId) => groupId !== id);
        person.updatedAt = new Date().toISOString();
      });
    await db.groups.delete(id);
  });
}
