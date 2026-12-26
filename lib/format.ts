/** "2026-11-20" as a short date in the reader's own style. */
export function showDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year!, month! - 1, day).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

/** A moment as YYYY-MM-DD on this computer's calendar. */
export function localDate(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The day someone was added: what you set, else the day the record was made. */
export const addedOnOf = (person: { addedOn?: string; createdAt: string }) =>
  person.addedOn || localDate(new Date(person.createdAt));
