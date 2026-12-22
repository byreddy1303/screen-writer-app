import { Writer, type Env } from '../core/writer'
import { backup, fileName, loadInk, loadPrefs, pageId, saveInk, savePrefs, watchPrefs, inkKey } from '../platform/library'
import { kv } from '../platform/kv'
import type { SavedInk } from '../core/types'
import { copyView, savePage } from './capture'
import { ask, type State, type ToPage } from './messages'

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
    menu: [{ id: 'home', label: 'Library' }, { id: 'notebook', label: 'New notebook' }, { id: 'pdf', label: 'Open a PDF' }],
    run: what => void ask({ type: 'open', what: what as 'home' | 'notebook' | 'pdf' }).catch(fail),
    onMode: mode => void ask({ type: 'mode', mode }).catch(fail),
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
  chrome.runtime.onMessage.addListener((m: ToPage, _s, reply) => {
    if (m.type === 'state') { apply(m.state); reply(true) }
  })
  await w.start()
  apply(await ask<State>({ type: 'hello' }))

  let href = location.href
  setInterval(() => {
    if (location.href === href) return
    const before = pageId(href)
    href = location.href
    if (pageId(href) === before) return
    // Save under the old address before switching to the new one.
    w.flush(); e.moved(); void w.reload()
  }, 300)
}
void main().catch(err => console.warn('Screen Writer:', err))
