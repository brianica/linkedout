import { useState, type ChangeEvent } from 'react';
import type { PersonDraft } from '../lib/draft';
import { toPhoto } from '../lib/photo';

/** The person's picture, or their initials. */
export function Avatar({ name, photo, size }: { name: string; photo?: string; size: number }) {
  const style = { width: size, height: size, fontSize: size * 0.38 };
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();

  return photo ? (
    <img className="avatar" src={photo} alt="" style={style} />
  ) : (
    <span className="avatar" aria-hidden="true" style={style}>
      {initials || '?'}
    </span>
  );
}

export function PhotoPicker({
  draft,
  setDraft,
}: {
  draft: PersonDraft;
  setDraft: (change: (draft: PersonDraft) => PersonDraft) => void;
}) {
  const [error, setError] = useState('');

  async function onChoose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const photo = await toPhoto(file);
      setDraft((current) => ({ ...current, photo, photoSource: 'upload' }));
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
    input.value = ''; // so the same file can be chosen again
  }

  return (
    <div className="photo">
      <Avatar name={draft.name} photo={draft.photo} size={80} />
      <label className="upload">
        {draft.photo ? 'Change photo' : 'Upload photo'}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={onChoose} />
      </label>
      {draft.photo && (
        <button
          type="button"
          className="link"
          onClick={() => setDraft((current) => ({ ...current, photo: '', photoSource: '' }))}
        >
          Remove
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
