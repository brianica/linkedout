import { useState } from 'react';

interface Props {
  mine: { id: string; name: string }[];
  /** Names from their profile, each one click to add. */
  suggestions: string[];
  /** Every group there is, to complete what is typed. */
  all: string[];
  /** Keeps the box for typing behind a button. */
  compact: boolean;
  onAdd: (name: string) => unknown;
  onRemove: (id: string) => unknown;
}

/**
 * The groups box. It has no <form> of its own, so it can also sit inside the
 * form for someone who isn't saved yet.
 */
export function GroupBox({ mine, suggestions, all, compact, onAdd, onRemove }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const taken = new Set(mine.map((group) => group.name.toLowerCase()));

  async function run(action: () => unknown) {
    try {
      await action();
      setError('');
      return true;
    } catch (reason) {
      setError((reason as Error).message);
      return false;
    }
  }

  function close() {
    setName('');
    setAdding(false);
  }

  async function addTyped() {
    if (name.trim() && (await run(() => onAdd(name)))) close();
  }

  return (
    <section aria-labelledby="groups-title">
      <div className="head">
        <h2 id="groups-title">Groups</h2>
        {compact && !adding && (
          <button type="button" className="link" onClick={() => setAdding(true)}>
            + Add to group
          </button>
        )}
      </div>
      {compact && !mine.length && !adding && <p className="note">No groups yet.</p>}
      {mine.length > 0 && (
        <ul className="chips">
          {mine.map((group) => (
            <li key={group.id}>
              {group.name}
              <button
                type="button"
                aria-label={`Remove from ${group.name}`}
                onClick={() => run(() => onRemove(group.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {suggestions.length > 0 && (
        <div className="suggestions">
          <span>Suggested:</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              aria-label={`Add to ${suggestion}`}
              onClick={() => run(() => onAdd(suggestion))}
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
      {(!compact || adding) && (
        <div className="row">
          <input
            aria-label="Group name"
            placeholder="Add to a group"
            list="group-names"
            autoFocus={compact}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // Enter must not also save the form around the box.
              event.preventDefault();
              void addTyped();
            }}
            autoComplete="off"
          />
          <datalist id="group-names">
            {all
              .filter((option) => !taken.has(option.toLowerCase()))
              .map((option) => (
                <option key={option} value={option} />
              ))}
          </datalist>
          <button type="button" onClick={addTyped} disabled={!name.trim()}>
            Add
          </button>
          {compact && (
            <button
              type="button"
              className="link"
              onClick={() => {
                close();
                setError('');
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
