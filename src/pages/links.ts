import { PDFArray, PDFDict, PDFHexString, PDFName, PDFString, type PDFPage } from 'pdf-lib'
import type { Share } from './plan'

/**
 * A page drawn on another keeps its looks but not its links, so those are laid
 * over it again. `at` is where it was drawn, measured up from the foot of the
 * page, and `part` how much of it.
 */
export function linksOnto(to: PDFPage, from: PDFPage, at: { x: number; y: number; w: number }, part: Share = { from: 0, to: 1 }) {
  const all = from.node.Annots(), c = from.getCropBox(), k = at.w / c.width, name = (s: string) => PDFName.of(s)
  if (!all || from.getRotation().angle % 360) return
  const top = c.y + c.height * (1 - part.from), low = c.y + c.height * (1 - part.to), { context } = to.doc
  for (let i = 0; i < all.size(); i++) {
    const a = all.lookupMaybe(i, PDFDict), way = a?.get(name('Subtype')) === name('Link') ? a.lookupMaybe(name('A'), PDFDict) : undefined, uri = way?.lookup(name('URI')), r = a?.lookupMaybe(name('Rect'), PDFArray)?.asRectangle()
    if (!r || !(uri instanceof PDFString || uri instanceof PDFHexString)) continue
    const y1 = Math.max(low, r.y), y2 = Math.min(top, r.y + r.height), x = at.x + (r.x - c.x) * k, y = at.y + (y1 - low) * k
    if (y2 - y1 < 1) continue
    to.node.addAnnot(context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y, x + r.width * k, y + (y2 - y1) * k], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: uri instanceof PDFString ? PDFString.of(uri.asString()) : PDFHexString.of(uri.asString()) } })))
  }
}
