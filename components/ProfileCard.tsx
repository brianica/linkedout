import type { ReactNode } from 'react';
import { CONNECTION_LABEL, connectionOf } from '../lib/connection';
import { db, type Person } from '../lib/db';
import { listFields } from '../lib/fields';
import { addedOnOf, showDate } from '../lib/format';
import { Avatar } from './Photo';
import { useLive } from './useLive';

/*
 * A saved person at a glance, in the side panel and on the contacts page:
 * LinkedIn's own details kept short, and what you added, each edited on its own.
 */

/** Who they are, at the top of both the card and the form. */
export function Who({ person }: { person: Person }) {
  const connection = connectionOf(person);
  return (
    <div className="who">
      <Avatar name={person.name} photo={person.photo} size={48} />
      <div>
        <strong>{person.name}</strong>
        {connection && (
          <span className={`badge ${connection}`}>{CONNECTION_LABEL[connection]}</span>
        )}
      </div>
    </div>
  );
}

export function LinkedInDetails({
  person,
  refreshButton,
  onEdit,
}: {
  person: Person;
  refreshButton?: ReactNode;
  onEdit: () => void;
}) {
  const role = [person.title, person.company].filter(Boolean).join(' · ');

  return (
    <details className="linkedin" open>
      <summary>From LinkedIn</summary>
      {person.headline && <p>{person.headline}</p>}
      {role && <p>{role}</p>}
      {person.location && <p>{person.location}</p>}
      {person.connectedOn && <p>Connected {showDate(person.connectedOn)}</p>}
      <div className="row">
        <button type="button" className="link" onClick={onEdit}>
          Edit LinkedIn details
        </button>
        {refreshButton}
      </div>
    </details>
  );
}

export function YourDetails({
  person,
  onEdit,
}: {
  person: Person;
  /** `focus` names the empty field that was clicked. */
  onEdit: (focus?: string) => void;
}) {
  const [fields = []] = useLive(() => listFields(db), []);

  /** [label, value, the field to focus when there's no value yet] */
  const yours: [string, ReactNode, string][] = [
    ['Met where', person.metWhere, 'metWhere'],
    ['Met on', person.metOn && showDate(person.metOn), 'metOn'],
    ...fields.map((f): [string, ReactNode, string] => [f.name, person.custom?.[f.id], f.id]),
    [
      'Email',
      person.emails?.length
        ? person.emails.map((email) => (
            <a key={email} href={`mailto:${email}`}>
              {email}
            </a>
          ))
        : null,
      'emails',
    ],
    ['Phone', person.phone, 'phone'],
  ];

  return (
    <section aria-labelledby="yours-title">
      <div className="head">
        <h2 id="yours-title">Your details</h2>
        <button type="button" className="link" onClick={() => onEdit()}>
          Edit your details
        </button>
      </div>
      <dl>
        {yours.map(([label, value, focus]) => (
          <div key={focus}>
            <dt>{label}</dt>
            <dd>
              {value || (
                <button
                  type="button"
                  className="link"
                  aria-label={`Add ${label}`}
                  onClick={() => onEdit(focus)}
                >
                  + Add
                </button>
              )}
            </dd>
          </div>
        ))}
        <div>
          <dt>Added</dt>
          <dd>{showDate(addedOnOf(person))}</dd>
        </div>
      </dl>
    </section>
  );
}
