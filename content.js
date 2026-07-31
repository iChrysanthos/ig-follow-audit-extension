// content.js
// Τρέχει μέσα στη σελίδα instagram.com (ίδιο origin, ίδιο session με τον χρήστη).
//
// Φιλοσοφία (ίδια με το αρχικό instagram-follow-checker Python script):
//  - Ποτέ δεν ζητάει ή αποθηκεύει password· χρησιμοποιεί το ήδη συνδεδεμένο session.
//  - Διαβάζει ΜΟΝΟ τα ορατά usernames μέσα στο popup Followers/Following.
//  - Δεν κάνει ποτέ click σε Follow/Unfollow, δεν στέλνει μηνύματα, δεν αλληλεπιδρά με posts.
//  - Σταματάει αμέσως αν εμφανιστεί προειδοποίηση, checkpoint, captcha ή rate-limit.
//  - Σκανάρει αργά, με τυχαίες καθυστερήσεις, σαν άνθρωπος που κάνει scroll.

console.log("%c[Follow Audit] content.js loaded — build 2026-07-31b", "color:#e1306c;font-weight:bold;");

const USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/;
const PROFILE_PATH_RE = /^\/([A-Za-z0-9._]+)\/?$/;
const RESERVED_PATHS = new Set([
  "accounts", "challenge", "developer", "direct", "explore",
  "p", "privacy", "reel", "reels", "stories",
]);

const DANGER_URL_PARTS = ["checkpoint", "challenge", "captcha", "suspended", "disabled"];
const LOGIN_URL_PARTS = ["/accounts/login"];

const DANGER_TEXT_PATTERNS = [
  /\bcaptcha\b/i, /\bcheckpoint\b/i, /\bwarning\b/i, /try again later/i,
  /temporarily blocked/i, /we restrict certain activity/i,
  /confirm (that )?it'?s you/i, /confirm your identity/i, /help us confirm/i,
  /suspicious (login|activity)/i, /unusual activity/i, /rate limit/i,
  /too many requests/i, /please wait a few minutes/i, /temporarily locked/i,
  /security check/i,
  // Ελληνικά ισοδύναμα, μιας και το Instagram μπορεί να είναι σε ελληνικά
  /περιορίσαμε ορισμένες ενέργειες/i, /δοκιμάστε ξανά αργότερα/i,
  /επιβεβαιώστε ότι είστε εσείς/i, /ύποπτη δραστηριότητα/i,
  /ασυνήθιστη δραστηριότητα/i, /προσωρινά αποκλεισμένος/i,
];

const PRIVATE_ACCOUNT_PATTERNS = [
  /this account is private/i, /αυτός ο λογαριασμός είναι ιδιωτικός/i,
];

class ScanSafetyStop extends Error {}
class ScanCancelled extends Error {}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randInt(low, high) {
  return low + Math.floor(Math.random() * (high - low + 1));
}

function waitLikeAPerson(low = 900, high = 2200) {
  return sleep(randInt(low, high));
}

function checkForWarning() {
  const url = location.href.toLowerCase();
  if (DANGER_URL_PARTS.some((part) => url.includes(part))) {
    throw new ScanSafetyStop(
      "Το Instagram εμφάνισε σελίδα ασφαλείας (checkpoint/captcha). Η σάρωση σταμάτησε αμέσως, χωρίς καμία ενέργεια follow/unfollow."
    );
  }
  if (LOGIN_URL_PARTS.some((part) => url.includes(part))) {
    throw new ScanSafetyStop("Φαίνεται πως δεν είσαι πλέον συνδεδεμένος/η. Συνδέσου στο Instagram και ξαναδοκίμασε.");
  }

  const bodyText = (document.body && document.body.innerText ? document.body.innerText : "").toLowerCase();
  for (const pattern of DANGER_TEXT_PATTERNS) {
    if (pattern.test(bodyText)) {
      throw new ScanSafetyStop(
        "Το Instagram εμφάνισε προειδοποίηση / rate-limit. Η σάρωση σταμάτησε αμέσως για ασφάλεια του λογαριασμού σου."
      );
    }
  }
  for (const pattern of PRIVATE_ACCOUNT_PATTERNS) {
    if (pattern.test(bodyText)) {
      throw new ScanSafetyStop("Ο λογαριασμός είναι ιδιωτικός ή δεν έχεις πρόσβαση στη λίστα.");
    }
  }
}

