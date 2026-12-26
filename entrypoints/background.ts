import { defineBackground } from 'wxt/utils/define-background';
import { markAllTabs, markTab } from '../lib/badge';
import { db } from '../lib/db';

export default defineBackground(() => {
  // Clicking the toolbar icon opens the side panel.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error(error));

  chrome.action.setBadgeBackgroundColor({ color: '#0f766e' });
  chrome.action.setBadgeTextColor({ color: '#ffffff' });

  // LinkedIn changes pages without reloading; onUpdated still reports the URL.
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.url || change.status) markTab(db, tabId).catch(() => {});
  });
  // Tabs that were open before the extension started.
  chrome.runtime.onInstalled.addListener(() => void markAllTabs(db));
  chrome.runtime.onStartup.addListener(() => void markAllTabs(db));
});
