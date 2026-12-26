import { db } from '../lib/db';
import { toFields, type PersonDraft } from '../lib/draft';
import {
  addToGroup,
  groupName,
  groupsOf,
  listGroups,
  removeFromGroup,
  suggestedGroups,
} from '../lib/groups';
import { GroupBox } from './GroupBox';
import { useLive } from './useLive';

/** A saved person's groups: each change is saved at once. */
export function Groups({ personId, compact = false }: { personId: string; compact?: boolean }) {
  const [mine = []] = useLive(() => groupsOf(db, personId), [personId]);
  const [all = []] = useLive(() => listGroups(db), []);
  const [person] = useLive(() => db.people.get(personId), [personId]);

  return (
    <GroupBox
      mine={mine}
      suggestions={suggestedGroups(person, mine)}
      all={all.map((group) => group.name)}
      compact={compact}
      onAdd={(name) => addToGroup(db, personId, name)}
      onRemove={(id) => removeFromGroup(db, personId, id)}
    />
  );
}

/** Groups picked for someone who isn't saved yet; they're joined on saving. */
export function PickedGroups({
  draft,
  picked,
  onChange,
}: {
  draft: PersonDraft;
  picked: string[];
  onChange: (names: string[]) => void;
}) {
  const [all = []] = useLive(() => listGroups(db), []);
  const mine = picked.map((name) => ({ id: name, name }));
  const { company, employers, schools } = draft;

  return (
    <GroupBox
      mine={mine}
      suggestions={suggestedGroups(toFields({ company, employers, schools }), mine)}
      all={all.map((group) => group.name)}
      compact
      onAdd={(text) => {
        const typed = groupName(text);
        const same = (name: string) => name.toLowerCase() === typed.toLowerCase();
        // An existing group keeps its spelling.
        const name = all.find((group) => same(group.name))?.name ?? typed;
        if (!picked.some(same)) onChange([...picked, name]);
      }}
      onRemove={(id) => onChange(picked.filter((name) => name !== id))}
    />
  );
}
