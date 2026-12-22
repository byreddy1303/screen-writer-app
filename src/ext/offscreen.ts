import { blobOf, drawInk, fitScale, html, picturePdf, stitch, type Shot } from '../export/compose'
import type { CaptureSpec, Reply, ToComposer } from './messages'

const jobs = new Map<string, Shot[]>()

async function build(shots: Shot[], s: CaptureSpec): Promise<Blob> {
  // Match the screenshots, which follow the real screen scale even when the page is zoomed.
  const scale = fitScale(s.width, s.height, shots[0]?.k ?? s.dpr)
  const base = stitch(shots, s.width, s.height, scale)
  shots.forEach(x => x.image.close())
  if (s.format === 'html') {
    const ink = new OffscreenCanvas(base.width, base.height)
    drawInk(ink.getContext('2d')!, s.placed, scale, s.dark, false)
    return html([{ base, ink, width: s.width }], s.title, s.url, s.dark)
  }
  drawInk(base.getContext('2d')!, s.placed, scale, s.dark)
  return s.format === 'pdf' ? picturePdf(base, s.title, s.url) : blobOf(base)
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
