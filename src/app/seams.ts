import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { h } from './ui'

/**
 * Sheets of paper in a typed note. The text is one piece, but it is shown as
 * pages, with a woven border lying between each and the next. A page ends at
 * the last whole block that fits, so nothing is cut in two, and the PDF breaks
 * in the same places.
 */
export const TALL = 960
const key = new PluginKey<DecorationSet>('seams')
const telugu = (n: number) => String(n).replace(/\d/g, d => String.fromCharCode(0xc66 + +d))
/** The foot of one page, the wall showing through, and the border the next page begins with. */
const seam = (n: number) => h('div', { class: 'seam', contenteditable: 'false', 'aria-hidden': 'true' }, h('span', {}, String(n), h('small', { lang: 'te' }, telugu(n))))

/**
 * Where new pages begin, and how far down the last one is filled. Only each
 * block's own height is used, never where it happens to be now, so putting a
 * border in can't change the answer and set the pages shuffling.
 */
function breaks(view: EditorView, first: number) {
  const at: number[] = [], { doc } = view.state
  let used = first, count = 0, heads = { at: 0, tall: 0, n: 0 }
  doc.forEach((node, pos, i) => {
    const el = view.nodeDOM(pos) as HTMLElement | null
    if (el?.nodeType !== 1) return
    const tall = el.offsetHeight + parseFloat(getComputedStyle(el).marginTop || '0')
    // The empty line that always waits at the end doesn't earn a page until something is on it.
    const waiting = i === doc.childCount - 1 && node.type.name === 'paragraph' && !node.content.size
    if (count && used + tall > TALL && !waiting) {
      // Headings at the foot of a page go over with the text they belong to.
      if (heads.n && heads.n < count) { at.push(heads.at); used = heads.tall; count = heads.n } else { at.push(pos); used = count = 0 }
    }
    if (node.type.name !== 'heading') heads = { at: 0, tall: 0, n: 0 }
    else heads = { at: heads.n ? heads.at : pos, tall: heads.tall + tall, n: heads.n + 1 }
    used += tall; count++
  })
  return { at, used }
}

export const Seams = Extension.create<{ /** How much of the first page the title takes. */ first(): number; /** Told how many pages there are, and how full the last one is. */ laid(pages: number, used: number): void }>({
  name: 'seams',
  addOptions: () => ({ first: () => 0, laid() {} }),
  addProseMirrorPlugins() {
    const o = this.options
    return [new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, was) {
          const at = tr.getMeta(key) as number[] | undefined
          if (at) return DecorationSet.create(tr.doc, at.map((pos, i) => Decoration.widget(pos, () => seam(i + 2), { side: -1, key: `seam${i + 2}`, ignoreSelection: true })))
          return tr.docChanged ? was.map(tr.mapping, tr.doc) : was
        },
      },
      props: { decorations: s => key.getState(s) },
      view(view) {
        let timer = 0
        const look = () => {
          if (view.composing) return soon()
          const { at, used } = breaks(view, o.first()), had = key.getState(view.state)!.find().map(d => d.from)
          if (at.join() !== had.join()) view.dispatch(view.state.tr.setMeta(key, at).setMeta('addToHistory', false))
          o.laid(at.length + 1, used)
        }
        const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 40) }
        const sizes = new ResizeObserver(soon)
        sizes.observe(view.dom); soon()
        return { update: (_v, was) => { if (!was.doc.eq(view.state.doc)) soon() }, destroy() { clearTimeout(timer); sizes.disconnect() } }
      },
    })]
  },
})
