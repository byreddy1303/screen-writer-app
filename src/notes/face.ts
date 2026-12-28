import { Editor } from '@tiptap/core'
import { PDFDocument } from 'pdf-lib'
import { blocks, type Host } from '../app/blocks'
import { native } from '../app/native'
import { h } from '../app/ui'
import { clothsIn, cutOut } from '../app/cloths'
import { asUrl, partsOf, worn } from '../app/wear'
import type { Artist, Doc } from '../pages/document'
import type { Drop } from './carry'
import { files } from '../platform/kv'
import { ACROSS, pinsOf, type Board, type Pin } from './graph'
import { dress, settingOf, type Setting } from './onpage'
import { NoteSlide, type Hand } from './slide'

const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
/** Drawings take a moment, the first of them longest, and there may be many at once. A picture that a website won't hand over isn't waited for so long. */
async function arrived(el: HTMLElement) { for (let i = 0; i < 900 && (el.querySelector('.diagram.coming') || (i < 160 && el.querySelector('.coming'))); i++) await pause(50) }
/** The woven edges are pictures the live page has made for itself, so a copy of a note has to be given them. */
const edges = () => { const live = getComputedStyle(document.documentElement); return `:root,.faced{${['--edge-m', '--edge-m-size', '--edge-v', '--edge-v-size', '--bead'].map(v => `${v}:${live.getPropertyValue(v)}`).join(';')}}` }
/** So much is printed at a time: a hundred slides of notes with their pictures in one piece could be more than a page can hold, and if one part fails the rest are still there. */
const AT_ONCE = 12, AS_LONG = 16e6

/** What is needed to show a note slide somewhere else: its own page, with nothing on it that is only there to be pressed. */
/** `u` is how large a unit of its board is drawn. */
interface Copy { html: string; w: number; h: number; u: number }

/**
 * Lays note slides out where nobody sees them, exactly as they are on the desk,
 * for small pictures at the side, for PDFs and for files. Real words go into a
 * PDF wherever the Mac can print them; elsewhere it is a picture. What is typed
 * on a page of paper comes out by itself, with nothing behind it, to be laid
 * over the paper.
 */
export class Press implements Artist {
  private sheets: Promise<{ faces: string[]; rest: string }> | null = null
  private urls = new Map<string, Promise<string | null>>()
  private done = new Map<string, { of: unknown; pins: string; copy: Promise<Copy> }>()
  constructor(private doc: Doc) {}
  private picture = (src: string) => { let u = this.urls.get(src); if (!u) this.urls.set(src, (u = files.get(src).then(b => (b ? URL.createObjectURL(b) : null)).catch(() => null))); return u }
  /** The reader's styles. They are fetched, since this may be asked for from a page that has others. */
  private styles() {
    return (this.sheets ??= partsOf(['faces.css', 'sheet.css']).then(l => {
      // Typefaces have to belong to the page itself before anything laid out in it can use them.
      if (!document.querySelector('link[href="sheet.css"]')) document.head.append(h('style', {}, l.faces.join('\n')))
      return l
    }))
  }

