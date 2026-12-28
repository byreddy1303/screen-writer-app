/**
 * Words that were looked for, marked where they stand: printed on a page, typed
 * on it, or in its notes. Nothing on the page is changed for it.
 */
const BLOCKS = /^(P|DIV|LI|UL|OL|H[1-6]|TD|TH|TR|PRE|BLOCKQUOTE|BR|HR|FIGURE|SUMMARY|ARTICLE|SECTION)$/

/** Every place in here where these words are, wherever the lines and letters of them are parted. */
export function placesOf(root: Element, want: string): Range[] {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => (n instanceof Element && n.matches('.katex-mathml, style, script, [hidden]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) })
  const at: [Text, number][] = [], out: Range[] = []
  let all = '', open = false
  const gap = (n: Text, i: number) => { if (open) { all += ' '; at.push([n, i]); open = false } }
  let last: Text | null = null
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n instanceof Element) { if (last && BLOCKS.test(n.tagName)) gap(last, Math.max(0, last.length - 1)); continue }
    const t = n as Text; last = t
    for (let i = 0; i < t.data.length; i++) { const c = t.data[i]; if (/[\s\u200b\ufeff]/.test(c)) gap(t, i); else { all += c.toLowerCase()[0] ?? c; at.push([t, i]); open = true } }
  }
  const look = want.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!look) return out
  for (let i = all.indexOf(look); i >= 0; i = all.indexOf(look, i + look.length)) {
    const r = document.createRange(), [a, x] = at[i], [b, y] = at[i + look.length - 1]
    r.setStart(a, x); r.setEnd(b, Math.min(b.length, y + 1))
    // What is folded away has no place to show.
    if ([...r.getClientRects()].some(q => q.width > 0 && q.height > 0)) out.push(r)
  }
  return out
}
/** Mark all of them, and the one that was gone to more strongly. */
export function markPlaces(all: Range[], now?: Range) {
  if (!('highlights' in CSS)) return
  const set = (name: string, l: Range[]) => (l.length ? CSS.highlights.set(name, new Highlight(...l)) : CSS.highlights.delete(name))
  set('found', all.filter(r => r !== now)); set('found-now', now ? [now] : [])
}
