import type { Item } from './types'

/** A change to something other than ink, such as a note, that is undone in its turn along with the ink. */
export interface Also { undo(): void; redo(): void; /** Whether it is on show. */ here(): boolean }
interface Step { del: Item[]; add: Item[]; also?: Also }

/**
 * The ink on one page, with undo. Items are never changed in place: an edit
 * removes the old one and adds a new one with the same id.
 */
export class InkDoc {
  private map = new Map<string, Item>()
  private past: Step[] = []
  private future: Step[] = []
  private group: Step | null = null
  private sorted: Item[] | null = null
  /** Ids changed since the last save, so a change from another tab can be merged. */
  private dirty = new Set<string>()
  /** Those being saved just now, and in how many saves. What another tab saved before that is done knows nothing of them. */
  private away = new Map<string, number>()
  onchange: (step: Step) => void = () => {}
  onsaveable: () => void = () => {}

  get items(): readonly Item[] {
    return (this.sorted ??= [...this.map.values()].sort((a, b) => a.z - b.z))
  }
  get size() { return this.map.size }
  /** Whether an item is on show. Undo leaves changes alone when they are on another slide. */
  here: (i: Item) => boolean = () => true
  private latest(steps: Step[]) { return steps.findLastIndex(s => s.also?.here() || [...s.del, ...s.add].some(this.here)) }
  get canUndo() { return this.latest(this.past) >= 0 }
  get canRedo() { return this.latest(this.future) >= 0 }
  get topZ() { const l = this.items; return l.length ? l[l.length - 1].z : 0 }
  has(id: string) { return this.map.has(id) }
  get(id: string) { return this.map.get(id) }

  /** Several changes that undo together, such as one sweep of the eraser. */
  begin() { this.end(); this.group = { del: [], add: [] } }
  end() {
    const g = this.group
    this.group = null
    if (g && (g.del.length || g.add.length)) this.record(g)
  }

  /** Remember a change made elsewhere, and any ink that went with it. */
  alongside(also: Also, del: Item[] = [], add: Item[] = []) { this.end(); if (del.length || add.length) this.put({ del, add }); this.record({ del, add, also }) }

  /** The same for what is part of the latest change, such as paper that grew under the pen. One undo takes back both. */
  along(also: Also) {
    this.end()
    const s = this.past.at(-1), had = s?.also
    if (s) s.also = had ? { undo() { also.undo(); had.undo() }, redo() { had.redo(); also.redo() }, here: () => had.here() || also.here() } : also
    else this.alongside(also)
  }

  /** It came to nothing, so there is nothing to undo. */
  forget(also: Also) { this.past = this.past.filter(s => s.also !== also) }
  /** What was done last, if it was done elsewhere. */
  get last(): Also | undefined { return this.past.at(-1)?.also }
  /** A change made elsewhere goes on, and takes more ink along. It is still one step. */
  extend(also: Also | null | undefined, del: Item[], add: Item[]) {
    if (!del.length && !add.length) return
    const s = also && this.past.findLast(x => x.also === also)
    if (!s) return this.amend(add)
    for (const d of del) { const i = s.add.findIndex(a => a.id === d.id); if (i >= 0) s.add.splice(i, 1); else s.del.push(d) }
    s.add.push(...add); this.put({ del, add })
  }

  change(del: Item[], add: Item[]) {
    if (!del.length && !add.length) return
    this.put({ del, add })
    if (!this.group) return this.record({ del, add })
    for (const d of del) {
      const i = this.group.add.findIndex(a => a.id === d.id)
      if (i >= 0) this.group.add.splice(i, 1)
      else this.group.del.push(d)
    }
    this.group.add.push(...add)
  }

  undo() {
    this.end()
    const [s] = this.past.splice(this.latest(this.past) >>> 0, 1)
    if (s) { this.future.push(s); s.also?.undo(); this.put({ del: s.add, add: s.del }) }
  }
  redo() {
    this.end()
    const [s] = this.future.splice(this.latest(this.future) >>> 0, 1)
    if (s) { this.past.push(s); s.also?.redo(); this.put(s) }
  }

  /** Undo one particular change made elsewhere, whatever came after it. */
  withdraw(also: Also) {
    this.end()
    const i = this.past.findIndex(s => s.also === also)
    if (i < 0) return
    const [s] = this.past.splice(i, 1)
    this.future.push(s); also.undo(); this.put({ del: s.add, add: s.del })
  }

  /** Correct items without it counting as something to undo. Undone and done again, they come back corrected. */
  amend(items: Item[]) {
    if (!items.length) return
    const now = new Map(items.map(i => [i.id, i]))
    for (const s of [...this.past, ...(this.group ? [this.group] : [])].reverse()) {
      if (!s.add.some(i => now.has(i.id))) continue
      s.add = s.add.map(i => { const n = now.get(i.id); now.delete(i.id); return n ?? i })
      if (!now.size) break
    }
    this.put({ del: items, add: items })
  }

  load(items: Item[]) {
    this.map = new Map(items.map(i => [i.id, i]))
    this.sorted = null; this.past = []; this.future = []; this.group = null
    this.dirty.clear(); this.away.clear()
    this.onchange({ del: [], add: [] })
  }

  /** Take another tab's version, keeping anything changed here that isn't saved yet. */
  merge(items: Item[]) {
    const next = new Map(items.map(i => [i.id, i]))
    for (const id of new Set([...this.dirty, ...this.away.keys()])) {
      const mine = this.map.get(id)
      if (mine) next.set(id, mine)
      else next.delete(id)
    }
    this.map = next; this.sorted = null
    this.onchange({ del: [], add: [] })
  }

  /** Hand over the items to save. Say how that went with `saved` or `retry`. */
  takeForSave(): Item[] { for (const id of this.dirty) this.away.set(id, (this.away.get(id) ?? 0) + 1); this.dirty.clear(); return [...this.items] }
  saved(ids: string[]) { for (const id of ids) { const n = (this.away.get(id) ?? 0) - 1; if (n > 0) this.away.set(id, n); else this.away.delete(id) } }
  get unsaved() { return this.dirty.size > 0 }
  /** The save failed: everything here still needs saving. */
  retry(ids: string[]) { this.saved(ids); ids.forEach(i => this.dirty.add(i)) }
  get dirtyIds() { return [...this.dirty] }

  private record(s: Step) { this.past.push(s); if (this.past.length > 300) this.past.shift(); this.future = [] }
  private put(s: Step) {
    for (const d of s.del) { this.map.delete(d.id); this.dirty.add(d.id) }
    for (const a of s.add) { this.map.set(a.id, a); this.dirty.add(a.id) }
    this.sorted = null
    this.onchange(s)
    this.onsaveable()
  }
}
