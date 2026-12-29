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

## Handwriting into words

**Convert** has two halves. `src/core/convert.ts` decides what to have read and how the words are set, and knows nothing about who reads. `read` in `Env` does the reading, and could be anything that takes strokes and gives back lines of text. Between them, `src/core/guesses.ts` chooses among the guesses of the readers.

**What is read.** Handwriting is sorted into rows and words by the code that neatens it, and read a row at a time, so each line of words can go exactly where its ink was. A change of colour or a wide gap starts a new piece. An underline is left as ink; taken for writing, it would run the words above it together. Strokes go in the order they were written, scaled to the size of writing on paper.

Rows are the bands where most of the ink lies, and the pen is followed through them in the order it wrote. Place alone is not enough. In real handwriting the dot of an i and the bar of a t can land among the letters of the row above, and only the order tells which word they belong to. Strokes that broke off inside a letter are put together first, because a reader that goes by strokes takes each piece for a letter.

**How well it reads.** Twelve lines of one person's quick, partly joined-up writing, 67 words in all, on macOS 27.2.1: PencilKit read 56 right and Vision 51. Turning the same strokes by up to 45 degrees, slanting the letters, shaking them or throwing them about made next to no difference (53 to 59). Lifting the pen inside the letters did: 13.

**Choosing between guesses.** For 8 of the 11 words that PencilKit got wrong, the right one was among its other candidates (`indexableContent`) or in what Vision read. So both readers are asked, and each word is chosen by three things: how far it is from what the first reader saw, how far from what the second saw, and how likely it is after the word before it. Look-alike letters, such as h and L, count as half a mistake. How likely a word is comes from ordinary English (30,000 words), from `src/app/terms.txt` for the subjects of GATE CS, and from the notes and PDFs opened last. A word that neither reader saw can be chosen too, if it looks almost the same and fits much better: “Leap sort” becomes “heap sort”.

On the twelve lines this gets 65 words of 67 right, and offers the other two. They are the lines it was made with, so expect less of new ones. What it must not do is spoil a word that was read rightly, and that was measured on other people's prose with made-up mistakes: about 1 in 1,000, while two thirds of the misread words were mended. Where both readers agree nothing is changed, and a word that isn't known, such as a name, is left as it was read.

**Formulas.** When PencilKit takes something for mathematics, one of its candidates is in LaTeX, and none of the plain lines had one. Such a line is read again a word at a time. The words that are mathematics stay ink, and the others are read once more together, since a reader does better with a whole phrase.

**What W takes.** What was written last: back from the end of the ink to a pause of a minute and a half, to words that were converted already, or to writing that stands somewhere else. Strokes keep no times, so the pauses are known only for what was written since the page was opened.

**How words are set.** All of them get one size. It is found by comparing each written word with how high that same word stands in type, and taking the middle answer, because a word of capitals is all tall letters and another has none. Then it is reduced if words would run past where their ink ended or into the row below. If words were set on this page before, at about that size, theirs is used. Rows that began almost level begin exactly level, and stand on the printed line if there is one. Nothing is changed that was edited while it was being read.

**Who reads.** From macOS 27, PencilKit's `PKStrokeRecognizer`, which goes by the strokes. A part of the system does the work, and it answers only the app in front, so `src/mac/reader.swift` is a library loaded into the main process. Before 27, over other apps, or if that gives nothing, the strokes are drawn as a picture for Vision. Both are on the Mac already, work without a network and need no licence.

**A question that gets no answer.** On macOS 27.2 a question to PencilKit once stayed without any answer: the first one after the app had been in the background for a moment. The next was answered at once. Why is not known. So a second question sets out when there is no answer to the first, then a third. The first to be answered leads, and the others stop (`Patience` and `Race` in `reader.swift`). Just after an app has come to the front, the answer can also be nothing although the strokes are writing. So nothing is believed only when it has been said twice, and beside Chrome a word that is surely writing is tried before that. Measured on an M5 with 27.2: the first reading takes about 1.4 seconds with everything that has to be loaded, and later ones 0.3 to 0.8.

