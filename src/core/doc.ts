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

  /** Correct items without it counting as something to undo. */
  amend(items: Item[]) { if (items.length) this.put({ del: items, add: items }) }

  load(items: Item[]) {
    this.map = new Map(items.map(i => [i.id, i]))
    this.sorted = null; this.past = []; this.future = []; this.group = null
    this.dirty.clear()
    this.onchange({ del: [], add: [] })
  }

  /** Take another tab's version, keeping anything changed here that isn't saved yet. */
  merge(items: Item[]) {
    const next = new Map(items.map(i => [i.id, i]))
    for (const id of this.dirty) {
      const mine = this.map.get(id)
      if (mine) next.set(id, mine)
      else next.delete(id)
    }
    this.map = next; this.sorted = null
    this.onchange({ del: [], add: [] })
  }

  /** Hand over the items to save. */
  takeForSave(): Item[] { this.dirty.clear(); return [...this.items] }
  get unsaved() { return this.dirty.size > 0 }
  /** The save failed: everything here still needs saving. */
  retry(ids: string[]) { ids.forEach(i => this.dirty.add(i)) }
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
