import { Extension } from '@tiptap/core'
import { turned } from '../core/dark'
import { fileOf, finishOf, pictureOf, styleOf, type Finish } from '../core/finish'
import { luminance, PALE } from '../core/paint'
import { asUrl } from './wear'

/**
 * Typed words in gold, dye or chalk. Each finish in use has a rule of its own
 * in one style sheet, made the first time it is asked for. Whatever is printed
 * or saved takes the rules it needs along, with their pictures inside.
 */
const PLAIN = '#1b2142', NAME = /\bcloth c-([a-z]+)(?:-([0-9a-f]{6}))?\b/g
/** A colour as six digits, however it was written down. */
export function hexOf(css: unknown): string | null {
  const s = String(css ?? '').trim().toLowerCase(), m = s.match(/^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/)
  return /^#[0-9a-f]{6}$/.test(s) ? s : /^#[0-9a-f]{3}$/.test(s) ? `#${[...s.slice(1)].map(c => c + c).join('')}` : m ? `#${m.slice(1).map(v => (+v).toString(16).padStart(2, '0')).join('')}` : null
}

/** Words by themselves, and all the writing on a card. */
const on = (at: string, name: string) => `${at}span.cloth.${name},${at}.card.cloth.${name} .tiptap :is(p,h1,h2,h3,summary)`
const rule = (who: string, style: Record<string, string>) => `${who}{${Object.entries(style).map(([k, v]) => `${k}:${v}`).join(';')}}`
/** The same finish on light paper and on dark, where everything has to be paler. */
async function rules(name: string, f: Finish, ink: string, picture: (id: string, ink: string, night: boolean) => Promise<string>) {
  const pale = luminance(ink) < PALE ? turned(ink) : ink, [day, night] = await Promise.all([picture(f.id, ink, false), picture(f.id, pale, true)])
  return rule(on('', name), styleOf(f, ink, day)) + '\n' + rule(`${on('.chalk ', name)},${on('.night #text ', name)}`, styleOf(f, pale, night, true))
}

const known = new Set<string>()
let sheet: HTMLStyleElement | null = null
/** What words in a finish have to be called. Empty if there is no such finish. */
export function clothOf(finish: unknown, ink: unknown): string {
  const f = finishOf(finish ? String(finish) : undefined)
  if (!f) return ''
  const color = f.tinted ? hexOf(ink) ?? PLAIN : f.base, name = `c-${f.id}${f.tinted ? `-${color.slice(1)}` : ''}`
  if (!known.has(name)) {
    known.add(name)
    // Until it is there, the words are in the plain colour.
    void rules(name, f, color, pictureOf).then(css => { if (!sheet) document.head.append((sheet = document.createElement('style'))); sheet.append(`${css}\n`) })
  }
  return `cloth ${name}`
}
/** The rules that some HTML needs to look the same somewhere else. */
export async function clothsIn(html: string): Promise<string> {
  const names = new Map([...html.matchAll(NAME)].map(m => [`c-${m[1]}${m[2] ? `-${m[2]}` : ''}`, m] as const)), inside = async (id: string, ink: string, night: boolean) => { const b = await fileOf(id, ink, night); return b ? asUrl(b) : '' }
  return (await Promise.all([...names].map(([name, m]) => { const f = finishOf(m[1]); return f ? rules(name, f, m[2] ? `#${m[2]}` : f.base, inside) : '' }))).join('\n')
}

const GAP = /(\s+)/, LONG = 40
/**
 * The same HTML, made ready to be printed. In a PDF the box that a finish is
 * laid in shows as a hairline round the words. So there each word has a box to
 * itself, and lies in an opening that is a little smaller, which hides its edge.
 */
export function cutOut(html: string): string {
  if (!html.includes('cloth c-')) return html
  const doc = new DOMParser().parseFromString(html, 'text/html'), all = [...doc.querySelectorAll('.cloth')], words: [Text, string][] = []
  for (const el of all) {
    const name = [...el.classList].find(c => c.startsWith('c-')) ?? '', own = el.matches('.card') ? [...el.querySelectorAll('.tiptap :is(p,h1,h2,h3,summary)')] : [el], plain = `mark, code, .katex${el === own[0] ? '' : ', .doclink, a, [style*="color"]:not(.cloth)'}`
    for (const s of own) {
      const walk = doc.createTreeWalker(s, NodeFilter.SHOW_TEXT)
      for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) { const by = t.parentElement!; if (by.closest('.cloth') === el && !s.contains(by.closest(plain)) && t.data.trim()) words.push([t, name]) }
    }
  }
  let far = 0
  for (const [t, name] of words) t.replaceWith(...t.data.split(GAP).filter(Boolean).map(w => {
    far += w.length
    if (!w.trim()) return w
    const inner = doc.createElement('span'), cut = doc.createElement('span')
    inner.className = `cloth ${name}`; inner.textContent = w; inner.style.backgroundPosition = `${-((far * 0.53) % 8).toFixed(2)}em ${-((far * 0.071) % 4).toFixed(2)}em`
    if (w.length > LONG) return inner
    cut.className = 'cut'; cut.append(inner); return cut
  }))
  for (const el of all) el.classList.remove('cloth')
  return doc.body.innerHTML
}

/** Lets words in a note keep a finish beside their colour. */
export const Cloth = Extension.create({
  name: 'cloth',
  addGlobalAttributes: () => [{ types: ['textStyle'], attributes: { finish: {
    default: null, parseHTML: el => el.getAttribute('data-finish'),
    renderHTML: a => {
      const c = clothOf(a.finish, a.color), ink = hexOf(a.color)
      // Ink for white paper has another shade for when that paper is dark.
      return { ...(c && { 'data-finish': a.finish, class: c }), ...(ink && luminance(ink) < PALE && { style: `--night:${turned(ink)}` }) }
    },
  } } }],
})
