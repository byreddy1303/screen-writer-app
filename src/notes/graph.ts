import type { JSONContent } from '@tiptap/core'
import type { Item } from '../core/types'

/**
 * What is on one note slide: cards, and the lines that join them to each other
 * or to a spot on the slide they are about. Nothing here knows about the
 * screen. A board is never changed in place; every edit makes a new one, so
 * undo only has to remember the old.
 *
 * A note slide starts out the same shape as its slide and 800 units across,
 * whatever the slide's real size, so writing is always the same size on it. It
 * grows whichever way things are put: right and down, and also left and up,
 * which is why places on it can be less than nothing.
 */
export type MarkKind = 'key' | 'formula' | 'example' | 'trap' | 'doubt' | 'pyq'
export const MARKS: { id: MarkKind; name: string; many: string; te: string; c: string; hint: string }[] = [
  { id: 'key', name: 'Key point', many: 'Key points', te: 'ముఖ్యం', c: '#b97a00', hint: 'What to remember' },
  { id: 'formula', name: 'Formula', many: 'Formulas', te: 'సూత్రం', c: '#2b3fa0', hint: 'For the formula sheet' },
  { id: 'example', name: 'Example', many: 'Examples', te: 'ఉదాహరణ', c: '#2f7d43', hint: 'Worked out' },
  { id: 'trap', name: 'Trap', many: 'Traps', te: 'పొరపాటు', c: '#c0282d', hint: 'A mistake to avoid' },
  { id: 'doubt', name: 'Doubt', many: 'Doubts', te: 'సందేహం', c: '#b0135a', hint: 'To clear up' },
  { id: 'pyq', name: 'PYQ', many: 'PYQs', te: 'పాత ప్రశ్న', c: '#6b3590', hint: 'Asked in an earlier paper' },
]
export const markOf = (id?: string) => MARKS.find(m => m.id === id)

/** A place on the slide itself, as parts of its width and height, so it holds however big the slide is drawn. */
export interface Spot { x: number; y: number; w?: number; h?: number }
export interface Card {
  id: string; x: number; y: number; w: number
  doc: JSONContent | null
  mark?: MarkKind
  hue?: number
  font?: string
  /** How tall it was when last seen, so that others can be laid out round it before it is drawn. */
  h?: number
  /** What hangs from it is folded away. */
  fold?: boolean
  /** Shrunk to its first line. */
  min?: boolean
  /** A doubt that has been cleared up. */
  done?: boolean
  /** Where it was, and how tall, before the whole graph was shrunk and packed together. */
  was?: { x: number; y: number; h?: number }
  /** Typed straight on a page: only as wide as what is written in it, up to `w`. */
  fit?: boolean
  /** How wide that came to when last seen. */
  wide?: number
  /** On a page, where plain words have no frame: a box round it. On a white slide, where a note is a card: false for words by themselves. */
  box?: boolean
  /** The colour of its writing, and how large it is beside the usual size, where it was typed with the text tool. */
  ink?: string
  size?: number
  /** Handwriting that lay on it, put away while it is shrunk or folded away, and where the card was then. */
  kept?: { x: number; y: number; ink: Item[] }
  /** What its writing is made of, such as gold. Where that isn't known, `ink` stands in for it. */
  finish?: string
  at: number
}
export type Look = 'line' | 'arrow' | 'both' | 'dash'
export interface Link { id: string; a: string; b: string; spot?: Spot; text?: string; look?: Look }
/** White space pulled out by hand, or made for handwriting, beyond the size the slide began with. */
export interface More { l?: number; t?: number; r?: number; b?: number }
export interface Board { v: 1; cards: Card[]; links: Link[]; more?: More }
export interface Size { w: number; h: number }
export interface Box extends Size { x: number; y: number }

/** Stands for the slide the notes are about, as one end of a line. Cards joined to nothing else are joined to it. */
export const SLIDE = 'slide'
export const EMPTY: Board = { v: 1, cards: [], links: [] }
export const ACROSS = 800, EDGE = 26, CARD = 236, OUT = 66, APART = 20
/**
 * What is written straight on a white slide, from side to side, as in any note.
 * It is kept as a card by this name, so that whatever reads, prints or searches
 * the cards has it too. But it is no node: nothing hangs from it, and it isn't
 * picked or moved. A slide has one at most, and it comes before all the others.
 */
export const TEXT = 'text'
export const textOf = (b: Board): Card | undefined => (b.cards[0]?.id === TEXT ? b.cards[0] : b.cards.find(c => c.id === TEXT))
/** Everything else on it. */
export const nodesOf = (b: Board): Card[] => (textOf(b) ? b.cards.filter(c => c.id !== TEXT) : b.cards)
/** A fresh note slide: the shape of its slide. */
export const freshSize = (slide: Size): Size => ({ w: ACROSS, h: Math.round((ACROSS * slide.h) / slide.w) })

