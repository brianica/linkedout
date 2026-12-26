import { useState } from 'react';
import { useLive } from '../../components/useLive';
import { db } from '../../lib/db';
import { restore } from '../../lib/trash';

/** What was removed here because its row was deleted in the Sheet. */
export function TrashPanel() {
  const [entries = []] = useLive(() => db.trash.orderBy('id').toArray(), []);
  const [error, setError] = useState('');
  const newestFirst = [...entries].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  return (
    <>
      <h2>Trash</h2>
      <p>Rows you deleted in the Sheet. Restoring one puts it back in both places.</p>
      {error && <p role="alert">{error}</p>}
      {!entries.length && <p className="note">Nothing here.</p>}
      <ul className="trash">
        {newestFirst.map((entry) => (
          <li key={entry.id}>
            <span>
              <strong>{entry.person?.name ?? 'Note'}</strong>{' '}
              {entry.person
                ? entry.notes.length > 0 && `with ${entry.notes.length} notes`
                : entry.notes[0]?.text.slice(0, 80)}
            </span>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                restore(db, entry.id).then(
                  () => setError(''),
                  (reason: Error) => setError(reason.message),
                )
              }
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
