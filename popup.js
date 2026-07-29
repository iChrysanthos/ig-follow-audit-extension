// popup.js
// Διαβάζει την κατάσταση από το chrome.storage.local και ζωγραφίζει το σωστό panel.
// Δεν κάνει καμία κλήση προς το Instagram απευθείας· μόνο ανοίγει/ενημερώνει το tab
// και αφήνει το content.js να κάνει τη δουλειά μέσα στη σελίδα.

const USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/;

const mainEl = document.getElementById("main");
const handleEl = document.getElementById("handle");
const editBtn = document.getElementById("editUsernameBtn");
const footerEl = document.getElementById("footer");
const lastScanEl = document.getElementById("lastScan");
const rescanFooterBtn = document.getElementById("rescanFooterBtn");

let activeTabUrl = null;
let activeTabId = null;
let resultsTab = "notFollowingBack";
let searchQuery = "";
let showSetup = false;

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value !== false && value !== null && value !== undefined) {
      node.setAttribute(key, value === true ? "" : value);
    }
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(
      typeof child === "string" || typeof child === "number"
        ? document.createTextNode(String(child))
        : child
    );
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function relativeTime(ts) {
  if (!ts) return "";
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return "μόλις τώρα";
  if (diffMin < 60) return `πριν ${diffMin} ${diffMin === 1 ? "λεπτό" : "λεπτά"}`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `πριν ${diffHr} ${diffHr === 1 ? "ώρα" : "ώρες"}`;
  const diffDay = Math.round(diffHr / 24);
  return `πριν ${diffDay} ${diffDay === 1 ? "μέρα" : "μέρες"}`;
}

function sanitizeUsername(raw) {
  let value = (raw || "").trim().replace(/^@/, "");
  const fromUrl = value.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (fromUrl) value = fromUrl[1];
  return value;
}

async function readStore() {
  return chrome.storage.local.get(["settings", "scan", "results"]);
}

async function patchScan(patch) {
  const { scan } = await readStore();
  await chrome.storage.local.set({ scan: { ...(scan || {}), ...patch } });
}

async function refreshActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabUrl = tab && tab.url ? tab.url : null;
    activeTabId = tab && tab.id != null ? tab.id : null;
  } catch {
    activeTabUrl = null;
    activeTabId = null;
  }
}

function onInstagram() {
  return !!(activeTabUrl && activeTabUrl.startsWith("https://www.instagram.com"));
}

async function startScan(username) {
  await refreshActiveTab();
  if (!onInstagram() || activeTabId == null) {
    render();
    return;
  }

  await chrome.storage.local.set({
    scan: {
      active: true,
      stage: "followers",
      username,
      status: "Ξεκινάει η σάρωση...",
      error: null,
      cancelRequested: false,
      followersCount: 0,
      followingCount: 0,
    },
    partial: {},
  });

  // Πάμε πάντα στο απλό προφίλ· το content.js κάνει click εκεί το link του
  // followers/following, αφού direct navigation στο /followers/ δεν ανοίγει το modal.
  const targetPath = `/${username}/`;
  const currentPath = activeTabUrl ? new URL(activeTabUrl).pathname.replace(/\/?$/, "/") : null;
  if (currentPath === targetPath) {
    await chrome.tabs.reload(activeTabId);
  } else {
    await chrome.tabs.update(activeTabId, { url: `https://www.instagram.com${targetPath}` });
  }
  render();
}

/* ---------------- panels ---------------- */

function renderSetupPanel(settings) {
  const panel = h("div", { class: "panel" });
  panel.appendChild(
    h(
      "p",
      {},
      "Βάλε το δικό σου username στο Instagram (χωρίς @). Θα το χρησιμοποιήσουμε μόνο για να ανοίξουμε τη δική σου λίστα με followers/following."
    )
  );

  const input = h("input", {
    type: "text",
    placeholder: "π.χ. giannis.k",
    value: (settings && settings.username) || "",
    autocomplete: "off",
    spellcheck: "false",
  });
  panel.appendChild(h("div", { class: "prefix-field" }, [h("span", {}, "@"), input]));

  const saveBtn = h("button", { class: "btn-primary" }, "Αποθήκευση");
  const trySave = async () => {
    const username = sanitizeUsername(input.value);
    if (!USERNAME_RE.test(username)) {
      input.style.borderColor = "var(--rust)";
      input.focus();
      return;
    }
    await chrome.storage.local.set({ settings: { username } });
    showSetup = false;
    render();
  };
  saveBtn.addEventListener("click", trySave);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") trySave();
  });
  panel.appendChild(saveBtn);

  if (settings && settings.username) {
    const cancelBtn = h(
      "button",
      { class: "btn-link", style: "margin-top:10px;display:inline-block;" },
      "Άκυρο"
    );
    cancelBtn.addEventListener("click", () => {
      showSetup = false;
      render();
    });
    panel.appendChild(cancelBtn);
  }

  panel.appendChild(h("p", { class: "hint" }, "Χρησιμοποίησε το εργαλείο μόνο για τον δικό σου λογαριασμό."));
  return panel;
}

