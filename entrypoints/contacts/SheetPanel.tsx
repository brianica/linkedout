import { useState } from 'react';
import { useLive } from '../../components/useLive';
import { db } from '../../lib/db';
import { googleRequest, signIn } from '../../lib/google';
import { listSheets } from '../../lib/sheets';
import {
  connect,
  connectedSheet,
  disconnect,
  lastConflicts,
  ownSheet,
  syncNow,
  syncStatus,
} from '../../lib/sync';

type Sheets = Awaited<ReturnType<typeof listSheets>>;

/** Connects a Google Sheet, shows how syncing is going and asks when unsure. */
export function SheetPanel() {
  const [state] = useLive(
    async () => ({
      sheetId: await connectedSheet(db),
      status: await syncStatus(db),
      conflicts: await lastConflicts(db),
    }),
    [],
  );
  // Sheets made by other computers, offered when this one has none yet.
  const [choices, setChoices] = useState<Sheets | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const start = () =>
    run(async () => {
      await signIn(true);
      const own = await ownSheet(db, googleRequest);
      const others = own ? [] : await listSheets(googleRequest);
      if (others.length) setChoices(others);
      else await connect(db, googleRequest, own);
    });
  const use = (sheetId?: string) =>
    run(async () => {
      await connect(db, googleRequest, sheetId);
      setChoices(null);
    });
  // Asks Google to sign in again first, in case that is why syncing failed.
  const sync = (options?: { missing: 'delete' | 'restore' }) =>
    run(async () => {
      await signIn(true);
      await syncNow(db, googleRequest, options);
    });

  if (!state) return null;
  const { sheetId, status, conflicts } = state;

  return (
    <>
      <h2>Google Sheet</h2>
      <p>
        MetNotes keeps your contacts, notes and groups in step with a Sheet in your Google Drive.
        You can edit either one. If both changed the same thing, this extension's value wins and
        the other is logged on the Conflicts tab. Photos aren't included.
      </p>
      {!chrome.runtime.getManifest().oauth2?.client_id ? (
        <p role="alert">
          Google Sheet sync is off: this build has no Google client ID. If you built MetNotes
          yourself, follow "Google Sheet setup" in the README, using extension ID{' '}
          <code>{chrome.runtime.id}</code>.
        </p>
      ) : !sheetId && choices ? (
        <>
          <p>
            There is already a MetNotes Sheet in your Drive. Use it to share contacts with the
            computer that made it, or start a separate one.
          </p>
          {choices.map((sheet) => (
            <button key={sheet.id} type="button" disabled={busy} onClick={() => use(sheet.id)}>
              Use "{sheet.name}", changed {new Date(sheet.modifiedTime).toLocaleString()}
            </button>
          ))}
          <button type="button" className="secondary" disabled={busy} onClick={() => use()}>
            Create a new Sheet
          </button>
        </>
      ) : !sheetId ? (
        <button type="button" onClick={start} disabled={busy}>
          {busy ? 'Connecting…' : 'Connect Google Sheet'}
        </button>
      ) : (
        <>
          <p role="status">
            {busy
              ? 'Syncing…'
              : !status
                ? 'Waiting for the first sync.'
                : status.state === 'ok'
                  ? `Last synced ${new Date(status.at).toLocaleString()}.`
                  : status.state === 'error'
                    ? `Couldn't sync: ${status.message}`
                    : status.message}
          </p>
          {conflicts && (
            <p className="note">
              {conflicts.count} {conflicts.count === 1 ? 'item was' : 'items were'} added to the
              Conflicts tab on {new Date(conflicts.at).toLocaleString()}.
            </p>
          )}
          <p>
            <a
              href={`https://docs.google.com/spreadsheets/d/${sheetId}`}
              target="_blank"
              rel="noreferrer"
            >
              Open the Sheet
            </a>
          </p>
          <div className="actions wrap">
            {status?.state === 'missing' ? (
              <>
                <button type="button" disabled={busy} onClick={() => sync({ missing: 'restore' })}>
                  Put them back in the Sheet
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => sync({ missing: 'delete' })}
                >
                  Move them to Trash here
                </button>
              </>
            ) : status?.state === 'gone' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await disconnect(db);
                    await connect(db, googleRequest);
                  })
                }
              >
                Create a new Sheet
              </button>
            ) : (
              <button type="button" onClick={() => sync()} disabled={busy}>
                Sync now
              </button>
            )}
            <button type="button" className="link" onClick={() => run(() => disconnect(db))}>
              Disconnect
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