/** The colours branches take in turn, from natural dyes. */
export const HUES = ['#2b3fa0', '#b0135a', '#2f7d43', '#c96a12', '#0b7482', '#6b3590', '#c0282d', '#a07400']

/**
 * The change from one board to another, made to a third. Undo goes back to how
 * things were, but only for what that step had changed: anything that has been
 * done there since stays.
 */
export function redone(now: Board, from: Board, to: Board): Board {
  if (now === from) return to
  const swap = <T extends { id: string }>(mine: T[], a: T[], b: T[]): T[] => {
    const was = new Map(a.map(x => [x.id, x])), is = new Map(b.map(x => [x.id, x])), out: T[] = []
    for (const x of mine) { const p = was.get(x.id), n = is.get(x.id); if (p && !n) continue; if (!p || !n || p === n) { out.push(x); continue } const next = { ...x }; for (const k of new Set([...Object.keys(p), ...Object.keys(n)]) as Set<keyof T>) if (p[k] !== n[k]) { if (n[k] === undefined) delete next[k]; else next[k] = n[k] } out.push(next) }
    const have = new Set(out.map(x => x.id)); for (const [i, x] of b.entries()) if (!have.has(x.id) && !was.has(x.id)) out.splice(Math.min(i, out.length), 0, x)
    return out
  }
  const cards = swap(now.cards, from.cards, to.cards), ids = new Set(cards.map(c => c.id))
  return { ...now, cards, links: swap(now.links, from.links, to.links).filter(l => (l.a === SLIDE || ids.has(l.a)) && ids.has(l.b)), more: from.more === to.more ? now.more : to.more }
}

/* ---------- shape ---------- */

export interface Tree {
  parent: Map<string, string>
  kids: Map<string, string[]>
  /** Everything in reading order, with how deep it hangs. */
  order: { id: string; deep: number }[]
  /** Cards that no line leads to from the page. */
  loose: string[]
  hue: Map<string, number>
}
/**
 * What hangs from what. Any card may be joined to any other, so each is given
 * the neighbour nearest the page to hang from, and the lines left over are
 * just lines. Lines are read in the order they were made.
 */
export function treeOf(b: Board): Tree {
  const near = new Map<string, string[]>(), have = new Set(b.cards.map(c => c.id))
  const add = (a: string, z: string) => { const l = near.get(a); if (l) l.push(z); else near.set(a, [z]) }
  for (const l of b.links) if ((l.a === SLIDE || have.has(l.a)) && have.has(l.b)) { add(l.a, l.b); if (l.a !== SLIDE) add(l.b, l.a) }
  const parent = new Map<string, string>(), kids = new Map<string, string[]>(), seen = new Set<string>([SLIDE]), loose: string[] = []
  const reach = (from: string) => {
    for (const row = [from]; row.length;) {
      const at = row.shift()!
      for (const n of near.get(at) ?? []) if (!seen.has(n)) { seen.add(n); parent.set(n, at); kids.set(at, [...(kids.get(at) ?? []), n]); row.push(n) }
    }
  }
  reach(SLIDE)
  const text = textOf(b)
  if (text) seen.add(TEXT)
  for (const c of b.cards) if (!seen.has(c.id)) { seen.add(c.id); loose.push(c.id); reach(c.id) }
  // What is written on the slide itself is read before the nodes.
  const order: Tree['order'] = text ? [{ id: TEXT, deep: 0 }] : [], hue = new Map<string, number>(), own = new Map(b.cards.map(c => [c.id, c.hue]))
  const walk = (id: string, deep: number, h: number) => { const mine = own.get(id) ?? h; hue.set(id, mine); order.push({ id, deep }); for (const k of kids.get(id) ?? []) walk(k, deep + 1, mine) }
  ;[...(kids.get(SLIDE) ?? []), ...loose].forEach((id, i) => walk(id, 0, i % HUES.length))
  return { parent, kids, order, loose, hue }
}
export const cardOf = (b: Board, id: string) => b.cards.find(c => c.id === id)
/** A card and everything hanging from it. */
export function branch(t: Tree, id: string): string[] { return [id, ...(t.kids.get(id) ?? []).flatMap(k => branch(t, k))] }
/** Cards out of sight because something above them is folded. */
export function folded(b: Board, t = treeOf(b)): Set<string> {
  const out = new Set<string>()
  for (const c of b.cards) if (c.fold) for (const k of branch(t, c.id)) if (k !== c.id) out.add(k)
  return out
}

/* ---------- changing ---------- */

