import { native } from '../app/native'
import { kv } from '../platform/kv'
import { loadSeen, saveSeen, type Seen } from '../platform/seen'
import { blobOf } from '../export/compose'
import { isPicture, type Doc } from './document'

const AT_ONCE = 4

/**
 * Slides are often pictures, with no words in them to find or copy. The Mac can
 * read those. This sees to it a few pages at a time, starting from the one on
 * show, only while nothing else is going on, and keeps what was read.
 */
export class Eyes {
  /** How many pages are still to be read, and how many there are to read in all. */
  left = 0; all = 0
  private busy = false; private over = false; private timer = 0
  constructor(private doc: Doc, private o: { now(): string; quiet(): boolean; read(keys: string[]): void }) {}

  async start() {
    this.doc.seen = await loadSeen(this.doc.meta.id)
    if (Object.keys(this.doc.seen).length) this.o.read(Object.keys(this.doc.seen))
    if (!native.canRead || (await kv.get('eyes')) === false) return
    this.wake(1500)
  }
  stop() { this.over = true; clearTimeout(this.timer) }
  private wake(ms: number) { clearTimeout(this.timer); if (!this.over) this.timer = window.setTimeout(() => void this.go(), ms) }

  /** Pages from the PDF itself that nothing is known about yet, the nearest first. */
  private async wanted(): Promise<string[]> {
    const { doc } = this, order = doc.slides(), at = Math.max(0, order.indexOf(doc.slideOf(this.o.now()))), out: string[] = []
    let n = 0, all = 0
    for (const k of [...order.slice(at), ...order.slice(0, at).reverse()]) {
      const p = doc.page(k)
      if (!p?.bare || !isPicture((await p.printed?.()) ?? '')) continue
      all++
      if (doc.seen[k]) continue
      n++; if (out.length < AT_ONCE) out.push(k)
    }
    this.left = n; this.all = all
    return out
  }
  private async go() {
    if (this.busy || this.over) return
    if (!this.o.quiet() || document.hidden) return this.wake(2500)
    this.busy = true
    try {
      const keys = await this.wanted()
      if (!keys.length) return this.o.read([])
      const pictures = await Promise.all(keys.map(async k => new Uint8Array(await (await blobOf(await this.doc.page(k).bare!(1800), 'image/jpeg', 0.88)).arrayBuffer())))
      const lines = await native.readWords(pictures)
      if (this.over) return
      const fresh: Seen = Object.fromEntries(keys.map((k, i) => [k, lines[i] ?? []]))
      Object.assign(this.doc.seen, fresh); this.left -= keys.length
      await saveSeen(this.doc.meta.id, this.doc.seen)
      this.o.read(keys); this.wake(250)
    } catch { this.over = true; this.left = 0 } finally { this.busy = false }
  }
}
