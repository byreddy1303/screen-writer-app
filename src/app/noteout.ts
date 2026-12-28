import { isMarker } from '../core/paint'
import type { Item } from '../core/types'
import type { Writer } from '../core/writer'
import { drawInk } from '../export/compose'
import { draw } from '../notes/diagram'
import type { DiagramKind } from '../notes/paste'
import type { Meta } from '../platform/library'
import { clothsIn, cutOut } from './cloths'
import { asUrl, partsOf, worn } from './wear'

interface Out { dom: HTMLElement; title: string; meta: Meta; items: readonly Item[]; writer: Writer; picture(src: string): Promise<Blob | undefined>; /** Shown by the app itself, which has the fonts. */ forPrint: boolean }
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/** Where a space for handwriting may be parted: between the rows of writing, or where the fewest strokes would be cut. Each strip is short enough to fit on the rest of most pages. */
export function strips(tall: number, rows: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  let from = 0
  while (tall - from > 520) {
    let best = from + 420, least = Infinity
    for (let y = from + 420; y >= from + 150; y -= 4) { const n = rows.filter(([a, b]) => a < y - 1 && b > y + 1).length; if (n < least) { least = n; best = y } if (!n) break }
    out.push([from, best]); from = best
  }
  out.push([from, tall]); return out
}

/** The lines of the paper between two heights, as lines. As a background they come out blurred, or not at all. */
function ruling(hand: HTMLElement, from: number, to: number): string {
  const kind = ['ruled', 'grid', 'dots'].find(k => hand.classList.contains(k)), gap = kind === 'ruled' ? 32 : 24, at: string[] = []
  if (!kind) return ''
  if (kind === 'dots') { let d = ''; for (let y = 12; y < to; y += gap) if (y >= from) for (let x = 12; x < 1000; x += gap) d += `M${x} ${+(y - from).toFixed(2)}h0`; at.push(`<path d="${d}" stroke-width="2.8" stroke-linecap="round"/>`) } else {
    for (let y = gap - 0.5; y < to; y += gap) if (y >= from) at.push(`<line x1="0" x2="100%" y1="${+(y - from).toFixed(2)}" y2="${+(y - from).toFixed(2)}"/>`)
    if (kind === 'grid') for (let x = gap - 0.5; x < 1000; x += gap) at.push(`<line x1="${x}" x2="${x}" y1="0" y2="100%"/>`)
  }
  return `<svg class="lines" fill="none" stroke="var(--line)" aria-hidden="true">${at.join('')}</svg>`
}

