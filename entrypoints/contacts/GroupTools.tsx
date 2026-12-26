import { useState, type FormEvent } from 'react';
import { db, type Group } from '../../lib/db';
import { deleteGroup, renameGroup } from '../../lib/groups';

/** Rename or delete the group the list is filtered by. */
export function GroupTools({ group }: { group: Group }) {
  const [name, setName] = useState(group.name);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  function onRename(event: FormEvent) {
    event.preventDefault();
    void run(() => renameGroup(db, group.id, name));
  }

  return (
    <>
      <form className="row" onSubmit={onRename}>
        <input
          aria-label="New group name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={!name.trim() || name === group.name}>
          Rename
        </button>
      </form>
      <button
        type="button"
        className="link"
        onBlur={() => setConfirming(false)}
        onClick={() =>
          confirming ? run(() => deleteGroup(db, group.id)) : setConfirming(true)
        }
      >
        {confirming ? 'Really delete this group? People are kept.' : 'Delete group'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
