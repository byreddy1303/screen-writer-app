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

/** The whole note as one page that needs nothing else: pictures, handwriting and all. */
export async function noteHtml(o: Out): Promise<string> {
  const copy = o.dom.cloneNode(true) as HTMLElement, w = o.writer
  copy.removeAttribute('contenteditable')
  // Ticks are kept as state, which copying leaves behind, and hints are for the writer, not the reader.
  copy.querySelectorAll('input[type=checkbox]').forEach((x, i) => x.toggleAttribute('checked', (o.dom.querySelectorAll('input[type=checkbox]')[i] as HTMLInputElement).checked))
  copy.querySelectorAll('.is-empty').forEach(x => x.classList.remove('is-empty', 'is-editor-empty'))
  copy.querySelectorAll('.ProseMirror-selectednode, .selectedCell').forEach(x => x.classList.remove('ProseMirror-selectednode', 'selectedCell'))
  // Ink becomes a picture laid over the block it belongs to, so it stays put however the page is broken up.
  const by = new Map<string, Item[]>()
  for (const i of o.items) { const k = i.anchor?.path.match(/^\[data-id="(.+)"\]$/)?.[1]; if (k) by.set(k, [...(by.get(k) ?? []), i]) }
  for (const [id, items] of by) {
    const el = o.dom.querySelector(`[data-id="${id}"]`), to = copy.querySelector<HTMLElement>(`[data-id="${id}"]`), l = w.layers.get(items[0].layer)
    if (!el || !to || !l) continue
    l.measure()
    const r = el.getBoundingClientRect(), p = l.origin()
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const i of items) { const b = l.box(i), m = 6; x0 = Math.min(x0, b.x - m); y0 = Math.min(y0, b.y - m); x1 = Math.max(x1, b.x + b.w + m); y1 = Math.max(y1, b.y + b.h + m) }
    const hold = document.createElement('div')
    hold.className = 'held'; to.replaceWith(hold); hold.append(to)
    for (const under of [true, false]) {
      const list = items.filter(i => isMarker(i) === under)
      if (!list.length) continue
      const k = 3, c = document.createElement('canvas')
      c.width = Math.ceil((x1 - x0) * k); c.height = Math.ceil((y1 - y0) * k)
      drawInk(c.getContext('2d')! as unknown as OffscreenCanvasRenderingContext2D, list.map(i => { const t = l.tf(i), item = isMarker(i) && i.glow ? { ...i, glow: false } : i; return { item, tf: { s: t.s, dx: t.dx - x0, dy: t.dy - y0 } } }), k)
      const img = document.createElement('img')
      img.src = c.toDataURL(); img.className = under ? 'ink under' : 'ink'
      img.setAttribute('style', `left:${x0 + p.x - r.left}px;top:${y0 + p.y - r.top}px;width:${x1 - x0}px`)
      hold.append(img)
    }
  }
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
html{${edges}}html,body{background:#fff!important}body{padding:0}#page{box-shadow:none;min-height:0;margin:0 auto}#band{height:16px;background:var(--edge-m) 50% 0/var(--edge-m-size) repeat-x}#band::after{display:none}.held{position:relative}.held+*{margin-top:.75em}.ink{position:absolute;max-width:none!important;margin:0!important}.ink.under{mix-blend-mode:multiply}
@page{size:A4;margin:13mm 4.6mm 14mm}@media screen{html,body{background:#eef2ee!important}#page{margin:28px auto 60px;padding-bottom:70px}.seam{background:#eef2ee}}
@media print{#page{padding:0;width:auto;max-width:none;background:none}#head,#text>.tiptap,#after{padding-inline:42px!important}#head{padding-top:26px}.seam{break-before:page;height:16px;margin:0 -42px 26px!important;background:none}.seam::before,.seam span{display:none}.tiptap .hand,.hand{margin-inline:-40px!important;break-inside:avoid}h1,h2,h3{break-after:avoid}figure,pre,table,.katex-display{break-inside:avoid}}</style>
<body class="out"><main id="page"><div id="band"></div><div id="head"><h1 class="title">${esc(o.title)}</h1></div><div id="text">${html}</div></main></body></html>`
}
