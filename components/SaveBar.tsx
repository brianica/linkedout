/** Stays at the bottom of the screen while a form has something to save or leave. */
export function SaveBar({
  isNew,
  dirty,
  canSave,
  open = false,
  onCancel,
  onDone,
}: {
  isNew: boolean;
  dirty: boolean;
  canSave: boolean;
  /** The form was opened from a card, so it needs a way out even when unchanged. */
  open?: boolean;
  /** Drops what was typed. */
  onCancel?: () => void;
  /** For a form whose changes are already saved: closes it. */
  onDone?: () => void;
}) {
  if (onDone && !dirty) {
    return (
      <div className="savebar">
        <button type="button" className="done" onClick={onDone}>
          Done
        </button>
      </div>
    );
  }
  if (!isNew && !dirty && !open) return null;

  return (
    <div className="savebar">
      {/* Outside the form so it can stick below everything else too. */}
      <button type="submit" form="person-form" disabled={!canSave || (!isNew && !dirty)}>
        {isNew ? 'Save contact' : 'Save changes'}
      </button>
      {onCancel && (
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}
