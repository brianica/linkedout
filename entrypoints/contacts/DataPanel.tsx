import { useState, type ChangeEvent } from 'react';
import { deleteEverything, makeBackup, readBackup, restoreBackup } from '../../lib/backup';
import { db } from '../../lib/db';
import { localDate } from '../../lib/format';
import { PRIVACY_URL } from '../../lib/links';

/** Backup, restore and delete: what you saved is yours to take or remove. */
export function DataPanel() {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  async function run(action: () => Promise<string>) {
    setMessage('');
    setError('');
    try {
      setMessage(await action());
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  const download = () =>
    run(async () => {
      const backup = await makeBackup(db);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `metnotes-backup-${localDate()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return `Downloading a backup of ${backup.people.length} people. It isn't encrypted, so keep it somewhere safe.`;
    });

  function onRestore(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    void run(async () => {
      const added = await restoreBackup(db, readBackup(await file.text()));
      return `Restored: ${added.people} people and ${added.notes} notes added. Anyone already here was left as they were.`;
    });
    input.value = ''; // so the same file can be chosen again
  }

  function onDelete() {
    if (!confirming) return setConfirming(true);
    setConfirming(false);
    void run(async () => {
      await deleteEverything(db);
      // Half-written notes and your answer to the first screen.
      localStorage.clear();
      await chrome.identity?.clearAllCachedAuthTokens?.();
      location.reload();
      return '';
    });
  }

  return (
    <>
      <h2>Your data</h2>
      <p>
        Everything is stored in this browser. Removing the extension deletes it, so download a
        backup now and then, or connect a Google Sheet.
      </p>
      <section aria-labelledby="backup-title">
        <h3 id="backup-title">Backup</h3>
        <p>A backup holds your people, notes, groups, fields and photos.</p>
        <div className="actions wrap">
          <button type="button" onClick={download}>
            Download backup
          </button>
          <label className="upload">
            Restore from backup
            <input type="file" accept=".json,application/json" onChange={onRestore} />
          </label>
        </div>
      </section>
      <section aria-labelledby="delete-title">
        <h3 id="delete-title">Delete</h3>
        <p>
          Removes everything from this browser and disconnects Google Sheet. A Sheet already in
          your Drive stays there; delete it in Drive. There is no undo.
        </p>
        <div>
          {/* Two presses: there is no undo. */}
          <button
            type="button"
            className="danger"
            onClick={onDelete}
            onBlur={() => setConfirming(false)}
          >
            {confirming ? 'Really delete everything?' : 'Delete all my data'}
          </button>
        </div>
      </section>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <p>
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
          Privacy policy
        </a>
      </p>
    </>
  );
}