**In Chrome** the same code reads, chooses and sets the words, and only the way to the Mac is different. An extension may start one program on the computer and talk to it over its standard input and output (native messaging). That program is `src/mac/chrome.swift`, built together with `reader.swift`. PencilKit answers only the app in front, and there that is Chrome. So the program is there twice. The first is started by Chrome and has nothing to show. It has macOS open the second, which is an app without a place in the Dock. That one comes to the front with a single clear dot for a window, reads the strokes, and hands the front back as soon as they are read. If a formula may be among them it stays a moment longer, because its words are asked about next. They leave each other what is to be read, and the answer, in files that are deleted at once. If none of its questions is answered although it is in front, a new copy of the app takes over, and from then on each reading gets a new one. If that isn't answered either, it tries once more with a place in the Dock, then gives up for ten minutes and says so, and Vision reads alone. How long each step took is in `reader.log` beside the program, never what was written. macOS has become careful about who may take the front, and Chrome's helper isn't in front itself when it opens the app. So the app asks for the front in several ways, one after another, and quits if it can't hand it back.

The page can see that it isn't in front for that moment, and a test can take that for leaving. So where a page has a test on it (`inTest` in `src/rough/question.ts`), nothing is brought to the front. The extension's worker does the asking (`src/ext/reader.ts`), and keeps the program for three seconds in case there is another question. Chrome knows an extension that was loaded from a folder by the address of that folder, and the program answers only the extensions it was set up for, so `scripts/chrome.mjs` works out the name from the address.

MyScript was looked at first, because it also reads formulas. Its free licences are for iOS, Android and Windows apps; for a native Mac library its certificate has to be asked for. Its cloud service would send handwriting off the Mac. If formulas are ever to be converted, it would go behind `read`.

`scripts/reader.mjs` builds the library when the app is built, with whatever Apple tools are there. Without them everything else still works, and Convert says what is missing. Other computers can't build it, so on Linux the tests answer in its place, and `test/e2e/mac.test.ts` has a real Mac read. For the extension, `test/e2e/macreader.mjs` stands in for the program, and Chrome starts it as it would the real one.

## Finishes

**What one is.** A piece of cloth, metal or paint, 640 by 320 dots, worked out from noise the first time it is needed (`src/core/finish.ts`) and laid under the letters as a pattern. It joins up with itself on every side. Nothing is downloaded, and the same numbers come up each time, so words look the same tomorrow and on another Mac.

**What is stored.** `finish` beside `color`, on strokes, words, typed cards and marks in typed text. `color` always holds a plain colour that suits it, so a version that knows nothing of finishes shows something fitting.

**Where it lies.** Under words it begins where they do and is as large as they are, because what looks like gold in a heading would be dust in a note. In large letters the grain grows more slowly than they do. Under pen strokes one piece lies beneath the whole page, so it runs on from stroke to stroke.

**The edge.** A thin line round the letters keeps pale parts readable on white. It is drawn first and the letters over it, since typefaces with adjustable weight are made of parts that overlap, and a line on top would show every seam.

**Dark paper.** Colours that a finish brings along are made paler there. `onDark` is stored with the ink when it lands on a dark page. A typed note's own night is seen to as it is drawn, like all its ink.

**In highlighter** words have to be read through it, so there a lighter piece takes its place (`brightOf` in `src/core/finish.ts`). The pattern stays. What is dark in it is moved up into the light end, by how light it looks (OKLab), its colours are kept strong, and gold is turned a little towards yellow, since pale gold looks like skin. The result is solid, like any other highlighter's paint, so it needs nothing new to be blended with a page or to lie on a black slide. A finish has two plain colours to stand in for it: `base` for ink and `bright` for highlighter. In a PDF the edge of the stroke stays a line that cuts out the picture, and each picture is stored once.

**Typed words** are the browser's own, so there the piece is a background that shows only through the letters (`background-clip: text`). Each finish in use gets a rule in one style sheet (`src/app/cloths.ts`), and whatever is saved or printed takes the rules it needs along.

**In a PDF** that mask shows a hairline round its box in every viewer that was tried. So for print each word has a box a little larger than itself, and all but the middle of that box is masked once more.

## Highlighter that joins

A highlighter's sheet is blended with the page by `multiply`. Multiplying by a colour at some strength equals multiplying by a paler, solid one, so every stroke is painted solid (`washOf` in `src/core/paint.ts`) and the sheet is blended once. Strokes that cross then leave no trace. The stroke being drawn goes on the same sheet, and pictures, HTML and PDFs are made the same way. Over other Mac apps there is no page to blend with, so there the colour is pure and the whole sheet is see-through.

## Shapes

Every shape is a list of points (`src/core/shapes.ts`), stored as an ordinary stroke in whichever pen drew it. So moving, erasing, night colours and PDFs needed nothing new. `src/core/ribbon.ts` inks them with exact corners. A shape also remembers the two points it was pulled between and is drawn again from them when resized, which keeps corners round and arrowheads their size.

