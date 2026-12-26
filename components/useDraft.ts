import { useState } from 'react';
import { mergeDraft, toDraft, type PersonDraft } from '../lib/draft';
import type { Person } from '../lib/db';
import { today } from '../lib/notes';

/** Form state that follows the saved record without overwriting edits. */
export function useDraft(person: Person | null | undefined) {
  // Someone new (null) starts with both dates set to today. They are part of
  // the starting point, so an untouched form doesn't count as edited.
  const saved =
    person === null ? { ...toDraft(), addedOn: today(), metOn: today() } : toDraft(person);
  const [state, setState] = useState({ base: saved, draft: saved });

  // Adjusted during render, as React recommends for state derived from props.
  if (JSON.stringify(state.base) !== JSON.stringify(saved)) {
    setState({ base: saved, draft: mergeDraft(state.base, state.draft, saved) });
  }

  return {
    draft: state.draft,
    saved,
    setDraft: (change: (draft: PersonDraft) => PersonDraft) =>
      setState((current) => ({ ...current, draft: change(current.draft) })),
    /** Cancel: back to where the form started. */
    discard: () => setState({ base: saved, draft: saved }),
    /** After saving: show the values as they were stored. */
    reset: (stored: Person) => setState({ base: toDraft(stored), draft: toDraft(stored) }),
  };
}
