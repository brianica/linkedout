import { useState, type KeyboardEvent } from 'react';
import { db, type CustomField } from '../lib/db';
import { addField, countWithField, deleteField, listFields, renameField } from '../lib/fields';
import { useLive } from './useLive';

// These controls sit inside the person form: Enter must not save the person.
const onEnter = (action: () => void) => (event: KeyboardEvent) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  action();
};

/** The user's own fields: every person shows all of them, filled in or not. */
export function CustomFields({
  values,
  onChange,
  focus,
}: {
  focus?: string;
  values: Record<string, string>;
  onChange: (id: string, value: string) => void;
}) {
  const [fields = []] = useLive(() => listFields(db), []);
  const [name, setName] = useState('');
  const [added, setAdded] = useState('');
  const [error, setError] = useState('');

  async function onAdd() {
    if (!name.trim()) return;
    try {
      const field = await addField(db, name);
      setAdded(field.id);
      setName('');
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  return (
    <>
      {fields.map((field) => (
        <label key={field.id}>
          {field.name}
          <input
            value={values[field.id] ?? ''}
            onChange={(event) => onChange(field.id, event.target.value)}
            autoFocus={field.id === added || field.id === focus}
            autoComplete="off"
          />
        </label>
      ))}
      <div className="row">
        <input
          aria-label="New field name"
          placeholder="New field, e.g. WeChat"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={onEnter(onAdd)}
          autoComplete="off"
        />
        <button type="button" className="secondary" onClick={onAdd} disabled={!name.trim()}>
          Add field
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {fields.length > 0 && (
        <details>
          <summary>Rename or delete fields</summary>
          {fields.map((field) => (
            <FieldTools key={field.id} field={field} />
          ))}
        </details>
      )}
    </>
  );
}

function FieldTools({ field }: { field: CustomField }) {
  const [name, setName] = useState(field.name);
  // How many people lose a value, while asking to confirm; null otherwise.
  const [losing, setLosing] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  const rename = () => run(() => renameField(db, field.id, name));

  return (
    <div className="tool">
      <div className="row">
        <input
          aria-label={`New name for ${field.name}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={onEnter(rename)}
        />
        <button
          type="button"
          className="secondary"
          onClick={rename}
          disabled={!name.trim() || name === field.name}
        >
          Rename
        </button>
      </div>
      {/* Two presses: there is no undo. */}
      <button
        type="button"
        className="link"
        onBlur={() => setLosing(null)}
        onClick={() =>
          run(async () => {
            if (losing === null) setLosing(await countWithField(db, field.id));
            else await deleteField(db, field.id);
          })
        }
      >
        {losing === null
          ? `Delete ${field.name}`
          : `Really delete? ${losing} ${losing === 1 ? 'person loses' : 'people lose'} this value.`}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
