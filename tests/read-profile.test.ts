import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { readProfile } from '../lib/read-profile';

const profileUrl = 'https://www.linkedin.com/in/alex-example';
const fixture = readFileSync(new URL('./fixtures/profile.html', import.meta.url), 'utf8');
const page = (change: (doc: Document) => void = () => {}) => {
  const doc = new JSDOM(fixture, { url: profileUrl }).window.document;
  change(doc);
  return doc;
};
const contactLink = 'a[href*="contact-info"]';

describe('readProfile', () => {
  it('reads the top card', () => {
    expect(readProfile(page(), profileUrl)).toEqual({
      name: 'Alex Example',
      headline: 'Head of Research at Acme | Robotics',
      company: 'Acme',
      schools: ['Example University'],
      employers: ['Acme', 'Initech'],
      location: 'Oslo, Norway',
      photoUrl: 'https://media.licdn.com/dms/image/v2/X/profile-displayphoto-scale_400_400/a/0/1?t=4',
      connection: 'no',
    });
  });

  it("doesn't take the school for an employer", () => {
    const doc = page((d) => {
      d.querySelector('svg[id^="company-"]')!.closest('[role="button"]')!.remove();
      d.querySelector('a[href="#"]')!.closest('p')!.textContent = 'Example University';
    });
    expect(readProfile(doc, profileUrl)).toMatchObject({
      company: '',
      schools: ['Example University'],
    });
  });

  it("ignores Experience that is still the previous person's", () => {
    const doc = page((d) =>
      d
        .querySelector('[componentkey*="ExperienceTopLevelSection"]')!
        .setAttribute('componentkey', 'Profile_Top_Level_ExperienceTopLevelSectionsomeone-else'),
    );
    expect(readProfile(doc, profileUrl)?.employers).toEqual([]);
  });

  it('counts only the connection marker that is shown', () => {
    const withHidden = (hide: boolean) =>
      page((d) => {
        const hidden = d.createElement('p');
        hidden.textContent = '· 1st';
        if (hide) hidden.checkVisibility = () => false;
        d.querySelector('h2')!.after(hidden);
      });
    expect(readProfile(withHidden(true), profileUrl)?.connection).toBe('no');
    // Two that disagree: better not to guess.
    expect(readProfile(withHidden(false), profileUrl)?.connection).toBe('');
  });

  it('ignores a placeholder picture', () => {
    const doc = page((d) => {
      const image = d.querySelector('img')!;
      image.removeAttribute('srcset');
      image.setAttribute('src', 'https://static.licdn.com/aero-v1/sc/h/ghost');
    });
    expect(readProfile(doc, profileUrl)?.photoUrl).toBe('');
  });

  it("refuses a page that still shows someone else's card", () => {
    expect(readProfile(page(), 'https://www.linkedin.com/in/next-person')).toBeNull();
  });

  it('leaves location empty when the profile has none', () => {
    const doc = page((d) => d.querySelector(contactLink)!.closest('p')!.parentElement!.firstElementChild!.remove());
    expect(readProfile(doc, profileUrl)?.location).toBe('');
    expect(readProfile(doc, profileUrl)?.company).toBe('Acme');
  });

  it('still reads name and headline without a contact link', () => {
    const doc = page((d) => d.querySelector(contactLink)!.remove());
    expect(readProfile(doc, profileUrl)).toEqual({
      name: 'Alex Example',
      headline: 'Head of Research at Acme | Robotics',
      company: '',
      schools: ['Example University'],
      employers: ['Acme', 'Initech'],
      location: '',
      photoUrl: expect.stringContaining('400_400'),
      connection: 'no',
    });
  });

  it('returns null for a page with no profile card', () => {
    const doc = page((d) => d.querySelector('section')!.remove());
    expect(readProfile(doc, profileUrl)).toBeNull();
  });
});