  /** How typing sits on a page of paper. A white slide has nothing to keep to. */
  private setting(key: string): Setting | null { const p = this.doc.page(key); return p.about || !p.paper ? null : settingOf(p.paper, p.own, p.w) }
  /** A note slide as plain HTML with its pictures inside it, at its own size in page units. */
  private copy(key: string): Promise<Copy> {
    const { doc } = this, b = doc.boardOf(key), set = this.setting(key), pins = set ? [] : pinsOf(doc.notesOf(doc.slideOf(key)).map(k => doc.boardOf(k))), had = this.done.get(key), mark = JSON.stringify([pins, set, doc.page(key).h])
    if (had && had.of === b && had.pins === mark) return had.copy
    const copy = this.lay(key, pins)
    this.done.set(key, { of: b, pins: mark, copy })
    return copy
  }
  private async lay(key: string, pins: Pin[]): Promise<Copy> {
    const { doc } = this, p = doc.page(key), u = p.own.w / ACROSS, size = { w: p.w, h: p.h }, waits: Promise<unknown>[] = [], set = this.setting(key)
    // Set apart from the page's own styles, so that it comes out the same whichever page asks for it.
    const apart = h('div', { style: 'position:fixed;left:-30000px;top:0', 'aria-hidden': 'true' }), root = apart.attachShadow({ mode: 'open' }), css = new CSSStyleSheet(), el = h('section', { class: 'sheet noted', style: `width:${p.w}px;height:${p.h}px` })
    css.replaceSync((await this.styles()).rest); root.adoptedStyleSheets = [css]; root.append(el); document.body.append(apart)
    const host: Host = { white: true, openDoc() {}, editMath() {}, takePen() {}, borderMenu() {}, picture: src => { const url = this.picture(src); waits.push(url); return url } }
    const hand: Hand = {
      boardOf: k => doc.boardOf(k), scaleOf: () => u, picked: () => ({ cards: new Set(), line: null }), pins: () => pins, setting: () => set, list: false, still: true, quiet() {}, press() {},
      editor: () => ({ extensions: blocks(host, () => '') }) as Partial<ConstructorParameters<typeof Editor>[0]>,
    }
    const s = new NoteSlide(key, el, hand)
    s.fit(p.own, p.shift ?? { x: 0, y: 0 }, 1)
    try {
      await Promise.all(waits); await document.fonts.ready
      await arrived(el)
      await Promise.all([...el.querySelectorAll('img')].map(i => (i.src && !i.complete ? new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 5000) }) : null)))
      s.draw()
      const out = el.cloneNode(true) as HTMLElement, was = [...el.querySelectorAll<HTMLImageElement>('img')], ticks = [...el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')], words = [...el.querySelectorAll<HTMLInputElement>('input.caption')]
      out.removeAttribute('style'); out.querySelectorAll('.port, .edge, .fold:not(.shut), .grip, .does, .hint, .guides, .ProseMirror-separator, .ProseMirror-gapcursor, .hit').forEach(x => x.remove())
      out.querySelectorAll('input[type=checkbox]').forEach((x, i) => x.toggleAttribute('checked', ticks[i].checked))
      for (const [i, img] of [...out.querySelectorAll('img')].entries()) img.src = was[i].src ? await fetch(was[i].src).then(r => r.blob()).then(asUrl).catch(() => '') : ''
      out.querySelectorAll('input.caption').forEach((x, i) => { const v = words[i].value.trim(); if (v) { const c = h('figcaption'); c.textContent = v; x.replaceWith(c) } else x.remove() })
      out.querySelectorAll('[contenteditable], [tabindex]').forEach(x => { x.removeAttribute('contenteditable'); x.removeAttribute('tabindex') })
      out.querySelectorAll('.card[hidden]').forEach(x => x.remove())
      out.style.cssText = `width:${size.w}px;height:${size.h}px`; if (set) dress(out, set)
      return { u, html: new XMLSerializer().serializeToString(out), ...size }
    } finally { s.destroy(); apart.remove() }
  }

  async html(key: string) { return (await this.copy(key)).html }
  async sheet(title: string, parts: string[]) { return sheetOf(title, parts, await clothsIn(parts.join(''))) }

  /* ---------- as a picture ---------- */

  /** The styles, with only the typefaces that this slide uses, all written out inside. */
  private async css(html: string): Promise<string> { const { faces, rest } = await this.styles(); return (await worn(faces, html)) + rest + edges() + (await clothsIn(html)) }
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

  /** A note slide laid out where nobody sees it, to be measured. */
  private async lie(key: string, b: Board) {
    let now = b
    const { doc } = this, p = doc.page(key), set = this.setting(key), apart = h('div', { style: 'position:fixed;left:-30000px;top:0', 'aria-hidden': 'true' }), root = apart.attachShadow({ mode: 'open' }), css = new CSSStyleSheet(), el = h('section', { class: 'sheet noted', style: `width:${p.w}px;height:${p.h}px` })
    css.replaceSync((await this.styles()).rest); root.adoptedStyleSheets = [css]; root.append(el); document.body.append(apart)
    const host: Host = { white: true, openDoc() {}, editMath() {}, takePen() {}, borderMenu() {}, picture: this.picture }
    const s: NoteSlide = new NoteSlide(key, el, { boardOf: () => now, scaleOf: () => 1, picked: () => ({ cards: new Set(), line: null }), pins: () => [], setting: () => set, list: false, still: true, quiet: (_k, x) => { now = x }, press() {}, editor: () => ({ extensions: blocks(host, () => '') }) as Partial<ConstructorParameters<typeof Editor>[0]> })
    s.fit({ w: ACROSS, h: ACROSS }, { x: 0, y: 0 }, 1)
    await document.fonts.ready; await arrived(el)
    await Promise.all([...el.querySelectorAll('img')].map(i => (i.src && !i.complete ? new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 5000) }) : null)))
    return { s, el, board: () => now, done: () => { s.destroy(); apart.remove() } }
  }
  /** Find out how tall everything really is on a note slide that has been changed, such as one with all its notes opened, and make room for it. */
  async settle(key: string, b: Board): Promise<Board> {
    const { s, board, done } = await this.lie(key, b)
    try {
      for (let i = 0; i < 6; i++) { const was = board(); s.settle(); s.draw(); if (board() === was) break }
      return board()
    } finally { done() }
  }
  /** Answers folded away on one of these are open on the other. How far down that moves what lies under each, in each note. */
  async drops(key: string, shut: Board, open: Board): Promise<Map<string, Drop[]>> {
    const a = await this.lie(key, shut), b = await this.lie(key, open), out = new Map<string, Drop[]>(), all = (e?: Element | null) => [...(e?.querySelectorAll('[data-type=details]') ?? [])], tall = (e: Element) => e.getBoundingClientRect().height
    try {
      for (const { id } of shut.cards) {
        const [x, y] = [a, b].map(l => l.el.querySelector(`[data-card="${CSS.escape(id)}"]`)), was = all(x), now = all(y), l: Drop[] = []
        if (!x || was.length !== now.length) continue
        // One inside another that is shut can't be seen yet, and comes with it.
        was.forEach((d, i) => { const by = tall(now[i]) - tall(d); if (!d.classList.contains('is-open') && !d.parentElement!.closest('[data-type=details]:not(.is-open)') && by > 0) l.push({ y: d.getBoundingClientRect().bottom - x.getBoundingClientRect().top, by }) })
        if (l.length) out.set(id, l)
      }
      return out
    } finally { a.done(); b.done() }
  }

  /* ---------- as real words ---------- */

  /** Print note slides as they are, one to a page, or what is typed on pages of paper with nothing behind it. Given back a few at a time, without any that couldn't be printed. */
  async *print(keys: string[], scale = 1): AsyncGenerator<{ keys: string[]; bytes: Uint8Array }> {
    if (!native.canPrint) return
    let some: string[] = [], list: Copy[] = [], long = 0
    const out = async () => { const mine = some, l = list; some = []; list = []; long = 0; const bytes = mine.length ? await this.press_(l, scale, !!this.setting(mine[0])).catch(() => null) : null; return bytes && { keys: mine, bytes } }
    for (const k of keys) {
      const c = await this.copy(k)
      if (some.length && (some.length >= AT_ONCE || long + c.html.length > AS_LONG)) { const b = await out(); if (b) yield b }
      some.push(k); list.push(c); long += c.html.length
    }
    const b = await out(); if (b) yield b
  }
  private async press_(list: Copy[], scale: number, clear: boolean): Promise<Uint8Array> {
    // Paper is cut where things were laid out, not where they are drawn. So nothing may be drawn smaller than that: such a page is printed larger, and brought to its size afterwards.
    const k = scale * (96 / 72), up = list.map(c => Math.max(1, 1 / (c.u * k)))
    const page = `<!doctype html><html lang="en" class="plainly"><meta charset="utf-8"><base href="${new URL('.', location.href).href}"><link rel="stylesheet" href="faces.css"><link rel="stylesheet" href="sheet.css"><style>${list.map((c, i) => `@page n${i}{size:${(c.w * scale * up[i]).toFixed(2)}pt ${(c.h * scale * up[i]).toFixed(2)}pt;margin:0}`).join('')}
      html,body{background:${clear ? 'none' : '#fff'}!important;margin:0;padding:0;min-height:0} .leafed{break-after:page;break-inside:avoid;overflow:hidden;position:relative} .leafed:last-child{break-after:auto} .leafed>.sheet{box-shadow:none!important;display:block!important;transform-origin:0 0;transform:scale(var(--k))} .card{box-shadow:none!important;outline:1px solid color-mix(in srgb,var(--c) 30%,#fff)} .card.wordy{outline:0}${edges()}${await clothsIn(list.map(c => c.html).join(''))}</style>
      <body>${list.map((c, i) => `<div class="leafed" style="page:n${i};--k:${k * up[i]};width:${(c.w * k * up[i]).toFixed(2)}px;height:${(c.h * k * up[i] - 0.5).toFixed(2)}px">${cutOut(c.html)}</div>`).join('')}</body></html>`
    // The bytes belong to the window around this one, and pdf-lib only takes its own.
    const bytes = new Uint8Array(await native.printPdf(page))
    if (up.every(x => x === 1)) return bytes
    const pdf = await PDFDocument.load(bytes)
    pdf.getPages().forEach((p, i) => { const x = 1 / (up[i] ?? 1); p.scale(x, x) })
    return pdf.save()
  }
}

