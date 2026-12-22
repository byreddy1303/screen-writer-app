import { Editor } from '@tiptap/core'
import { blocks, type Host } from '../app/blocks'
import { native } from '../app/native'
import { h } from '../app/ui'
import type { Artist, Doc } from '../pages/document'
import { files } from '../platform/kv'
import { ACROSS, pinsOf, type Board, type Pin } from './graph'
import { NoteSlide, type Hand } from './slide'

const asUrl = (b: Blob) => new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b) })
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** What is needed to show a note slide somewhere else: its own page, with nothing on it that is only there to be pressed. */
interface Copy { html: string; w: number; h: number }

/**
 * Lays note slides out where nobody sees them, exactly as they are on the desk,
 * for small pictures at the side, for PDFs and for files. Real words go into a
 * PDF wherever the Mac can print them; elsewhere it is a picture.
 */
export class Press implements Artist {
  private sheets: Promise<{ faces: string[]; rest: string }> | null = null
  private fonts = new Map<string, Promise<string>>()
  private urls = new Map<string, Promise<string | null>>()
  private done = new Map<string, { of: unknown; pins: string; copy: Promise<Copy> }>()
  constructor(private doc: Doc) {}
  private picture = (src: string) => { let u = this.urls.get(src); if (!u) this.urls.set(src, (u = files.get(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); return u }
  /** The reader's styles. They are fetched, since this may be asked for from a page that has others. */
  private styles() {
    return (this.sheets ??= Promise.all(['faces.css', 'sheet.css'].map(f => fetch(f).then(r => r.text()))).then(l => {
      const all = l.join('\n'), faces = all.match(/@font-face\s*\{[^}]*\}/g) ?? []
      // Typefaces have to belong to the page itself before anything laid out in it can use them.
      if (!document.querySelector('link[href="sheet.css"]')) document.head.append(h('style', {}, faces.join('\n')))
      return { faces, rest: all.replace(/@font-face\s*\{[^}]*\}/g, '') }
    }))
  }