export const newId = () => crypto.randomUUID().slice(0, 8)
export const amend = (b: Board, id: string, c: Partial<Card>): Board => ({ ...b, cards: b.cards.map(x => (x.id === id ? { ...x, ...c } : x)) })
export const amendLink = (b: Board, id: string, l: Partial<Link>): Board => ({ ...b, links: b.links.map(x => (x.id === id ? { ...x, ...l } : x)) })
export const addCard = (b: Board, c: Partial<Card> & { x: number; y: number }, from?: { id: string; spot?: Spot }): { board: Board; card: Card } => {
  const card: Card = { id: newId(), w: CARD, doc: null, at: Date.now(), ...c }
  return { card, board: { ...b, cards: [...b.cards, card], links: from ? [...b.links, { id: newId(), a: from.id, b: card.id, ...(from.spot && { spot: from.spot }) }] : b.links } }
}
/** Draw a line between two things. Joining them again only updates the line there is. */
export function join(b: Board, a: string, z: string, extra: Partial<Link> = {}): Board {
  if (a === z || z === SLIDE && a === SLIDE) return b
  if (z === SLIDE) [a, z] = [z, a]
  const had = b.links.find(l => (l.a === a && l.b === z) || (l.a === z && l.b === a))
  if (had) return Object.keys(extra).length ? amendLink(b, had.id, extra) : b
  return { ...b, links: [...b.links, { id: newId(), a, b: z, ...extra }] }
}
/**
 * Join two cards the way someone means it when they draw a line from one to the
 * other: a card that hung from nothing becomes part of the first one's branch.
 * One that already has a place keeps it, and the line is only a line.
 */