/** Loose notes one after another on A4, in two columns. */
export function sheetOf(title: string, parts: string[], cloths = '') {
  return `<!doctype html><html lang="en" class="plainly"><meta charset="utf-8"><base href="${new URL('.', location.href).href}"><title>${title.replace(/</g, '&lt;')}</title><link rel="stylesheet" href="faces.css"><link rel="stylesheet" href="sheet.css"><style>@page{size:A4;margin:14mm 13mm 15mm}
    html,body{background:#fff!important;min-height:0;margin:0;color:#1b2142} h1{font:600 24px/1.25 var(--book);margin:0 0 14px} .ones{columns:2;column-gap:16px} .one{break-inside:avoid;margin:0 0 14px} .one .card{position:relative;box-shadow:none!important;outline:1px solid color-mix(in srgb,var(--c) 30%,#fff);width:auto!important} .one small{display:block;text-align:right;color:#59617d;font-size:12.5px;padding-top:3px} .one .card .tiptap{font-size:15px} .from{column-span:all;font:600 16px/1.3 var(--book);margin:14px 0 10px;padding-bottom:4px;border-bottom:1.5px solid #cfd6e2}${cloths}</style>
    <body><h1>${title.replace(/</g, '&lt;')}</h1><div class="ones noted">${cutOut(parts.join(''))}</div></body></html>`
}
