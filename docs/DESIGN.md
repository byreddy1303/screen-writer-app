# How Kalam works

Kalam is an Electron app whose pages are served from its own files. Each document sits in a tab, which is a page of its own in a frame. The Chrome extension is built from the same source and shares the pens, the PDF reader and the storage format.

## The requirement that decided everything

Ink must stay on the content when a page scrolls. A window floating above Chrome can't do that, because macOS doesn't report another app's scroll position. Code inside the page can. So Chrome gets an extension, and over other apps the ink is fixed to the screen.

## Keeping ink still

These are separate problems, each with its own answer.

**Scrolling without lag.** Listening for scroll events and redrawing would leave ink a frame behind, which shows as wobble. Instead the canvas is positioned *inside* the document, so the browser moves page and ink together. A canvas as tall as a long page would use too much memory, so it covers the window plus 90% of its height above and below, and is repainted further along when scrolling nears its edge.

**Boxes that scroll inside a page.** In chat apps and many docs sites the page never scrolls; a box inside it does, and boxes hold other boxes. Every home for ink is found by walking up from where it was written: scrolling boxes, bars that stick, web components, the page. Ink belongs to the innermost home that holds nearly all of it, so a ring drawn across a small box belongs to what is around the box. Each home has a layer, and the browser itself pins that layer to something inside the box that scrolls (CSS anchor positioning, `src/core/layers.ts`). Filmed frame by frame, an animation tied to the box's scroll timeline slipped by one frame in 23 of 588 when a script did the scrolling; a pin slipped in none. The timeline is still used where there is nothing to pin to, as in a list inside a web component. Nothing is specific to any site.

**Pages that change by themselves.** An answer is written out word by word, a picture arrives, a list takes in more rows. Ink has to move in the very frame in which its words do. The page is only settled after layout, and the browser calls on a script between that and painting for one reason: the size of something has changed. So `src/core/steady.ts` keeps a few invisible boxes and changes the size of one whenever the page does anything. They lie inside one another, deeper than anything in the page, which gives another look after the page has corrected itself in that same moment. When everything has moved alike, what is painted is shifted by whole points of the screen and not painted again, so a line never shimmers.

**Finding the words again.** Text re-wraps when the window narrows, and a chat takes old messages out of the page and makes them anew when they are scrolled back to. Each piece of ink remembers the exact letter it was written on, the letters around it, and the names the site itself gives to that message (`src/core/words.ts`). It goes wherever those words are now, comes back in the same frame as they do, and waits out of sight while they aren't in the page. It never settles on the same words in another message. Strokes written close together in time and place share one anchor, so the letters of a word never drift apart.

**A new address for the same page.** Ink is filed by address, and a new chat only gets its own when the first answer is on the way. If a chat's first page turns into another address (`goesOn` in `src/platform/library.ts`) and the words that were written on are still there a few seconds later, the ink is filed under the new address and taken off the old one. It stays on show all the while. If the words go, it was another page, and the ink stays behind.

**Writing while the page moves.** While the pen is down, and a moment after, the words it began on are kept where they are in the window. The page is scrolled by as much as they were pushed, before anything is painted.

**Slides.** Course sites swap slides inside one page without changing its address, so the address can't tell slides apart. `src/ext/pager.ts` looks for a page-number box with a total beside it, and every item records the slide it was written on. Plain text such as "3 / 49" is ignored on purpose, because photo carousels use it.

Ink on a slide or picture is measured against that picture, so it scales with the viewer's zoom. Viewers move their slide in ways that fire no event, so its position is read every frame, and ink is clipped to the box the slide shows in.

**Frames.** Viewers often live in an embedded page. One from the same site is read directly (`src/core/frames.ts`). One from another site is private, so a script inside it (`src/ext/frame.ts`) reports where the slide is and passes scrolling on.

**Lessons.** Course players show every lesson at one address and swap a frame inside it. Ink is therefore filed under the address plus the frame's own address (`lessonId` in `src/platform/library.ts`).

**Full screen.** Chrome makes everything outside a full-screen element unclickable, even what is drawn above it. When a viewer in a readable frame goes full screen, the pens move into that frame's page and move back afterwards. A video or another site's frame can't take them in. The one thing Chrome still lets be used then is a modal dialog, so the tray and the writing surface go into one, for as long as a pen is out or the pointer is on the tray. The rest of the time the page has the screen to itself. Over another site's frame the pointer can't be heard, so our script inside it says when the pointer reaches the tray.