export function tie(b: Board, a: string, z: string, extra: Partial<Link> = {}): Board {
  if (a === z) return b
  if (a === SLIDE || z === SLIDE) return join(b, a, z, extra)
  const t = treeOf(b), up = t.parent.get(z), free = up === undefined || (up === SLIDE && !b.links.find(l => l.a === SLIDE && l.b === z)?.spot)
  if (!free || branch(t, z).includes(a)) return join(b, a, z, extra)
  const next = hang(b, z, a), made = next.links.find(l => l.a === a && l.b === z)
  return made && Object.keys(extra).length ? amendLink(next, made.id, extra) : next
}
/** Take a line away. A card left hanging from nothing goes back to hanging from the slide. */
export function untie(b: Board, id: string): Board {
  const line = b.links.find(l => l.id === id), next = { ...b, links: b.links.filter(l => l.id !== id) }
  if (!line) return b
  const adrift = treeOf(next).loose[0]
  return adrift && !b.links.some(l => l.a === SLIDE && l.b === adrift) ? { ...next, links: [...next.links, { id: newId(), a: SLIDE, b: adrift }] } : next
}
/** Take cards away. What hung from them now hangs from whatever they hung from, so nothing is lost with them. */
export function remove(b: Board, ids: Iterable<string>, whole = false): Board {
  const t = treeOf(b), out = new Set<string>()
  for (const id of ids) for (const x of whole ? branch(t, id) : [id]) out.add(x)
  const up = (id: string): string | undefined => { const p = t.parent.get(id); return p !== undefined && out.has(p) ? up(p) : p }
  const links: Link[] = []
  for (const l of b.links) {
    if (!out.has(l.a) && !out.has(l.b)) { links.push(l); continue }
    const kid = out.has(l.a) && !out.has(l.b) && t.parent.get(l.b) === l.a ? l.b : out.has(l.b) && !out.has(l.a) && t.parent.get(l.a) === l.b ? l.a : null, to = kid && up(kid)
    if (kid && to && !links.some(x => (x.a === to && x.b === kid) || (x.b === to && x.a === kid))) {
      // It takes the place the removed card had among its neighbours, and its spot on the page.
      const held = to === SLIDE ? b.links.find(x => x.a === SLIDE && x.b === (out.has(l.a) ? l.a : l.b))?.spot : undefined
      links.push({ ...l, a: to, b: kid, ...(held ? { spot: held } : { spot: undefined }) })
    }
  }
  return { ...b, cards: b.cards.filter(c => !out.has(c.id)), links }
}
/** Hang a card from something else, at a place among what already hangs there. */
export function hang(b: Board, id: string, on: string, before?: string): Board {
  const t = treeOf(b)
  if (id === on || branch(t, id).includes(on)) return b
  const was = t.parent.get(id), old = b.links.find(l => (l.a === was && l.b === id) || (l.b === was && l.a === id))
  const rest = b.links.filter(l => l !== old), line: Link = { ...(old ?? { id: newId() }), a: on, b: id }
  if (was !== on) delete line.spot
  const next = before ? rest.findIndex(l => (l.a === on && l.b === before) || (l.b === on && l.a === before)) : -1
  if (next >= 0) rest.splice(next, 0, line)
  else {
    // After the last thing already hanging there.
    const last = rest.findLastIndex(l => l.a === on)
    rest.splice(last < 0 ? rest.length : last + 1, 0, line)
  }
  return { ...b, links: rest }
}
/** Cards moved by hand. While the graph is shrunk, the places they go back to move along. */
export const shift = (b: Board, ids: Set<string>, x: number, y: number): Board => ({ ...b, cards: b.cards.map(c => (ids.has(c.id) ? { ...c, x: Math.round(c.x + x), y: Math.round(c.y + y), ...(c.was && { was: { ...c.was, x: Math.round(c.was.x + x), y: Math.round(c.was.y + y) } }) } : c)) })
/** Forget where cards were before the graph was shrunk, since they have been given new places. */
export const settled = (b: Board, ids?: Set<string>): Board => ({ ...b, cards: b.cards.map(c => (c.was && (!ids || ids.has(c.id)) ? { ...c, was: undefined } : c)) })
/** The whole graph shrunk to its titles and packed together, remembering where everything was. */
export function shrunk(b: Board, base: Size): Board {
  const small = { ...b, cards: b.cards.map(c => (c.id === TEXT ? c : { ...c, min: true, h: 40 })) }, packed = nodesOf(b).length > 1 ? arrange(small, sizeIn(small), base, 'right') : small
  // One shrunk earlier, on its own, has no height of its own to remember.
  return { ...packed, more: b.more, cards: packed.cards.map((c, i) => { const o = b.cards[i]; return c.id === TEXT ? c : { ...c, was: o.was ?? { x: o.x, y: o.y, h: o.min ? undefined : o.h } } }) }
}
/** And opened again: everything back where it was. `lost` are those that have no such place, for being new or moved to another branch meanwhile. */
export function opened(b: Board): { board: Board; lost: string[] } {
  return { board: { ...b, cards: b.cards.map(c => { const { was, min, ...rest } = c; return was ? { ...rest, x: was.x, y: was.y, h: was.h ?? c.h } : rest }) }, lost: nodesOf(b).filter((c, _, l) => !c.was && l.length > 1).map(c => c.id) }
}
/** The free place nearest to where something is to go, so that nothing lands on top of a note. */
export function clearOf(b: Board, size: (id: string) => Size, at: { x: number; y: number }, s: Size): { x: number; y: number } {
  const boxes = b.cards.map(c => boxOf(c, size)), free = (p: { x: number; y: number }) => !boxes.some(o => meets({ ...p, ...s }, o, APART - 1))
  if (free(at)) return at
  // Growing the slide to the left or upwards is a last resort.
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - at.x, p.y - at.y) + (p.x < 0 || p.y < 0 ? 600 : 0)
  return boxes.flatMap(o => { const under = o.y + o.h + APART, over = o.y - s.h - APART, right = o.x + o.w + APART, left = o.x - s.w - APART; return [{ x: at.x, y: under }, { x: at.x, y: over }, { x: right, y: at.y }, { x: left, y: at.y }, { x: o.x, y: under }, { x: right, y: o.y }] }).filter(free).sort((p, q) => far(p) - far(q))[0] ?? at
}
/** Give some cards room beside what they hang from, wherever they are in the way of others. */
export function roomFor(b: Board, ids: string[], size: (id: string) => Size, base: Size): Board {
  let next = b
  for (const id of ids) {
    const c = cardOf(next, id), rest = { ...next, cards: next.cards.filter(x => x.id !== id) }
    if (!c || !rest.cards.some(x => meets(boxOf(c, size), boxOf(x, size), APART / 2))) continue
    next = amend(next, id, placeFor(rest, size, base, treeOf(next).parent.get(id) ?? SLIDE, size(id)))
  }
  return next
}
/** A copy of some cards and the lines between them, with new names, ready to put on this or another page. `whole` is for all of them together, which also keeps where they go back to once opened. */
export function copyOut(b: Board, ids: Iterable<string>, whole = false): Board {
  // The text of a slide stays that in a copy of the whole of it.
  const pick = new Set(ids), name = new Map([...pick].map(i => [i, whole && i === TEXT ? TEXT : newId()]))
  return { v: 1, cards: b.cards.filter(c => pick.has(c.id)).map(c => ({ ...structuredClone(c), ...(!whole && { was: undefined }), id: name.get(c.id)! })), links: b.links.filter(l => pick.has(l.b) && (pick.has(l.a) || l.a === SLIDE)).map(l => ({ ...structuredClone(l), id: newId(), a: name.get(l.a) ?? l.a, b: name.get(l.b)! })) }
}
/** Put copied cards down. Those with nothing above them are joined to `on`. */
export function copyIn(b: Board, add: Board, by: { x: number; y: number }, on: string | null): Board {
  const text = textOf(add), had = textOf(b)
  if (text) {
    // A slide has one text, so a second goes on where the first one ends.
    b = had ? amend(b, TEXT, { doc: { type: 'doc', content: [...(had.doc?.content ?? []), ...(text.doc?.content ?? [])] } }) : { ...b, cards: [text, ...b.cards] }
    add = { ...add, cards: nodesOf(add) }
  }
  const inner = new Set(add.links.filter(l => l.a !== SLIDE).map(l => l.b)), keep = add.links.filter(l => l.a !== SLIDE || on === SLIDE)
  const tied = new Set(keep.map(l => l.b)), more = on ? add.cards.filter(c => !inner.has(c.id) && !tied.has(c.id)).map(c => ({ id: newId(), a: on, b: c.id })) : []
  return { ...b, cards: [...b.cards, ...add.cards.map(c => ({ ...c, x: c.x + by.x, y: c.y + by.y }))], links: [...b.links, ...keep, ...more] }
}
/** The page was turned a quarter to the right: every spot on it goes round with it. */
export const turned = (b: Board): Board => ({ ...b, links: b.links.map(l => (l.spot ? { ...l, spot: { x: 1 - l.spot.y - (l.spot.h ?? 0), y: l.spot.x, ...(l.spot.w && { w: l.spot.h, h: l.spot.w }) } } : l)) })

