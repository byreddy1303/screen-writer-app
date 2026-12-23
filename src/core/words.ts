/**
 * Finding the same words again.
 *
 * Pages rebuild themselves while they are open. A chat takes old messages out
 * when they are far from view and makes them anew when they come back, sets an
 * answer again once it is finished, and puts new messages before or after the
 * old. "The second paragraph of the fourth box" is then another paragraph, or
 * none. So ink also remembers the names a site gives to the message it is on,
 * and the words around the spot it was written at.
 */

const BLANK = /[\s\u00ad\u200b-\u200f\u2060\ufeff]/, BLANKS = new RegExp(BLANK.source + '+', 'g')
/** Letters and signs only. How words are spaced and broken into lines differs from one time to the next. */
export const squash = (s: string) => s.replace(BLANKS, '')

/** How many letters are remembered on each side of the spot. */
const REACH = 40
/** The letters before a spot and those from it on. */
export type Near = [string, string]

const unread = /^(?:script|style|noscript|template|textarea)$/
const read = (n: Text) => !unread.test(n.parentElement?.localName ?? '')

export interface Flat { text: string; nodes: Text[]; from: number[] }
/** All the words in something, as one run of letters that knows where each came from. */
export function flat(root: Node): Flat {
  const w = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_TEXT), out: Flat = { text: '', nodes: [], from: [] }, bits: string[] = []
  let n = 0
  for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
    const s = squash(t.data)
    if (!s || !read(t)) continue
    out.nodes.push(t); out.from.push(n); bits.push(s); n += s.length
  }
  out.text = bits.join('')
  return out
}

/** The place in the page of one letter of the run. */
export function letterAt(f: Flat, i: number): [Text, number] | null {
  if (i < 0 || i >= f.text.length) return null
  let lo = 0, hi = f.nodes.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f.from[m] <= i) lo = m; else hi = m - 1 }
  const { data } = f.nodes[lo]
  for (let j = 0, k = i - f.from[lo]; j < data.length; j++) {
    const c = data.charCodeAt(j)
    if ((c > 32 && c < 160) || !BLANK.test(data[j])) if (k-- === 0) return [f.nodes[lo], j]
  }
  return null
}

/** The letters around a spot, however many elements they are spread over, but no further than `scope`. */
export function around(node: Text, off: number, scope: Node): Near {
  const w = node.ownerDocument.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
  // A page can keep a whole book in one piece of text, so only what is close is looked at.
  let after = squash(node.data.slice(off, off + 400)), before = squash(node.data.slice(Math.max(0, off - 400), off))
  w.currentNode = node
  for (let t = w.nextNode() as Text | null, k = 0; t && after.length < REACH && k < 200; t = w.nextNode() as Text | null, k++) if (read(t)) after += squash(t.data.slice(0, 400))
  w.currentNode = node
  for (let t = w.previousNode() as Text | null, k = 0; t && before.length < REACH && k < 200; t = w.previousNode() as Text | null, k++) if (read(t)) before = squash(t.data.slice(-400)) + before
  return [before.slice(-REACH), after.slice(0, REACH)]
}

const ahead = (text: string, p: number, a: string) => { let n = 0; while (n < a.length && text[p + n] === a[n]) n++; return n }
const behind = (text: string, p: number, b: string) => { let n = 0; while (n < b.length && p - 1 - n >= 0 && text[p - 1 - n] === b[b.length - 1 - n]) n++; return n }

/**
 * Where in a run of letters the remembered ones fit best. `fit` is the share of
 * them found there, reading outwards from the spot: an answer that was still
 * being written has more after it now, and one that was edited has other words
 * further off. Several places are given if they fit equally well.
 */
