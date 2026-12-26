import { useState, type ChangeEvent } from 'react';
import {
  importConnections,
  planImport,
  readConnections,
  type Connection,
  type ImportPlan,
} from '../../lib/connections';
import { db, type Person } from '../../lib/db';

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const rows = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`;

/** Reads Connections.csv, shows what would change, then imports on request. */
export function ImportPanel({ saved }: { saved: Person[] }) {
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [result, setResult] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onChoose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setResult(null);
    setError('');
    try {
      setConnections(readConnections(await file.text()));
    } catch (reason) {
      setConnections(null);
      setError((reason as Error).message);
    }
    input.value = ''; // so the same file can be chosen again
  }

  async function onImport() {
    setBusy(true);
    try {
      setResult(await importConnections(db, connections!));
      setConnections(null);
    } catch (reason) {
      setError(`Nothing was imported: ${(reason as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const plan = connections && planImport(connections, saved);
  const changes = plan ? plan.added.length + plan.updated.length : 0;

  return (
    <>
      <h2>Import LinkedIn connections</h2>
      <p>
        On LinkedIn, open Settings &amp; Privacy → Data privacy → Get a copy of your data, and ask
        for your connections. Unzip what LinkedIn sends and choose <code>Connections.csv</code>.
      </p>
      <label className="upload">
        Choose file
        <input type="file" accept=".csv,text/csv" onChange={onChoose} />
      </label>
      {error && <p role="alert">{error}</p>}
      {plan && (
        <section aria-label="Preview">
          <p>Nothing is saved yet. This file would:</p>
          <ul className="summary">
            <li>add {people(plan.added.length)}</li>
            <li>fill empty fields for {people(plan.updated.length)}</li>
            <li>leave {people(plan.unchanged)} unchanged</li>
            {plan.unusable > 0 && <li>skip {rows(plan.unusable)} with no name or profile link</li>}
            {plan.repeated > 0 && <li>skip {rows(plan.repeated)} listed twice</li>}
          </ul>
          <p>Your groups, notes and anything already filled in stay as they are.</p>
          {plan.added.length > 0 && (
            <p className="note">
              New: {plan.added.slice(0, 5).map((p) => p.name).join(', ')}
              {plan.added.length > 5 && ` and ${plan.added.length - 5} more`}
            </p>
          )}
          <button type="button" onClick={onImport} disabled={busy || !changes}>
            {busy ? 'Importing…' : changes ? 'Import now' : 'Nothing to import'}
          </button>
        </section>
      )}
      {result && (
        <p role="status">
          Done: added {people(result.added.length)}, updated {people(result.updated.length)}.
        </p>
      )}
    </>
  );
}
