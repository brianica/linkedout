import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/Photo';
import { useAutoSync } from '../../components/useAutoSync';
import { useBadges } from '../../components/useBadges';
import { useLive } from '../../components/useLive';
import { CONNECTION_LABEL, connectionOf } from '../../lib/connection';
import { db } from '../../lib/db';
import { listGroups } from '../../lib/groups';
import { searchPeople } from '../../lib/search';
import { DataPanel } from './DataPanel';
import { GroupTools } from './GroupTools';
import { ImportPanel } from './ImportPanel';
import { PersonEditor } from './PersonEditor';
import { SheetPanel } from './SheetPanel';
import { TrashPanel } from './TrashPanel';

// Imports can bring thousands of people: draw them a page at a time.
const PAGE = 200;

export function App() {
  useAutoSync();
  useBadges();
  const [data, error] = useLive(
    async () => ({
      people: await db.people.toArray(),
      notes: await db.notes.toArray(),
      groups: await listGroups(db),
      trashed: await db.trash.count(),
    }),
    [],
  );
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [connection, setConnection] = useState('');
  // null: nothing open. 'new': adding by hand. 'import', 'sheet', 'data', 'trash'. Otherwise a person's id.
  const [selected, setSelected] = useState<string | null>(null);
  const unsaved = useRef(false);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => unsaved.current && event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);

  function open(next: string | null) {
    if (next === selected) return;
    if (unsaved.current && !confirm('Discard your unsaved changes?')) return;
    unsaved.current = false;
    setSelected(next);
  }

  if (!data) return error ? <p role="alert">{error}</p> : null;

  // A deleted group must not leave the list filtered to nothing.
  const group = data.groups.find((g) => g.id === groupId);
  const found = searchPeople(
    data.people,
    data.notes,
    data.groups,
    query,
    group?.id,
    connection,
  );
  const person = data.people.find((p) => p.id === selected);
  const groupNames = new Map(data.groups.map((g) => [g.id, g.name]));
  // Two contacts with one profile link are probably the same person.
  const links = new Set<string>();
  const sharedLinks = new Set<string>();
  for (const { profileUrl } of data.people) {
    if (profileUrl && links.has(profileUrl)) sharedLinks.add(profileUrl);
    links.add(profileUrl);
  }

  return (
    <div className="contacts">
      <nav aria-label="Contacts">
        <header>
          <h1>MetNotes</h1>
          <div className="actions wrap">
            <button type="button" className="secondary" onClick={() => open('import')}>
              Import CSV
            </button>
            <button type="button" className="secondary" onClick={() => open('sheet')}>
              Google Sheet
            </button>
            <button type="button" className="secondary" onClick={() => open('data')}>
              Your data
            </button>
            <button type="button" onClick={() => open('new')}>
              Add person
            </button>
          </div>
        </header>
        <input
          type="search"
          aria-label="Search"
          placeholder="Search names, companies, notes…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
        />
        <select
          aria-label="Connection filter"
          value={connection}
          onChange={(event) => {
            setConnection(event.target.value);
            setLimit(PAGE);
          }}
        >
          <option value="">Connections and others</option>
          <option value="yes">Connections only</option>
          <option value="no">Not connections</option>
          <option value="unknown">Connection not known</option>
        </select>
        <select
          aria-label="Group filter"
          value={group?.id ?? ''}
          onChange={(event) => {
            setGroupId(event.target.value);
            setLimit(PAGE);
          }}
        >
          <option value="">All groups</option>
          {data.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        {group && <GroupTools key={group.id} group={group} />}
        <p className="note" role="status">
          {found.length} of {data.people.length} people
        </p>
        <ul className="people">
          {found.slice(0, limit).map((p) => (
            <li key={p.id}>
              <button type="button" aria-current={p.id === selected} onClick={() => open(p.id)}>
                <Avatar name={p.name} photo={p.photo} size={40} />
                <div>
                  <strong>{p.name}</strong>
                  {connectionOf(p) && (
                    <span className={`badge ${connectionOf(p)}`}>
                      {CONNECTION_LABEL[connectionOf(p)]}
                    </span>
                  )}
                  <span>{p.headline || [p.title, p.company].filter(Boolean).join(', ')}</span>
                  <small>
                    {(p.groupIds ?? []).map((id) => groupNames.get(id)).filter(Boolean).join(' · ')}
                  </small>
                  {sharedLinks.has(p.profileUrl) && (
                    <small className="flag">Same profile link as another contact</small>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
        {found.length > limit && (
          <button type="button" className="secondary" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </button>
        )}
        {data.trashed > 0 && (
          <button type="button" className="link" onClick={() => open('trash')}>
            Trash ({data.trashed})
          </button>
        )}
      </nav>
      <main>
        {selected === 'trash' ? (
          <TrashPanel />
        ) : selected === 'data' ? (
          <DataPanel />
        ) : selected === 'sheet' ? (
          <SheetPanel />
        ) : selected === 'import' ? (
          <ImportPanel saved={data.people} />
        ) : selected === 'new' || person ? (
          <PersonEditor
            key={selected}
            person={person}
            onDirty={(dirty) => (unsaved.current = dirty)}
            onSaved={setSelected}
            onClosed={() => {
              unsaved.current = false;
              setSelected(null);
            }}
          />
        ) : (
          <p className="note">
            {data.people.length
              ? 'Choose someone on the left.'
              : 'Nobody saved yet. Add a person here, or save a profile from the side panel.'}
          </p>
        )}
      </main>
    </div>
  );
}
