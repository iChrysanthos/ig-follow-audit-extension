// background.js
// Ελάχιστο service worker. Δεν κάνει καμία κλήση προς το Instagram.
// Μόνη του δουλειά: να ενημερώνει το badge πάνω στο εικονίδιο του extension
// με το πλήθος των λογαριασμών που δεν σε ακολουθούν πίσω, μόλις τελειώσει μια σάρωση.

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.results) return;

  const results = changes.results.newValue;
  if (!results || !Array.isArray(results.notFollowingBack)) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }

  const count = results.notFollowingBack.length;
  chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#C1440E" });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
});
