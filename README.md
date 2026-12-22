# Screen Writer

Write on any web page, PDF or screen with a pen. The ink stays where you put it: scroll away and it leaves with the page, scroll back and it's there.

![Notes, highlights and a cover on a web page](docs/web.png)

There are two parts, and they share one ink engine, so handwriting feels the same in both.

| | Use it for | Ink sticks to |
|---|---|---|
| **Chrome extension** | Web pages in any number of tabs, PDFs, notebooks | The page, down to the word you wrote on |
| **Mac app** | Keynote, Preview, VS Code, video calls, anything else | The screen |

## Install the Chrome extension

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/byreddy1303/screen-writer-app.git
cd screen-writer-app
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose the `dist/chrome` folder.
3. Click the puzzle piece beside the address bar and pin Screen Writer.
4. To write on PDFs stored on your Mac by opening them in Chrome, open the extension's **Details** and turn on **Allow access to file URLs**. Dragging a PDF into the library works without this.

Open any page and press **⌥W**, or click the pen. Press it again to put the pens away.

## Install the Mac app

```sh
npm run mac            # run it straight away
npm run mac:package    # or build a .dmg in the release folder
```

It lives in the menu bar. **⌃⌥W** takes the pens out over whatever you're doing. The first time you save a picture, macOS asks for Screen Recording permission; allow it and reopen the app.

The app isn't signed with a paid Apple certificate. A copy you build yourself opens normally. A copy downloaded from elsewhere has to be allowed once in System Settings, Privacy & Security.

## Shortcuts

| Key | Does | | Key | Does |
|---|---|---|---|---|
| ⌥W | Pens out or away (Chrome) | | ⌃⌥W | Pens out or away (Mac app) |
| ⌥Q | Write or use the page (Chrome) | | ⌃⌥Q | Write or use the app underneath (Mac app) |
| P | Last pen | | H | Highlighter |
| E | Eraser | | S | Select, move, resize |
| G | Shapes | | T | Text |
| N | Sticky note | | C | Cover, tap to reveal |
| L | Laser pointer | | F | Fading ink |
| O | Spotlight | | 1 to 6 | Colours |
| [ and ] | Thinner, thicker | | ⌘Z, ⇧⌘Z | Undo, redo |
| Esc | Use the page | | ⌘D, Delete | Copy, delete the selection |

- Hold still at the end of a stroke and a rough line, circle, box or triangle becomes a clean one.
- Click the pen you're already holding to change its thickness, strength, smoothing and pressure.
- Drag the dotted grip to move the tray to any edge.
- Right-click, or the second button on your pen, erases while held.

## Setting up a writing pad

Install the maker's driver and allow it under System Settings, Privacy & Security, **Accessibility** and **Input Monitoring**. In the driver, map the pad to the whole screen. Its buttons can send any key above; **E**, **⌘Z** and **Esc** are good first choices.

If line width doesn't change with pressure, the driver isn't sending pressure to Chrome. Screen Writer notices and varies the width by speed instead.

## Lecture slides and PDFs

**On a course site.** Where a page has its own slide viewer, with a page-number box and "/ 49" beside it, each slide keeps its own ink. The ink grows, shrinks and scrolls with the slide.

**As a PDF, to remove slides or save your notes.** With the pens out, press the site's own download button. When the PDF arrives, press **Write on it**: it opens in Screen Writer with the ink you wrote on the site already in place. Any other PDF can be dragged into the library.

- **Pages** opens the strip at the side. ⌘-click or Shift-click to pick several, drag to reorder, press Delete to remove. **Pick pages without ink** selects everything you haven't written on.
- Removed slides can be put back at any time. The original PDF is never changed.
- **Add blank** puts an empty page after the current one, for working things out.
- Arrow keys turn slides. **Present** fills the screen.
- **PDF with your ink** saves the pages you kept. **PDF of written pages only** saves just those with ink.

## Saving

Ink saves itself as you write. The save button makes copies:

- **PNG** of the screen, or of the whole page
- **PDF** of the whole page, cut between lines of text. PDFs you wrote on keep their original selectable text, with your ink added as vector shapes
- **HTML**, one file that opens in any browser, with a button to switch the ink off
- **Editable copy**, which the library can import on another computer

Chrome's copies go to Downloads, in the Screen Writer folder. Nothing leaves your Mac: there is no account, server or tracking.

## What it can't do

- Chrome lets no extension write on its own pages (`chrome://`, the Web Store). Use the Mac app there.
- The Mac app's ink can't follow scrolling in other apps, because macOS doesn't tell one app how far another has scrolled.
- A web page's PDF and HTML copies are pictures, so their text can't be selected.
- Ink is found by a page's address. If a site rewrites the text you wrote on, that ink goes back to its original position on the page.
- Slides are told apart by a page-number box you can type in. A viewer without one is treated as a single page.
- Ink passes in front of headers that stay fixed while a page scrolls.

## Working on it

```sh
npm run watch        # rebuild on save; then press reload on chrome://extensions
npm run check        # types, unit tests, and the extension in a real browser
npm run test:mac     # the Mac app
```

[docs/DESIGN.md](docs/DESIGN.md) explains how it works and why.