function renderIdlePanel(settings) {
  const panel = h("div", { class: "panel" });

  if (!onInstagram()) {
    panel.appendChild(
      h("p", {}, "Άνοιξε το instagram.com σε αυτή την καρτέλα και συνδέσου, μετά ξαναπάτα το εικονίδιο του extension.")
    );
    const openBtn = h("button", { class: "btn-secondary" }, "Άνοιγμα Instagram");
    openBtn.addEventListener("click", () => chrome.tabs.create({ url: "https://www.instagram.com/" }));
    panel.appendChild(openBtn);
    return panel;
  }

  panel.appendChild(
    h(
      "p",
      {},
      `Έτοιμο για τον πρώτο έλεγχο του @${settings.username}. Θα ανοίξουμε τις λίστες Followers και Following στην ίδια καρτέλα και θα τις διαβάσουμε αργά — σαν να κάνεις εσύ scroll.`
    )
  );
  const startBtn = h("button", { class: "btn-primary" }, "Έλεγχος τώρα");
  startBtn.addEventListener("click", () => startScan(settings.username));
  panel.appendChild(startBtn);
  panel.appendChild(
    h(
      "p",
      { class: "hint" },
      "Διαβάζουμε μόνο ό,τι βλέπεις ήδη στο Instagram· καμία ενέργεια follow, unfollow ή μήνυμα. Αν το Instagram δείξει προειδοποίηση, η σάρωση σταματάει αμέσως."
    )
  );
  return panel;
}

function renderScanningPanel(scan) {
  const panel = h("div", { class: "panel" });
  panel.appendChild(h("div", { class: "progress-track" }, [h("div", { class: "progress-bar" })]));
  panel.appendChild(h("div", { class: "scan-status" }, scan.status || "Σάρωση σε εξέλιξη..."));

  const cancelBtn = h("button", { class: "btn-secondary" }, "Ακύρωση");
  cancelBtn.addEventListener("click", () => patchScan({ cancelRequested: true }));
  panel.appendChild(cancelBtn);

  panel.appendChild(
    h(
      "p",
      { class: "hint" },
      "Άφησε την καρτέλα του Instagram ανοιχτή όσο τρέχει η σάρωση. Μπορείς να κλείσεις αυτό το popup — η σάρωση συνεχίζει, θα δεις το αποτέλεσμα την επόμενη φορά που θα το ανοίξεις."
    )
  );
  return panel;
}

function renderErrorPanel(scan) {
  const panel = h("div", { class: "panel" });
  panel.appendChild(h("div", { class: "callout" }, scan.error));
  const retryBtn = h("button", { class: "btn-primary" }, "Κλείσιμο");
  retryBtn.addEventListener("click", async () => {
    await patchScan({ error: null });
    render();
  });
  panel.appendChild(retryBtn);
  return panel;
}