function cleanUsernameFromHref(href) {
  if (!href) return null;
  let path;
  try {
    path = new URL(href, location.origin).pathname;
  } catch {
    return null;
  }
  const match = PROFILE_PATH_RE.exec(path);
  if (!match) return null;
  const username = match[1];
  if (RESERVED_PATHS.has(username.toLowerCase())) return null;
  if (!USERNAME_RE.test(username)) return null;
  return username;
}

// Μέσα στο dialog, το Instagram μερικές φορές δείχνει και μια ενότητα
// "Suggested for you" / "Προτάσεις για εσένα" κάτω από την πραγματική λίστα.
// Κρατάμε μόνο ό,τι είναι ΠΑΝΩ από αυτή την ενότητα, ακριβώς όπως στο Python script.
function extractEntriesFromDialog(dialog) {
  const markers = Array.from(dialog.querySelectorAll("*")).filter((el) => {
    const text = (el.innerText || el.textContent || "").trim();
    return /^suggested for you$/i.test(text) || /^προτάσεις για εσένα$/i.test(text);
  });
  const suggestionTop = markers.length
    ? Math.min(...markers.map((el) => el.getBoundingClientRect().top))
    : Infinity;

  const anchors = Array.from(dialog.querySelectorAll("a[href]")).filter((a) => {
    const rect = a.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.top < suggestionTop;
  });

  const entries = new Map();
  for (const a of anchors) {
    const username = cleanUsernameFromHref(a.getAttribute("href"));
    if (!username || entries.has(username)) continue;
    let avatarUrl = null;
    const img = a.querySelector("img") || a.closest("li, div")?.querySelector("img");
    if (img && img.src) avatarUrl = img.src;
    entries.set(username, { username, avatarUrl });
  }
  return entries;
}

function simulateClick(el) {
  el.click();
}

function isVisible(el) {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function hrefPathMatches(href, targetPath) {
  if (!href) return false;
  try {
    const path = new URL(href, location.origin).pathname.replace(/\/+$/, "/");
    return path === targetPath;
  } catch {
    return false;
  }
}

const LIST_TEXT_PATTERNS = {
  followers: [/followers?/i, /ακόλουθ(οι|ους|ων)/i],
  following: [/following/i, /ακολουθείτε/i, /ακολουθ(εί|ούν)/i],
};

// Το navigate απευθείας στο /username/followers/ ΔΕΝ ανοίγει το modal —
// το Instagram το ανοίγει μόνο μέσω client-side routing όταν πατηθεί το link
// πάνω στο προφίλ. Γι' αυτό πάμε στο προφίλ και κάνουμε click εκεί το σύνδεσμο,
// ακριβώς όπως θα έκανε ο χρήστης.
function findListLink(username, kind) {
  const targetPath = `/${username}/${kind}/`;

  const exact = Array.from(document.querySelectorAll("a[href]")).find(
    (a) => isVisible(a) && hrefPathMatches(a.getAttribute("href"), targetPath)
  );
  if (exact) return exact;

  const byFragment = Array.from(document.querySelectorAll(`a[href*="/${kind}/"]`)).find(isVisible);
  if (byFragment) return byFragment;

  // Το Instagram τυλίγει τα stats (π.χ. "512 ακόλουθοι") σε <a href="#" role="link">
  // — το href είναι πάντα "#", ποτέ το πραγματικό path, και δεν είναι μέσα σε
  // <header>/<article>. Άρα το μόνο αξιόπιστο σημάδι είναι το ίδιο το κείμενο.
  const patterns = LIST_TEXT_PATTERNS[kind];
  const matchesPattern = (text) =>
    text.length > 0 && text.length < 40 && patterns.some((p) => p.test(text));

  const anchors = Array.from(document.querySelectorAll("a")).filter(
    (a) => isVisible(a) && matchesPattern((a.innerText || a.textContent || "").trim())
  );
  if (anchors.length) {
    anchors.sort((a, b) => a.textContent.length - b.textContent.length);
    return anchors[0];
  }

  const others = Array.from(document.querySelectorAll("li, div, span")).filter(
    (el) => isVisible(el) && matchesPattern((el.innerText || el.textContent || "").trim())
  );
  if (others.length) {
    others.sort((a, b) => a.textContent.length - b.textContent.length);
    const el = others[0];
    return el.closest("a[href]") || el.closest('a[role="link"]') || el.closest("li") || el;
  }

  return null;
}

async function waitForListLink(username, kind, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    checkForWarning();
    const link = findListLink(username, kind);
    if (link) return link;
    await sleep(300);
  }
  return null;
}