/* ---------- laying out ---------- */

export type Way = 'auto' | 'columns' | 'right' | 'down' | 'middle'
export const boxOf = (c: Card, size: (id: string) => Size): Box => ({ x: c.x, y: c.y, ...size(c.id) })
export const meets = (a: Box, b: Box, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap
export function around(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 0, h: 0 }
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y }
}
export const wideOf = (c: Card | undefined) => (c?.fit ? Math.min(c.wide ?? CARD, c.w) : c?.w ?? CARD)
export const sizeIn = (b: Board) => (id: string): Size => { const c = cardOf(b, id); return { w: wideOf(c), h: c?.h ?? 44 } }
/** How far down the lowest card reaches. */
export function footOf(b: Board): number { const gone = folded(b), size = sizeIn(b); return b.cards.reduce((m, c) => (gone.has(c.id) ? m : Math.max(m, c.y + size(c.id).h)), 0) }
/** How big the white slide has to be to hold everything, growing a little at a time in any direction and never smaller than it began. */
export function sheetFor(b: Board, size: (id: string) => Size, base: Size): Box {
  const own = b.more ?? {}, gone = folded(b), at = (c: Card) => (c.id === TEXT ? { ...boxOf(c, size), x: EDGE, w: ACROSS - EDGE * 2 } : boxOf(c, size)), a = b.cards.length ? around(b.cards.filter(c => !gone.has(c.id)).map(at)) : { x: EDGE, y: EDGE, w: 0, h: 0 }
  const need = (v: number, least = 0) => Math.max(least, Math.ceil(Math.max(0, v) / 20) * 20), l = need(EDGE - a.x, own.l), t = need(EDGE - a.y, own.t)
  return { x: 0 - l, y: 0 - t, w: l + base.w + need(a.x + a.w + EDGE - base.w, own.r), h: t + base.h + need(a.y + a.h + EDGE - base.h, own.b) }
}
/** Give the slide more white space on some sides, or with nothing given, only what it needs. */
export const stretch = (b: Board, more?: More): Board => {
  const { more: had, ...rest } = b, m = more && { l: Math.max(had?.l ?? 0, more.l ?? 0), t: Math.max(had?.t ?? 0, more.t ?? 0), r: Math.max(had?.r ?? 0, more.r ?? 0), b: Math.max(had?.b ?? 0, more.b ?? 0) }
  return m && Object.values(m).some(v => v > 0) ? { ...rest, more: m } : rest
}

/** One branch laid out by itself, from its own top left corner. */
interface Block extends Size { at: Map<string, { x: number; y: number }> }
/**
 * Put every card where it reads well: branches fan out without touching, and
 * separate branches lie side by side while there is room across the slide.
 */
