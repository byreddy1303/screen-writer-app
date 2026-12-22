import { files } from '../platform/kv'
import { list, type Added, type Meta } from '../platform/library'
import { h } from '../app/ui'
import { keepPdf, openPlain } from './document'

/** Choose pages out of another PDF: which PDF first, then exactly which pages. Null if nothing was chosen. */
export function choosePages(notThis: string): Promise<Added[] | null> {
  return new Promise(done => {
    let out: Added[] | null = null, shut = () => {}
    const body = h('div', { class: 'choose' }), title = h('h2', {}, 'Add pages from another PDF'), go = h('button', { type: 'button', class: 'act', disabled: true }, 'Add pages')
    const d = h('dialog', { class: 'choosing' }, title, body, h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), go))
    d.addEventListener('close', () => { shut(); d.remove(); done(out) })
    const first = async () => {
      const all = (await list()).filter(m => m.kind === 'pdf'), pick = h('input', { type: 'file', accept: '.pdf,application/pdf' })
      pick.onchange = async () => { const f = pick.files?.[0]; if (f) try { await second(await keepPdf(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.pdf$/i, ''))) } catch (e) { title.textContent = (e as Error).message } }
      body.replaceChildren(h('button', { type: 'button', class: 'doc new', onclick: () => pick.click() }, h('b', {}, 'Choose a file on this Mac')), ...all.map(m => h('button', { type: 'button', class: 'doc', onclick: () => void second(m) }, h('b', {}, m.title), h('small', {}, `${m.pages ?? '?'} pages${m.id === notThis ? ', this document' : ''}`))))
    }
    const second = async (m: Meta) => {
      const blob = await files.get(m.id)
      if (!blob) { title.textContent = 'That PDF’s file is missing.'; return }
      const pdf = await openPlain(new Uint8Array(await blob.arrayBuffer())), on = new Set<number>()
      shut = () => pdf.close()
      title.textContent = m.title
      let last = 0
      const say = () => { go.disabled = !on.size; go.textContent = on.size ? `Add ${on.size} page${on.size === 1 ? '' : 's'}` : 'Add pages' }
      const cells = Array.from({ length: pdf.pages }, (_, i) => {
        const c = h('canvas', { width: 220, height: 160 }), b = h('button', { type: 'button', class: 'cell', 'aria-pressed': 'false', 'aria-label': `Page ${i + 1}`, onclick: (e: MouseEvent) => {
          const run = e.shiftKey && last ? Array.from({ length: Math.abs(i + 1 - last) + 1 }, (_, k) => Math.min(i + 1, last) + k) : [i + 1], add = !on.has(i + 1)
          for (const n of run) { if (add) on.add(n); else on.delete(n); cells[n - 1].setAttribute('aria-pressed', String(on.has(n))) }
          last = i + 1; say()
        } }, c, h('span', {}, String(i + 1)))
        b.dataset.n = String(i + 1); return b
      })
      const every = h('button', { type: 'button', class: 'plain', onclick: () => { const all = on.size < cells.length; cells.forEach((c, i) => { if (all) on.add(i + 1); else on.delete(i + 1); c.setAttribute('aria-pressed', String(all)) }); say() } }, 'All pages')
      body.replaceChildren(h('p', {}, 'Click the pages you want. Hold Shift to pick a run of them. ', every), h('div', { class: 'cells' }, ...cells))
      const see = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const c = e.target.querySelector('canvas')!; void pdf.draw(+(e.target as HTMLElement).dataset.n!, c) } }, { root: body, rootMargin: '300px' })
      cells.forEach(c => see.observe(c))
      go.onclick = () => { out = [...on].sort((a, b) => a - b).map(page => ({ file: m.id, page })); d.close() }
    }
    document.body.append(d); d.showModal(); void first()
  })
}
