/**
 * Background service worker. Deliberately tiny: all page logic lives in the
 * content scripts, which the popup injects on demand (activeTab).
 */
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.runtime.openOptionsPage();
  }
});
