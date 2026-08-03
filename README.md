# TwoWay — Instagram Follow Audit (Browser Extension)

The browser-extension version of [instagram-follow-checker](https://github.com/iChrysanthos/instagram-follow-checker). Same philosophy, just running inside the browser instead of Python/Playwright: it compares the followers and following of **your own** Instagram account and shows who doesn't follow you back.

## What it does

- Opens, in the same tab where you're already logged in, the **Followers** list, scrolls slowly, and reads the visible usernames.
- Then opens the **Following** list and does the same.
- Compares the two lists and shows:
  - Who you follow that **doesn't follow you back**.
  - Who follows you that **you don't follow back**.
- The result stays local in your browser (`chrome.storage`). Nothing is sent anywhere else.

## What it does NOT do

- Never asks for your password — it uses the session you're already logged in with.
- Never clicks Follow / Unfollow.
- Doesn't send messages, like, comment, or touch posts in any way.
- Stops immediately if Instagram shows a warning, checkpoint, captcha, or rate-limit message.

## Installation (Load unpacked)

1. Unzip the `.zip` into a folder.
2. Chrome: open `chrome://extensions/`. Comet: open `comet://extensions/` (it's Chromium-based, so it works exactly the same way).
3. Enable **Developer mode** in the top right.
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin (📌) the icon from the extensions menu if it doesn't show up on the toolbar automatically.

## Usage

1. Open instagram.com in a tab and log in normally.
2. Click the extension icon.
3. Type your own username (without `@`) and click **Save**.
4. Click **Check now**. The tab will navigate on its own to the Followers and Following lists and read them slowly — depending on the count, this can take a few minutes.
5. You can close the popup in the meantime; the scan keeps going. Reopen it whenever you want to check progress or the result.
6. At the end you'll see two lists in tabs, with search and a link to each profile.

## Important notes

- **Only for your own account.** Don't use this for systematic scraping of other accounts.
- It reads the page structure (DOM), not any official API — exactly what you'd see scrolling by hand. Instagram changes its structure often, so if it ever stops finding the list correctly, the selectors inside `content.js` probably need a small update.
- Automated access like this may conflict with Instagram's Terms of Service. The extension moves slowly with randomized delays and stops at any sign of a warning, but avoid running it many times within the same day — especially on large accounts.
- Accounts with many thousands of followers take a while to fully scan, just like in the original Python script.

## Files

| File | Job |
|---|---|
| `manifest.json` | Extension configuration (Manifest V3) |
| `content.js` | Runs inside the Instagram page; opens the lists, scrolls, reads usernames, checks for warnings |
| `popup.html/css/js` | The interface you see when you click the icon |
| `background.js` | Only updates the badge with the "not following back" count |
| `icons/` | Extension icons |

No server, no build step, no external dependencies — clean, local JavaScript.
