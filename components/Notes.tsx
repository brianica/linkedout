import { useState, type FormEvent } from 'react';
import { db, type Note } from '../lib/db';
import { addNote, deleteNote, listNotes, today, updateNote } from '../lib/notes';
import { showDate } from '../lib/format';
import { useLive } from './useLive';

/**
 * The note for someone not saved yet. It is saved along with them, so it has no
 * button or <form> of its own.
 */
export function FirstNote({
  date,
  text,
  onDate,
  onText,
}: {
  date: string;
  text: string;
  onDate: (date: string) => void;
  onText: (text: string) => void;
}) {
  return (
    <section aria-labelledby="notes-title">
      <h2 id="notes-title">Notes</h2>
      <input
        type="date"
        aria-label="Note date"
        value={date}
        onChange={(event) => onDate(event.target.value)}
      />
      <textarea
        aria-label="New note"
        placeholder="Where you met, what you talked about…"
        rows={3}
        value={text}
        onChange={(event) => onText(event.target.value)}
      />
    </section>
  );
}

/** `compact` hides the form until asked. */
export function Notes({ personId, compact = false }: { personId: string; compact?: boolean }) {
  // Half-written notes are kept per person: a click on LinkedIn switches the
  // panel to someone else and must not throw the text away.
  const draftKey = `note-draft:${personId}`;
  const [notes = []] = useLive(() => listNotes(db, personId), [personId]);
  const [date, setDate] = useState(today);
  const [text, setText] = useState(() => localStorage.getItem(draftKey) ?? '');
  // A half-written note opens the form again, so it isn't forgotten.
  const [adding, setAdding] = useState(() => Boolean(localStorage.getItem(draftKey)));
  const [editing, setEditing] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState('');
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  function changeText(value: string) {
    setText(value);
    if (value) localStorage.setItem(draftKey, value);
    else localStorage.removeItem(draftKey);
  }

  function onAdd(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await addNote(db, personId, { date, text });
      changeText('');
      setDate(today());
      setAdding(false);
    });
  }

  function onSaveEdit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await updateNote(db, editing!.id, editing!);
      setEditing(null);
    });
  }

  return (
    <section aria-labelledby="notes-title">
      <div className="head">
        <h2 id="notes-title">Notes</h2>
        {compact && !adding && (
          <button type="button" className="link" onClick={() => setAdding(true)}>
            + Add note
          </button>
        )}
      </div>
      {compact && !notes.length && !adding && <p className="note">No notes yet.</p>}
      {(!compact || adding) && (
        <form onSubmit={onAdd}>
          <input
            type="date"
            aria-label="Note date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <textarea
            aria-label="New note"
            placeholder="Where you met, what you talked about…"
            autoFocus={compact}
            rows={3}
            value={text}
            onChange={(event) => changeText(event.target.value)}
          />
          <div className="row">
            <button type="submit" disabled={!text.trim() || !date}>
              Add note
            </button>
            {compact && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  changeText('');
                  setDate(today());
                  setError('');
                  setAdding(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <ul className="notes">
        {notes.map((note) => (
          <li key={note.id}>
            {editing?.id === note.id ? (
              <form onSubmit={onSaveEdit}>
                <input
                  type="date"
                  aria-label="Edit date"
                  value={editing.date}
                  onChange={(event) => setEditing({ ...editing, date: event.target.value })}
                />
                <textarea
                  aria-label="Edit note"
                  rows={3}
                  value={editing.text}
                  onChange={(event) => setEditing({ ...editing, text: event.target.value })}
                />
                <div className="actions">
                  <button type="submit" disabled={!editing.text.trim() || !editing.date}>
                    Save note
                  </button>
                  <button type="button" className="link" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="head">
                  <time dateTime={note.date}>{showDate(note.date)}</time>
                  <div className="actions">
                    <button type="button" className="link" onClick={() => setEditing(note)}>
                      Edit
                    </button>
                    {/* Two presses: there is no undo. */}
                    <button
                      type="button"
                      className="link"
                      onBlur={() => setDeleting('')}
                      onClick={() =>
                        deleting === note.id
                          ? run(() => deleteNote(db, note.id))
                          : setDeleting(note.id)
                      }
                    >
                      {deleting === note.id ? 'Really delete?' : 'Delete'}
                    </button>
                  </div>
                </div>
                <p className="text">{note.text}</p>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