function getScrollContainer(dialog) {
  const nodes = Array.from(dialog.querySelectorAll("div"));
  const candidates = nodes.filter((el) => {
    const style = window.getComputedStyle(el);
    const overflow = `${style.overflowY} ${style.overflow}`;
    return el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(overflow);
  });
  candidates.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
  return candidates[0] || dialog;
}

async function waitForDialogReady(timeoutMs = 15000) {
  const start = Date.now();
  let dialog = null;
  while (Date.now() - start < timeoutMs) {
    checkForWarning();
    const dialogs = document.querySelectorAll('div[role="dialog"]');
    if (dialogs.length) {
      dialog = dialogs[dialogs.length - 1];
      break;
    }
    await sleep(300);
  }
  if (!dialog) return null;

  for (let i = 0; i < 10; i++) {
    checkForWarning();
    if (dialog.querySelectorAll("a[href]").length > 0) return dialog;
    await sleep(600);
  }
  return dialog;
}

async function slowScrollPopupUntilDone(dialog, label, onProgress, shouldCancel) {
  const scrollContainer = getScrollContainer(dialog);
  const entries = new Map();
  let lastCount = -1;
  let idleRounds = 0;
  const maxRounds = 900;

  for (let round = 1; round <= maxRounds; round++) {
    if (shouldCancel()) throw new ScanCancelled("Η σάρωση ακυρώθηκε από τον χρήστη.");
    checkForWarning();

    for (const [username, entry] of extractEntriesFromDialog(dialog)) {
      if (!entries.has(username)) entries.set(username, entry);
    }

    const currentCount = entries.size;
    if (currentCount !== lastCount) {
      idleRounds = 0;
      await onProgress(currentCount);
    } else {
      idleRounds += 1;
    }
    lastCount = currentCount;

    const atBottom =
      scrollContainer.scrollTop + scrollContainer.clientHeight >= scrollContainer.scrollHeight - 8;
    if (atBottom && idleRounds >= 6) break;

    scrollContainer.scrollBy({ top: randInt(320, 680), left: 0, behavior: "auto" });
    await waitLikeAPerson();
  }

  await waitLikeAPerson(1200, 2600);
  checkForWarning();
  for (const [username, entry] of extractEntriesFromDialog(dialog)) {
    if (!entries.has(username)) entries.set(username, entry);
  }
  await onProgress(entries.size);
  return entries;
}

// --- αποθήκευση κατάστασης, ώστε το popup να μπορεί να διαβάζει την πρόοδο
// ακόμα κι αν είναι κλειστό, και ώστε η σάρωση να αντέχει στο reload της σελίδας
// ανάμεσα στο στάδιο "followers" και στο στάδιο "following". ---

async function getScanState() {
  const { scan } = await chrome.storage.local.get("scan");
  return scan || null;
}

async function setScanState(patch) {
  const current = (await getScanState()) || {};
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ scan: next });
  return next;
}

async function saveStageResult(stage, entries) {
  const { partial } = await chrome.storage.local.get("partial");
  const next = partial || {};
  next[stage] = Array.from(entries.values());
  await chrome.storage.local.set({ partial: next });
}

function compareLists(followers, following) {
  const followerNames = new Set(followers.map((e) => e.username));
  const followingNames = new Set(following.map((e) => e.username));
  const notFollowingBack = following
    .filter((e) => !followerNames.has(e.username))
    .sort((a, b) => a.username.localeCompare(b.username));
  const dontFollowBack = followers
    .filter((e) => !followingNames.has(e.username))
    .sort((a, b) => a.username.localeCompare(b.username));
  return { notFollowingBack, dontFollowBack };
}

