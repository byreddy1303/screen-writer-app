import { Editor, type JSONContent } from '@tiptap/core'
import { blocks, type Host } from '../app/blocks'
import { asUrl } from '../app/wear'
import { files } from '../platform/kv'

/**
 * Notes as they look, with nothing to write in: for showing many of them away
 * from their slides. One editor that nobody sees lays out each in turn.
 */
export class Still {
  private urls = new Map<string, Promise<string | null>>()
  private box = document.createElement('div')
  private editor: Editor
  private waits: Promise<unknown>[] = []
  private turn: Promise<unknown> = Promise.resolve()
  constructor() {
    this.box.style.cssText = 'position:fixed;left:-20000px;top:0;width:320px'; this.box.setAttribute('aria-hidden', 'true'); this.box.inert = true; document.body.append(this.box)
    const host: Host = { white: false, openDoc() {}, editMath() {}, takePen() {}, borderMenu() {}, picture: src => { let u = this.urls.get(src); if (!u) this.urls.set(src, (u = files.get(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); this.waits.push(u); return u } }
    this.editor = new Editor({ element: this.box, extensions: blocks(host, () => ''), content: '', editable: false })
  }
  /** `alone` puts pictures inside, for a page that is printed elsewhere. */
  of(doc: JSONContent | null, alone = false): Promise<HTMLElement> {
    const go = async () => {
      this.waits = []; this.editor.commands.setContent(doc ?? '', { emitUpdate: false })
      await Promise.all(this.waits)
      for (let i = 0; i < 160 && this.box.querySelector('.coming'); i++) await new Promise(r => setTimeout(r, 40))
      const live = this.editor.view.dom, out = live.cloneNode(true) as HTMLElement
      out.removeAttribute('contenteditable'); out.removeAttribute('tabindex')
      live.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((x, i) => { const y = out.querySelectorAll('input[type=checkbox]')[i]; y.toggleAttribute('checked', x.checked); y.setAttribute('disabled', '') })
      live.querySelectorAll<HTMLInputElement>('input.caption').forEach((x, i) => { const y = out.querySelectorAll('input.caption')[i]; if (x.value.trim()) { const c = document.createElement('figcaption'); c.textContent = x.value; y.setAttribute('data-said', ''); y.replaceWith(c) } })
      out.querySelectorAll('.grip, .does, input.caption, .ProseMirror-trailingBreak, .ProseMirror-separator, .ProseMirror-gapcursor').forEach(x => x.remove())
      out.querySelectorAll('[data-type=details]').forEach(x => x.classList.add('is-open')); out.querySelectorAll('[data-type=detailsContent]').forEach(x => x.removeAttribute('hidden'))
      if (alone) for (const i of out.querySelectorAll('img')) if (i.src) i.src = await fetch(i.src).then(r => r.blob()).then(asUrl).catch(() => '')
      return out
    }
    const mine = this.turn.then(go, go)
    this.turn = mine.catch(() => {})
    return mine
  }
  /** The same as Markdown, to be pasted elsewhere. */
  async words(doc: JSONContent | null): Promise<string> { await this.turn; this.editor.commands.setContent(doc ?? '', { emitUpdate: false }); return this.editor.getMarkdown() }
  close() { this.editor.destroy(); this.box.remove(); for (const u of this.urls.values()) void u.then(x => x && URL.revokeObjectURL(x)) }
}