  /** A note slide as plain HTML with its pictures inside it, at its own size in page units. */
  private copy(key: string): Promise<Copy> {
    const { doc } = this, b = doc.boardOf(key), pins = pinsOf(doc.notesOf(doc.slideOf(key)).map(k => doc.boardOf(k))), had = this.done.get(key), mark = JSON.stringify(pins)
    if (had && had.of === b && had.pins === mark) return had.copy
    const copy = this.lay(key, pins)
    this.done.set(key, { of: b, pins: mark, copy })
    return copy
  }
  private async lay(key: string, pins: Pin[]): Promise<Copy> {
    const { doc } = this, p = doc.page(key), u = p.own.w / ACROSS, size = { w: p.w, h: p.h }, waits: Promise<unknown>[] = []
    // Set apart from the page's own styles, so that it comes out the same whichever page asks for it.
    const apart = h('div', { style: 'position:fixed;left:-30000px;top:0', 'aria-hidden': 'true' }), root = apart.attachShadow({ mode: 'open' }), css = new CSSStyleSheet(), el = h('section', { class: 'sheet noted', style: `width:${p.w}px;height:${p.h}px` })
    css.replaceSync((await this.styles()).rest); root.adoptedStyleSheets = [css]; root.append(el); document.body.append(apart)
    const host: Host = { white: true, openDoc() {}, editMath() {}, takePen() {}, borderMenu() {}, picture: src => { const url = this.picture(src); waits.push(url); return url } }
    const hand: Hand = {
      boardOf: k => doc.boardOf(k), scaleOf: () => u, picked: () => ({ cards: new Set(), line: null }), pins: () => pins, list: false, quiet() {}, press() {},
      editor: () => ({ extensions: blocks(host, () => '') }) as Partial<ConstructorParameters<typeof Editor>[0]>,
    }
    const s = new NoteSlide(key, el, hand)
    s.fit(p.own, p.shift ?? { x: 0, y: 0 }, 1)
    try {
      await Promise.all(waits); await document.fonts.ready
      // Drawings take a moment, the first of them longest.
      for (let i = 0; i < 160 && el.querySelector('.coming'); i++) await pause(50)
      await Promise.all([...el.querySelectorAll('img')].map(i => (i.src && !i.complete ? new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 5000) }) : null)))
      s.draw()
      const out = el.cloneNode(true) as HTMLElement, was = [...el.querySelectorAll<HTMLImageElement>('img')], ticks = [...el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')], words = [...el.querySelectorAll<HTMLInputElement>('input.caption')]
      out.removeAttribute('style'); out.querySelectorAll('.port, .edge, .fold:not(.shut), .grip, .does, .hint, .guides, .ProseMirror-separator, .ProseMirror-gapcursor, .hit').forEach(x => x.remove())
      out.querySelectorAll('input[type=checkbox]').forEach((x, i) => x.toggleAttribute('checked', ticks[i].checked))
      for (const [i, img] of [...out.querySelectorAll('img')].entries()) img.src = was[i].src ? await fetch(was[i].src).then(r => r.blob()).then(asUrl).catch(() => '') : ''
      out.querySelectorAll('input.caption').forEach((x, i) => { const v = words[i].value.trim(); if (v) { const c = h('figcaption'); c.textContent = v; x.replaceWith(c) } else x.remove() })
      out.querySelectorAll('[contenteditable], [tabindex]').forEach(x => { x.removeAttribute('contenteditable'); x.removeAttribute('tabindex') })
      out.querySelectorAll('.card[hidden]').forEach(x => x.remove()); out.querySelectorAll('[data-type=details]').forEach(x => x.classList.add('is-open')); out.querySelectorAll('[data-type=detailsContent]').forEach(x => x.removeAttribute('hidden'))
      out.style.cssText = `width:${size.w}px;height:${size.h}px`
      return { html: new XMLSerializer().serializeToString(out), ...size }
    } finally { s.destroy(); apart.remove() }
  }

  async html(key: string) { return (await this.copy(key)).html }
  sheet(title: string, parts: string[]) {
    return `<!doctype html><html lang="en" class="plainly"><meta charset="utf-8"><base href="${new URL('.', location.href).href}"><title>${title.replace(/</g, '&lt;')}</title><link rel="stylesheet" href="faces.css"><link rel="stylesheet" href="sheet.css"><style>@page{size:A4;margin:14mm 13mm 15mm}
      html,body{background:#fff!important;min-height:0;margin:0;color:#1b2142} h1{font:600 24px/1.25 var(--book);margin:0 0 14px} .ones{columns:2;column-gap:16px} .one{break-inside:avoid;margin:0 0 14px} .one .card{position:relative;box-shadow:none!important;outline:1px solid color-mix(in srgb,var(--c) 30%,#fff);width:auto!important} .one small{display:block;text-align:right;color:#59617d;font-size:12.5px;padding-top:3px} .one .card .tiptap{font-size:15px}</style>
      <body><h1>${title.replace(/</g, '&lt;')}</h1><div class="ones noted">${parts.join('')}</div></body></html>`
  }

  /* ---------- as a picture ---------- */

  private file(url: string) { let f = this.fonts.get(url); if (!f) this.fonts.set(url, (f = fetch(url).then(r => r.blob()).then(asUrl).catch(() => ''))); return f }
  /** The styles, with only the typefaces that this slide uses, all written out inside. */
  private async css(html: string): Promise<string> {
    const { faces, rest } = await this.styles(), telugu = /[\u0c00-\u0c7f]/.test(html), low = html.toLowerCase(), kept: string[] = []
    for (const f of faces) {
      const name = f.match(/font-family:\s*["']?([^;"'}]+)/)?.[1].trim() ?? '', te = /U\+0C00/i.test(f), math = /^KaTeX/.test(name)
      const used = math ? low.includes('class="katex') : name === 'Anek Latin Variable' || (te && telugu && /^(anek|tiro)/i.test(name)) || (name === 'Eczar Variable' && /<h[1-3]|<blockquote/.test(html)) || low.includes(name.toLowerCase())
      if (!used || (te && !telugu)) continue
      const url = f.match(/url\(["']?([^)"']+)/)?.[1]
      if (url) kept.push(f.replace(/src:[^;}]+/, `src:url(${await this.file(url)})`))
    }
    return kept.join('') + rest
  }
  async face(key: string, scale: number) { const c = await this.copy(key); return this.picture_(c.html, c.w, c.h, scale) }
  /** Any page written as HTML, drawn as a picture. */
  async picture_(html: string, wide: number, tall: number, scale: number): Promise<OffscreenCanvas | null> {
    const css = await this.css(html), w = Math.max(1, Math.round(wide * scale)), h2 = Math.max(1, Math.round(tall * scale))
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h2}" viewBox="0 0 ${wide} ${tall}"><foreignObject width="${wide}" height="${tall}"><div xmlns="http://www.w3.org/1999/xhtml" class="faced"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${html}</div></foreignObject></svg>`
    const img = new Image()
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    try { await img.decode() } catch { return null }
    // Typefaces inside a picture are read a moment after it says it is ready.
    const canvas = new OffscreenCanvas(w, h2), x = canvas.getContext('2d')!
    x.drawImage(img, 0, 0); await pause(60); x.clearRect(0, 0, w, h2); x.drawImage(img, 0, 0, w, h2)
    return canvas
  }

  /** Find out how tall everything really is on a note slide that has been changed, such as one with all its notes opened, and make room for it. */
  async settle(key: string, b: Board): Promise<Board> {
    let now = b
    const { doc } = this, p = doc.page(key), apart = h('div', { style: 'position:fixed;left:-30000px;top:0', 'aria-hidden': 'true' }), root = apart.attachShadow({ mode: 'open' }), css = new CSSStyleSheet(), el = h('section', { class: 'sheet noted', style: `width:${p.w}px;height:${p.h}px` })
    css.replaceSync((await this.styles()).rest); root.adoptedStyleSheets = [css]; root.append(el); document.body.append(apart)
    const host: Host = { white: true, openDoc() {}, editMath() {}, takePen() {}, borderMenu() {}, picture: this.picture }
    const s: NoteSlide = new NoteSlide(key, el, { boardOf: () => now, scaleOf: () => 1, picked: () => ({ cards: new Set(), line: null }), pins: () => [], list: false, quiet: (_k, x) => { now = x }, press() {}, editor: () => ({ extensions: blocks(host, () => '') }) as Partial<ConstructorParameters<typeof Editor>[0]> })
    s.fit({ w: ACROSS, h: ACROSS }, { x: 0, y: 0 }, 1)
    try {
      await document.fonts.ready; for (let i = 0; i < 160 && el.querySelector('.coming'); i++) await pause(50)
      await Promise.all([...el.querySelectorAll('img')].map(i => (i.src && !i.complete ? new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 5000) }) : null)))
      for (let i = 0; i < 6; i++) { const was = now; s.settle(); s.draw(); if (now === was) break }
      return now
    } finally { s.destroy(); apart.remove() }
  }

  /* ---------- as real words ---------- */

  /** Print note slides as they are, one to a page. Null where nothing here can print. */
  async print(keys: string[], scale = 1): Promise<Uint8Array | null> {
    if (!native.canPrint) return null
    const list = await Promise.all(keys.map(k => this.copy(k))), k = scale * (96 / 72)
    const page = `<!doctype html><html lang="en" class="plainly"><meta charset="utf-8"><base href="${new URL('.', location.href).href}"><link rel="stylesheet" href="faces.css"><link rel="stylesheet" href="sheet.css"><style>${list.map((c, i) => `@page n${i}{size:${(c.w * scale).toFixed(2)}pt ${(c.h * scale).toFixed(2)}pt;margin:0}`).join('')}
      html,body{background:#fff!important;margin:0;padding:0;min-height:0} .leafed{break-after:page;break-inside:avoid;overflow:hidden;position:relative} .leafed:last-child{break-after:auto} .leafed>.sheet{box-shadow:none!important;display:block!important;zoom:${k}} .card{box-shadow:none!important;outline:1px solid color-mix(in srgb,var(--c) 30%,#fff)}</style>
      <body>${list.map((c, i) => `<div class="leafed" style="page:n${i};width:${(c.w * k).toFixed(2)}px;height:${(c.h * k - 0.5).toFixed(2)}px">${c.html}</div>`).join('')}</body></html>`
    // The bytes belong to the window around this one, and pdf-lib only takes its own.
    return new Uint8Array(await native.printPdf(page))
  }
}