**Reading a hand** (`src/core/recognise.ts`). A rough loop is trimmed where its ends overran, calmed, and straightened. How much of its line runs in four directions at right angles tells a box from a circle, however messy they are. For a long loop that says nothing, since most of it runs level anyway, so the outline that fits better decides. `test/unit/shaky.ts` draws with a simulated unsteady hand, and the tests ask for at least 90 to 98 right out of 100, depending on the shape, with no letter ever taken for one.

**Holding still** means staying inside a space 9 pixels wide for half a second. A pen is never quite still, and slow careful drawing leaves a space that small long before then.

**Scribbling out** takes the ink a scribble covers before the ink it only crosses, and ink before highlights, so a table's lines survive when a digit in it is crossed out.

The format is the one the extension used in 1.3 and 1.4, so ink from there opens unchanged. `test/fixtures/ink-1.4.0.json` was made by that version.

## The rough sheet

**On the paper the pen always writes.** Nothing that answers to a press lies on the paper, and the pen can't take hold of anything already on it. The bar, the button for more paper and the way back once floated over its right side. A stroke begun there moved the paper instead of writing, and the button came up in the corner just when the pen had got there. They have a column of their own now, and the bar goes by how far it is pulled, so a press on it moves nothing. The dots of a shape made by holding still are out only for the select tool, because the next line often begins just where the last one ended: a branch of a tree, an arrow from a state, a line across a table. On pages a pen may still pull them, so there they stand a little beyond the ends and the corners. And since a pen easily comes down a hair beside the paper, on the header that carries the whole sheet about, or on the bar, a few points all round still count as paper (`beside`).

**As sharp as the screen.** The canvases have as many dots as the screen shows. Zooming the page, or taking the window to another screen, changes that number but not always the size of the sheet, so nothing announces it. Every way of painting checks first (`sharp` in `src/rough/board.ts`). Otherwise ink would land beside the pen, and jump to its place the next time everything was painted.

**Pages that enlarge themselves.** Some sites set a zoom on the whole page, and the sheet would grow with it. It takes the opposite zoom (`even` in `src/core/layers.ts`), and so do the pens on the page.

**Rolling on.** After a flick, a trackpad goes on scrolling by itself for a second or two. The first letter written ends that, or each one would land a little further along.

**Turning to the question.** "Question 3" can turn up in any answer or article. Where nothing else says that there is a test, the sheet being written on stays in front, until something on the page is pressed.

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
- **What grows makes room.** Whatever a taller card now covers goes down, handwriting as one piece so that its lines keep their distance (`makeRoom` in `src/notes/carry.ts`), and undoing what made it grow brings it back. A card with something in it that is still on its way, such as a picture or a drawing, isn't measured until it is there. Otherwise what was written on it would be taken for something under it.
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

## Ready-made drawings

A drawing (`src/ready`) is a function from its settings to a **scene**: lines, words, and places to fill in (`scene.ts`). It is made afresh each time from what was typed, so a note keeps only the name of the drawing, its settings, what was typed into its places and where nodes were dragged to. That is a few words in a file, and an older note gets whatever is mended later.

- **An answer is marked as one.** Whatever would give something away is `ans` in the scene. `toSvg` leaves it out unless it is asked for, and the box round the drawing is the same with and without it, so nothing moves. A test goes through every drawing with every setting and counts the words that show. Rows whose number would tell something get a few empty ones besides (`spare`).
- **Working out is kept apart from drawing.** `src/ready/work` has the schedulers, parsers, solvers and tables as plain functions that know nothing about pictures. `test/unit/work*.test.ts` holds each of them against a slower way that can hardly be wrong in the same manner: every order tried, every string up to six letters, every subset, one unit of time after another.
- **What can't be read is said in words.** A mistake in the settings throws an `Oops` with a sentence for whoever typed it, and the last drawing that worked stays.
- **It is a block of the editor** (`ready` in `src/app/blocks.ts`), so it goes wherever a block goes: notes, white slides, pages of paper, the wall, recall, PDFs. The drawings are loaded when the first one is needed.
- **The rough sheet has the empty ones only**, turned into ink (`inked` in `src/rough/frames.ts`). It lies over tests, where nothing should work out an answer, and it is one file that goes into web pages, so it takes just `blank.ts` along.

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
| `src/ready` | Ready-made drawings: one file for each subject, and in `work` what fills them in |
| `src/export` | PNG, PDF and HTML output |
| `src/platform` | Storage |
| `src/mac` | The windows, menus, Touch ID, printing and reading of handwriting that only the Mac can do |

`Env` in `src/core/writer.ts` is the whole contract between the engine and its surroundings.
