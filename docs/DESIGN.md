# How Screen Writer works

## The requirement that decides everything

Ink must stay on the content when the page scrolls. A window floating above Chrome can't do that, because macOS doesn't report another app's scroll position. Code inside the page can. So Chrome gets an extension, and the Mac app covers everything else with ink fixed to the screen.

## Keeping ink still

There are three separate problems, each with its own answer.

**Scrolling without lag.** Listening for scroll events and redrawing would leave ink a frame behind, which shows as wobble. Instead the canvas is positioned *inside* the document, so the browser moves page and ink together. A canvas as tall as a long page would use too much memory, so it covers the window plus 90% of its height above and below, and is repainted further along when scrolling nears its edge.

**Boxes that scroll inside a page.** In chat apps and many docs sites the page never scrolls; a box inside it does. Each such box gets its own layer, tied to the box with a `ScrollTimeline`, which the browser can also run without waiting for script. Small boxes, such as a code sample, count as part of the page, because writing usually runs past their edges.

**Layout changes.** Text re-wraps when the window narrows, and late images push content down. Each piece of ink remembers the exact character it was written on, or failing that the element, and where that was. If the character has moved, the ink moves by the same amount. Strokes written close together in time and place share one anchor, so the letters of a word never drift apart.

**Slides.** Course sites swap slides inside one page without changing its address, so the address can't tell slides apart. `src/ext/pager.ts` looks for a page-number box with a total beside it, and every item records the slide it was written on. Plain text such as "3 / 49" is ignored on purpose, because photo carousels use it.

Ink on a slide or picture is measured against that picture, so it scales with the viewer's zoom. Viewers move their slide in ways that fire no event, so its position is read every frame, and ink is clipped to the box the slide shows in.

**Frames.** Viewers often live in an embedded page. One from the same site is read directly (`src/core/frames.ts`). One from another site is private, so a script inside it (`src/ext/frame.ts`) reports where the slide is and passes scrolling on.

**Lessons.** Course players show every lesson at one address and swap a frame inside it. Ink is therefore filed under the address plus the frame's own address (`lessonId` in `src/platform/library.ts`).

**Full screen.** Chrome makes everything outside a full-screen element unclickable, even what is drawn above it. When a viewer in a readable frame goes full screen, the pens move into that frame's page and move back afterwards.

## Slides to PDF

Ink on a website's slide is stored as a position on that slide, so it can be placed on the matching page of the site's PDF (`bring` in `src/pages/document.ts`), provided the shapes match. Ink and left-out marks are each carried over once: something erased or put back in the reader isn't overruled by the website later.

`Doc` holds a document's pages, order and saving, and knows nothing about the screen. The reader, the library's combine button and the extension's hidden page all use it. The hidden page has no storage of its own, so the background worker fetches for it (`carriedKV`).

## Handwriting

`perfect-freehand` turns points and pressure into an outline. Pens differ in how much pressure changes the width, how the ends taper, and what fills the outline: pencil, chalk and brush use tileable noise fixed to the paper, so the grain doesn't crawl. The calligraphy pen is separate: it sweeps a flat nib held at 40 degrees. If a pad reports the same pressure for a whole stroke, the width follows speed instead.

Every point the pad reports is used, including those the browser bundles between frames (`getCoalescedEvents`). Highlighter has its own layers blended with the page, so it tints text instead of covering it. Darkening does nothing on a black slide, so the brightness under each stroke is checked first, and on dark ones it lightens instead.

## Saving

Chrome only photographs what is visible, at most twice a second. For a whole page the extension scrolls, photographs without ink, hides fixed bars after the first strip, and joins the strips in a hidden page. Ink is then drawn on top at full quality. PDFs are different: ink is added to the original file as curves, using the page's own transform, so rotated pages come out right. When pages have been removed or moved, the kept ones are copied into a new file, so nothing of the removed ones is left inside it.

## Layout of the code

| Path | What it holds |
|---|---|
| `src/core` | The ink engine: pens, anchoring, layers, tools, tray. Knows nothing about Chrome or Electron |
| `src/ext` | The extension: background worker, page script, full-page capture |
| `src/pages` | Library, PDF reader and notebooks, used by both the extension and the Mac app |
| `src/export` | PNG, PDF and HTML output |
| `src/platform` | Storage |
| `src/mac` | The Mac app |

`Env` in `src/core/writer.ts` is the whole contract between the engine and its surroundings.
