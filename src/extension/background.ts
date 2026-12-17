async function injectSahajDrawer(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
  } catch {
    // Restricted browser tabs (e.g., internal settings pages) disallow activeTab injection.
  }
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) {
    return;
  }
  void injectSahajDrawer(tab.id);
});