export function arrange(b: Board, size: (id: string) => Size, base: Size, way: Way = 'auto'): Board {
  const text = textOf(b)
  if (text) {
    // The nodes go under what is written on the slide.
    const all = arrange({ ...b, cards: nodesOf(b) }, size, base, way), at = new Map(all.cards.map(c => [c.id, c])), by = all.cards.length ? text.y + size(TEXT).h + APART * 1.5 - around(all.cards.map(c => boxOf(c, size))).y : 0
    return { ...b, cards: b.cards.map(c => { const p = at.get(c.id); return p ? { ...c, x: p.x, y: Math.round(p.y + by) } : c }) }
  }
  const t = treeOf(b), gone = folded(b, t), to = new Map<string, { x: number; y: number }>(), kids = (id: string) => (t.kids.get(id) ?? []).filter(k => !gone.has(k))
  const first = [...kids(SLIDE), ...t.loose], total = (l: number[], gap: number) => l.reduce((a, v) => a + v, 0) + Math.max(0, l.length - 1) * gap
  if (way === 'auto') {
    if (first.every(id => !kids(id).length)) way = 'columns'
    else {
      // Whichever way can be shown largest beside the slide, where height is easier to come by than width.
      const tries = (['right', ...(first.length === 1 && kids(first[0]).length > 2 ? ['middle'] : []), 'down'] as Way[]).map(w => { const next = arrange(b, size, base, w), a = around(next.cards.filter(c => !gone.has(c.id)).map(c => boxOf(c, size))); return { next, s: Math.min(1, ACROSS / (a.w + EDGE * 2), 1000 / (a.h + EDGE * 2)) } })
      return tries.reduce((best, x) => (x.s > best.s * 1.06 ? x : best)).next
    }
  }
  // A line with words on it needs room for them.
  const said = new Map(b.links.filter(l => l.text).map(l => [`${l.a} ${l.b}`, l.text!.length])), gap = (k: string) => OUT + Math.min(130, Math.max(0, ...kids(k).map(c => said.get(`${k} ${c}`) ?? said.get(`${c} ${k}`) ?? 0)) * 6.6)
  const block = (id: string, dir: Way): Block => {
    const at: Block['at'] = new Map()
    if (dir === 'down') {
      const wide = (k: string): number => Math.max(size(k).w, total(kids(k).map(wide), APART))
      const put = (k: string, x: number, y: number) => { const s = size(k), w = wide(k), row = kids(k); at.set(k, { x: x + w / 2 - s.w / 2, y }); let go = x + w / 2 - total(row.map(wide), APART) / 2; for (const r of row) { put(r, go, y + s.h + 46); go += wide(r) + APART } }
      put(id, 0, 0)
    } else {
      const tall = (k: string): number => Math.max(size(k).h, total(kids(k).map(tall), APART))
      const put = (k: string, x: number, y: number, right: boolean) => {
        const s = size(k), h = tall(k), row = kids(k)
        at.set(k, { x: right ? x : x - s.w, y: y + h / 2 - s.h / 2 })
        let go = y + h / 2 - total(row.map(tall), APART) / 2
        for (const r of row) { put(r, right ? x + s.w + gap(k) : x - s.w - gap(k), go, right); go += tall(r) + APART }
      }
      if (dir === 'middle' && kids(id).length > 1) {
        // The first of it to the right, the rest to the left, near enough equal in height.
        const row = kids(id), half = total(row.map(tall), APART) / 2, right: string[] = [], left: string[] = [], s = size(id)
        let sum = 0
        for (const r of row) { (sum < half - tall(r) / 3 ? right : left).push(r); sum += tall(r) + APART }
        at.set(id, { x: 0, y: -s.h / 2 })
        for (const [side, out] of [[right, true], [left, false]] as const) { let go = -total(side.map(tall), APART) / 2; for (const r of side) { put(r, out ? s.w + gap(id) : -gap(id), go, out); go += tall(r) + APART } }
      } else put(id, 0, 0, true)
    }
    const a = around([...at].map(([k, p]) => ({ ...p, ...size(k) })))
    for (const p of at.values()) { p.x -= a.x; p.y -= a.y }
    return { w: a.w, h: a.h, at }
  }
  const lay = (k: Block, x: number, y: number) => { for (const [id, p] of k.at) to.set(id, { x: x + p.x, y: y + p.y }) }
  if (way === 'columns') {
    // Reading order, each into whichever column is shortest so far. A wide card, such as a table, takes the full width of several.
    const n = Math.max(1, Math.floor((base.w - EDGE * 2 + APART) / (CARD + APART))), step = (base.w - EDGE * 2 + APART) / n, foot = Array<number>(n).fill(EDGE)
    for (const { id } of t.order) {
      if (gone.has(id)) continue
      const s = size(id), span = Math.min(n, Math.max(1, Math.ceil((s.w + APART) / step - 0.08)))
      let best = 0, top = Infinity
      for (let i = 0; i + span <= n; i++) { const y = Math.max(...foot.slice(i, i + span)); if (y < top - 1) { top = y; best = i } }
      to.set(id, { x: EDGE + best * step, y: top })
      for (let i = best; i < best + span; i++) foot[i] = top + s.h + APART
    }
  } else {
    const all = first.map(id => block(id, way!)), room = Math.max(base.w, ...all.map(k => k.w + EDGE * 2)) - EDGE
    let x = EDGE, y = EDGE, row = 0
    for (const k of all) { if (x > EDGE && x + k.w > room) { x = EDGE; y += row + APART * 1.7; row = 0 } lay(k, x, y); x += k.w + APART * 1.7; row = Math.max(row, k.h) }
    // Alone on the slide, a map sits in the middle of it, and the slide grows evenly round it.
    if (all.length === 1) { const k = all[0], dx = (base.w - k.w) / 2 - EDGE, dy = (base.h - k.h) / 2 - EDGE; for (const p of to.values()) { p.x += dx; p.y += dy } }
  }
  return { ...b, cards: b.cards.map(c => { const p = to.get(c.id); return p ? { ...c, x: Math.round(p.x), y: Math.round(p.y) } : c }) }
}

