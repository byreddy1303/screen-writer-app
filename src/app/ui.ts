import { WAYS } from '../core/cloth'
import { setLively } from './flourish'
import { dressIn } from '../core/woven'
import { kv } from '../platform/kv'
import { I, type Icon } from './icons'

type Kid = Node | string | null | undefined | false
/** Make an element. `on…` listens, `html` fills, everything else is an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue
    if (k === 'html') el.innerHTML = v as string
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'value') (el as unknown as HTMLInputElement).value = v as string
    else if (typeof v === 'boolean' && !k.startsWith('aria')) el.toggleAttribute(k, v)
    else el.setAttribute(k, String(v))
  }
  el.append(...kids.filter((x): x is Node | string => !!x))
  return el
}
export const icon = (name: Icon) => { const s = document.createElement('span'); s.innerHTML = I[name]; return s.firstElementChild as SVGElement }
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const iconButton = (name: Icon, label: string, run: (e: MouseEvent) => void, key?: string) =>
  h('button', { class: 'ic', type: 'button', 'aria-label': label, title: key ? `${label}  ${key}` : label, html: I[name], onclick: run })

let timer = 0
export function toast(msg: string, action?: { label: string; run(): void }) {
  let t = document.getElementById('toast')
  if (!t) document.body.append((t = h('div', { id: 'toast', role: 'status' })))
  t.replaceChildren(msg, ...(action ? [h('button', { type: 'button', onclick: () => { action.run(); t!.classList.remove('on') } }, action.label)] : []))
  t.classList.add('on'); clearTimeout(timer)
  timer = window.setTimeout(() => t!.classList.remove('on'), action ? 7000 : 3500)
}

export interface Choice { label: string; hint?: string; icon?: Icon; key?: string; danger?: boolean; checked?: boolean; run(): void }
let shut: (() => void) | null = null
/** A menu at a button or a point. Arrow keys move, Escape closes. */
export function menu(at: HTMLElement | { x: number; y: number }, items: (Choice | '-' | { title: string } | Node)[]) {
  shut?.()
  const box = h('div', { class: 'menu', role: 'menu' }, ...items.map(i => {
    if (i === '-') return h('hr')
    if (i instanceof Node) return i
    if ('title' in i) return h('h4', {}, i.title)
    return h('button', { type: 'button', role: i.checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': i.checked, class: i.danger ? 'danger' : i.checked ? 'on' : undefined, onclick: () => { close(); i.run() } },
      i.icon ? icon(i.icon) : h('span'), h('span', {}, i.label, i.hint ? h('small', {}, i.hint) : null), i.key ? h('kbd', {}, i.key) : null)
  }))
  document.body.append(box)
  const r = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, bottom: at.y, top: at.y, right: at.x, width: 0 }, b = box.getBoundingClientRect()
  let x = r.left, y = r.bottom + 6
  if (x + b.width > innerWidth - 10) x = Math.max(10, r.right - b.width)
  if (y + b.height > innerHeight - 10) y = Math.max(10, r.top - b.height - 6)
  Object.assign(box.style, { left: `${x}px`, top: `${y}px` })
  const was = document.activeElement as HTMLElement | null
  const away = (e: Event) => { if (!box.contains(e.target as Node)) close(e.target === at || (at instanceof HTMLElement && at.contains(e.target as Node))) }
  const key = (e: KeyboardEvent) => {
    const all = [...box.querySelectorAll('button')], n = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); was?.focus() }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(n + (e.key === 'ArrowDown' ? 1 : all.length - 1 + (n < 0 ? 1 : 0))) % all.length]?.focus() }
  }
  let kept = false
  const close = (again = false) => { if (kept) return; kept = true; box.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); removeEventListener('blur', gone); if (at instanceof HTMLElement) at.setAttribute('aria-expanded', 'false'); if (!again) shut = null; else setTimeout(() => (shut = null), 250) }
  const gone = () => close()
  if (shut === null && at instanceof HTMLElement) at.setAttribute('aria-expanded', 'true')
  shut = close
  setTimeout(() => { addEventListener('pointerdown', away, true); addEventListener('blur', gone) }); addEventListener('keydown', key, true)
  box.querySelector<HTMLElement>('button.on, button, input')?.focus({ preventScroll: true })
  return { box, close }
}

