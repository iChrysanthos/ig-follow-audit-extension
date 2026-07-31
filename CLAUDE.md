## Τι είναι αυτό
Browser extension (Manifest V3, Chrome/Comet/Chromium) που δείχνει ποιους ακολουθεί ο χρήστης στο Instagram που δεν τον ακολουθούν πίσω (και αντίστροφα). JS port του Python/Playwright εργαλείου https://github.com/iChrysanthos/instagram-follow-checker — ίδια φιλοσοφία, διαφορετικό runtime.

## Non-negotiable (μην τα αλλάξεις χωρίς να ρωτήσεις)
- Ποτέ αποθήκευση password· χρησιμοποιεί μόνο το ήδη ενεργό session του browser.
- Read-only: ποτέ click σε Follow/Unfollow, ποτέ μήνυμα, ποτέ like/comment.
- Κράτα τα safety-stop checks στο content.js (`checkForWarning()`) — αν το Instagram δείξει προειδοποίηση/checkpoint/captcha, η σάρωση σταματάει αμέσως.
- Καμία κλήση σε private/official Instagram API. Όλα διαβάζονται από το DOM, όπως θα έβλεπε ο χρήστης κάνοντας scroll. Σκόπιμη επιλογή, όχι παράλειψη — βλ. README.md.

## Αρχιτεκτονική
- `manifest.json` — Manifest V3. permissions: storage, activeTab. host_permissions: μόνο instagram.com.
- `content.js` — τρέχει πάνω στο instagram.com, όλη η ουσιαστική λογική:
  - `checkForWarning()` — patterns για checkpoint/captcha/rate-limit (Αγγλικά+Ελληνικά)
  - `getScrollContainer(dialog)` — βρίσκει το scrollable div μέσα στο followers/following dialog
  - `extractEntriesFromDialog(dialog)` — διαβάζει τα ορατά `a[href]` usernames + avatar, αγνοεί το "Suggested for you"
  - `slowScrollPopupUntilDone()` — το scroll loop
  - `runStage()` / `maybeResumePendingScan()` — state machine followers → following → done, μέσω `chrome.storage.local` (αντέχει reload σελίδας και κλείσιμο popup στη μέση)
- `popup.js/html/css` — UI. Ένα render() διαβάζει chrome.storage.local και δείχνει: setup / idle / scanning / error / results.
- `background.js` — μόνο ενημερώνει το badge.
- Κανένα build step, καθαρό JS, load unpacked όπως είναι.

## Το πιο εύθραυστο σημείο
Οι selectors στο content.js (`extractEntriesFromDialog`, `getScrollContainer`) είναι το πιο πιθανό να σπάσουν όταν το Instagram αλλάζει DOM/class names. Δεν υπάρχει πρόσβαση σε πραγματικό Instagram για test εδώ — χρειάζεται από τον χρήστη είτε τι ακριβώς βλέπει (άδεια λίστα; error; ποιο;) είτε, ιδανικά, το outerHTML του dialog (`document.querySelector('div[role="dialog"]').outerHTML` από τα DevTools). Μην προτείνεις switch σε private API ως λύση — σκόπιμη επιλογή, όχι bug.

## Γλώσσα
UI copy στα Αγγλικά (άλλαξε από Ελληνικά κατόπιν αιτήματος χρήστη). Σχόλια/ονόματα μεταβλητών Αγγλικά ή Ελληνικά, ό,τι ήδη χρησιμοποιεί το εκάστοτε αρχείο. Οι detection patterns στο content.js (`DANGER_TEXT_PATTERNS`, `PRIVATE_ACCOUNT_PATTERNS`, `LIST_TEXT_PATTERNS`, το "Suggested for you" marker) παραμένουν σκόπιμα δίγλωσσα (Αγγλικά+Ελληνικά) — ταιριάζουν με ό,τι εμφανίζει το ίδιο το Instagram, όχι με τη γλώσσα του δικού μας UI, οπότε ΜΗΝ τα μεταφράσεις σε καθαρά Αγγλικά.

## Αναφορά
Πλήρη τεκμηρίωση χρήστη: README.md σε αυτόν τον φάκελο.
