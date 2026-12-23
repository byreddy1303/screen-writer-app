import { native } from '../app/native'
import { h, icon } from '../app/ui'
import { posterUrl } from './pictures'
import { clock, type Clip } from './story'

/**
 * A film from YouTube, in YouTube's own player, from the moment that matters
 * to the moment it stops mattering, with what to look for beside it. Nothing
 * is fetched until it is asked for, apart from one still.
 */
const PLAYER = 'https://www.youtube-nocookie.com'
let playing: (() => void) | null = null
export function film(c: Clip, o: { small?: boolean } = {}): HTMLElement {
  const frame = h('div', { class: 'screen' }), list = c.look.map(l => h('button', { type: 'button', onclick: () => go(l.at) }, h('time', {}, clock(l.at)), h('span', {}, l.say)))
  const seen = `https://www.youtube.com/watch?v=${c.id}&t=${c.from}s`
  let f: HTMLIFrameElement | null = null, alive = false, off = () => {}
  const still = () => { off(); f = null; alive = false; const im = h('img', { alt: '', loading: 'lazy', src: posterUrl(c.id), draggable: 'false' }); im.onerror = () => im.remove(); frame.replaceChildren(h('button', { type: 'button', class: 'poster', 'aria-label': `Play “${c.title}”`, onclick: () => go(c.from) }, im, h('span', { class: 'go' }, icon('play')), c.to ? h('span', { class: 'long' }, clock(c.to - c.from)) : null)); mark(-1) }
  const mark = (t: number) => { let k = -1; c.look.forEach((l, i) => { if (t >= l.at - 0.6) k = i }); list.forEach((b, i) => b.toggleAttribute('data-now', i === k)) }
  const tell = (what: object) => f?.contentWindow?.postMessage(JSON.stringify(what), PLAYER)
  function go(at: number) {
    if (f && alive) { tell({ event: 'command', func: 'seekTo', args: [at, true] }); tell({ event: 'command', func: 'playVideo', args: [] }); mark(at); return }
    playing?.(); playing = still; off()
    const q = new URLSearchParams({ autoplay: '1', start: String(at), ...(c.to && { end: String(c.to) }), rel: '0', playsinline: '1', enablejsapi: '1', cc_load_policy: '1', ...(native.home && { widget_referrer: native.home }) })
    f = h('iframe', { src: `${PLAYER}/embed/${c.id}?${q}`, title: c.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }); frame.replaceChildren(f); mark(at)
    // The player says where it is, which moves the marks along beside it.
    const hear = (e: MessageEvent) => { if (e.source !== f?.contentWindow || e.origin !== PLAYER) return; try { const m = JSON.parse(e.data as string) as { event?: string; info?: { currentTime?: number } }; if (m.event) alive = true; if (m.info?.currentTime !== undefined) mark(m.info.currentTime) } catch { /* not for us */ } }
    addEventListener('message', hear); const call = window.setInterval(() => { if (!frame.isConnected) return off(); tell({ event: 'listening', id: 1, channel: 'widget' }); if (alive) clearInterval(call) }, 500)
    off = () => { removeEventListener('message', hear); clearInterval(call); off = () => {} }
  }
  still()
  return h('figure', { class: `film${o.small ? ' small' : ''}` }, frame, h('figcaption', {}, h('h4', {}, c.title), h('p', { class: 'by' }, c.by, c.about && `. ${c.about}`), list.length ? h('div', { class: 'look' }, h('h5', {}, 'What to look for'), ...list) : null, h('a', { class: 'out', href: seen, target: '_blank', rel: 'noopener' }, 'Open on YouTube')))
}
export const hush = () => { playing?.(); playing = null }
