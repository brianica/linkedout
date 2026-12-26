import { useEffect, useState } from 'react';
import { normalizeProfileUrl } from '../../lib/profile-url';

/**
 * The profile open in this window's active tab: null if the tab isn't a
 * profile, undefined while still finding out.
 */
export function useActiveProfileUrl() {
  const [profileUrl, setProfileUrl] = useState<string | null>();

  useEffect(() => {
    let latest = 0;

    async function refresh() {
      const request = ++latest;
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      // tab.url is only filled in for sites we have host access to.
      if (request === latest) setProfileUrl(normalizeProfileUrl(tab?.url ?? ''));
    }

    // LinkedIn changes pages without reloading; onUpdated still reports the URL.
    const onUpdated = (_id: number, change: { url?: string; status?: string }) => {
      if (change.url || change.status) void refresh();
    };

    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(onUpdated);
    void refresh();

    return () => {
      latest++;
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);

  return profileUrl;
}
