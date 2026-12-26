import { CONNECTION_LABEL } from '../lib/connection';
import type { PersonDraft } from '../lib/draft';
import { CustomFields } from './CustomFields';
import { PhotoPicker } from './Photo';

type TextKey = Exclude<keyof PersonDraft, 'custom' | 'photo' | 'photoSource'>;
type Field = { key: TextKey; label: string; type?: string; hint?: string };

/** What you add yourself; LinkedIn doesn't know it. */
const YOURS: Field[] = [
  { key: 'metWhere', label: 'Met where' },
  { key: 'metOn', label: 'Met on', type: 'date' },
  { key: 'emails', label: 'Emails', hint: 'Separate with commas' },
  { key: 'phone', label: 'Phone', type: 'tel' },
  { key: 'addedOn', label: 'Added on', type: 'date' },
];
const FROM_LINKEDIN: Field[] = [
  { key: 'connection', label: 'Connection' },
  { key: 'headline', label: 'Headline' },
  { key: 'title', label: 'Title' },
  { key: 'company', label: 'Company' },
  { key: 'location', label: 'Location' },
  { key: 'connectedOn', label: 'Connected on', type: 'date' },
  { key: 'profileUrl', label: 'Profile link', hint: 'linkedin.com/in/…' },
];

export function PersonFields({
  draft,
  setDraft,
  editLink = false,
  show = 'all',
  focus,
}: {
  draft: PersonDraft;
  setDraft: (change: (draft: PersonDraft) => PersonDraft) => void;
  /** The side panel takes the link from the open tab, so it isn't editable there. */
  editLink?: boolean;
  show?: 'all' | 'yours' | 'linkedin';
  /** The field to put the cursor in: a key above, or a custom field's id. */
  focus?: string;
}) {
  const input = ({ key, label, type, hint }: Field) => {
    const onChange = (event: { target: { value: string } }) => {
      const value = event.target.value;
      setDraft((current) => ({ ...current, [key]: value }));
    };
    return (
      <label key={key}>
        {label}
        {key === 'connection' ? (
          <select name={key} value={draft[key]} onChange={onChange}>
            <option value="">Not known</option>
            <option value="yes">{CONNECTION_LABEL.yes}</option>
            <option value="no">{CONNECTION_LABEL.no}</option>
          </select>
        ) : (
          <input
            name={key}
            type={type}
            placeholder={hint}
            value={draft[key]}
            onChange={onChange}
            autoFocus={key === focus}
            autoComplete="off"
          />
        )}
      </label>
    );
  };

  return (
    <>
      {show !== 'yours' && (
        <>
          <PhotoPicker draft={draft} setDraft={setDraft} />
          {input({ key: 'name', label: 'Name' })}
        </>
      )}
      {show !== 'linkedin' && (
        <fieldset>
          <legend>Your details</legend>
          {YOURS.map(input)}
          <CustomFields
            focus={focus}
            values={draft.custom}
            onChange={(id, value) =>
              setDraft((current) => ({ ...current, custom: { ...current.custom, [id]: value } }))
            }
          />
        </fieldset>
      )}
      {show !== 'yours' && (
        <fieldset className="compact">
          <legend>From LinkedIn</legend>
          {FROM_LINKEDIN.filter((field) => editLink || field.key !== 'profileUrl').map(input)}
        </fieldset>
      )}
    </>
  );
}

export function ProfileLink({ url }: { url: string }) {
  return (
    <a className="url" href={url} target="_blank" rel="noreferrer">
      {url.replace('https://www.', '')}
    </a>
  );
}
