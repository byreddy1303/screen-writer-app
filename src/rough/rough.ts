// Put into a page when the rough sheet is asked for there. Everything about it is in this folder.
import { inChrome } from './chrome'
import { Pad } from './pad'

declare global { interface Window { __rough?: Pad } }

const old = window.__rough
if (old?.alive) old.show()
else if (document.documentElement && /html|pdf/.test(document.contentType)) {
  const pad = (window.__rough = new Pad(inChrome))
  pad.start().catch(e => { window.__rough = undefined; if (chrome.runtime?.id) console.warn('Screen Writer:', e) })
}
