import type { JSONContent } from '@tiptap/core'
import { marked } from 'marked'

/**
 * Makes sense of what was copied from ChatGPT, a website, a spreadsheet or a
 * code editor, and gives back plain, clean HTML that a note can hold.
 *
 * A copied answer usually comes twice: as HTML and as text. The HTML carries
 * its page along, such as "Copy code" buttons, white-on-black colours and
 * formulas spelled out three times over. The text may be Markdown, with the
 * diagrams' code still in it. Whichever holds more of the answer is used.
 */
export type Read =
  | { kind: 'rich'; html: string }
  | { kind: 'link'; url: string }
  /** Copied from one of our own notes, so nothing needs mending. */
  | { kind: 'own' }
  | { kind: 'none' }

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const inline = (tex: string) => `<span data-type="inline-math" data-latex="${esc(tex.trim())}"></span>`
const block = (tex: string) => `<div data-type="block-math" data-latex="${esc(tex.trim())}"></div>`
export const webAddress = (s: string) => { const t = s.trim(); return /^(https?:\/\/|www\.)[^\s<>"]+$/i.test(t) ? (/^http/i.test(t) ? t : `https://${t}`) : null }

export function read(data: { html?: string; text?: string }): Read {
  const text = (data.text ?? '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, ''), raw = data.html ?? ''
  if (/data-pm-slice/.test(raw)) return { kind: 'own' }
  const url = webAddress(text)
  if (url) return { kind: 'link', url }
  const made = raw.trim() ? tidy(raw, text) : null, has = made ? holds(made) : null, said = text.trim() ? promises(text) : null
  // The page's own HTML wins unless the text promises something it has lost, such as a diagram's code.
  if (made && has && !(said && (['diagram', 'math', 'table', 'code'] as const).some(k => said[k] > 0 && !has[k]))) {
    if (made.textContent!.trim() || made.querySelector('[data-latex], figure, [data-diagram]')) return { kind: 'rich', html: made.innerHTML }
  }
  if (!text.trim()) return { kind: 'none' }
  return { kind: 'rich', html: fromText(text) }
}

/** Text that may be Markdown, a copied spreadsheet, a diagram's code, or just words. */
export function fromText(text: string): string {
  const alone = diagramKind(text)
  if (alone) return diagram(alone, text)
  if (/^\s*<svg[\s>][\s\S]*<\/svg>\s*$/i.test(text)) return drawing(text)
  const cells = sheet(text)
  if (cells) return cells
  if (/^\s*\\?(\\begin\{|\\frac|\\sum|\\int|\\lim)[\s\S]*$/.test(text) && !/\n\s*\n/.test(text.trim())) return block(text)
  return markdown(text)
}

interface Holds { diagram: number; math: number; table: number; code: number; list: number; head: number }
const holds = (el: HTMLElement): Holds => { const n = (q: string) => el.querySelectorAll(q).length; return { diagram: n('[data-diagram], figure[data-drawing]'), math: n('[data-latex]'), table: n('table'), code: n('pre'), list: n('li'), head: n('h1,h2,h3,h4') } }
function promises(t: string): Holds {
  const fences = [...t.matchAll(/^[ \t]*(```|~~~)[ \t]*([\w+#.-]*)[^\n]*\n([\s\S]*?)^[ \t]*\1/gm)], drawn = fences.filter(f => diagramKind(f[3], f[2])).length
  const bare = t.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, '')
  return { diagram: drawn, code: fences.length - drawn, math: (bare.match(/\\\[|\\\(|\$\$|\\begin\{/g) ?? []).length, table: (bare.match(/^\s*\|?[ :|-]*-{2,}[ :|-]*\|[ :|-]*$/gm) ?? []).length, list: (bare.match(/^\s*([-*+]|\d+[.)]) \S/gm) ?? []).length, head: (bare.match(/^#{1,6} \S/gm) ?? []).length }
}

/* ---------- diagrams ---------- */

const MERMAID = /^\s*(?:---[\s\S]*?---\s*)?(?:%%[^\n]*\n\s*)*(graph|flowchart(-elk)?|sequenceDiagram|classDiagram(-v2)?|stateDiagram(-v2)?|erDiagram|gantt|pie|mindmap|timeline|gitGraph|quadrantChart|journey|xychart(-beta)?|block(-beta)?|sankey(-beta)?|requirementDiagram|packet(-beta)?|architecture(-beta)?|kanban|radar(-beta)?|treemap(-beta)?|C4(Context|Container|Component|Dynamic|Deployment))\b/
export type DiagramKind = 'mermaid' | 'dot'
/** Whether some code draws a diagram, going by what it says rather than what it is called. */
export function diagramKind(code: string, lang = ''): DiagramKind | null {
  const l = lang.toLowerCase()
  if (/^(mermaid|mmd)$/.test(l)) return 'mermaid'
  if (/^(dot|graphviz|gv)$/.test(l)) return 'dot'
  if (l && !/^(text|txt|plain|plaintext|code|md|markdown)$/.test(l)) return null
  if (/^\s*(\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(strict\s+)?(di)?graph\b[^{;\n]*\{/i.test(code) && /\}\s*$/.test(code)) return 'dot'
  const m = code.match(MERMAID)
  // "graph" and "pie" are ordinary words too, so the rest has to look like a diagram.
  return m && (code.trim().includes('\n') || /--|->|:/.test(code)) && (!/^(graph|flowchart|block|pie|timeline|journey|kanban)/.test(m[1]) || /^\s*(graph|flowchart)\s+(TB|TD|BT|RL|LR)\b|-->|---|==>|-\.->|"\s*:\s*\d|^\s+\S+\s*:/m.test(code)) ? 'mermaid' : null
}
const diagram = (kind: DiagramKind, code: string) => `<div data-diagram="${kind}" data-code="${esc(code.replace(/^\n+|\s+$/g, ''))}"></div>`
/** A drawing that came as SVG. It is kept as a picture, because its labels alone would be a heap of loose words. */
const drawing = (svg: string) => `<figure data-drawing="1" data-src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}"></figure>`

/* ---------- Markdown ---------- */

/** What ChatGPT leaves in copied text where its citations and cards were. */
const JUNK: [RegExp, string][] = [
  [/\uE200[\s\S]*?\uE201/g, ''], [/[\uE200-\uE2FF]/g, ''], [/:contentReference\[oaicite:\d+\]\{index=\d+\}/g, ''], [/\[oaicite:\d+\]/g, ''], [/【[^】\n]{0,80}†[^】\n]{0,80}】/g, ''],
  [/\b(?:file)?cite(?:turn\d+[a-z]+\d+)+/g, ''], [/\b(?:navlist|image_group|products|i)turn\d+[a-z]+\d+/g, ''], [/[?&]utm_source=(?:chatgpt\.com|openai)/g, ''], [/[\u200B\u2060\uFEFF]/g, ''],
]
export const unjunk = (s: string) => JUNK.reduce((t, [r, w]) => t.replace(r, w), s)

/** Dollar signs are for money too. These are the ones that hold a formula. */
const DOLLAR = /(?<![\\$\w])\$(?![\s$])((?:[^$\n\\]|\\[\s\S])+?)(?<![\s\\])\$(?![\d$\w])/g
const mathy = (s: string) => /[\\^_=<>+*/{}|]|^[A-Za-zα-ωΑ-Ω]{1,2}\d*$|^\d+$|\([^)]*\)/.test(s) && !/^\d[\d,.]*\s+\w+/.test(s)

function markdown(src: string): string {
  const kept: string[] = [], hold = (html: string, own: boolean) => { kept.push(html); return `${own ? '\uE100' : '\uE102'}${kept.length - 1}\uE101` }
  const lines = unjunk(src).split('\n'), out: string[] = []
  let fence = '', plain: string[] = []
  const flush = () => { if (plain.length) out.push(...formulas(art(plain)).split('\n')); plain = [] }
  /** Formulas are lifted out before Markdown sees them, or it would take their underscores and stars for itself. */
  const formulas = (ls: string[]) => {
    const codes: string[] = []
    let t = ls.join('\n').replace(/(`+)(?!`)[^\n]*?[^`]\1(?!`)/g, c => { codes.push(c); return `\uE103${codes.length - 1}\uE101` })
    const own = (_: string, pad: string, tex: string) => `\n${pad}${hold(block(tex), true)}\n`
    t = t.replace(/^([ \t]*(?:>[ \t]*)*)\\\[([\s\S]+?)\\\][ \t]*$/gm, own).replace(/^([ \t]*(?:>[ \t]*)*)\$\$([\s\S]+?)\$\$[ \t]*$/gm, own)
      .replace(/^([ \t]*)(\\begin\{([a-z]+\*?)\}[\s\S]+?\\end\{\3\})[ \t]*$/gm, own)
      // Copied by hand, the backslashes of \[ … \] go missing, which leaves a formula in square brackets on a line of its own.
      .replace(/^([ \t]*)\[[ \t]*\n?((?:(?!\]\()[^\n\]]|\][^\n(]|\n(?!\s*\n))*?(?:\\[a-zA-Z]+|[\^_=])[^\n]*?)\n?[ \t]*\][ \t]*$/gm, own)
      .replace(/\\\[([\s\S]+?)\\\]|\$\$([^\n]+?)\$\$/g, (_, a, b) => hold(inline(a ?? b), false))
      .replace(/\\\((.+?)\\\)/gs, (_, a) => hold(inline(a), false))
      .replace(/\(\s([^()\n]*\\[a-zA-Z]+[^()\n]*)\s\)/g, (_, a) => hold(inline(a), false))
      .replace(DOLLAR, (all, a) => (mathy(a) ? hold(inline(a), false) : all))
    return t.replace(/\uE103(\d+)\uE101/g, (_, i) => codes[+i])
  }
  for (const l of lines) {
    const f = l.match(/^[ \t]*(```+|~~~+)/)
    if (fence) { out.push(l); if (f && l.trim().startsWith(fence) && !l.trim().slice(fence.length).trim()) fence = ''; continue }
    if (f) { flush(); fence = f[1]; out.push(l) } else plain.push(l.replace(/^(\s*)[•▪◦‣●○■□–]\s+(?=\S)/, '$1- '))
  }
  flush()
  const html = marked.parse(out.join('\n'), { gfm: true, breaks: true, async: false })
  const el = new DOMParser().parseFromString(html.replace(/<p>\s*\uE100(\d+)\uE101\s*<\/p>/g, (_, i) => kept[+i]).replace(/[\uE100\uE102](\d+)\uE101/g, (_, i) => kept[+i]), 'text/html').body
  mend(el)
  return el.innerHTML
}

/** Pictures drawn with letters: boxes, trees and arrows. They fall apart unless every character stays in its column. */
const BOXY = /[\u2500-\u259F\u25B2\u25BC\u25C4\u25BA]/, JOINT = /^(?=.*[/\\|])[\s/\\|_+\-<>^v*.·:]+$/, EDGE = /^\s*[+|].*[-=]{3,}.*[+|]\s*$|\s(--+>|<--+|==+>)\s*(\||\[|\+)/
function art(lines: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < lines.length;) {
    let j = i
    while (j < lines.length && lines[j].trim()) j++
    const run = lines.slice(i, j), table = run.some(l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l))
    const drawn = !table && run.length > 1 && (run.filter(l => BOXY.test(l)).length >= Math.min(2, run.length / 2) || (run.length > 2 && run.some(l => JOINT.test(l))) || run.filter(l => EDGE.test(l)).length > 1)
    if (drawn && !/^\s*(```|#)/.test(run[0])) {
      // A title or a sentence leading into the drawing isn't part of it.
      let k = 0
      while (k < run.length - 2 && !BOXY.test(run[k]) && !JOINT.test(run[k + 1] ?? '') && /^\S.*[\w:.?!]$/.test(run[k]) && !/\s{3,}/.test(run[k])) k++
      out.push(...run.slice(0, k), '', '```text', ...run.slice(k), '```', '')
    } else out.push(...run)
    for (; j < lines.length && !lines[j].trim(); j++) out.push('')
    i = Math.max(j, i + 1)
  }
  return out
}

/** Rows copied from a spreadsheet have a tab between cells. */
function sheet(text: string): string | null {
  const rows = text.replace(/\n+$/, '').split('\n').map(r => r.split('\t')), n = rows[0].length
  if (n < 2 || rows.length < 2 || rows.filter(r => r.length === n).length < rows.length * 0.9) return null
  const heads = rows[0].every(c => c.trim() && !/^[\d.,%₹$-]+$/.test(c.trim()))
  return `<table><tbody>${rows.map((r, i) => `<tr>${Array.from({ length: n }, (_, k) => { const t = heads && !i ? 'th' : 'td', v = (r[k] ?? '').trim(); return `<${t}><p${/^[₹$]?-?[\d,]+(\.\d+)?%?$/.test(v) ? ' style="text-align:right"' : ''}>${esc(v)}</p></${t}>` }).join('')}</tr>`).join('')}</tbody></table>`
}

/* ---------- HTML ---------- */

const swap = (el: Element, html: string) => { const t = document.createElement('template'); t.innerHTML = html; el.replaceWith(t.content) }
const lastly = (code: string) => code.replace(/\u00A0/g, ' ').replace(/^\n+|\s+$/g, '')

function tidy(raw: string, text: string): HTMLElement {
  const el = new DOMParser().parseFromString(raw, 'text/html').body
  // Code copied from an editor is one box of coloured words. The text beside it is the code itself.
  const first = el.firstElementChild as HTMLElement | null
  if (first && el.children.length === 1 && /white-space:\s*pre/.test(first.getAttribute('style') ?? '') && /mono|menlo|consol|courier|code/i.test(first.style.fontFamily) && text.trim()) {
    const kind = diagramKind(text)
    el.innerHTML = kind ? diagram(kind, text) : `<pre><code>${esc(lastly(text))}</code></pre>`
    return el
  }
  mend(el)
  return el
}

/** Everything that makes a page's HTML fit to be a note, in the order it has to happen. */
function mend(el: HTMLElement) {
  sums(el); code(el); drawings(el)
  el.querySelectorAll('button, script, style, meta, link, title, noscript, template, iframe, object, select, textarea, audio, video, nav, [role=button], [role=menu], [role=toolbar], .sr-only, [hidden], svg').forEach(x => x.remove())
  el.querySelectorAll('[aria-hidden=true]').forEach(x => { if (!x.querySelector('[data-latex]')) x.remove() })
  tasks(el); tables(el); pictures(el); links(el); folds(el); lists(el); looks(el); words(el)
  // Boxes that only held something now gone would leave empty lines behind.
  for (let again = true; again;) { again = false; el.querySelectorAll('p, div, span, strong, em, b, i, li, h1, h2, h3, h4, h5, h6, blockquote, a, u, s, section, article').forEach(x => { if (!x.textContent!.trim() && !x.querySelector('img, figure, table, pre, [data-latex], [data-diagram], [data-code], br, input') && !x.matches('[data-latex], [data-diagram], [data-code], td, th')) { x.remove(); again = true } }) }
  el.querySelectorAll('h4, h5, h6').forEach(x => { const h = document.createElement('h3'); h.append(...x.childNodes); x.replaceWith(h) })
}

/** Formulas. A page shows each one twice and often keeps the source beside it; only the source is wanted. */
function sums(el: HTMLElement) {
  const put = (at: Element, tex: string, wide: boolean) => { if (tex.trim()) swap(at, wide ? block(tex) : inline(tex)); else at.remove() }
  el.querySelectorAll('.katex-display, .katex').forEach(k => {
    if (!k.isConnected || k.parentElement?.closest('.katex-display, .katex')) return
    const src = k.querySelector('annotation[encoding="application/x-tex"]')?.textContent, m = k.querySelector('math')
    if (src || m) put(k, src ?? texOf(m!), k.classList.contains('katex-display') || m?.getAttribute('display') === 'block')
    // Without its source all that is left are the pieces as they were laid out, still better than nothing.
    else k.replaceWith(k.querySelector('.katex-html')?.textContent ?? '')
  })
  el.querySelectorAll('mjx-container, .MathJax_Display, .MathJax, .MathJax_SVG, .mwe-math-element').forEach(k => {
    if (!k.isConnected || k.parentElement?.closest('mjx-container, .MathJax_Display, .MathJax, .mwe-math-element')) return
    const m = k.querySelector('math'), after = k.nextElementSibling, script = after?.matches('script[type^="math/tex"]') ? after : k.querySelector('script[type^="math/tex"]'), src = script?.textContent ?? m?.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? (k.querySelector('img.mwe-math-fallback-image-inline, img.mwe-math-fallback-image-display') as HTMLImageElement | null)?.alt
    const wide = k.matches('.MathJax_Display, [display=true], .mwe-math-element-block') || m?.getAttribute('display') === 'block' || !!script?.getAttribute('type')?.includes('display')
    script?.remove()
    if (src || m) put(k, (src ?? texOf(m!)).replace(/^\{\\displaystyle([\s\S]*)\}$/, '$1'), wide)
  })
  el.querySelectorAll('.MathJax_Preview').forEach(x => x.remove())
  el.querySelectorAll('script[type^="math/tex"]').forEach(x => put(x, x.textContent ?? '', (x.getAttribute('type') ?? '').includes('display')))
  el.querySelectorAll('math').forEach(m => { if (m.isConnected) put(m, m.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? texOf(m), m.getAttribute('display') === 'block') })
}

const LANGS = /^(c|c\+\+|cpp|c#|csharp|java|python|py|javascript|js|typescript|ts|sql|bash|sh|shell|zsh|html|xml|css|json|yaml|go|rust|kotlin|swift|php|ruby|r|matlab|verilog|vhdl|assembly|asm|haskell|scala|perl|lua|text|plaintext|mermaid|dot|graphviz|markdown|latex|tex|diff|makefile|dockerfile|pseudocode)$/i
/** Code keeps its lines, its language, and nothing of the box it was shown in. */
function code(el: HTMLElement) {
  const put = (at: Element, text: string, lang: string) => {
    const kind = diagramKind(text, lang), l = lang.toLowerCase().replace('c++', 'cpp').replace(/^py$/, 'python').replace(/^js$/, 'javascript').replace(/^ts$/, 'typescript').replace(/^(sh|zsh|shell)$/, 'bash').replace(/^c#$/, 'csharp').replace(/^(text|plain|pseudocode)$/, 'plaintext')
    swap(at, kind ? diagram(kind, text) : `<pre><code${l ? ` class="language-${esc(l)}"` : ''}>${esc(lastly(text))}</code></pre>`)
  }
  const said = (x: Element) => { for (const c of [x, ...x.querySelectorAll('code, [class*=language-], [data-language]')]) { const m = (c.getAttribute('class') ?? '').match(/(?:language|lang|highlight-source|brush)[-:]\s?([\w+#-]+)/i)?.[1] ?? c.getAttribute('data-language'); if (m) return m } return '' }
  const linesOf = (x: Element) => { const c = x.cloneNode(true) as Element; c.querySelectorAll('br').forEach(b => b.replaceWith('\n')); return c.textContent ?? '' }
  el.querySelectorAll('.cm-editor, .CodeMirror, .monaco-editor').forEach(x => { const rows = [...x.querySelectorAll('.cm-line, .CodeMirror-line, .view-line')]; if (rows.length) put(x.closest('pre') ?? x, rows.map(linesOf).join('\n'), said(x.closest('pre') ?? x)) })
  el.querySelectorAll('pre').forEach(p => {
    if (!p.isConnected || p.querySelector(':scope > code:only-child') && !p.querySelector('div, button')) { if (p.isConnected) { const t = linesOf(p.querySelector('code')!); put(p, t, said(p)) } return }
    const c = p.querySelector('code'), head = c ? [...p.querySelectorAll('div, span')].filter(d => !d.contains(c) && !c.contains(d)).map(d => d.textContent!.trim()).find(t => LANGS.test(t)) : ''
    put(p, linesOf(c ?? p), said(p) || head || '')
  })
  // Several lines of code in a box of its own, without the usual tag round it.
  el.querySelectorAll('code').forEach(c => { if (!c.closest('pre') && /\n/.test(linesOf(c).trim())) put(c, linesOf(c), said(c)) })
}

/** Drawings, but not the little pictures on buttons. */
function drawings(el: HTMLElement) {
  el.querySelectorAll('svg').forEach(s => {
    if (!s.isConnected || s.closest('button, a, [role=button], [data-latex]') || s.parentElement?.closest('svg')) return
    const box = (s.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number), w = parseFloat(s.style.maxWidth || s.getAttribute('width') || '') || box[2] || 0, h = parseFloat(s.getAttribute('height') ?? '') || box[3] || 0
    if (Math.max(w, h) < 90 && s.querySelectorAll('text, foreignObject').length < 2) return s.remove()
    const c = s.cloneNode(true) as SVGElement
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    if (box[2] && box[3]) { c.setAttribute('width', String(Math.round(box[2]))); c.setAttribute('height', String(Math.round(box[3]))) }
    c.style.removeProperty('max-width'); c.querySelectorAll('script').forEach(x => x.remove())
    swap(s, drawing(new XMLSerializer().serializeToString(c)))
  })
}

function tasks(el: HTMLElement) {
  el.querySelectorAll('li').forEach(li => {
    const box = li.querySelector<HTMLInputElement>('input[type=checkbox]')
    if (!box || box.closest('li') !== li) return
    li.setAttribute('data-type', 'taskItem'); li.setAttribute('data-checked', String(box.hasAttribute('checked') || box.checked)); li.parentElement?.setAttribute('data-type', 'taskList')
    box.remove()
  })
  el.querySelectorAll('input, label:empty').forEach(x => x.remove())
}

function tables(el: HTMLElement) {
  el.querySelectorAll('table').forEach(t => {
    // Boxes used to lay a page out aren't tables of anything.
    if (t.querySelector('table') || t.rows.length === 1 && t.rows[0].cells.length === 1) { const d = document.createElement('div'); for (const r of t.rows) for (const c of r.cells) { const p = document.createElement('div'); p.append(...c.childNodes); d.append(p) } t.replaceWith(d); return }
    t.querySelectorAll('caption, colgroup').forEach(x => x.remove())
    for (const r of t.rows) for (const c of r.cells) {
      const side = c.getAttribute('align') ?? c.style.textAlign, span = [c.colSpan, c.rowSpan]
      for (const a of [...c.attributes]) c.removeAttribute(a.name)
      if (span[0] > 1) c.colSpan = span[0]
      if (span[1] > 1) c.rowSpan = span[1]
      if (/center|right/.test(side)) { if (!c.querySelector('p, ul, ol, pre, div')) { const p = document.createElement('p'); p.append(...c.childNodes); c.append(p) } c.querySelectorAll('p').forEach(p => { p.style.textAlign = side.trim() }) }
    }
    // A first row all in bold is the heading in everything but name.
    const top = t.rows[0]
    if (top && !t.querySelector('th') && t.rows.length > 1 && [...top.cells].every(c => { const s = c.textContent!.trim(), b = c.querySelector('b, strong'); return s && b?.textContent!.trim() === s })) for (const c of [...top.cells]) { const th = document.createElement('th'); th.append(...c.childNodes); th.querySelectorAll('b, strong').forEach(b => b.replaceWith(...b.childNodes)); c.replaceWith(th) }
  })
}

function pictures(el: HTMLElement) {
  el.querySelectorAll('img').forEach(i => {
    const src = i.getAttribute('src') ?? '', w = +(i.getAttribute('width') ?? 0), alt = (i.getAttribute('alt') ?? '').trim()
    if (i.closest('a') && w && w < 40 || w && w <= 24 || !/^(https?:|data:image\/)/i.test(src) || /favicon|google\.com\/s2/.test(src)) return i.remove()
    const f = document.createElement('figure'), a = i.closest('a')
    f.dataset.src = src
    if (alt && !/^(uploaded|generated|output) image$|^image$/i.test(alt) && !/\.(png|jpe?g|webp|gif)$/i.test(alt)) { const c = document.createElement('figcaption'); c.textContent = alt.slice(0, 160); f.append(c) }
    // A picture can't sit inside a sentence, so it goes just after the paragraph it was in.
    const host = (a ?? i).closest('p, li, h1, h2, h3, h4'), box = i.closest('figure')
    if (box) { const cap = box.querySelector('figcaption')?.textContent?.trim(); if (cap) { f.replaceChildren(); const c = document.createElement('figcaption'); c.textContent = cap; f.append(c) } box.replaceWith(f) }
    else if (host && host.textContent!.trim()) { i.remove(); if (host.localName === 'li') host.append(f); else host.after(f) } else (host ?? a ?? i).replaceWith(f)
  })
}

function links(el: HTMLElement) {
  el.querySelectorAll('a').forEach(a => {
    const href = a.getAttribute('href') ?? ''
    // The small pills that name a source sometimes add how many more there are, as in "Wikipedia+2".
    if (a.children.length > 1) a.querySelectorAll('span').forEach(s => { if (/^\+\d+$/.test(s.textContent!.trim())) s.remove() })
    if (!/^(https?:|mailto:)/i.test(href) || !a.textContent!.trim()) return a.replaceWith(...a.childNodes)
    for (const x of [...a.attributes]) a.removeAttribute(x.name)
    a.setAttribute('href', href.replace(/([?&])utm_[a-z]+=[^&#]*&?/g, '$1').replace(/[?&]($|#)/, '$1'))
  })
}

function folds(el: HTMLElement) {
  el.querySelectorAll('details').forEach(d => {
    const s = d.querySelector(':scope > summary') ?? document.createElement('summary'), body = document.createElement('div')
    s.remove(); body.dataset.type = 'detailsContent'; body.append(...d.childNodes)
    if (!body.childNodes.length) body.append(document.createElement('p'))
    d.replaceChildren(s, body)
  })
  el.querySelectorAll('dt').forEach(x => { const p = document.createElement('p'), b = document.createElement('strong'); b.append(...x.childNodes); p.append(b); x.replaceWith(p) })
  el.querySelectorAll('dd').forEach(x => { const p = document.createElement('div'); p.append(...x.childNodes); x.replaceWith(p) })
}

/** Lists written straight inside another list belong to the item above them. */
function lists(el: HTMLElement) {
  el.querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol').forEach(l => { const up = l.previousElementSibling; if (up?.localName === 'li') up.append(l) })
}

/** Bold and italic given by style rather than by tag. Colours and fonts of the other page are left behind. */
function looks(el: HTMLElement) {
  // Google Docs wraps everything in a bold tag that isn't bold.
  el.querySelectorAll('b[id^=docs-internal]').forEach(b => b.replaceWith(...b.childNodes))
  el.querySelectorAll<HTMLElement>('[style]').forEach(x => {
    const s = x.style, wrap: string[] = [], align = /^(center|right)$/.test(s.textAlign) && /^(p|h[1-6])$/.test(x.localName) ? s.textAlign : ''
    if (/^(span|font|a)$/.test(x.localName)) {
      if (+s.fontWeight >= 600 || /bold/.test(s.fontWeight)) { if (!x.closest('b, strong, h1, h2, h3, h4, h5, h6, th')) wrap.push('strong') }
      if (s.fontStyle === 'italic' && !x.closest('i, em')) wrap.push('em')
      if (/line-through/.test(s.textDecoration || s.textDecorationLine)) wrap.push('s')
      if (/underline/.test(s.textDecoration || s.textDecorationLine) && x.localName !== 'a' && !x.closest('a')) wrap.push('u')
      if (s.verticalAlign === 'super') wrap.push('sup'); else if (s.verticalAlign === 'sub') wrap.push('sub')
    }
    x.removeAttribute('style')
    if (align) x.style.textAlign = align
    for (const t of wrap) { const w = document.createElement(t); w.append(...x.childNodes); x.append(w) }
  })
  el.querySelectorAll('font, big, small, center').forEach(b => b.replaceWith(...b.childNodes))
}

/** Formulas that reached the page as raw LaTeX, and the citation codes. */
function words(el: HTMLElement) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), all: Text[] = []
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!(n as Text).parentElement?.closest('pre, code, [data-latex], [data-diagram]')) all.push(n as Text)
  for (const t of all) {
    const was = t.data, now = unjunk(was)
    if (!/\\\(|\\\[|\$/.test(now)) { if (now !== was) t.data = now; continue }
    const kept: string[] = [], hold = (h: string) => { kept.push(h); return `\uE102${kept.length - 1}\uE101` }
    const s = now.replace(/\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g, (_, a, b) => hold(block(a ?? b))).replace(/\\\(([\s\S]+?)\\\)/g, (_, a) => hold(inline(a))).replace(DOLLAR, (all, a) => (mathy(a) ? hold(inline(a)) : all))
    if (kept.length) swap(t as unknown as Element, esc(s).replace(/\uE102(\d+)\uE101/g, (_, i) => kept[+i])); else if (now !== was) t.data = now
  }
  // A display formula inside a paragraph splits it in two.
  el.querySelectorAll('p [data-type=block-math], h1 [data-type=block-math], h2 [data-type=block-math], h3 [data-type=block-math]').forEach(m => {
    const p = m.closest('p, h1, h2, h3')!, tail = p.cloneNode(false) as Element
    while (m.nextSibling) tail.append(m.nextSibling)
    p.after(m, tail)
  })
}

/* ---------- formulas from MathML ---------- */

const NAMED = /^(arc)?(sin|cos|tan|cot|sec|csc)h?$|^(log|ln|lg|exp|min|max|sup|inf|lim|det|dim|gcd|deg|ker|arg|Pr|mod)$/
const SIGNS: Record<string, string> = { '−': '-', '\u2061': '', '\u2062': '', '\u2063': '', '\u2064': '', '′': "'", '″': "''", '…': '\\ldots ', '⋯': '\\cdots ', '⋮': '\\vdots ', '⋱': '\\ddots ', '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∞': '\\infty ', '→': '\\to ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '↔': '\\leftrightarrow ', '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '∈': '\\in ', '∉': '\\notin ', '⊆': '\\subseteq ', '⊂': '\\subset ', '∪': '\\cup ', '∩': '\\cap ', '∅': '\\emptyset ', '∀': '\\forall ', '∃': '\\exists ', '¬': '\\neg ', '∧': '\\land ', '∨': '\\lor ', '⊕': '\\oplus ', '·': '\\cdot ', '⋅': '\\cdot ', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '√': '\\surd ', '≈': '\\approx ', '≡': '\\equiv ', '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ', '{': '\\{', '}': '\\}', '%': '\\%', '&': '\\&', '#': '\\#', '\u00A0': '~' }
const OVER: Record<string, string> = { '¯': 'overline', '‾': 'overline', '―': 'overline', '_': 'overline', '^': 'hat', 'ˆ': 'hat', '~': 'tilde', '˜': 'tilde', '→': 'vec', '˙': 'dot', '¨': 'ddot', '⏞': 'overbrace' }
/** Pages that show formulas without their source, such as MathJax ones, still carry them as MathML. */
export function texOf(m: Element): string {
  const kids = [...m.children], all = () => kids.map(texOf).join(''), one = (i: number) => (kids[i] ? texOf(kids[i]) : ''), own = (m.textContent ?? '').trim()
  const g = (s: string) => `{${s.trim()}}`, base = (i: number) => { const s = one(i); return s.trim().length > 1 && !/^\\[a-zA-Z]+\s*$|^\\operatorname\{\w+\}$/.test(s.trim()) ? g(s) : s }
  const sign = (s: string) => SIGNS[s] ?? [...s].map(c => SIGNS[c] ?? c).join('')
  switch (m.localName) {
    case 'annotation': case 'annotation-xml': case 'mphantom': case 'none': return ''
    case 'mi': return own.length > 1 ? (NAMED.test(own) ? `\\${own} ` : `\\text{${own}}`) : m.getAttribute('mathvariant') === 'bold' ? `\\mathbf{${own}}` : m.getAttribute('mathvariant') === 'double-struck' ? `\\mathbb{${own}}` : sign(own)
    case 'mn': return own
    case 'mo': return NAMED.test(own) ? `\\${own} ` : own.length > 1 && /^[a-z]+$/i.test(own) ? `\\text{ ${own} }` : sign(own)
    case 'mtext': case 'ms': return own ? `\\text{${(m.textContent ?? '').replace(/\u00A0/g, ' ')}}` : '\\ '
    case 'mspace': return /[1-9]/.test(m.getAttribute('width') ?? '') ? '\\ ' : ''
    case 'mfrac': return /^0(\D|$)/.test(m.getAttribute('linethickness') ?? '') ? `{${one(0)}\\atop ${one(1)}}` : `\\frac${g(one(0))}${g(one(1))}`
    case 'msqrt': return `\\sqrt${g(all())}`
    case 'mroot': return `\\sqrt[${one(1).trim()}]${g(one(0))}`
    case 'msup': return `${base(0)}^${g(one(1))}`
    case 'msub': return `${base(0)}_${g(one(1))}`
    case 'msubsup': return `${base(0)}_${g(one(1))}^${g(one(2))}`
    case 'mover': { const s = kids[1]?.textContent?.trim() ?? '', k = OVER[s]; return k ? `\\${k === 'hat' && one(0).trim().length > 1 ? 'widehat' : k}${g(one(0))}` : /sum|prod|int|lim|bigcup|bigcap/.test(one(0)) ? `${one(0)}^${g(one(1))}` : `\\overset${g(one(1))}${g(one(0))}` }
    case 'munder': return /\\(sum|prod|int|lim|min|max|sup|inf)|bigcup|bigcap|[⋃⋂]/.test(one(0)) ? `${one(0)}_${g(one(1))}` : /^[_¯̲]$/.test(kids[1]?.textContent?.trim() ?? '') ? `\\underline${g(one(0))}` : `\\underset${g(one(1))}${g(one(0))}`
    case 'munderover': return `${one(0)}_${g(one(1))}^${g(one(2))}`
    case 'mfenced': return `\\left${sign(m.getAttribute('open') ?? '(') || '.'}${kids.map(texOf).join(m.getAttribute('separators') === '' ? '' : ',')}\\right${sign(m.getAttribute('close') ?? ')') || '.'}`
    case 'menclose': return /box|roundedbox/.test(m.getAttribute('notation') ?? '') ? `\\boxed${g(all())}` : `\\cancel${g(all())}`
    case 'mtable': {
      const rows = kids.map(r => [...r.children].filter(c => c.localName === 'mtd' || r.localName === 'mlabeledtr').map(texOf).join(' & ')).join(' \\\\ '), lone = m.previousElementSibling?.textContent?.trim() === '{' && !m.nextElementSibling?.textContent?.trim()
      return lone ? `\\begin{array}{ll}${rows}\\end{array}\\right.` : `\\begin{${/right\s+left/.test(m.getAttribute('columnalign') ?? '') ? 'aligned' : 'matrix'}}${rows}\\end{${/right\s+left/.test(m.getAttribute('columnalign') ?? '') ? 'aligned' : 'matrix'}}`
    }
    case 'mrow': case 'mstyle': case 'mpadded': case 'math': case 'semantics': case 'mtd': case 'mtr': default: {
      // A brace with nothing to close it, as before the cases of a function.
      const s = all()
      return /^\\\{(?=\\begin\{array\})/.test(s) ? s.replace(/^\\\{/, '\\left\\{') : kids.length ? s : sign(own)
    }
  }
}

/* ---------- one long answer as several notes ---------- */

export interface Section { title: string; content: JSONContent[]; kids: Section[] }
const said = (n: JSONContent): string => n.text ?? (n.attrs?.latex as string | undefined) ?? (n.content ?? []).map(said).join('')
/** A line standing alone in bold is a heading in all but name. */
const headed = (n: JSONContent, next?: JSONContent): number => {
  if (n.type === 'heading') return n.attrs?.level ?? 1
  if (n.type !== 'paragraph' || !n.content?.length || !next || next.type === 'paragraph' && headed(next)) return 0
  const t = said(n).trim()
  return t && t.length < 90 && n.content.every(c => c.marks?.some(m => m.type === 'bold') || !(c.text ?? 'x').trim()) ? 7 : 0
}
/**
 * Cut an answer up by its headings: what each heading leads becomes a note of
 * its own, hanging from the one above it. Null when there is nothing to cut.
 */
export function sections(doc: JSONContent): Section | null {
  const all = (doc.content ?? []).filter((n, i, l) => !(n.type === 'border' && (!i || i === l.length - 1 || headed(l[i + 1], l[i + 2])))), root: Section = { title: '', content: [], kids: [] }
  const levels = all.map((n, i) => headed(n, all[i + 1])), used = [...new Set(levels.filter(Boolean))].sort((a, b) => a - b)
  if (!used.length) return null
  const path: { level: number; s: Section }[] = [{ level: 0, s: root }]
  all.forEach((n, i) => {
    const l = levels[i]
    if (!l) { path[path.length - 1].s.content.push(n); return }
    while (path[path.length - 1].level >= l) path.pop()
    const s: Section = { title: said(n).trim(), content: [n.type === 'heading' ? n : { type: 'heading', attrs: { level: 3 }, content: n.content!.map(c => ({ ...c, marks: c.marks?.filter(m => m.type !== 'bold') })) }], kids: [] }
    path[path.length - 1].s.kids.push(s); path.push({ level: l, s })
  })
  // One heading over everything is the title of the whole, not a part of it.
  let top = root
  if (root.kids.length === 1 && !root.content.some(n => said(n).trim())) top = root.kids[0]
  const count = (s: Section): number => 1 + s.kids.reduce((a, k) => a + count(k), 0)
  return top.kids.length > 1 || (top.kids.length && top.content.some(n => said(n).trim().length > 30)) ? (count(top) > 1 ? top : null) : null
}
export const sectionCount = (s: Section): number => (s.content.some(n => said(n).trim() || n.type !== 'paragraph') ? 1 : 0) + s.kids.reduce((a, k) => a + sectionCount(k), 0)
