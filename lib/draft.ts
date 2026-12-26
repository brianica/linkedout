import { connectionOf, parseConnection } from './connection';
import type { Person } from './db';
import { addedOnOf } from './format';
import { normalizeProfileUrl } from './profile-url';

/** A person as typed into a form: every field is text. */
export interface PersonDraft {
  name: string;
  profileUrl: string;
  headline: string;
  company: string;
  /** One per line; read from the page, never typed. */
  schools: string;
  employers: string;
  title: string;
  connectedOn: string;
  connection: string;
  location: string;
  addedOn: string;
  metOn: string;
  metWhere: string;
  emails: string;
  phone: string;
  photo: string;
  photoSource: string;
  /** Custom field values, keyed by field id. */
  custom: Record<string, string>;
}

export function toDraft(person?: Person | null): PersonDraft {
  return {
    name: person?.name ?? '',
    profileUrl: person?.profileUrl ?? '',
    headline: person?.headline ?? '',
    company: person?.company ?? '',
    schools: person?.schools?.join('\n') ?? '',
    employers: person?.employers?.join('\n') ?? '',
    title: person?.title ?? '',
    connectedOn: person?.connectedOn ?? '',
    connection: connectionOf(person),
    location: person?.location ?? '',
    addedOn: person ? addedOnOf(person) : '',
    metOn: person?.metOn ?? '',
    metWhere: person?.metWhere ?? '',
    emails: person?.emails?.join(', ') ?? '',
    phone: person?.phone ?? '',
    photo: person?.photo ?? '',
    photoSource: person?.photoSource ?? '',
    custom: { ...person?.custom },
  };
}

type TextKey = Exclude<keyof PersonDraft, 'custom'>;
const keys = Object.keys(toDraft()).filter((key) => key !== 'custom') as TextKey[];
const customIds = (...drafts: PersonDraft[]) => new Set(drafts.flatMap((d) => Object.keys(d.custom)));

export const isChanged = (draft: PersonDraft, saved: PersonDraft) =>
  keys.some((key) => draft[key].trim() !== saved[key]) ||
  [...customIds(draft, saved)].some(
    (id) => (draft.custom[id] ?? '').trim() !== (saved.custom[id] ?? ''),
  );

/**
 * The saved record changed while a form was open: take the new values, except
 * in fields the user has edited.
 */
export function mergeDraft(base: PersonDraft, draft: PersonDraft, saved: PersonDraft) {
  const merged = { ...draft, custom: { ...draft.custom } };
  for (const key of keys) if (draft[key] === base[key]) merged[key] = saved[key];
  for (const id of customIds(base, draft, saved)) {
    if ((draft.custom[id] ?? '') === (base.custom[id] ?? '')) merged.custom[id] = saved.custom[id] ?? '';
  }
  return merged;
}

export function parseEmails(text: string): string[] {
  const emails = new Map<string, string>();
  for (const email of text.split(/[,;\s]+/).filter(Boolean)) {
    if (!/^[^@]+@[^@]+$/.test(email)) throw new Error(`"${email}" isn't an email address`);
    emails.set(email.toLowerCase(), email);
  }
  return [...emails.values()];
}

/** Accepts a LinkedIn profile link with or without https://, or nothing. */
export function parseProfileLink(text: string): string {
  const link = text.trim();
  if (!link) return '';
  const url = normalizeProfileUrl(/^[a-z]+:\/\//i.test(link) ? link : `https://${link}`);
  if (!url) throw new Error("That isn't a LinkedIn profile link (linkedin.com/in/…)");
  return url;
}

/** Validates the fields that were passed; an empty string clears a field. */
export function toFields(input: Partial<PersonDraft>): Partial<Person> {
  const fields: Partial<Person> = {};
  for (const key of ['headline', 'company', 'title', 'location', 'metWhere', 'phone', 'photo', 'photoSource'] as const) {
    if (input[key] !== undefined) fields[key] = input[key].trim();
  }
  for (const key of ['addedOn', 'metOn', 'connectedOn'] as const) {
    const date = input[key];
    if (date === undefined) continue;
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Pick a date');
    fields[key] = date;
  }
  for (const key of ['schools', 'employers'] as const) {
    if (input[key] !== undefined) fields[key] = input[key].split('\n').filter(Boolean);
  }
  if (input.connection !== undefined) fields.connection = parseConnection(input.connection);
  if (input.emails !== undefined) fields.emails = parseEmails(input.emails);
  return fields;
}
