import { inFrame } from '../core/frames'
import { thingOf } from '../core/anchor'
import type { Writer } from '../core/writer'

/** Styles that decide how something moves. Those that say nothing special are left out. */
const STYLE = { display: /^(block|inline|list-item)$/, position: /^static$/, overflowX: /^visible$/, overflowY: /^visible$/, flexDirection: /^row$/, overflowAnchor: /^auto$/, contain: /^none$/, contentVisibility: /^visible$/, containerType: /^normal$/, transform: /^none$/, translate: /^none$/, filter: /^none$/, zoom: /^1$/, willChange: /^auto$/ } as const
const seen = (el: Element) => {
  const cs = getComputedStyle(el) as unknown as Record<string, string>, r = el.getBoundingClientRect()
  return {
    is: el.localName, named: el.getAttributeNames().filter(n => /^(id|role|data-)/.test(n)), at: [r.x, r.y, r.width, r.height].map(Math.round),
    ...Object.fromEntries(Object.entries(STYLE).filter(([k, plain]) => cs[k] && !plain.test(cs[k])).map(([k]) => [k, cs[k]])),
  }
}

/**
 * How a page is built where there is ink on it, for finding out why ink won't
 * stay in place there. It names elements and their styles. None of the page's
 * words are in it, nor its address, nor anything that was written.
 */
export function describe(w: Writer): string {
  const layers = [...w.layers.values()].filter(l => l.items.length).map(l => {
    const glued = l.items.filter(i => i.anchor), things = glued.map(i => ({ i, el: thingOf(i.anchor!, l.el) })), one = things.filter(t => t.el && !inFrame(t.i.anchor!.path))
    const some = [one[0], one[one.length >> 1], one[one.length - 1]].filter((t, i, a) => t && a.indexOf(t) === i)
    return {
      how: l.how, ...l.about(), strokes: l.items.length, glued: glued.length, found: things.filter(t => t.el).length, named: glued.filter(i => i.anchor!.names).length,
      box: l.el && { ...seen(l.el), scrolled: [l.el.scrollLeft, l.el.scrollTop, l.el.scrollHeight, l.el.clientHeight].map(Math.round), holds: [...l.el.children].slice(0, 8).map(seen) },
      on: some.map(({ i, el }) => { const up: object[] = []; for (let e: Element | null = el; e && e !== l.el && e !== document.body && up.length < 24; e = e.parentElement) up.push(seen(e)); return { word: !!i.anchor!.text, named: i.anchor!.names?.map(n => n.replace(/="[^>]*"\]/g, ']')), up } }),
    }
  })
  return JSON.stringify({ writer: chrome.runtime.getManifest().version, browser: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0], window: [innerWidth, innerHeight, devicePixelRatio], page: [document.documentElement.scrollHeight, Math.round(scrollY)], layers, moves: w.moves }, null, 1)
}

export async function copyReport(w: Writer): Promise<string> {
  const text = describe(w)
  try { await navigator.clipboard.writeText(text) } catch {
    // Not every page may use the clipboard, but an extension can still copy what is selected.
    const t = document.createElement('textarea')
    t.value = text; t.style.cssText = 'position:fixed;opacity:0'
    document.body.append(t); t.select()
    const done = document.execCommand('copy')
    t.remove()
    if (!done) throw new Error('This page doesn’t let anything be copied.')
  }
  return 'Copied how this page is built, without any of its words. Paste it to Claude.'
}
