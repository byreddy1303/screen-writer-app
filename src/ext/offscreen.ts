import { loadPictures } from '../core/paint'
import { blobOf, drawInk, fitScale, html, judge, picturePdf, stitch, type Shot } from '../export/compose'
import { asInTab, bring, Doc, isNotes, isPdf, keepPdf } from '../pages/document'
import { fileName, loadInk, saveInk } from '../platform/library'
import { roughPdf } from '../rough/pdf'
import type { CaptureSpec, Reply, ToComposer } from './messages'

/**
 * This page is never shown, so Chrome never calls back from requestAnimationFrame
 * here. The PDF reader waits for it before drawing, and a download with
 * highlighter in it would wait for ever.
 */
globalThis.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 0) as unknown as number
globalThis.cancelAnimationFrame = id => clearTimeout(id)

const jobs = new Map<string, Shot[]>()

async function build(shots: Shot[], s: CaptureSpec): Promise<Blob> {
  // Match the screenshots, which follow the real screen scale even when the page is zoomed.
  const scale = fitScale(s.width, s.height, shots[0]?.k ?? s.dpr)
  const base = stitch(shots, s.width, s.height, scale)
  shots.forEach(x => x.image.close())
  await loadPictures(s.placed.map(p => p.item))
  const placed = judge(s.placed, base, scale)
  if (s.format === 'html') {
    return html([{ base, placed, scale, width: s.width }], s.title, s.url)
  }
  drawInk(base.getContext('2d')!, placed, scale)
  return s.format === 'pdf' ? picturePdf(base, s.title, s.url) : blobOf(base)
}

/** Fetch a course's slides, put the ink on them, take out the ones left out, and hand back a finished PDF. */
async function deck(m: Extract<ToComposer, { type: 'deck' }>) {
  const own = 'Press the site’s own download button instead. Screen Writer will offer to open the PDF with your ink on it.'
  const res = await fetch(m.url, { credentials: 'include' }).catch(() => null)
  if (!res?.ok) throw new Error(`The site didn’t hand over this PDF. ${own}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (!isPdf(bytes)) throw new Error(`The site sent something that isn’t a PDF. ${own}`)
  const doc = await Doc.open(await keepPdf(bytes, m.title, { within: m.within }))
  try {
    // The library's own copy keeps up as well, but keeps anything done to these marks there.
    const have = (await loadInk(doc.meta.id))?.items ?? [], { add, gone } = await bring(doc, have, m.from), was = new Set(gone), kept = [...have.filter(i => !was.has(i)), ...add]
    await saveInk(doc.meta, kept)
    const { items, keys: all } = await asInTab(doc, kept, m.from), wrote = new Set(doc.written(items)), keys = all.filter(k => wrote.has(k) || (!m.only && !isNotes(k)))
    if (!keys.length) throw new Error(m.only ? 'You haven’t written on any slide yet.' : 'Every slide is marked to be left out. Press X on one to put it back.')
    const pdf = await doc.toPdf(items, keys)
    return { url: URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' })), file: fileName(m.only ? `${m.title} my notes` : m.title, 'pdf'), pages: keys.length }
  } finally { doc.close() }
}

async function handle(m: ToComposer): Promise<unknown> {
  switch (m.type) {
    case 'shot': {
      const image = await createImageBitmap(await (await fetch(m.url)).blob())
      const list = jobs.get(m.job) ?? []
      // Screenshot pixels per CSS pixel, measured rather than assumed.
      list.push({ image, k: image.width / m.viewWidth, from: m.from, to: m.at })
      jobs.set(m.job, list)
      return
    }
    case 'finish': {
      const shots = jobs.get(m.job) ?? []
      jobs.delete(m.job)
      return URL.createObjectURL(await build(shots, m.spec))
    }
    case 'deck': return deck(m)
    case 'rough': { const { pdf, ...made } = await roughPdf(m.set, m.times); return { ...made, url: URL.createObjectURL(pdf) } }
    case 'cancel': jobs.get(m.job)?.forEach(s => s.image.close()); jobs.delete(m.job); return
    case 'blob': return URL.createObjectURL(new Blob([m.text], { type: m.mime }))
    case 'free': URL.revokeObjectURL(m.url)
  }
}

chrome.runtime.onMessage.addListener((m: ToComposer, _s, reply: (r: Reply) => void) => {
  if (m.to !== 'composer') return
  handle(m).then(value => reply({ ok: true, value }), e => reply({ ok: false, error: String((e as Error).message ?? e) }))
  return true
})
