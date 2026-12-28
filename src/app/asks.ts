import type { Editor } from '@tiptap/core'
import katex from 'katex'
import { BORDERS, WAYS, type Border } from '../core/cloth'
import { read, webAddress } from '../notes/paste'
import { borderStrip } from './blocks'
import { ask, h, menu } from './ui'

/** Windows that ask for something while writing. Notes and note slides share them. */

export function editMath(latex: string, block: boolean, done: (next: string | null) => void) {
  const show = h('div', { class: 'formula' }), field = h('textarea', { rows: '3', value: latex, spellcheck: 'false', placeholder: '\\frac{a}{b}', 'aria-label': 'Formula' })
  const draw = () => { try { katex.render(field.value || '\\text{ }', show, { displayMode: block, throwOnError: true }); show.classList.remove('off') } catch { show.classList.add('off') } }
  const chip = (text: string, tex: string, back = 0) => h('button', { type: 'button', class: 'chip', onclick: () => { field.setRangeText(tex, field.selectionStart, field.selectionEnd, 'end'); const at = field.selectionStart - back; field.setSelectionRange(at, at); field.focus(); draw() }, title: tex }, text)
  const d = h('dialog', { class: 'math' }, h('form', { method: 'dialog' }, h('h2', {}, latex ? 'Change the formula' : 'Add a formula'), show, field,
    h('div', { class: 'chips' }, chip('a⁄b', '\\frac{}{}', 3), chip('√', '\\sqrt{}', 1), chip('xⁿ', '^{}', 1), chip('xₙ', '_{}', 1), chip('x̄', '\\overline{}', 1), chip('⊕', '\\oplus '), chip('·', '\\cdot '), chip('Σ', '\\sum_{i=1}^{n} '), chip('∫', '\\int_{a}^{b} '), chip('lim', '\\lim_{n \\to \\infty} '), chip('→', '\\rightarrow '), chip('⇔', '\\iff '), chip('≤', '\\le '), chip('≥', '\\ge '), chip('≠', '\\ne '), chip('∈', '\\in '), chip('∀', '\\forall '), chip('∃', '\\exists '), chip('λ', '\\lambda '), chip('θ', '\\theta '), chip('Θ', '\\Theta()', 1), chip('matrix', '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}'), chip('cases', '\\begin{cases} x & y \\\\ z & w \\end{cases}')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'act', value: 'go' }, latex ? 'Save formula' : 'Add formula'))))
  field.addEventListener('input', draw)
  field.addEventListener('keydown', k => { if (k.key === 'Enter' && (k.metaKey || k.ctrlKey)) d.close('go') })
  d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'go' ? field.value.trim() : null) })
  document.body.append(d); d.showModal(); draw(); field.focus()
}

export function borderMenu(at: HTMLElement, set: (border: Border, way: number) => void) {
  let now: Border = 'temple', way = 0
  const strips = h('div', { class: 'strips' }), ways = h('div', { class: 'ways' })
  const draw = () => {
    strips.replaceChildren(...BORDERS.map(b => h('button', { type: 'button', title: b.name, 'aria-label': b.name, 'aria-pressed': b.id === now, html: borderStrip(b.id, way), onclick: () => { now = b.id; set(now, way); draw() } })))
    ways.replaceChildren(...WAYS.map((y, i) => h('button', { type: 'button', title: y.name, 'aria-label': y.name, 'aria-pressed': i === way, style: `background:linear-gradient(135deg, ${y.c[0]} 50%, ${y.c[1]} 50%)`, onclick: () => { way = i; set(now, way); draw() } })))
  }
  draw(); menu(at, [strips, ways])
}

/** Ask for a link's address. `had` is the one it has now. Null leaves things as they are, and "" takes the link away. */
export async function askLink(had: string | undefined): Promise<string | null> {
  const r = await ask({ title: had ? 'Change the link' : 'Add a link', fields: [{ name: 'url', label: 'Web address', value: had ?? '', place: 'https://' }], go: 'Save link', also: had ? 'Remove link' : undefined })
  if (!r) return null
  return r.button === 'also' || !r.url.trim() ? '' : webAddress(r.url) ?? `https://${r.url.trim()}`
}

/** A link in a text was pressed. */
export function followLink(e: Editor | null, x: MouseEvent): boolean {
  const a = (x.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
  if (!e || !a || a.classList.contains('doclink') || !(x.metaKey || x.ctrlKey || !e.isEditable || e.state.selection.empty)) return false
  window.open(a.href, '_blank'); return true
}
/**
 * Put what was copied into the text being written, mended first. Returns
 * false when it is best left to the editor, such as words from another note.
 */
export function putIn(e: Editor, data: DataTransfer, o: { link(url: string): void; pictures(files: File[]): void }): boolean {
  if (e.isActive('codeBlock')) { const t = data.getData('text/plain'); if (t) e.view.dispatch(e.state.tr.insertText(t.replace(/\r\n?/g, '\n')).setMeta('paste', true).scrollIntoView()); return !!t }
  const html = data.getData('text/html'), text = data.getData('text/plain'), pics = [...data.files].filter(f => f.type.startsWith('image/'))
  // A copied picture often brings a scrap of HTML pointing at where it came from. The picture itself is better.
  if (pics.length && !text.trim()) { o.pictures(pics); return true }
  const r = read({ html, text })
  if (r.kind === 'link') { if (!e.state.selection.empty) e.chain().focus().setLink({ href: r.url }).run(); else o.link(r.url); return true }
  if (r.kind !== 'rich') return false
  // A single line goes into the sentence rather than starting a paragraph of its own.
  const one = r.html.match(/^\s*<p>((?:(?!<\/?p\b)[\s\S])*)<\/p>\s*$/)?.[1]
  e.chain().focus().setMeta('paste', true).insertContent(one ?? r.html, { parseOptions: { preserveWhitespace: false } }).scrollIntoView().run()
  return true
}
