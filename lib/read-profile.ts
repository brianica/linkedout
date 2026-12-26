import type { Connection } from './connection';
import { normalizeProfileUrl } from './profile-url';

export interface ProfileDetails {
  name: string;
  headline: string;
  company: string;
  schools: string[];
  /** Everyone listed under Experience, current or not. */
  employers: string[];
  location: string;
  photoUrl: string;
  connection: Connection;
}

const text = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

// Connection degree ("· 2nd") and pronouns sit between the name and headline.
const isBadge = (value: string) =>
  !value || value.startsWith('·') || /^\(?(she|he|they|ze|xe)(\s*\/\s*[a-z]+)+\)?$/i.test(value);

// The smallest offered photo that is at least 320px wide, else the largest.
function photoUrl(card: Element): string {
  const image = card.querySelector('[componentkey="topcard-logo-image-referencekey"] img');
  const offered = [
    ...(image?.getAttribute('srcset') ?? '').split(/,\s+/),
    image?.getAttribute('src') ?? '',
  ]
    .map((entry) => {
      const [url = '', width = ''] = entry.trim().split(/\s+/);
      return { url, width: parseInt(width, 10) || 0 };
    })
    // Only real profile photos, not the grey placeholder.
    .filter(({ url }) => /^https:\/\/media\.licdn\.com\/.*profile-(display|framed)photo/.test(url))
    .sort((a, b) => a.width - b.width);
  return (offered.find(({ width }) => width >= 320) ?? offered.at(-1))?.url ?? '';
}

// "· 1st" is a connection, "· 2nd" and "· 3rd" aren't. The page can carry a
// hidden marker too, so only what is shown counts, and a mix means "don't know".
function connection(card: Element): Connection {
  const shown = new Set(
    [...card.querySelectorAll('p')]
      .filter((p) => p.checkVisibility?.() ?? true)
      .map((p) => text(p).match(/^·\s*(1st|2nd|3rd\+?)$/)?.[1])
      .filter(Boolean)
      .map((degree) => (degree === '1st' ? 'yes' : 'no')),
  );
  return shown.size === 1 ? ([...shown][0] as Connection) : '';
}

// Under the headline the card has a button for the employer and one for the
// school. Both have a logo, and the name of its placeholder drawing says which.
function rowNames(card: Element, kind: 'company' | 'school'): string[] {
  const names = [...card.querySelectorAll(`[role="button"] svg[id^="${kind}-"]`)]
    .map((logo) => text(logo.closest('[role="button"]')?.querySelector('p')))
    .map(withoutMore)
    .filter(Boolean);
  return [...new Set(names)];
}

// "Acme + 1 more" names one of several.
const withoutMore = (name: string) => name.trim().replace(/\s*\+\s*\d+ more$/, '');

// Experience, lower down the page, is only there once LinkedIn has loaded it.
// Each entry has one employer's logo, labelled "<name> logo". An empty element
// in the section is keyed by the profile's name, which rules out the previous
// person's.
function employers(doc: Document, profileUrl: string): string[] {
  const slug = decodeURIComponent(profileUrl.split('/').pop()!);
  const key = `ExperienceTopLevelSection${slug}`.toLowerCase();
  const section = [...doc.querySelectorAll('[componentkey*="ExperienceTopLevelSection"]')]
    .find((element) => element.getAttribute('componentkey')!.toLowerCase().endsWith(key))
    ?.closest('section');
  const names = [...(section?.querySelectorAll('[componentkey^="entity-collection-item"]') ?? [])]
    .map((entry) => {
      const logo = entry.querySelector('[aria-label$=" logo"], img[alt$=" logo"]');
      const label = logo?.getAttribute('aria-label') ?? logo?.getAttribute('alt') ?? '';
      return label.replace(/ logo$/, '').trim();
    })
    .filter(Boolean);
  return [...new Set(names)];
}

/**
 * Reads the top card of a LinkedIn profile page, and past employers. LinkedIn's class names are
 * random, so this relies on tags, order and link addresses. Returns null unless
 * the card is provably the one for profileUrl: LinkedIn swaps profiles without
 * reloading, so the page can briefly still show the previous person.
 */
export function readProfile(doc: Document, profileUrl: string): ProfileDetails | null {
  const isThisProfile = (a: HTMLAnchorElement) => normalizeProfileUrl(a.href) === profileUrl;
  const links = (root: ParentNode, selector = 'a[href]') => [
    ...root.querySelectorAll<HTMLAnchorElement>(selector),
  ];

  const contact = links(doc, 'a[href*="/overlay/contact-info"]').find(isThisProfile);
  const titleName = doc.title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s*\|\s*LinkedIn$/, '');
  const card = contact
    ? contact.closest('section')
    : [...doc.querySelectorAll('h2')]
        .filter((heading) => text(heading) === titleName)
        .map((heading) => heading.closest('section'))
        .find((section) => section && links(section).some(isThisProfile));

  const heading = card?.querySelector('h2');
  if (!card || !heading || !text(heading)) return null;

  // The location shares a block with the "Contact info" link.
  const locationBlock = contact?.closest('p')?.parentElement;
  const location = [...(locationBlock?.querySelectorAll('p') ?? [])].find(
    (p) => !p.contains(contact!) && !isBadge(text(p)),
  );

  // Between the name and that block: headline, then "Company · School".
  const lines = [...card.querySelectorAll('p')]
    .filter(
      (p) =>
        heading.compareDocumentPosition(p) & 4 /* follows */ &&
        (!locationBlock || locationBlock.compareDocumentPosition(p) & 2) /* precedes */,
    )
    .map(text)
    .filter((line) => !isBadge(line));

  // Without the contact link we can't tell where the card's text ends.
  const company = contact ? (lines[1] ?? '') : '';

  const schools = rowNames(card, 'school');
  let employer = withoutMore(company.match(/^[^·]*/)?.[0] ?? '');
  // With no employer, that line starts with the school instead.
  if (!rowNames(card, 'company').length && schools.includes(employer)) employer = '';

  return {
    name: text(heading),
    headline: lines[0] ?? '',
    company: employer,
    schools,
    employers: employers(doc, profileUrl),
    location: text(location),
    photoUrl: photoUrl(card),
    connection: connection(card),
  };
}