export function seek(text: string, [b, a]: Near): { at: number[]; fit: number } {
  const all = a.length + b.length, tried = new Set<number>(), out = { at: [] as number[], fit: 0 }
  if (!all) return out
  const weigh = (p: number) => {
    if (tried.has(p)) return
    tried.add(p)
    const fit = (ahead(text, p, a) + behind(text, p, b)) / all
    if (fit > out.fit) { out.at = [p]; out.fit = fit } else if (fit === out.fit) out.at.push(p)
  }
  const hunt = (what: string, by: number) => { if (what.length >= 3) for (let i = text.indexOf(what), k = 0; i >= 0 && k < 300; i = text.indexOf(what, i + 1), k++) weigh(i + by) }
  hunt(b.slice(-10) + a.slice(0, 10), Math.min(10, b.length))
  // The words right at the spot may be the ones that changed.
  if (out.fit < 0.5) { hunt(a.slice(0, 16), 0); hunt(b.slice(-16), Math.min(16, b.length)) }
  return out
}

/** Whether the letters at a spot are those remembered, as far as this one piece of text goes. */
export function agrees(node: Text, off: number, [b, a]: Near): boolean {
  const x = squash(node.data.slice(off, off + 120)), y = squash(node.data.slice(Math.max(0, off - 120), off))
  const n = Math.min(x.length, a.length), m = Math.min(y.length, b.length)
  return n + m > 0 && x.slice(0, n) === a.slice(0, n) && y.slice(y.length - m) === b.slice(b.length - m)
}

/* ---------- names ---------- */

/** What sites call one message, post or row: data-message-id, data-turn-key, data-testid="conversation-turn-12", id="t3_1abc". */
const NAMING = /^(?:id|itemid|data-(?:[a-z0-9-]+-)?(?:ids?|key|uuid|guid|urn|testid|permalink)(?:-[a-z0-9]+)*)$/i
/** Numbers in a list, and names made up afresh on every visit, say nothing. */
const PASSING = /^(?:\d{1,4}$|[:«_]r|radix|headlessui|react-aria|mui-|downshift|ember\d|yui_|ext-gen|aria-)/i

/**
 * Ways to find an element again from the names around it: the nearest two, and
 * the furthest. Each leads from the named element down to this one. The words
 * are checked as well, so a name that turns out to mean something else does no harm.
 */
export function namesOf(el: Element, until: Element | null): string[] {
  const doc = el.ownerDocument, all: string[] = []
  // Inside a web component the document's own search finds nothing.
  if (el.getRootNode() !== doc) return all
  let rest = ''
  for (let e: Element | null = el; e && e !== until && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
    for (const { name, value } of e.attributes) {
      if (!value || value.length > 120 || !NAMING.test(name) || PASSING.test(value)) continue
      const own = `[${name}="${CSS.escape(value)}"]`
      if (doc.querySelectorAll(own).length !== 1) continue
      all.push(own + rest); break
    }
    let i = 1
    for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) i++
    rest = `>${CSS.escape(e.localName)}:nth-of-type(${i})${rest}`
  }
  // Once a message has a name of its own, "the second box in the main column" would only lead to another.
  const one = all.filter(n => sortOf(n)), out = one.length ? one : all
  return out.length > 3 ? [out[0], out[1], out[out.length - 1]] : out
}
/** The named element itself, without the way down from it. */
export const headOf = (name: string) => name.slice(0, name.indexOf('"]') + 2)
/**
 * What finds the others of its sort: every [data-message-id], or for a
 * numbered id such as "post-1289" everything that begins with "post-". Null if
 * the name isn't one of a series, as with the id of the page's main column.
 */
export function sortOf(name: string): string | null {
  const [, attr, value] = headOf(name).match(/^\[([^=]+)="(.*)"\]$/) ?? []
  if (!attr) return null
  if (!/^(?:id|itemid|data-testid|data-test-id)$/i.test(attr)) return `[${attr}]`
  const start = value.match(/^(?:[a-z_-]|\\[^\da-f])+(?=.*\d)/i)?.[0] ?? ''
  return start.length > 2 ? `[${attr}^="${start}"]` : null
}
