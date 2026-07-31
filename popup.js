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
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? "minute" : "minutes"} ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? "hour" : "hours"} ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay} ${diffDay === 1 ? "day" : "days"} ago`;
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
      status: "Starting scan...",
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
      "Enter your own Instagram username (without @). We'll only use it to open your own followers/following lists."
    )
  );

  const input = h("input", {
    type: "text",
    placeholder: "e.g. john.doe",
    value: (settings && settings.username) || "",
    autocomplete: "off",
    spellcheck: "false",
  });
  panel.appendChild(h("div", { class: "prefix-field" }, [h("span", {}, "@"), input]));

  const saveBtn = h("button", { class: "btn-primary" }, "Save");
  const trySave = async () => {
    const username = sanitizeUsername(input.value);
    if (!USERNAME_RE.test(username)) {
      input.style.borderColor = "var(--accent)";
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
      "Cancel"
    );
    cancelBtn.addEventListener("click", () => {
      showSetup = false;
      render();
    });
    panel.appendChild(cancelBtn);
  }

  panel.appendChild(h("p", { class: "hint" }, "Only use this tool on your own account."));
  return panel;
}

function renderIdlePanel(settings) {
  const panel = h("div", { class: "panel" });

  if (!onInstagram()) {
    panel.appendChild(
      h("p", {}, "Open instagram.com in this tab and log in, then click the extension icon again.")
    );
    const openBtn = h("button", { class: "btn-secondary" }, "Open Instagram");
    openBtn.addEventListener("click", () => chrome.tabs.create({ url: "https://www.instagram.com/" }));
    panel.appendChild(openBtn);
    return panel;
  }

  panel.appendChild(
    h(
      "p",
      {},
      `Ready to run the first check for @${settings.username}. We'll open the Followers and Following lists in the same tab and read them slowly — just like you scrolling by hand.`
    )
  );
  const startBtn = h("button", { class: "btn-primary" }, "Check now");
  startBtn.addEventListener("click", () => startScan(settings.username));
  panel.appendChild(startBtn);
  panel.appendChild(
    h(
      "p",
      { class: "hint" },
      "We only read what you can already see on Instagram — no follow, unfollow, or messaging actions. If Instagram shows a warning, the scan stops immediately."
    )
  );
  return panel;
}

function renderScanningPanel(scan) {
  const panel = h("div", { class: "panel" });
  panel.appendChild(h("div", { class: "progress-track" }, [h("div", { class: "progress-bar" })]));
  panel.appendChild(h("div", { class: "scan-status" }, scan.status || "Scan in progress..."));

  const cancelBtn = h("button", { class: "btn-secondary" }, "Cancel");
  cancelBtn.addEventListener("click", () => patchScan({ cancelRequested: true }));
  panel.appendChild(cancelBtn);

  panel.appendChild(
    h(
      "p",
      { class: "hint" },
      "Keep the Instagram tab open while the scan runs. You can close this popup — the scan will keep going, and you'll see the result next time you open it."
    )
  );
  return panel;
}

function renderErrorPanel(scan) {
  const panel = h("div", { class: "panel" });
  panel.appendChild(h("div", { class: "callout" }, scan.error));
  const retryBtn = h("button", { class: "btn-primary" }, "Close");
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
        h("span", { class: "stat-label" }, "Not back"),
      ]),
    ])
  );

  if (onInstagram()) {
    const rescanBtn = h("button", { class: "btn-secondary", style: "margin-bottom:14px;" }, "New check");
    rescanBtn.addEventListener("click", () => startScan(settings.username));
    container.appendChild(rescanBtn);
  } else {
    container.appendChild(
      h("p", { class: "hint", style: "margin-bottom:14px;" }, "Open instagram.com to run a new check.")
    );
  }

  const tabBtnA = h("button", { class: `tab ${resultsTab === "notFollowingBack" ? "active" : ""}` }, [
    "Not following you back ",
    h("span", { class: "tab-count" }, `(${results.notFollowingBack.length})`),
  ]);
  const tabBtnB = h("button", { class: `tab ${resultsTab === "dontFollowBack" ? "active" : ""}` }, [
    "You don't follow back ",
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
    placeholder: "Search username...",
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
            ? "Everyone you follow, follows you back."
            : "You follow everyone who follows you."
          : "No matches for this search.";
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
    lastScanEl.textContent = `Last check: ${relativeTime(results.timestamp)}`;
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