function renderResultsPanel(results, settings) {
  const container = h("div", {});

  container.appendChild(
    h("div", { class: "stat-row" }, [
      h("div", { class: "stat-cell" }, [
        h("span", { class: "stat-num" }, String(results.followers.length)),
        h("span", { class: "stat-label" }, "Followers"),
      ]),
      h("div", { class: "stat-cell" }, [
        h("span", { class: "stat-num" }, String(results.following.length)),
        h("span", { class: "stat-label" }, "Following"),
      ]),
      h("div", { class: "stat-cell accent" }, [
        h("span", { class: "stat-num" }, String(results.notFollowingBack.length)),
        h("span", { class: "stat-label" }, "Δεν σε ακολ."),
      ]),
    ])
  );

  if (onInstagram()) {
    const rescanBtn = h("button", { class: "btn-secondary", style: "margin-bottom:14px;" }, "Νέος έλεγχος");
    rescanBtn.addEventListener("click", () => startScan(settings.username));
    container.appendChild(rescanBtn);
  } else {
    container.appendChild(
      h("p", { class: "hint", style: "margin-bottom:14px;" }, "Άνοιξε το instagram.com για να τρέξεις νέο έλεγχο.")
    );
  }

  const tabBtnA = h("button", { class: `tab ${resultsTab === "notFollowingBack" ? "active" : ""}` }, [
    "Δεν σε ακολουθούν ",
    h("span", { class: "tab-count" }, `(${results.notFollowingBack.length})`),
  ]);
  const tabBtnB = h("button", { class: `tab ${resultsTab === "dontFollowBack" ? "active" : ""}` }, [
    "Δεν τους ακολουθείς ",
    h("span", { class: "tab-count" }, `(${results.dontFollowBack.length})`),
  ]);
  tabBtnA.addEventListener("click", () => {
    resultsTab = "notFollowingBack";
    render();
  });
  tabBtnB.addEventListener("click", () => {
    resultsTab = "dontFollowBack";
    render();
  });
  container.appendChild(h("div", { class: "tabs" }, [tabBtnA, tabBtnB]));

  const searchInput = h("input", {
    class: "search-field",
    type: "text",
    placeholder: "Αναζήτηση username...",
    value: searchQuery,
  });
  const listHost = h("div", {});

  function paintList() {
    clear(listHost);
    const entries = results[resultsTab] || [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q ? entries.filter((e) => e.username.toLowerCase().includes(q)) : entries;

    if (!filtered.length) {
      const message =
        entries.length === 0
          ? resultsTab === "notFollowingBack"
            ? "Όλοι όσους ακολουθείς, σε ακολουθούν πίσω."
            : "Ακολουθείς όλους όσους σε ακολουθούν."
          : "Καμία αντιστοιχία για αυτή την αναζήτηση.";
      listHost.appendChild(h("p", { class: "empty-note" }, message));
      return;
    }

    const list = h("ul", { class: "list" });
    for (const entry of filtered) {
      const row = h("a", {
        class: "list-row",
        href: `https://www.instagram.com/${entry.username}/`,
        target: "_blank",
        rel: "noopener noreferrer",
      });
      if (entry.avatarUrl) {
        const img = h("img", { class: "avatar", src: entry.avatarUrl, alt: "" });
        img.addEventListener("error", () => {
          img.replaceWith(h("div", { class: "avatar" }, entry.username.slice(0, 1)));
        });
        row.appendChild(img);
      } else {
        row.appendChild(h("div", { class: "avatar" }, entry.username.slice(0, 1)));
      }
      row.appendChild(h("span", { class: "list-username" }, "@" + entry.username));
      row.appendChild(h("span", { class: "list-open" }, "↗"));
      list.appendChild(row);
    }
    listHost.appendChild(list);
  }

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    paintList();
  });

  container.appendChild(searchInput);
  container.appendChild(listHost);
  paintList();

  return container;
}

/* ---------------- master render ---------------- */

async function render() {
  const { settings, scan, results } = await readStore();
  await refreshActiveTab();

  handleEl.textContent = settings && settings.username ? "@" + settings.username : "Instagram";
  editBtn.hidden = !(settings && settings.username) || (scan && scan.active);

  clear(mainEl);

  if (!settings || !settings.username || showSetup) {
    mainEl.appendChild(renderSetupPanel(settings));
    footerEl.hidden = true;
    return;
  }

  if (scan && scan.active) {
    mainEl.appendChild(renderScanningPanel(scan));
    footerEl.hidden = true;
    return;
  }

  if (scan && scan.error) {
    mainEl.appendChild(renderErrorPanel(scan));
    paintFooter(results);
    return;
  }

  if (results && results.timestamp) {
    mainEl.appendChild(renderResultsPanel(results, settings));
    paintFooter(results);
    return;
  }

  mainEl.appendChild(renderIdlePanel(settings));
  footerEl.hidden = true;
}

function paintFooter(results) {
  if (results && results.timestamp) {
    footerEl.hidden = false;
    lastScanEl.textContent = `Τελευταίος έλεγχος: ${relativeTime(results.timestamp)}`;
    rescanFooterBtn.hidden = !onInstagram();
  } else {
    footerEl.hidden = true;
  }
}

editBtn.addEventListener("click", () => {
  showSetup = true;
  render();
});

rescanFooterBtn.addEventListener("click", async () => {
  const { settings } = await readStore();
  if (settings && settings.username) startScan(settings.username);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local") render();
});

render();
