import { ask, type ToPage } from '../ext/messages'
import type { Around } from './around'
import type { Found } from './question'

/** In a page in Chrome. */
export const inChrome: Around = {
  alive: () => !!chrome.runtime?.id,
  was: () => ask<{ set?: string } | null>({ type: 'roughHello' }).catch(() => null),
  now: (open, set) => { void ask({ type: 'roughAt', open, set }).catch(() => {}) },
  place: () => { const site = location.host || 'this computer'; return { site, title: document.title.trim() || site } },
  // The reader shows page numbers, not questions.
  test: location.protocol !== 'chrome-extension:',
  far: () => ask<Found | null>({ type: 'roughAsk' }).catch(() => null),
  filled: () => { void ask({ type: 'roughFull' }).catch(() => {}) },
  pdf: (set, times) => ask<number>({ type: 'roughPdf', set, times }),
  async view() {
    const url = await ask<string>({ type: 'view' }), raw = atob(url.slice(url.indexOf(',') + 1))
    return new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], { type: 'image/png' })
  },
  onCall(flip) {
    const heard = (m: ToPage, _s: unknown, reply: (r: boolean) => void) => { if (m.type !== 'rough') return; flip(); reply(true) }
    chrome.runtime.onMessage.addListener(heard)
    return () => { try { chrome.runtime.onMessage.removeListener(heard) } catch { /* an update cut us off */ } }
  },
  how: '⌥R opens and closes it from anywhere on a page.',
}
