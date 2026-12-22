import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { h, iconButton } from './ui'

interface Hits { want: string; at: number; list: { from: number; to: number }[] }
const key = new PluginKey<Hits>('find')
export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins: () => [new Plugin<Hits>({
    key,
    state: {
      init: () => ({ want: '', at: 0, list: [] }),
      apply(tr, was) {
        const next = { ...was, ...(tr.getMeta(key) as Partial<Hits> | undefined) }
        if (!next.want) return { want: '', at: 0, list: [] }
        if (next.want === was.want && !tr.docChanged) return next
        const list: Hits['list'] = [], low = next.want.toLowerCase()
        tr.doc.descendants((n, pos) => {
          if (!n.isTextblock) return
          // Words may be split between bold and plain pieces, so search the paragraph as a whole.
          const text = n.textBetween(0, n.content.size, undefined, '\ufffc').toLowerCase()
          for (let i = text.indexOf(low); i >= 0; i = text.indexOf(low, i + low.length)) list.push({ from: pos + 1 + i, to: pos + 1 + i + low.length })
          return false
        })
        return { ...next, list, at: Math.min(next.at, Math.max(0, list.length - 1)) }
      },
    },
    props: { decorations: s => { const f = key.getState(s)!; return DecorationSet.create(s.doc, f.list.map((r, i) => Decoration.inline(r.from, r.to, { class: i === f.at ? 'hit here' : 'hit' }))) } },
  })],
})

/** The find bar: find, step through, replace one or all. */
export function findBar(e: Editor): { open(): void } {
  const want = h('input', { type: 'search', placeholder: 'Find in this note', 'aria-label': 'Find' }), swap = h('input', { type: 'text', placeholder: 'Replace with', 'aria-label': 'Replace with' }), say = h('output')
  const state = () => key.getState(e.state)!
  const tell = () => { const s = state(); say.textContent = !s.want ? '' : s.list.length ? `${s.at + 1} of ${s.list.length}` : 'Not here' }
  const go = (d: number) => {
    const s = state(); if (!s.list.length) return
    const at = (s.at + d + s.list.length) % s.list.length
    e.view.dispatch(e.state.tr.setMeta(key, { at }).setSelection(TextSelection.create(e.state.doc, s.list[at].from, s.list[at].to)))
    document.querySelector('.hit.here')?.scrollIntoView({ block: 'center' }); tell()
  }
  const one = () => { const s = state(), r = s.list[s.at]; if (!r) return; e.view.dispatch(e.state.tr.insertText(swap.value, r.from, r.to)); go(0) }
  const every = () => { const tr = e.state.tr; for (const r of [...state().list].reverse()) tr.insertText(swap.value, r.from, r.to); e.view.dispatch(tr); tell() }
  const shut = () => { bar.hidden = true; e.view.dispatch(e.state.tr.setMeta(key, { want: '' })); e.commands.focus() }
  const bar = h('div', { id: 'find', role: 'search', hidden: true }, want, say, iconButton('back', 'Previous', () => go(-1), '⇧↵'), iconButton('forth', 'Next', () => go(1), '↵'), swap,
    h('button', { type: 'button', class: 'plain', onclick: one }, 'Replace'), h('button', { type: 'button', class: 'plain', onclick: every }, 'All'), iconButton('close', 'Close', shut, 'Esc'))
  want.addEventListener('input', () => { e.view.dispatch(e.state.tr.setMeta(key, { want: want.value, at: 0 })); tell(); document.querySelector('.hit.here')?.scrollIntoView({ block: 'center' }) })
  bar.addEventListener('keydown', k => { if (k.key === 'Escape') { k.stopPropagation(); shut() } else if (k.key === 'Enter') { k.preventDefault(); if (k.target === swap) one(); else go(k.shiftKey ? -1 : 1) } })
  document.body.append(bar)
  return { open() { bar.hidden = false; const { from, to } = e.state.selection; if (to > from && to - from < 60) { want.value = e.state.doc.textBetween(from, to, ' '); want.dispatchEvent(new Event('input')) } want.focus(); want.select() } }
}
