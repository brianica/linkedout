import { useEffect, useState, type FormEvent } from 'react';
import { Groups } from '../../components/Groups';
import { Notes } from '../../components/Notes';
import { PersonFields, ProfileLink } from '../../components/PersonFields';
import { LinkedInDetails, Who, YourDetails } from '../../components/ProfileCard';
import { SaveBar } from '../../components/SaveBar';
import { useDraft } from '../../components/useDraft';
import { db, type Person } from '../../lib/db';
import { isChanged } from '../../lib/draft';
import { today } from '../../lib/notes';
import { createPerson, deletePerson, updatePerson } from '../../lib/people';

/**
 * A saved person as a card, with groups and notes open for adding; or the form
 * for adding one when `person` is undefined.
 */
export function PersonEditor({
  person,
  onDirty,
  onSaved,
  onClosed,
}: {
  person?: Person;
  onDirty: (dirty: boolean) => void;
  onSaved: (id: string) => void;
  onClosed: () => void;
}) {
  const { draft, saved, setDraft, discard, reset } = useDraft(person ?? null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  // Which part of the card is open as a form.
  const [editing, setEditing] = useState<'yours' | 'linkedin' | null>(null);
  const [focus, setFocus] = useState<string>();
  const dirty = isChanged(draft, saved);

  useEffect(() => {
    onDirty(dirty);
  }, [dirty]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const stored = person
        ? await updatePerson(db, person.id, draft)
        : await createPerson(db, draft);
      reset(stored);
      setEditing(null);
      setError('');
      onDirty(false);
      onSaved(stored.id);
    } catch (reason) {
      setError(`Could not save: ${(reason as Error).message}`);
    }
  }

  async function onDelete() {
    if (!confirming) return setConfirming(true);
    try {
      await deletePerson(db, person!.id);
      localStorage.removeItem(`note-draft:${person!.id}`);
      onClosed();
    } catch (reason) {
      setError(`Could not delete: ${(reason as Error).message}`);
    }
  }

  function editYours(field?: string) {
    // As in the side panel: only asking to add the date fills in today.
    if (field === 'metOn') {
      setDraft((current) => ({ ...current, metOn: current.metOn || today() }));
    }
    setFocus(field);
    setEditing('yours');
  }

  const form = (
    <form id="person-form" onSubmit={onSubmit}>
      <PersonFields
        editLink
        show={editing ?? 'all'}
        focus={focus}
        draft={draft}
        setDraft={setDraft}
      />
      {error && <p role="alert">{error}</p>}
    </form>
  );
  const saveBar = (
    <SaveBar
      isNew={!person}
      dirty={dirty}
      canSave={Boolean(draft.name.trim())}
      open={editing !== null}
      // A new person has nothing to go back to, so Cancel closes the form.
      onCancel={
        person
          ? () => {
              discard();
              setError('');
              setFocus(undefined);
              setEditing(null);
            }
          : onClosed
      }
    />
  );

  if (!person) {
    return (
      <>
        <h2>New person</h2>
        {form}
        {saveBar}
      </>
    );
  }

  return (
    <>
      <div className="title">
        <Who person={person} />
        {person.profileUrl && <ProfileLink url={person.profileUrl} />}
      </div>
      <div className="editor">
        {/* Groups and notes are what you come back for, so they lead. */}
        <div className="editor-side card">
          <Groups personId={person.id} />
          <Notes personId={person.id} />
        </div>
        <div className="editor-main card">
          {editing ? (
            form
          ) : (
            <>
              <YourDetails person={person} onEdit={editYours} />
              <LinkedInDetails person={person} onEdit={() => setEditing('linkedin')} />
              {error && <p role="alert">{error}</p>}
            </>
          )}
          {/* Two presses: there is no undo. */}
          <button
            type="button"
            className="danger"
            onClick={onDelete}
            onBlur={() => setConfirming(false)}
          >
            {confirming ? `Really delete ${person.name} and their notes?` : 'Delete person'}
          </button>
        </div>
      </div>
      {saveBar}
    </>
  );
}