**Updates.** When the extension is updated, Chrome cuts off the copy of it in every open tab: that copy still looks alive but can't save. So a cut-off copy takes itself away, and the new background worker gives each open tab a working one. Only one copy is ever live on a page. `test/e2e/reload.test.ts` presses the real reload button to check this.

## Slides to PDF

Ink on a website's slide is stored as a position on that slide, so it can be placed on the matching page of the site's PDF (`bring` in `src/pages/document.ts`), provided the shapes match. Ink and left-out marks are each carried over once: something erased or put back in the reader isn't overruled by the website later.

A PDF taken from the tab is put together from the tab's own ink and marks (`asInTab`), whatever was carried over before. The library's copy is brought up to date at the same time: ink erased on the website goes, but ink changed here is kept. Each document notes which tab its ink came from, because one PDF can belong to two lectures.

`Doc` holds a document's pages, order and saving, and knows nothing about the screen. The reader, the library's combine button and the extension's hidden page all use it. The hidden page has no storage of its own, so the background worker fetches for it (`carriedKV`).

## Handwriting

Writing has to look like the person's own. A stroke is kept as the pad reported it, every point and its pressure, and drawn with `perfect-freehand` and a light steadying that can be turned down to nothing. If a pad reports the same pressure for a whole stroke, speed decides the width instead.

From 2.0.0 to 2.1.0 strokes were reshaped first (`src/core/hand.ts`): the trail resampled, its corners found and kept sharp, the rest smoothed. Lines were cleaner, but people's writing stopped looking like theirs, so only the highlighter still goes through it. Ink from those versions is drawn as it was kept.

Pencil, chalk and brush are filled with tileable noise fixed to the paper, so the grain doesn't crawl. The calligraphy pen sweeps a flat nib held at an angle.

**Neaten** (`src/core/tidy.ts`) does what a careful writer would have done anyway: words sit on the line, lean the same way, and are about the same size. Every letter keeps its own shape, and it can be undone.

Every point the pad reports is used, including those the browser bundles between frames (`getCoalescedEvents`). Highlighter has its own layers blended with the page, so it tints text instead of covering it.

**On something dark** a tint does nothing, and brightening the colour drowns white text. So there the highlighter goes on in two coats: white, blended with `difference`, which turns the paper over, and then the colour, blended with `multiply`, as on a light page. Black becomes yellow and white words become black. All the white is one shape, or paper would be turned back where strokes cross. White handwriting under or over it is written dark, just there.

What is dark is judged from a small map of the slide, picture or video, at nine places along the stroke (`src/core/dark.ts`), because slides often have white figures pasted on black. It is looked at again every second, since slides load late, sites have a day and a night, and videos move on. Light paper is never turned over, or it would show a black bar. Anything saved is judged afresh from the finished page.

In a note at night the same judgement decides which ink is shown pale: on the dark page, but not on a white picture in it.

## Highlighter that joins

A highlighter's sheet is blended with the page by `multiply`. Multiplying by a colour at some strength equals multiplying by a paler, solid one, so every stroke is painted solid (`washOf` in `src/core/paint.ts`) and the sheet is blended once. Strokes that cross then leave no trace. The stroke being drawn goes on the same sheet, and pictures, HTML and PDFs are made the same way. Over other Mac apps there is no page to blend with, so there the colour is pure and the whole sheet is see-through.

## Shapes

Every shape is a list of points (`src/core/shapes.ts`), stored as an ordinary stroke in whichever pen drew it. So moving, erasing, night colours and PDFs needed nothing new. `src/core/ribbon.ts` inks them with exact corners. A shape also remembers the two points it was pulled between and is drawn again from them when resized, which keeps corners round and arrowheads their size.

**Reading a hand** (`src/core/recognise.ts`). A rough loop is trimmed where its ends overran, calmed, and straightened. How much of its line runs in four directions at right angles tells a box from a circle, however messy they are. For a long loop that says nothing, since most of it runs level anyway, so the outline that fits better decides. `test/unit/shaky.ts` draws with a simulated unsteady hand, and the tests ask for at least 90 to 98 right out of 100, depending on the shape, with no letter ever taken for one.

**Holding still** means staying inside a space 9 pixels wide for half a second. A pen is never quite still, and slow careful drawing leaves a space that small long before then.

**Scribbling out** takes the ink a scribble covers before the ink it only crosses, and ink before highlights, so a table's lines survive when a digit in it is crossed out.

The format is the one the extension used in 1.3 and 1.4, so ink from there opens unchanged. `test/fixtures/ink-1.4.0.json` was made by that version.

## Saving

