import { PDFDocument } from 'pdf-lib'
import { bounds, textFont, textWidth, union } from '../core/geometry'
import { STILL } from '../core/layers'
import { loadPictures, setPictures } from '../core/paint'
import type { Item, Rect, Stroke, TextItem } from '../core/types'
import type { Placed } from '../export/compose'
import { inkOnPage } from '../export/inkpdf'
import { dated, fileName } from '../platform/library'
import { clock, inOrder, loadSet, loadSheet, nameOf, picture, type SetRec, type SheetRec } from './store'

/** PDF points to one pixel of a sheet. */
const K = 0.75
const words = (text: string, x: number, y: number, size: number, color = '#1b2142', bold = false): Item => ({ id: text + x + y, z: 0, layer: 'page', type: 'text', at: { x, y }, text, size, font: 'sans', color, ...(bold && { bold: true as const }) }) satisfies TextItem
const rule = (x: number, y: number, w: number, size: number, color: string): Item => ({ id: `r${x}${y}`, z: 0, layer: 'page', type: 'stroke', pen: 'ball', kind: 'line', cut: true, color, size, alpha: 1, sim: false, smooth: 0, from: [x, y, x + w, y], pts: [x, y, 0.5, x + w, y, 0.5] }) satisfies Stroke
const flat = (items: readonly Item[]): Placed[] => items.map(item => ({ item, tf: STILL }))

async function page(pdf: PDFDocument, w: number, h: number, placed: Placed[]) {
  const p = pdf.addPage([w * K, h * K])
  await inkOnPage(pdf, p, [1 / K, 0, 0, -1 / K, 0, h], placed)
}

/** Where the time went: each question, longest bar for the longest time. */
async function times(pdf: PDFDocument, title: string, when: string, list: SheetRec[], set: SetRec) {
  const W = 794, top = 150, row = 28, per = Math.ceil(list.length / 2) > 30 ? Math.ceil(list.length / 2) : Math.min(30, list.length), two = list.length > per, most = Math.max(...list.map(s => s.ms)), all = list.reduce((n, s) => n + s.ms, 0)
  // Room for the longest name and time, and the bars have the rest.
  const across = (t: string, bold = false) => textWidth(t, textFont({ size: 15, font: 'sans', bold })), named = Math.max(...list.map(s => across(nameOf(s, set), true))) + 14, timed = named + Math.max(...list.map(s => across(clock(s.ms)))) + 14, wide = (two ? 326 : 682) - timed
  const items: Item[] = [words(title, 56, 44, 24, '#1b2142', true), words(`${when}. ${clock(all)} in all, over ${list.length} questions.`, 56, 84, 15, '#59617d')]
  list.forEach((s, i) => {
    const x = 56 + (i >= per ? 356 : 0), y = top + (i % per) * row, long = (s.ms / most) * wide
    items.push(words(nameOf(s, set), x, y, 15, '#1b2142', true), words(clock(s.ms), x + named, y, 15, '#59617d'))
    if (long > 3) items.push(rule(x + timed, y + 10.5, long, 9, s.n ? '#b0135a' : '#d9a5bd'))
  })
  const foot = top + per * row + 18
  if (list.some(s => !s.n)) items.push(words('Paler bars had nothing written for them.', 56, foot, 13, '#59617d'))
  await page(pdf, W, Math.max(1123, foot + 60), flat(items))
}

/** Every sheet that was written on, a page for each, with where the time went in front. */
export async function roughPdf(id: string, withTimes: boolean): Promise<{ url: string; file: string; pages: number }> {
  const set = await loadSet(id)
  if (!set) throw new Error('Nothing is written yet.')
  setPictures(picture)
  const pdf = await PDFDocument.create(), when = new Date(set.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), list = inOrder(set.sheets), timed = list.filter(s => s.q && s.ms > 1500)
  pdf.setTitle(`Rough work, ${set.title}`)
  if (withTimes && timed.length > 1) await times(pdf, set.title.length > 52 ? `${set.title.slice(0, 50)}…` : set.title, when, timed, set)
  let pages = 0
  for (const s of list) {
    const items = await loadSheet(s.id)
    if (!items.length) continue
    await loadPictures(items)
    const b = items.reduce<Rect | null>((r, i) => union(r, bounds(i)), null)!, m = 40, head = 58, w = Math.max(620, b.w + 2 * m), h = Math.max(420, b.h + head + m), dx = m - b.x + (w - b.w - 2 * m > 0 && b.x > 0 ? Math.min(b.x, w - b.w - 2 * m) * 0.5 : 0), dy = head + 8 - b.y
    const title = [words(nameOf(s, set), m, 16, 18, '#1b2142', true), ...(withTimes && s.ms > 999 ? [words(clock(s.ms), w - m - 66, 18, 15, '#59617d')] : []), rule(m, 48, w - 2 * m, 1, '#cbd6ce')]
    await page(pdf, w, h, [...flat(title), ...items.map(item => ({ item, tf: { s: 1, dx, dy } }))])
    pages++
  }
  if (!pages) throw new Error('Nothing is written yet.')
  return { url: URL.createObjectURL(new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })), file: fileName(dated(`Rough work ${set.title}`.slice(0, 58), new Date(set.updated)), 'pdf'), pages }
}