async function finishScan(username) {
  const { partial } = await chrome.storage.local.get("partial");
  const followers = (partial && partial.followers) || [];
  const following = (partial && partial.following) || [];
  const { notFollowingBack, dontFollowBack } = compareLists(followers, following);

  await chrome.storage.local.set({
    results: {
      username,
      followers,
      following,
      notFollowingBack,
      dontFollowBack,
      timestamp: Date.now(),
    },
    partial: {},
  });
  await setScanState({ active: false, stage: null, status: "Ολοκληρώθηκε.", error: null });

  // Επιστροφή στο απλό profile, ώστε να μην μείνει ανοιχτό το τελευταίο popup.
  location.href = `https://www.instagram.com/${username}/`;
}

async function reportScanError(message) {
  await setScanState({ active: false, stage: null, status: null, error: message });
}

async function runStage(username, stage) {
  let cancelled = false;
  const listener = (changes, area) => {
    if (area === "local" && changes.scan && changes.scan.newValue) {
      if (changes.scan.newValue.cancelRequested) cancelled = true;
    }
  };
  chrome.storage.onChanged.addListener(listener);

  try {
    checkForWarning();
    const label = stage === "followers" ? "Followers" : "Following";
    await setScanState({ status: `Άνοιγμα λίστας ${label}...` });

    const link = await waitForListLink(username, stage);
    if (!link) {
      throw new ScanSafetyStop(
        `Δεν βρέθηκε ο σύνδεσμος "${label}" στο προφίλ. Ξαναδοκίμασε από το popup του extension.`
      );
    }
    await waitLikeAPerson(500, 1000);
    simulateClick(link);

    const dialog = await waitForDialogReady();
    if (!dialog) {
      throw new ScanSafetyStop("Δεν άνοιξε το παράθυρο με τη λίστα. Ξαναδοκίμασε από το popup του extension.");
    }

    const entries = await slowScrollPopupUntilDone(
      dialog,
      label,
      (count) => setScanState({ status: `${label}: βρέθηκαν ${count}` , [`${stage}Count`]: count}),
      () => cancelled
    );

    await saveStageResult(stage, entries);

    if (stage === "followers") {
      await setScanState({ active: true, stage: "following", status: "Μετάβαση στη λίστα Following..." });
      await waitLikeAPerson(1200, 2000);
      location.href = `https://www.instagram.com/${username}/`;
    } else {
      await finishScan(username);
    }
  } catch (err) {
    if (err instanceof ScanCancelled) {
      await setScanState({ active: false, stage: null, status: null, error: null });
    } else {
      await reportScanError(err.message || "Προέκυψε απρόσμενο σφάλμα.");
    }
  } finally {
    chrome.storage.onChanged.removeListener(listener);
  }
}

// Μοναδικό σημείο εκκίνησης: το popup γράφει την κατάσταση σάρωσης στο storage
// και μετά κάνει navigate το tab στο απλό προφίλ. Κάθε φορά που αυτό το script
// φορτώνεται σε μια νέα σελίδα (πρώτη φόρτωση από το popup, ή reload profile -> profile
// ανάμεσα στα στάδια followers -> following), ελέγχει αν βρίσκεται ήδη στο προφίλ με
// ενεργή σάρωση και συνεχίζει κάνοντας click το σωστό link.
async function maybeResumePendingScan() {
  const scan = await getScanState();
  if (!scan || !scan.active || !scan.stage || !scan.username) return;

  // Πηγαίνουμε πάντα στο απλό προφίλ (όχι κατευθείαν στο /followers/ ή /following/,
  // αφού το Instagram δεν ανοίγει το modal με direct navigation) και κάνουμε
  // εκεί click το σωστό link ανάλογα με το στάδιο.
  if (location.pathname !== `/${scan.username}/`) return; // δεν έχουμε φτάσει ακόμα στο προφίλ

  await waitLikeAPerson(1000, 1800);
  runStage(scan.username, scan.stage);
}

maybeResumePendingScan();