/** Ask for something in a small window. Resolves with null if dismissed. */
export function ask(o: { title: string; text?: string; fields: { name: string; label: string; value?: string; type?: string; place?: string; options?: string[] }[]; go: string; also?: string }): Promise<Record<string, string> | null> {
  return new Promise(done => {
    const form = h('form', { method: 'dialog' }, h('h2', {}, o.title), o.text ? h('p', {}, o.text) : null,
      ...o.fields.map(f => h('label', { class: 'field' }, f.label, f.type === 'area' ? h('textarea', { name: f.name, rows: 3, placeholder: f.place, value: f.value ?? '' }) : h('input', { name: f.name, type: f.type ?? 'text', value: f.value ?? '', placeholder: f.place, autocomplete: 'off', spellcheck: 'false' }))),
      h('div', { class: 'row' }, o.also ? h('button', { type: 'submit', class: 'plain', value: 'also' }, o.also) : null, h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'act', value: 'go' }, o.go)))
    const d = h('dialog', {}, form)
    let out: Record<string, string> | null = null
    form.addEventListener('submit', e => { out = { ...(Object.fromEntries(new FormData(form)) as Record<string, string>), button: ((e as SubmitEvent).submitter as HTMLButtonElement)?.value ?? 'go' } })
    d.addEventListener('close', () => { d.remove(); done(out) })
    document.body.append(d); d.showModal(); d.querySelector<HTMLInputElement>('input, textarea')?.select()
  })
}
export async function sure(title: string, text: string, go: string) { return !!(await ask({ title, text, fields: [], go })) }

/* ---------- look ---------- */

export interface Look { night: 'auto' | 'light' | 'dark'; way: number; /** Small animations. */ lively: boolean; /** Telugu names beside the English ones. */ telugu: boolean }
export const LOOK: Look = { night: 'auto', way: 2, lively: true, telugu: true }
export function wear(l: Look) {
  const root = document.documentElement, c = WAYS[l.way % WAYS.length].c, dark = l.night === 'dark' || (l.night === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  root.classList.toggle('night', dark)
  // Pale cloth, such as turmeric or lotus, would leave the side unreadable, so its deep colour is used there.
  const pale = [3, 6, 8].includes(l.way % WAYS.length)
  root.style.setProperty('--side', pale ? c[2] : c[0]); root.style.setProperty('--side-2', c[1]); root.style.setProperty('--side-ink', c[3])
  root.classList.toggle('plainly', !l.telugu); setLively(l.lively); dressIn({ way: l.way, dark })
}
export async function dress() {
  document.documentElement.dataset.look = 'kalam'
  let l = { ...LOOK, ...(await kv.get<Look>('look')) }
  wear(l)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => wear(l))
  kv.watch<Look>('look', v => { l = { ...LOOK, ...v }; wear(l) })
  return l
}

/** For the pages in Chrome, which have no settings of their own: the usual cloth, by day or by night. */
export function dressPlainly() {
  const night = matchMedia('(prefers-color-scheme: dark)'), on = () => { document.documentElement.classList.toggle('night', night.matches); dressIn({ dark: night.matches }) }
  on(); night.addEventListener('change', on)
}

/** Tell the outer window something: open a page, rename this tab. */
export const tell = (what: string, arg?: unknown) => { if (parent !== window) parent.postMessage({ kalam: what, arg }, location.origin) }
export const open = (href: string) => (parent === window ? void (location.href = href) : tell('open', href))
export const pageFor = (id: string, page?: string | number) => `${/^(safe-)?(note|day):/.test(id) ? 'note' : 'sheet'}.html?id=${encodeURIComponent(id)}${page ? `&page=${encodeURIComponent(String(page))}` : ''}`

export function give(b: Blob | Uint8Array, name: string, type = 'application/pdf') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(b instanceof Blob ? b : new Blob([b as BlobPart], { type })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
