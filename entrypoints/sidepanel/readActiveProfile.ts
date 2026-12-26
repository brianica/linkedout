import type { ProfileDetails } from '../../lib/read-profile';

/** Reads the active tab, or returns null if it isn't showing this profile. */
export async function readActiveProfile(profileUrl: string): Promise<ProfileDetails | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return null;

  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['/read-profile.js'],
  });
  const result = injection?.result as
    | { profileUrl: string; details: ProfileDetails | null }
    | null
    | undefined;
  return result?.profileUrl === profileUrl ? result.details : null;
}
