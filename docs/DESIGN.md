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