/** A free place for a new card: beside or below the one it hangs from, or else the first gap in reading order. */
export function placeFor(b: Board, size: (id: string) => Size, base: Size, from: string, s: Size): { x: number; y: number } {
  const t = treeOf(b), gone = folded(b, t), boxes = b.cards.filter(c => !gone.has(c.id)).map(c => ({ id: c.id, ...boxOf(c, size) })), free = (x: number, y: number) => !boxes.some(o => meets({ x, y, ...s }, o, APART - 2))
  const sheet = sheetFor(b, size, base), lo = sheet.x + EDGE - 1, hi = sheet.x + sheet.w - EDGE + 1, fits = (x: number, y: number) => x >= lo && x + s.w <= hi && y >= sheet.y + EDGE - 1 && free(x, y)
  if (from !== SLIDE) {
    const at = boxes.find(o => o.id === from)!, kin = (t.kids.get(from) ?? []).map(k => boxes.find(o => o.id === k)).filter(o => !!o), right = at.x + at.w + OUT, left = at.x - s.w - OUT, last = kin.length ? kin.reduce((a, k) => (k.y + k.h > a.y + a.h ? k : a)) : null
    // On the side its other branches are, under the last of them; otherwise wherever there is room.
    const sides = (last && last.x < at.x ? [left, right] : [right, left]).filter(x => x >= lo && (x + s.w <= hi || x === right))
    for (const x of sides) for (let y = last && (last.x < at.x) === (x < at.x) ? last.y + last.h + APART : Math.max(sheet.y + EDGE, at.y + at.h / 2 - s.h / 2), i = 0; i < 40; i++) { if (free(x, y)) { if (x + s.w <= hi || i < 1) return { x: Math.round(x), y: Math.round(y) }; break } const hit = boxes.filter(o => meets({ x, y, ...s }, o, APART - 2)); y = Math.max(...hit.map(o => o.y + o.h)) + APART; if (y > at.y + at.h + 500) break }
    for (let y = at.y + at.h + APART * 2; ; y += 10) if (free(at.x, y)) return { x: Math.round(at.x), y: Math.round(y) }
  }
  const ys = [EDGE, sheet.y + EDGE, ...boxes.map(o => o.y + o.h + APART)].sort((p, q) => p - q), xs = [EDGE, ...boxes.map(o => o.x + o.w + APART)].sort((p, q) => p - q)
  for (const y of ys) for (const x of xs) if (fits(x, y)) return { x: Math.round(x), y: Math.round(y) }
  return { x: EDGE, y: Math.round(Math.max(EDGE, ...boxes.map(o => o.y + o.h + APART))) }
}

/**
 * The same on a page of paper, which can't grow sideways: beside what it hangs
 * from if there is room there, or else under it; and what hangs from nothing
 * goes under all that is on the page. `foot` is how far down that reaches.
 */
export function placeOn(b: Board, size: (id: string) => Size, page: { w: number; left: number }, from: string, s: Size, foot: number): { x: number; y: number } {
  const t = treeOf(b), gone = folded(b, t), boxes = b.cards.filter(c => !gone.has(c.id)).map(c => ({ id: c.id, ...boxOf(c, size) })), free = (x: number, y: number) => !boxes.some(o => meets({ x, y, ...s }, o, APART - 2)), at = boxes.find(o => o.id === from)
  if (at) {
    const kin = (t.kids.get(from) ?? []).map(k => boxes.find(o => o.id === k)).filter(o => !!o), right = at.x + at.w + OUT, under = (l: Box[], least: number) => Math.max(least, ...l.map(o => o.y + o.h + APART))
    if (right + s.w <= page.w - EDGE) for (let y = under(kin.filter(o => o.x > at.x + at.w), Math.max(EDGE, at.y + at.h / 2 - s.h / 2)), i = 0; i < 40; i++, y += 20) if (free(right, y)) return { x: Math.round(right), y: Math.round(y) }
    const x = Math.max(4, Math.min(at.x + 48, page.w - EDGE - s.w))
    for (let y = under(kin, at.y + at.h + APART); ; y += 10) if (free(x, y)) return { x: Math.round(x), y: Math.round(y) }
  }
  return { x: Math.round(page.left), y: Math.round(Math.max(0, foot, ...boxes.map(o => o.y + o.h)) + (foot || boxes.length ? 10 : 0)) }
}

