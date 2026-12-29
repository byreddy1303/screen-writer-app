// Every ready-made drawing there is, and how to find one.
import { Draw, Oops, type Scene } from './scene'
import { V, type Ask, type Kept, type Subject } from './read'
import { ALGO } from './algo'
import { ARCH } from './arch'
import { BLANK } from './blank'
import { CD } from './cd'
import { CN } from './cn'
import { DA } from './da'
import { DATA } from './data'
import { DB } from './db'
import { GA } from './ga'
import { LOGIC } from './logic'
import { MATHS } from './maths'
import { NUMBERS } from './numbers'
import { OS } from './os'
import { TOC } from './toc'

export interface Figure {
  id: string; name: string; in: Subject
  /** Listed under these as well. */ also?: Subject[]
  /** What else it might be looked for by. */ words?: string
  asks?: Ask[]
  /** It can work something out, which stays hidden until it is asked for. */ answers?: boolean
  draw(v: V, d: Draw): void
}
export const SUBJECTS: readonly (readonly [Subject, string])[] = [['blank', 'Empty, for your pen'], ['maths', 'Maths'], ['logic', 'Digital logic'], ['coa', 'Computer organisation'], ['ds', 'C and data structures'], ['algo', 'Algorithms'], ['toc', 'Theory of computation'], ['cd', 'Compilers'], ['os', 'Operating systems'], ['db', 'Databases'], ['cn', 'Networks'], ['ga', 'Aptitude'], ['da', 'Data science and AI']]
export const FIGURES: Figure[] = [...BLANK, ...MATHS, ...LOGIC, ...ARCH, ...DATA, ...ALGO, ...TOC, ...CD, ...OS, ...DB, ...CN, ...GA, ...DA, ...NUMBERS]
const byId = new Map(FIGURES.map(f => [f.id, f]))
export const figureOf = (id: string) => byId.get(id)

/** Draw one from its settings. When what was typed can't be used it says why, and shows what it can without that. */
export function compose(id: string, kept: Kept = {}): Scene {
  const f = byId.get(id)
  if (!f) return { parts: [], says: [], wrong: 'This drawing comes from a newer Kalam.' }
  const run = (k: Kept) => {
    const d = new Draw(); f.draw(new V(f.asks ?? [], k), d)
    // Whatever slipped through: numbers that came to nothing are never shown as an answer.
    const b = d.box, typed = JSON.stringify(k.v ?? {}), odd = (s?: string) => !!s && /\b(NaN|undefined|Infinity)\b/.test(s) && !/NaN|undefined|Infinity/.test(typed)
    if (![b.x, b.y, b.w, b.h].every(Number.isFinite) || d.says.some(q => odd(q.v)) || d.parts.some(p => (p.t === 'word' ? odd(p.s) : p.t === 'slot' && (odd(p.given) || odd(p.answer))))) throw new Oops('Those numbers don’t go together. Look at them again.')
    return d.done()
  }
  try { return run(kept) } catch (e) {
    if (!(e instanceof Oops)) console.error(id, e)
    const wrong = e instanceof Oops ? e.message : 'That can’t be drawn. Try it another way.'
    try { return { ...run({ t: kept.t }), wrong } } catch { return { parts: [], says: [], wrong } }
  }
}