Chrome only photographs what is visible, at most twice a second. For a whole page the extension scrolls, photographs without ink, hides fixed bars after the first strip, and joins the strips in a hidden page. A chat that loads its messages as they come near is looked over once first, so that each has its real height. Ink is then drawn on top at full quality. PDFs are different: ink is added to the original file as curves, using the page's own transform, so rotated pages come out right. When pages have been removed or moved, the kept ones are copied into a new file, so nothing of the removed ones is left inside it.

## Pages in a typed note

The text is one piece, but it is shown as sheets (`src/app/seams.ts`). A page ends at the last whole block that fits. Where to break is worked out from each block's own height, never from where it happens to be, so putting a border in can't change the answer and set the pages shuffling. The PDF uses the same breaks.

## One writer for each document

An open document and the library both need to change its details. If both saved the whole record, each would undo the other. So while a document is open only its own page saves it, and the window outside asks that page to take a change in (`change` in `src/app/app.ts`, `absorb` in the pages).

## Tijori

Private notes are encrypted with a random key (AES-GCM) that is only in memory while the safe is open. The key itself is stored locked by the password (PBKDF2) and, if wanted, in the Mac's keychain, handed over only after Touch ID. Private notes never reach the search index, a pasted link in one is never looked up, and the window is kept out of screen sharing while one is showing.

## Notes beside a slide

A white note slide is a page of the document like any other, with a key of its own (`+notes-960x540-k3f9`) that says how large it began. That one decision gives it ink, undo, the page panel, PDFs and backups without special cases. What sets it apart is that it belongs to a page: `Doc.arrange` always puts it right behind its slide, whatever is moved, copied or removed, and it has no number of its own.

What is on it is a **board** (`src/notes/graph.ts`): cards with a place and a width, and lines between them. A card's text is the same document the note editor uses, so anything a note can hold, a card can. Everything about boards that can be worked out without a page (trees, arranging, finding free room, shrinking and opening) is plain functions on plain data, with tests.

- **It grows on any side.** A board measures 800 across to begin with, and the slide is the box round its cards. Growing to the left or upwards moves the slide's corner, so ink is measured from where the corner first was (`.origin`) and never has to be rewritten.
- **One history.** Moving a card carries the handwriting lying on it, so both go into one step of the ink's own undo (`InkDoc.alongside`).
- **An editor only where it is needed.** Cards are drawn by the editor that would edit them, but only the one being written in can be typed in. It costs a few milliseconds a card, and only the slide in sight has any.
- **The same look everywhere.** Thumbnails, PDFs, the wall of notes and the maker's preview all come from one place (`src/notes/face.ts`), which lays the slide out off-screen in a shadow root. In the Mac app a PDF gets the page as printed by Chromium, so words stay words. The extension can't print, so it uses the picture.

**Typing on a page of paper** (`src/notes/onpage.ts`) is the same board under the page's own key, so notebooks got everything notes have at once. `Meta.typed` lists the pages that have one. A few things differ, and all of them hang on `Desk.setting(key)`, which is null for a white slide:

- **The page stays a page.** It can't grow sideways, so cards are kept inside it (`within`) and new ones go under everything that is there, handwriting too (`placeOn`). It grows downwards in steps of 96, which fits every ruling, and its paper goes on as it began.
- **It lies between the paper and the ink.** On screen that is a layer of its own (`.typed`) over the page's canvas. In a PDF it is printed with nothing behind it and laid over the paper.
- **Words sit on the lines.** The height of a line is the distance between two rules, and `seat` moves a card so that the letters of its first line stand on one, whatever its typeface and size.
- **No frame until there is a reason.** Plain words are only as wide as they are (`Card.fit`), so there is room to press beside them. A mark, a branch or a box makes a card of them (`boxed`).

The text tool of the pens asks `Env.type` first, so the same key opens this kind of typing wherever there is a board, and a plain box in the ink everywhere else.

**Pasting** (`src/notes/paste.ts`) reads the HTML a chat site puts on the clipboard. Formulas are taken from the TeX that KaTeX and MathJax leave inside them, code keeps its language, buttons and line numbers go, and code that is really a diagram is drawn. When only plain text was copied it is read as Markdown.

**When a slide comes back** (`src/notes/due.ts`): missed, the next day; shaky, in two; known, after 3, 7, 16, 35, 75 and 150 days, moving one step along each time it is known again. A slip starts it over.

**Reading words in pictures** (`src/mac/eyes.ts`) uses the Mac's own Vision framework through `osascript`, so the app needs nothing compiled. Pages go four at a time, nearest first, only while nobody is writing. The lines are kept with their places and laid over the page unseen, as pdf.js does with printed text.