/** A card grew: whatever it now covers moves down out of its way, and so on from there. `land` says where one may come to rest, and `stay` which are meant to lie where they do. */
export function makeWay(b: Board, size: (id: string) => Size, id: string, land: (id: string, y: number) => number = (_, y) => y, stay?: ReadonlySet<string>): Board {
  const gone = folded(b), at = new Map(b.cards.filter(c => !gone.has(c.id)).map(c => [c.id, boxOf(c, size)])), me = at.get(id), queue = [id]
  if (!me) return b
  let moved = false
  for (let i = 0; queue.length && i < 400; i++) {
    const from = queue.shift()!, a = at.get(from)!
    for (const [k, o] of at) if (k !== from && k !== id && !stay?.has(k) && meets(a, o, 4) && o.y + o.h / 2 > a.y + Math.min(a.h / 2, 40)) { o.y = land(k, a.y + a.h + APART); moved = true; queue.push(k) }
  }
  return moved ? { ...b, cards: b.cards.map(c => { const o = at.get(c.id); return o && o.y !== c.y ? { ...c, y: Math.round(o.y) } : c }) } : b
}

/* ---------- lines ---------- */

export interface Path { d: string; /** The middle, for its words. */ at: { x: number; y: number }; /** Where it leaves and arrives. */ from: { x: number; y: number }; to: { x: number; y: number } }
/**
 * The curve joining two cards, leaving and arriving squarely in the middle of a
 * side. All of a card's branches leave from the same point, as they do on a tree.
 */
export function lineOf(a: Box, z: Box): Path {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, zc = { x: z.x + z.w / 2, y: z.y + z.h / 2 }, r = (v: number) => Math.round(v * 10) / 10
  const across = Math.max(z.x - (a.x + a.w), a.x - (z.x + z.w)), updown = Math.max(z.y - (a.y + a.h), a.y - (z.y + z.h)), flat = across >= updown || across > 18
  let p, q, c1, c2
  if (flat) {
    const right = zc.x >= ac.x
    p = { x: right ? a.x + a.w : a.x, y: ac.y }; q = { x: right ? z.x : z.x + z.w, y: zc.y }
    if (Math.abs(p.y - q.y) < 5) q.y = p.y
    const k = Math.max(20, Math.abs(q.x - p.x) * 0.5) * (right ? 1 : -1)
    c1 = { x: p.x + k, y: p.y }; c2 = { x: q.x - k, y: q.y }
  } else {
    const down = zc.y >= ac.y
    p = { x: ac.x, y: down ? a.y + a.h : a.y }; q = { x: zc.x, y: down ? z.y : z.y + z.h }
    if (Math.abs(p.x - q.x) < 5) q.x = p.x
    const k = Math.max(14, Math.abs(q.y - p.y) * 0.5) * (down ? 1 : -1)
    c1 = { x: p.x, y: p.y + k }; c2 = { x: q.x, y: q.y - k }
  }
  return { d: `M${r(p.x)} ${r(p.y)}C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(q.x)} ${r(q.y)}`, at: { x: (p.x + 3 * c1.x + 3 * c2.x + q.x) / 8, y: (p.y + 3 * c1.y + 3 * c2.y + q.y) / 8 }, from: p, to: q }
}

/* ---------- spots on the slide ---------- */

export interface Pin { n: number; spot: Spot; cards: string[] }
/** Spots on a slide are numbered, in the order they were made, across all its note slides. The same number goes on the notes about them. */
export function pinsOf(boards: Board[]): Pin[] {
  const out: Pin[] = []
  for (const b of boards) for (const l of b.links) if (l.a === SLIDE && l.spot && b.cards.some(c => c.id === l.b)) {
    const s = l.spot, same = out.find(p => Math.abs(p.spot.x - s.x) + Math.abs(p.spot.y - s.y) + Math.abs((p.spot.w ?? 0) - (s.w ?? 0)) + Math.abs((p.spot.h ?? 0) - (s.h ?? 0)) < 0.004)
    if (same) same.cards.push(l.b); else out.push({ n: out.length + 1, spot: s, cards: [l.b] })
  }
  return out
}
