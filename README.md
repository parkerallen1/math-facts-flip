# Math Facts Flip

Multiplication facts (1–12) practice for students on school Chromebooks.
Goal: automaticity — recalling facts quickly so working memory is free for harder problem solving.

- Static web app: plain HTML, CSS and JavaScript modules. **No build step, no dependencies.**
- Works offline after the first visit (service worker) and can be installed as an app (PWA).
- No accounts, no names, no server, no analytics, no network calls. Progress lives only in the
  browser's `localStorage` on that Chromebook.

## How it works

Each times table (1s–12s) is a **set** of 12 facts, finished in five rounds:

1. Practice 1, 2, 3 — flip cards, in order
2. Test: In Order — typed answers
3. Test: Mixed — typed answers, shuffled

**A set is passed with 12/12 on the Mixed test.** 12/12 on In Order shows "Getting there!".
Passed sets get a star.

Keyboard: `Tab` moves between buttons, `Space`/`Enter` flips the card or presses a button,
`Enter` checks a typed answer.

## Running it

Live: **https://parkerallen1.github.io/math-facts-flip/** (GitHub Pages, deployed from `main`;
every push goes live in a minute or two).

It must be served over http(s) (not opened as a `file://`), because it uses JavaScript modules
and a service worker. Any static host works — e.g. GitHub Pages, or locally:

```bash
npm run serve
```

then open http://localhost:8080. Tests (Node 20+, no install needed):

```bash
npm test
```

## For the teacher

- **Themes** live in [`themes/`](themes/). Each folder has a `theme.json` (name, colours, cheer
  phrases, sound) and images you can swap for your own. See the README inside each theme folder.
  To add a new theme: copy a folder, edit its `theme.json`, and add the folder name to
  `themes/themes.json`.
- **Photos:** the interest themes use freely licensed photos from Wikimedia Commons. Credits are in
  [`CREDITS.md`](CREDITS.md), in each theme's README and `credits.json`, and in the app under
  Settings → Photo credits. If you add your own photos, add a line to that theme's `credits.json`.
- **Reset progress:** press and hold the logo (top left) for 3 seconds, then confirm.
  With the keyboard, focus the logo and hold `Space` or `Enter`.
- After changing files on the server, students get the new version the next time the app is
  opened online. Offline, the last copy they loaded is used.

## Code layout

| Path | What |
| --- | --- |
| `js/logic.js` | Pure round logic: rounds, shuffling, scoring, pass rule, progress updates. Unit tested. |
| `js/storage.js` | Versioned localStorage load/save. |
| `js/speech.js` | "Read it" speech with the 2-second spam guard. |
| `js/sound.js` | Small synthesized theme sounds (Web Audio, no files). |
| `js/themes.js` | Loads theme folders. |
| `js/app.js` | Screens and UI. |
| `sw.js` | Offline cache. |
| `tests/` | `node --test` unit tests. |

Font: [Lexend](https://www.lexend.com/) (SIL Open Font License, bundled in `fonts/`).
