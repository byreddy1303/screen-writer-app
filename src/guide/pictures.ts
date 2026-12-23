import { h, iconButton } from '../app/ui'
import { lively } from '../app/flourish'
import { native } from '../app/native'
import type { Pic } from './story'

/**
 * Real photographs, from Wikimedia Commons and the museums that share there.
 * The Mac app fetches each one the first time it is wanted and keeps it, so
 * a page that has been opened once can be read anywhere.
 */
const SIZES = [250, 330, 500, 960, 1280, 1920, 3840]
/**
 * Where nobody has shared a photograph, a still from a film stands in, and leads
 * to it. A story writes it film:ID/1, 2 or 3: a quarter, half or three quarters
 * of the way through.
 */
export const isStill = (file: string) => file.startsWith('film:')
/** Commons keeps pictures in a few sizes. This is the smallest that is sharp here. */
export const picUrl = (file: string, css: number, w = 9999) => { if (isStill(file)) return `/__poster/${file.slice(5)}`; const want = Math.min(css * Math.min(2, devicePixelRatio || 1), 3840), size = SIZES.find(s => s >= want * 0.92) ?? 3840; return `/__pic/${size >= w ? 0 : size}/${encodeURIComponent(file)}` }
export const posterUrl = (id: string) => `/__poster/${id}`

export interface Credit { by: string; lic: string; url?: string; when?: string }
const credits = new Map<string, Credit | null>(), waiting = new Map<string, Set<HTMLElement>>()
export const pageOf = (file: string) => (isStill(file) ? `https://www.youtube.com/watch?v=${file.slice(5, 16)}` : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`)
const say = (c?: Credit | null) => (c ? [c.by && `Photo: ${c.by}`, c.lic].filter(Boolean).join(', ') : 'Wikimedia Commons')
/** Who took each picture, and on what terms it is shared. */
export async function learnCredits(files: string[]) {
  const want = [...new Set(files)].filter(f => !isStill(f) && !credits.get(f)); if (!want.length) return
  const got = await native.credits(want).catch(() => ({} as Record<string, Credit>))
  for (const f of want) if (got[f]) { credits.set(f, got[f]); for (const el of waiting.get(f) ?? []) el.textContent = say(got[f]); waiting.delete(f) }
}
export function creditLine(p: Pic): HTMLElement {
  if (isStill(p.file)) return h('a', { class: 'credit', href: pageOf(p.file), target: '_blank', rel: 'noopener', title: 'Watch it on YouTube' }, p.by ? `Still from “${p.by.title}”, ${p.by.by}` : 'Still from a film on YouTube')
  const el = h('a', { class: 'credit', href: pageOf(p.file), target: '_blank', rel: 'noopener', title: 'See it at Wikimedia Commons' }, say(credits.get(p.file)))
  if (!credits.get(p.file)) waiting.set(p.file, (waiting.get(p.file) ?? new Set()).add(el))
  return el
}

/** Pictures that could not be fetched, tried again when the Mac is back online. */
const missed = new Set<HTMLImageElement>()
addEventListener('online', () => { for (const im of missed) { missed.delete(im); im.closest('.photo')?.classList.remove('gone'); im.src = im.src.replace(/(\?|$).*/, `?${Date.now()}`) } })

const bare = (s: string) => s.replaceAll('*', '')
export interface Look { /** How wide it is shown, in points. */ css: number; eager?: boolean; /** Show all of it, on a mount, instead of filling the frame. */ whole?: boolean; under?: string; open?: () => void }
/** A photograph in a frame. Whatever is under it shows until it has come. */
export function photo(p: Pic, o: Look): HTMLElement {
  const im = h('img', { alt: bare(p.say), decoding: 'async', ...(!o.eager && { loading: 'lazy' }), draggable: 'false', style: `object-position:${p.x}% ${p.y}%` }), box = h(o.open ? 'button' : 'span', { class: `photo${o.whole ? ' whole' : ''}`, ...(o.open && { type: 'button', 'aria-label': `Look closer: ${bare(p.say)}`, onclick: o.open }) }, o.under ? h('span', { class: 'under', html: o.under }) : null, im)
  im.addEventListener('load', () => { box.classList.add('here'); if (lively() && !im.dataset.shown) { im.dataset.shown = '1'; im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }) } })
  im.addEventListener('error', () => { box.classList.add('gone'); missed.add(im) })
  im.src = picUrl(p.file, o.css, p.w)
  return box
}

/** One picture at a time, as large as the window, with what it shows and who took it. */
export function gallery(all: Pic[], at: number) {
  const was = document.activeElement as HTMLElement | null
  const show = (n: number, by = 0) => {
    i = (n + all.length) % all.length; const p = all[i], im = h('img', { alt: bare(p.say), src: picUrl(p.file, innerWidth, p.w), draggable: 'false' })
    hall.replaceChildren(im); words.replaceChildren(h('p', {}, ...p.say.split(/\*([^*]+)\*/).map((x, k) => (k % 2 ? h('i', {}, x) : x))), creditLine(p)); count.textContent = all.length > 1 ? `${i + 1} of ${all.length}` : ''; near = false
    hall.classList.remove('near'); if (by && lively()) im.animate([{ opacity: 0, translate: `${by * 40}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' })
    void learnCredits([p.file]); for (const k of [i + 1, i - 1 + all.length]) { const q = all[k % all.length]; new Image().src = picUrl(q.file, innerWidth, q.w) }
  }
  let i = at, near = false
  const hall = h('div', { class: 'hall' }), words = h('div', { class: 'words' }), count = h('span', { class: 'count' })
  const box = h('div', { id: 'gallery', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Picture' }, hall, h('footer', {}, words, count, all.length > 1 ? iconButton('back', 'Picture before', () => show(i - 1, -1)) : null, all.length > 1 ? iconButton('forth', 'Next picture', () => show(i + 1, 1)) : null, iconButton('close', 'Close', () => shut())))
  // Click to come up close, then move the mouse to look around.
  hall.onclick = e => { const im = hall.querySelector('img')!; if (!(e.target instanceof HTMLImageElement)) return shut(); near = !near; hall.classList.toggle('near', near); look(e, im) }
  const look = (e: MouseEvent, im: HTMLImageElement) => { if (!near) { im.style.translate = im.style.scale = ''; return } const r = hall.getBoundingClientRect(), k = 2.4; im.style.scale = String(k); im.style.translate = `${(0.5 - (e.clientX - r.left) / r.width) * im.offsetWidth * (k - 1)}px ${(0.5 - (e.clientY - r.top) / r.height) * im.offsetHeight * (k - 1)}px` }
  hall.onpointermove = e => { if (near) look(e, hall.querySelector('img')!) }
  const keys = (e: KeyboardEvent) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut() } else if (by && all.length > 1) { e.preventDefault(); e.stopImmediatePropagation(); show(i + by, by) } }
  const shut = () => { removeEventListener('keydown', keys, true); if (lively()) void box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(() => box.remove()); else box.remove(); was?.focus({ preventScroll: true }) }
  addEventListener('keydown', keys, true); document.body.append(box); show(i); box.querySelector<HTMLElement>('footer .ic:last-child')!.focus({ preventScroll: true })
  if (lively()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 })
}