## The Telugu calendar

`src/calendar/sky.ts` finds the Sun and Moon with Astronomy Engine and turns them into dates. A tithi is each 12° the Moon gains on the Sun. A star is each 13°20′ of the Moon's own path, measured from a fixed star (Lahiri ayanamsa). A month is named by where the Sun is at the new moon that begins it, and repeats if the Sun doesn't change rasi during it.

A festival (`festivals.ts`) is a tithi together with a part of the day: Deepavali needs amavasya at dusk, Maha Sivaratri needs chaturdasi at midnight. When two days qualify, the one with more of the tithi in that part of the day wins. `test/unit/calendar.test.ts` holds the published dates this is checked against.

## Dressed like a sari

The body is plain, so writing stands out. Every edge carries a woven border, and the rich end piece, the pallu, is kept for covers and empty rooms. `src/core/cloth.ts` draws the weaves, `woven.ts` turns them into pictures that the stylesheets use as variables (`--edge-s`, `--zari`), so any new part of the app is dressed by using them. The pen tray inherits the same variables through its shadow root.

**The side folds like cloth.** Its icons never move: the border slides over the words and stops beside them, with pleats showing on the way. A view transition does it, so the page beside it, a frame with a whole PDF in it, is moved as a picture and laid out only once. That page takes its new size inside the transition (`settle`), so a slide grows together with the room it gets.

**The tray keeps out of the way.** `Writer.inset` says how much of the window belongs to buttons, and the tray stands clear of that on every side. A slide shown by itself is then fitted into what the tray leaves free (`makeWay` in `src/pages/sheet.ts`).

`src/app/flourish.ts` holds the small movements: a block print where you press, a page folding away. None of them holds anything up, and all of them stop if the Mac is set to reduce motion or they are switched off in Settings.

## Culture is told as stories

Each of the 44 arts is one text file in `culture/stories`. `src/guide/story.ts` reads it, `read.ts` lays it out, and `page.ts` holds the wall, the map, the films and the practice.

**Three ages by seven subjects.** A story follows its subject (how it is made, the land, women and men, who ruled, what it costs, what it changed) through *then*, *in between* and *now*, so the same page can be read one subject or one age at a time. The parts you have read are woven into a cloth on a small loom, one square each, and a question answered rightly puts gold in that row's edge. Questions come back in Practise. At the end you tell the story back in your own words and see what you left out.

**Nothing is stated that wasn't read somewhere.** A small number leads to the source. A legend is marked *Told*, a dispute *Argued over*, and what could not be found out *Not known*. `npx tsx scripts/culture.ts` checks every file: each source, picture, word and experiment that is named has to exist, and the reverse. Each age needs a picture as well, because its tile near the top shows the first one. It also writes `culture/index.json`, which the app opens first.

**Photographs stay with whoever took them.** The repository holds only their names on Wikimedia Commons. The Mac fetches a picture the first time it is looked at, keeps it, and shows the photographer and licence beside it (`src/mac/gallery.ts`). Commons asks for patience when too much is wanted at once, so requests go three at a time and wait when told to. Films play in YouTube's own player from the moment that matters, and nothing is loaded from it before that except a still. Where nobody has shared a photograph, `film:ID/2` puts one of YouTube's stills there instead, with a link to the film.

**Stories arrive without an update.** Every few hours the app looks at `culture/` on GitHub and takes any story whose fingerprint has changed, if the list there is newer than its own. Only text comes that way. Experiments (`src/guide/try`) are code, so they come with the app.

## Layout of the code

| Path | What it holds |
|---|---|
| `src/core` | The ink engine: pens, anchoring, layers, tools, tray, and the weaves. Knows nothing about Chrome or Electron |
| `src/app` | Kalam's own pages: library, notes, journal, Tijori, settings |
| `src/calendar` | The Telugu calendar and its lessons |
| `src/guide` | Culture: reading a story, its loom, pictures, films, experiments, the map and the practice |
| `culture` | The stories themselves |
| `src/ext` | The extension: background worker, page script, full-page capture |
| `src/pages` | The PDF reader and notebooks, used by both, the PDF maker, and the extension's library |
| `src/notes` | White slides: cards and lines, pasting, diagrams, recall, and when a slide is due |
| `src/export` | PNG, PDF and HTML output |
| `src/platform` | Storage |
| `src/mac` | The windows, menus, Touch ID and printing that only the Mac can do |

`Env` in `src/core/writer.ts` is the whole contract between the engine and its surroundings.
