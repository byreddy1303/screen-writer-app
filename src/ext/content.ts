import { Writer, type Env } from '../core/writer'
import { backup, fileName, loadInk, loadPrefs, pageId, saveInk, savePrefs, watchPrefs, inkKey } from '../platform/library'
import { kv } from '../platform/kv'
import type { SavedInk } from '../core/types'
import { copyView, savePage } from './capture'
import { ask, type State, type ToPage } from './messages'
import { Pager, type Slide } from './pager'
import type { FromFrame, ToFrame } from './frame'
import { reportOf, setReport } from '../core/frames'
import { elementsAt } from '../core/anchor'

declare global { interface Window { __screenWriter?: Writer } }

function env(): Env & { moved(): void } {
  let id = pageId(location.href), heard: (s: SavedInk | undefined) => void = () => {}, stop = () => {}
  const title = () => document.title || location.hostname || 'Page'
  const listen = () => { stop(); stop = kv.watch<SavedInk>(inkKey(id), s => heard(s)) }
  const fail = (e: unknown) => console.warn('Screen Writer:', e)
  return {
    kind: 'web',
    loadInk: () => loadInk(id),
    saveInk: items => saveInk({ id, kind: 'web', title: title() }, items),
    watchInk(cb) { heard = cb; listen(); return () => stop() },
    moved() { id = pageId(location.href); listen() },
    loadPrefs, savePrefs, watchPrefs,
    exports: [
      { id: 'view', label: 'Picture of this screen', hint: 'PNG' },
      { id: 'copy', label: 'Copy picture of this screen' },
      { id: 'png', label: 'Picture of the whole page', hint: 'PNG' },
      { id: 'pdf', label: 'PDF of the whole page', hint: 'A4 pages, ready to print' },
      { id: 'html', label: 'HTML of the whole page', hint: 'Opens in any browser. Ink can be switched off' },
      { id: 'backup', label: 'Editable copy of the ink', hint: 'Bring it back from the library' },
    ],
    async export(what, w) {
      switch (what) {
        case 'view':
          await w.clean(false, () => ask({ type: 'view', file: fileName(title(), 'png') }))
          return 'Saved a picture in Downloads.'
        case 'copy': return copyView(w)
        case 'backup':
          if (!w.doc.size) throw new Error('There is no ink on this page yet.')
          await saveInk({ id, kind: 'web', title: title() }, [...w.doc.items])
          await ask({ type: 'text', file: fileName(title(), 'ink.json'), text: JSON.stringify(await backup([id])), mime: 'application/json' })
          return 'Saved an editable copy in Downloads.'
        default: return savePage(w, what as 'png' | 'pdf' | 'html')
      }
    },
    menu: [{ id: 'slides', label: 'Edit these slides as a PDF', hint: 'Remove slides, keep your ink', when: w => w.slide !== null }, { id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }, { id: 'pdf', label: 'Open a PDF' }],
    run(what, w) {
      if (what === 'slides') return w.toast('Press the site’s own download button. When the PDF arrives, Screen Writer offers to open it with your ink on it.', undefined, 9000)
      void ask({ type: 'open', what: what as 'home' | 'notebook' | 'pdf' }).catch(fail)
    },
    onMode: mode => void ask({ type: 'mode', mode }).catch(fail),
    wheel(e) {
      const f = elementsAt(e.clientX, e.clientY)[0]
      if (!f || !reportOf(f)) return false
      const r = f.getBoundingClientRect(), k = e.deltaMode === 1 ? 16 : 1
      const m: ToFrame = { screenWriter: 'wheel', x: e.clientX - r.x, y: e.clientY - r.y, dx: e.deltaX * k, dy: e.deltaY * k }
      ;(f as HTMLIFrameElement).contentWindow?.postMessage(m, '*')
      return true
    },
    onClose: () => void ask({ type: 'close' }).catch(fail),
  }
}

async function main() {
  if (window.__screenWriter || !document.documentElement || !/html/.test(document.contentType)) return
  const e = env(), w = (window.__screenWriter = new Writer(e))
  const apply = (s: State) => {
    w.showBar(s.on)
    if (s.on) w.setMode(s.mode)
  }
  const pager = new Pager()
  let framed: Slide | null = null, greeted = false
  const turn = () => {
    if (framed && ![...document.querySelectorAll('iframe')].some(f => f.clientWidth > 400 && f.clientHeight > 250)) framed = null
    const s = pager.read() ?? framed
    w.setSlide(s?.n ?? null)
    if (s && !greeted && w.mode === 'draw') { greeted = true; w.toast(`Found ${s.total} slides here. Each one keeps its own ink.`) }
  }
  addEventListener('message', e => {
    const m = e.data as FromFrame
    if (m?.screenWriter !== 'frame' || !m.scroll) return
    // The page could forge this, so take numbers only, and only from a frame that is really here.
    const f = [...document.querySelectorAll('iframe')].find(x => x.contentWindow === e.source), num = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0)
    if (f) setReport(f, { art: m.art && { x: num(m.art.x), y: num(m.art.y), w: num(m.art.w), h: num(m.art.h) }, dark: m.dark === true, scroll: { x: num(m.scroll.x), y: num(m.scroll.y) } })
  })
  chrome.runtime.onMessage.addListener((m: ToPage, _s, reply) => {
    if (m.type === 'state') { apply(m.state); reply(true) }
    else if (m.type === 'slide') { framed = m.slide; turn(); reply(true) }
    else if (m.type === 'downloaded') w.toast(`Downloaded ${m.name.length > 44 ? m.name.slice(0, 42) + '…' : m.name}`, {
      label: 'Write on it',
      run: () => { w.flush(); void ask({ type: 'openDownload', id: m.id, from: w.slide === null ? null : pageId(location.href) }).catch(e => w.toast(e.message)) },
    }, 20000)
  })
  await w.start()
  const askFrames = () => void ask({ type: 'askFrames' }).catch(() => {})
  turn(); askFrames()
  // Frames often arrive after the page. Asking twice is harmless.
  for (const ms of [1500, 5000]) setTimeout(askFrames, ms)
  new MutationObserver(l => { if (l.some(r => [...r.addedNodes].some(n => n instanceof Element && (n.localName === 'iframe' || n.querySelector('iframe'))))) setTimeout(askFrames, 1200) }).observe(document.documentElement, { childList: true, subtree: true })
  setInterval(() => { if (!document.hidden) turn() }, 150)
  apply(await ask<State>({ type: 'hello' }))

  let href = location.href
  setInterval(() => {
    if (location.href === href) return
    const before = pageId(href)
    href = location.href
    if (pageId(href) === before) return
    // Save under the old address before switching to the new one.
    w.flush(); framed = null; w.setSlide(null); e.moved(); void w.reload(); setTimeout(askFrames, 1500)
  }, 300)
}
void main().catch(err => console.warn('Screen Writer:', err))
