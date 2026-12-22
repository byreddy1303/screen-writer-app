import { kindOf } from '../core/layers'
import type { Item } from '../core/types'
import type { Writer } from '../core/writer'
import { drawInk } from '../export/compose'
import type { Meta } from '../platform/library'

interface Out { dom: HTMLElement; title: string; meta: Meta; items: readonly Item[]; writer: Writer; picture(src: string): Promise<Blob | undefined>; /** Shown by the app itself, which has the fonts. */ forPrint: boolean }
const asUrl = (b: Blob) => new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b) })
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/** The whole note as one page that needs nothing else: pictures, handwriting and all. */
export async function noteHtml(o: Out): Promise<string> {
  const copy = o.dom.cloneNode(true) as HTMLElement, w = o.writer
  copy.removeAttribute('contenteditable')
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
      const list = items.filter(i => (kindOf(i) !== 'ink') === under)
      if (!list.length) continue
      const k = 3, c = document.createElement('canvas')
      c.width = Math.ceil((x1 - x0) * k); c.height = Math.ceil((y1 - y0) * k)
      drawInk(c.getContext('2d')! as unknown as OffscreenCanvasRenderingContext2D, list.map(item => { const t = l.tf(item); return { item, tf: { s: t.s, dx: t.dx - x0, dy: t.dy - y0 } } }), k)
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
  // Browsers draw formulas themselves from this form, so the file needs no extra fonts.
  copy.querySelectorAll('.katex').forEach(k => { if (!o.forPrint) k.querySelector('.katex-html')?.remove() })
  copy.querySelectorAll('details, [data-type=details]').forEach(d => d.setAttribute('open', ''))
  copy.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'))
  copy.querySelectorAll('.covered, .shown').forEach(x => x.classList.remove('covered', 'shown'))
  const css = await fetch('note.css').then(r => r.text())
  const fonts = o.forPrint ? '' : (await Promise.all([['Anek Latin Variable', 'anek-latin', '100 800'], ['Eczar Variable', 'eczar', '400 800']].map(async ([name, file, weight]) => `@font-face{font-family:"${name}";src:url(${await fetch(`fonts/${file}.woff2`).then(r => r.blob()).then(asUrl)});font-weight:${weight}}`))).join('')
  const plainCss = css.replace(/@font-face\s*\{[^}]*\}/g, o.forPrint ? '$&' : '')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(o.title)}</title>${o.forPrint ? '<base href="app://screen-writer/">' : ''}<style>${fonts}${plainCss}
html,body{background:#fff!important}body{padding:0}#page{padding-top:24px;box-shadow:none;min-height:0;margin:0 auto}.held{position:relative}.ink{position:absolute;max-width:none!important;margin:0!important}.ink.under{mix-blend-mode:multiply}@page{margin:16mm 14mm}@media print{#page{padding:0;width:auto;max-width:none}h1,h2,h3{break-after:avoid}figure,pre,table,.katex-display{break-inside:avoid}}</style>
<body class="out"><main id="page"><div id="head"><h1 class="title">${esc(o.title)}</h1></div><div id="text">${copy.outerHTML}</div></main></body></html>`
}