/** The whole note as one page that needs nothing else: pictures, handwriting and all. */
export async function noteHtml(o: Out): Promise<string> {
  const copy = o.dom.cloneNode(true) as HTMLElement, w = o.writer
  copy.removeAttribute('contenteditable')
  // Ticks are kept as state, which copying leaves behind, and hints are for the writer, not the reader.
  copy.querySelectorAll('input[type=checkbox]').forEach((x, i) => x.toggleAttribute('checked', (o.dom.querySelectorAll('input[type=checkbox]')[i] as HTMLInputElement).checked))
  copy.querySelectorAll('.is-empty').forEach(x => x.classList.remove('is-empty', 'is-editor-empty'))
  copy.querySelectorAll('.ProseMirror-selectednode, .selectedCell').forEach(x => x.classList.remove('ProseMirror-selectednode', 'selectedCell'))
  // Ink becomes a picture laid over the block it belongs to, so it stays put however the page is broken up.
  const by = new Map<string, Item[]>(), top: Item[] = [], title = document.querySelector('#when:not([hidden]) h1') ?? document.getElementById('title'), head = document.getElementById('head')?.getBoundingClientRect()
  const measured = new Set<unknown>(), layerOf = (i: Item) => { const l = w.layers.get(i.layer); if (l && !measured.has(l)) { measured.add(l); l.measure() } return l }
  for (const i of o.items) {
    const k = i.anchor?.path.match(/^\[data-id="(.+)"\]$/)?.[1], l = layerOf(i)
    if (!k || (l && !l.shows(i))) continue
    // What was written at the title belongs to that, though it is measured from the text under it, which lies elsewhere in the copy.
    if (title && head && l) { const b = l.box(i), y = l.origin().y + b.y + b.h / 2; if (y < head.bottom - 4) { top.push(i); continue } }
    by.set(k, [...(by.get(k) ?? []), i])
  }
  /** Pictures of some ink, highlighter apart from the rest, placed from the corner of `from`. Only what lies between two heights, if they are given. */
  const pictures = (items: Item[], from: { left: number; top: number }, lo = -Infinity, hi = Infinity): HTMLImageElement[] => {
    const l = items.length ? layerOf(items[0]) : undefined
    if (!l) return []
    const p = l.origin(), out: HTMLImageElement[] = []
    for (const under of [true, false]) {
      const list = items.filter(i => isMarker(i) === under && l.box(i).y + p.y - from.top < hi && l.box(i).y + l.box(i).h + p.y - from.top > lo)
      if (!list.length) continue
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const i of list) { const b = l.box(i), m = 6; x0 = Math.min(x0, b.x - m); y0 = Math.min(y0, b.y - m); x1 = Math.max(x1, b.x + b.w + m); y1 = Math.max(y1, b.y + b.h + m) }
      y0 = Math.max(y0, lo - p.y + from.top); y1 = Math.min(y1, hi - p.y + from.top)
      const k = Math.min(3, 16000 / Math.max(x1 - x0, y1 - y0)), c = document.createElement('canvas'), img = document.createElement('img')
      c.width = Math.ceil((x1 - x0) * k); c.height = Math.ceil((y1 - y0) * k)
      drawInk(c.getContext('2d')! as unknown as OffscreenCanvasRenderingContext2D, list.map(i => { const t = l.tf(i), item = isMarker(i) && i.glow ? { ...i, glow: false } : i; return { item, tf: { s: t.s, dx: t.dx - x0, dy: t.dy - y0 } } }), k)
      img.src = c.toDataURL(); img.className = under ? 'ink under' : 'ink'
      img.setAttribute('style', `left:${x0 + p.x - from.left}px;top:${y0 + p.y - from.top - (Number.isFinite(lo) ? lo : 0)}px;width:${x1 - x0}px`)
      out.push(img)
    }
    return out
  }
  const held = (...k: Node[]) => { const d = document.createElement('div'); d.className = 'held'; d.append(...k); return d }
  for (const to of copy.querySelectorAll<HTMLElement>('.hand')) {
    // A space for handwriting can be many pages long. In strips it goes on from one page to the next, and is parted only between lines of writing.
    const id = to.dataset.id ?? '', el = o.dom.querySelector<HTMLElement>(`[data-id="${id}"]`), items = by.get(id) ?? []
    if (!el) continue
    by.delete(id)
    const r = el.getBoundingClientRect(), tall = r.height, rows = items.map(i => { const l = layerOf(i)!, b = l.box(i), y = b.y + l.origin().y - r.top; return [y, y + b.h] as [number, number] }), cuts = strips(tall, rows)
    if (cuts.length === 1) { const d = document.createElement('div'); to.insertAdjacentHTML('afterbegin', ruling(to, 0, tall)); to.replaceWith(d); d.replaceWith(held(to, ...pictures(items, r))); continue }
    if (to.previousElementSibling?.classList.contains('seam')) to.previousElementSibling.remove()
    to.replaceWith(...cuts.map(([a, b], n) => {
      const part = to.cloneNode(false) as HTMLElement, last = n === cuts.length - 1, d = held(part, ...pictures(items, r, n ? a : -Infinity, last ? Infinity : b))
      part.style.height = `${b - a}px`; part.innerHTML = ruling(to, a, b); if (n) part.removeAttribute('data-id')
      d.classList.add('strip'); d.classList.toggle('one', !n); d.classList.toggle('end', last); return d
    }))
  }
  for (const [id, items] of by) {
    const el = o.dom.querySelector(`[data-id="${id}"]`), to = copy.querySelector<HTMLElement>(`[data-id="${id}"]`)
    if (!el || !to) continue
    const pics = pictures(items, el.getBoundingClientRect()), d = document.createElement('div')
    if (pics.length) { to.replaceWith(d); d.replaceWith(held(to, ...pics)) }
  }
  const over = title ? pictures(top, title.getBoundingClientRect()).map(i => i.outerHTML).join('') : ''
  copy.querySelectorAll('.grip, .does, .ProseMirror-trailingBreak, .ProseMirror-separator, .ProseMirror-gapcursor').forEach(x => x.remove())
  const figs = [...o.dom.querySelectorAll('figure.picture')]
  for (const [i, f] of [...copy.querySelectorAll('figure.picture')].entries()) {
    const img = f.querySelector('img')!, cap = f.querySelector('input'), was = figs[i]?.querySelector('img')
    if (was?.src) img.src = await fetch(was.src).then(r => r.blob()).then(asUrl).catch(() => '')
    const words = (figs[i]?.querySelector('input') as HTMLInputElement | null)?.value
    if (cap) { if (words) { const c = document.createElement('figcaption'); c.textContent = words; cap.replaceWith(c) } else cap.remove() }
  }
  // Drawings are made again for white paper, whatever colours the app has on just now.
  const wants = [...o.dom.querySelectorAll('.diagram')]
  for (const [i, d] of [...copy.querySelectorAll<HTMLElement>('.diagram')].entries()) {
    const was = wants[i], say = (k: string) => was.getAttribute(k) ?? '', made = await draw(say('kind') as DiagramKind, say('code'), { night: false, hand: say('hand') === 'true' }).catch(() => null), art = d.querySelector('.art')
    if (made && art) { d.className = 'diagram'; art.innerHTML = made.svg; (d.querySelector('.frame') as HTMLElement).style.width = `${+say('w') || made.w}px` }
  }
  copy.querySelectorAll('[code]').forEach(x => ['code', 'kind', 'w', 'hand'].forEach(k => x.removeAttribute(k)))
  // So are ready-made ones, with their answers only where those are kept in sight.
  const figures = [...o.dom.querySelectorAll('.readymade')]
  if (figures.length) {
    const [{ viewIn }, { toSvg }] = await Promise.all([import('../ready/tools'), import('../ready/scene')])
    for (const [i, d] of [...copy.querySelectorAll<HTMLElement>('.readymade')].entries()) {
      const v = viewIn(figures[i]), art = d.querySelector('.art')
      if (v && art) { art.innerHTML = toSvg(v.scene, { show: v.made.open, mine: v.made.kept.t, paper: '#fff' }).svg; d.className = 'readymade' }
      d.querySelector('.why')?.remove(); d.querySelectorAll('.hit').forEach(x => x.remove())
    }
  }
  // Link cards take their pictures with them.
  const cards = [...o.dom.querySelectorAll('.webcard')]
  for (const [i, c] of [...copy.querySelectorAll('.webcard')].entries()) {
    const img = c.querySelector('img'), src = cards[i].querySelector('img')?.src, own = src && (await fetch(src).then(r => r.blob()).then(asUrl).catch(() => ''))
    if (own) img!.src = own; else { img?.remove(); c.classList.remove('pictured') }
    ;['url', 'title', 'site', 'about', 'src'].forEach(k => c.removeAttribute(k))
  }
  // Browsers draw formulas themselves from this form, so the file needs no extra fonts.
  copy.querySelectorAll('.katex').forEach(k => { if (!o.forPrint) k.querySelector('.katex-html')?.remove() })
  copy.querySelectorAll('details, [data-type=details]').forEach(d => d.setAttribute('open', ''))
  copy.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'))
  copy.querySelectorAll('.covered, .shown').forEach(x => x.classList.remove('covered', 'shown'))
  // The borders between pages are pictures the live page made for itself, so they go along.
  const live = getComputedStyle(document.documentElement), edges = ['--edge-m', '--edge-m-size', '--edge-v', '--edge-v-size', '--bead'].map(v => `${v}:${live.getPropertyValue(v)}`).join(';')
  copy.querySelectorAll('.border').forEach(x => x.classList.remove('fresh'))
  const { faces, rest } = await partsOf(o.forPrint ? ['note.css'] : ['note.css', 'faces.css']), html = o.forPrint ? cutOut(copy.outerHTML) : copy.outerHTML
  const fonts = o.forPrint ? faces.join('\n') : await worn(faces, `<h1>${o.title}</h1>${html}`, false)
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(o.title)}</title>${o.forPrint ? '<base href="app://screen-writer/"><link rel="stylesheet" href="faces.css">' : ''}<style>${fonts}${rest}${await clothsIn(html)}
html{${edges}}html,body{background:#fff!important}body{padding:0}#page{box-shadow:none;min-height:0;margin:0 auto}#band{height:16px;background:var(--edge-m) 50% 0/var(--edge-m-size) repeat-x}#band::after{display:none}.held{position:relative}.held+*{margin-top:.75em}.hand:has(>.lines){background:none!important}.lines{position:absolute;inset:0;width:100%;height:100%;display:block}.strip:not(.one){margin-top:0!important}.strip .hand{margin-top:0;border-radius:0;box-shadow:-1px 0 0 var(--rule),1px 0 0 var(--rule)}.strip.one{margin-top:1em}.strip.one .hand{box-shadow:-1px 0 0 var(--rule),1px 0 0 var(--rule),0 -1px 0 var(--rule)}.strip.end .hand{box-shadow:-1px 0 0 var(--rule),1px 0 0 var(--rule),0 1px 0 var(--rule)}.ink{position:absolute;max-width:none!important;margin:0!important}.ink.under{mix-blend-mode:multiply}
@page{size:A4;margin:13mm 4.6mm 14mm}@media screen{html,body{background:#eef2ee!important}#page{margin:28px auto 60px;padding-bottom:70px}.seam{background:#eef2ee}}
@media print{#page{padding:0;width:auto;max-width:none;background:none}#head,#text>.tiptap,#after{padding-inline:42px!important}#head{padding-top:26px}.seam{break-before:page;height:16px;margin:0 -42px 26px!important;background:none}.seam::before,.seam span{display:none}.tiptap .hand,.hand{margin-inline:-40px!important;break-inside:avoid}.held{break-inside:avoid}h1,h2,h3{break-after:avoid}figure,pre,table,.katex-display{break-inside:avoid}}</style>
<body class="out"><main id="page"><div id="band"></div><div id="head"><div class="held"><h1 class="title">${esc(o.title)}</h1>${over}</div></div><div id="text">${html}</div></main></body></html>`
}
