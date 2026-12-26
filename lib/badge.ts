import type { MetNotesDB } from './db';
import { findByProfileUrl } from './people';
import { normalizeProfileUrl } from './profile-url';

/**
 * Puts a ✓ on the toolbar icon for a tab showing someone you've saved. Only the
 * tab's address is looked at; nothing on the page is read.
 */
export async function markTab(db: MetNotesDB, tabId: number) {
  // tab.url is only filled in for LinkedIn, the site we have access to.
  const address = async () => normalizeProfileUrl((await chrome.tabs.get(tabId)).url ?? '');
  const profileUrl = await address();
  const person = profileUrl ? await findByProfileUrl(db, profileUrl) : undefined;
  // The tab may have moved on while we looked; its own event will mark it.
  if ((await address()) !== profileUrl) return;

  await chrome.action.setBadgeText({ tabId, text: person ? '✓' : '' });
  await chrome.action.setTitle({
    tabId,
    title: person ? `MetNotes: ${person.name} is saved` : 'Open MetNotes',
  });
}

export async function markAllTabs(db: MetNotesDB) {
  const tabs = await chrome.tabs.query({});
  // A tab can close while we're at it; that one doesn't matter.
  await Promise.all(tabs.map((tab) => tab.id !== undefined && markTab(db, tab.id).catch(() => {})));
}
