import { useState, type FormEvent } from 'react';
import { Groups, PickedGroups } from '../../components/Groups';
import { FirstNote, Notes } from '../../components/Notes';
import { PersonFields, ProfileLink } from '../../components/PersonFields';
import { LinkedInDetails, Who, YourDetails } from '../../components/ProfileCard';
import { SaveBar } from '../../components/SaveBar';
import { useDraft } from '../../components/useDraft';
import { useLive } from '../../components/useLive';
import { db } from '../../lib/db';
import { isChanged, type PersonDraft } from '../../lib/draft';
import { addToGroup } from '../../lib/groups';
import { addNote, today } from '../../lib/notes';
import { findByProfileUrl, savePerson } from '../../lib/people';
import { downloadPhoto } from '../../lib/photo';
import { readActiveProfile } from './readActiveProfile';

const READ_FIELDS = ['name', 'headline', 'company', 'location'] as const;

/** Mount with key={profileUrl} so nothing typed carries over between profiles. */
export function ProfileForm({ profileUrl }: { profileUrl: string }) {
  // undefined while loading, null if this profile isn't saved.
  const [person, loadError] = useLive(
    async () => (await findByProfileUrl(db, profileUrl)) ?? null,
    [profileUrl],
  );
  const { draft, saved, setDraft, discard, reset } = useDraft(person);
  // Someone saved is shown as a card; a form opens for one part at a time.
  const [editing, setEditing] = useState<'yours' | 'linkedin' | null>(null);
  const [focus, setFocus] = useState<string>();
  // Groups chosen for someone not saved yet.
  const [picked, setPicked] = useState<string[]>([]);
  // Their first note. Kept, like other half-written notes, if the tab moves on.
  const noteKey = `note-draft:new:${profileUrl}`;
  const [noteText, setNoteText] = useState(() => localStorage.getItem(noteKey) ?? '');
  const [noteDate, setNoteDate] = useState(today);
  // Set when the open form is showing what a refresh has already saved.
  const [refreshed, setRefreshed] = useState(false);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  // What the last refresh replaced, so it can be put back.
  const [undo, setUndo] = useState<Partial<PersonDraft> | null>(null);

  async function onFill() {
    setReading(true);
    setNote('');
    setError('');
    setUndo(null);
    try {
      const found = await readActiveProfile(profileUrl);
      if (!found) {
        setError(
          "Couldn't read this profile. Open the person's main profile page, let it load, and try again.",
        );
        return;
      }
      // An uploaded photo wins over LinkedIn's.
      const keepOwn = draft.photoSource === 'upload';
      const photo =
        found.photoUrl && !keepOwn ? await downloadPhoto(found.photoUrl).catch(() => '') : '';

      // A field the page doesn't have is left as it is.
      const fromPage: Partial<PersonDraft> = {};
      for (const key of READ_FIELDS) if (found[key]) fromPage[key] = found[key];
      if (photo) Object.assign(fromPage, { photo, photoSource: 'linkedin' });

      if (found.connection) fromPage.connection = found.connection;
      if (found.schools.length) fromPage.schools = found.schools.join('\n');
      if (found.employers.length) fromPage.employers = found.employers.join('\n');

      const missing: string[] = READ_FIELDS.filter((key) => !found[key]);
      if (!found.connection) missing.push('connection status');
      if (!photo && !keepOwn) missing.push('photo');
      let gaps = missing.length ? ` Couldn't get: ${missing.join(', ')}.` : '';
      // LinkedIn loads Experience only when you scroll to it.
      if (!found.employers.length) {
        const button = person ? 'Refresh from page' : 'Fill from page';
        gaps += ` For past employers, scroll down to Experience on the profile, then click ${button} again.`;
      }

      if (person) {
        await saveRefresh(fromPage, gaps);
        setEditing('linkedin');
        setRefreshed(true);
      } else {
        setDraft((current) => ({ ...current, ...fromPage }));
        setNote(`Filled from the page. Check the details, then click Save contact.${gaps}`);
      }
    } catch (reason) {
      setError(`Could not read the page: ${(reason as Error).message}`);
    } finally {
      setReading(false);
    }
  }

  // Someone already saved is updated straight away: a second step to save was
  // easy to miss. Only what the page changed is written; other edits stay open.
  async function saveRefresh(fromPage: Partial<PersonDraft>, gaps: string) {
    const changed = (Object.keys(fromPage) as (keyof typeof fromPage)[]).filter(
      (key) => fromPage[key] !== saved[key],
    );
    if (!changed.length) {
      setNote(`Already up to date.${gaps}`);
      return;
    }
    const pick = (from: Partial<PersonDraft>) =>
      Object.fromEntries(changed.map((key) => [key, from[key]])) as Partial<PersonDraft>;
    await savePerson(db, { ...pick(fromPage), profileUrl, name: fromPage.name ?? saved.name });
    setUndo(pick(saved));
    const what = changed.filter((key) => key !== 'photoSource').join(', ');
    setNote(`Saved from the page: ${what || 'photo'}.${gaps}`);
  }

  async function onUndo() {
    try {
      await savePerson(db, { name: saved.name, ...undo, profileUrl });
      setUndo(null);
      setNote('Put back as it was.');
    } catch (reason) {
      setError(`Could not undo: ${(reason as Error).message}`);
    }
  }

  function leaveEditing() {
    setEditing(null);
    setFocus(undefined);
    setRefreshed(false);
    setNote('');
    setUndo(null);
  }

  function changeNote(text: string) {
    setNoteText(text);
    if (text) localStorage.setItem(noteKey, text);
    else localStorage.removeItem(noteKey);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const stored = await savePerson(db, { ...draft, profileUrl });
      for (const name of picked) await addToGroup(db, stored.id, name);
      if (!person && noteText.trim()) {
        await addNote(db, stored.id, { date: noteDate || today(), text: noteText });
        changeNote('');
      }
      setPicked([]);
      reset(stored);
      leaveEditing();
      setError('');
    } catch (reason) {
      setError(`Could not save: ${(reason as Error).message}`);
    }
  }

  if (person === undefined) return loadError ? <p role="alert">{loadError}</p> : null;

  const refreshButton = (
    <button type="button" className="secondary" onClick={onFill} disabled={reading}>
      {person ? 'Refresh from page' : 'Fill from page'}
    </button>
  );

  function editYours(field?: string) {
    // Asking to add the date fills in today. Opening the form for something
    // else leaves it empty, so old contacts aren't dated today.
    if (field === 'metOn') {
      setDraft((current) => ({ ...current, metOn: current.metOn || today() }));
    }
    setFocus(field);
    setEditing('yours');
  }

  if (person && !editing) {
    return (
      <div className="card">
        <Who person={person} />
        <LinkedInDetails
          person={person}
          refreshButton={refreshButton}
          onEdit={() => setEditing('linkedin')}
        />
        {error && <p role="alert">{error}</p>}
        <Groups personId={person.id} compact />
        <YourDetails person={person} onEdit={editYours} />
        <Notes personId={person.id} compact />
      </div>
    );
  }

  return (
    <>
      <form id="person-form" onSubmit={onSubmit}>
        {person ? (
          <Who person={person} />
        ) : (
          <>
            <p className="status" role="status">
              Not saved yet
            </p>
            <ProfileLink url={profileUrl} />
          </>
        )}
        {editing !== 'yours' && refreshButton}
        {note && (
          <p className="notice" role="status">
            {note}
            {undo && (
              <button type="button" className="link" onClick={onUndo}>
                Undo
              </button>
            )}
          </p>
        )}
        <div className="card">
          {person ? (
            <Groups personId={person.id} compact />
          ) : (
            <PickedGroups draft={draft} picked={picked} onChange={setPicked} />
          )}
          {!person && (
            <FirstNote date={noteDate} text={noteText} onDate={setNoteDate} onText={changeNote} />
          )}
        </div>
        <PersonFields
          show={person ? (editing ?? 'all') : 'all'}
          focus={focus}
          draft={draft}
          setDraft={setDraft}
        />
        {error && <p role="alert">{error}</p>}
      </form>
      {/* Notes save on their own, so they sit outside the form being edited. */}
      {person && (
        <div className="card">
          <Notes personId={person.id} compact />
        </div>
      )}
      <SaveBar
        isNew={!person}
        dirty={isChanged(draft, saved)}
        canSave={Boolean(draft.name.trim())}
        open={editing !== null}
        onCancel={
          person || isChanged(draft, saved) || picked.length || noteText
            ? () => {
                discard();
                setPicked([]);
                changeNote('');
                setNoteDate(today());
                setError('');
                leaveEditing();
              }
            : undefined
        }
        onDone={person && refreshed ? leaveEditing : undefined}
      />
    </>
  );
}
