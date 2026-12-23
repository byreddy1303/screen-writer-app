import { bare, beside, choose, correct, knowing, learn, type Guess, type Known, type Read } from '../core/guesses'
import { kv } from '../platform/kv'
import { list, wordsKey } from '../platform/library'
import terms from './terms.txt'

/**
 * What handwriting says. The Mac reads the ink, twice over, and the words that
 * are usual here decide where it wasn't sure: those of ordinary English, those
 * of the subjects in terms.txt, and those in the notes and PDFs in the library.
 * The app and the extension's worker both use this, each with its own way to
 * the Mac.
 */

/** Putting words right: what was read, what was meant, how often. And the lines they stood in. */
interface Taught { words: [string, string, number][]; lines: string[] }
const TAUGHT = 'hand:taught', KEEP = 400
/** How much of the library is enough to know which words are usual in it, in letters and in milliseconds of going through it. */
const ENOUGH = 1_500_000, LONG = 1200, STALE = 10 * 60_000

let known: { at: number; words: Promise<Known> } | null = null
const breath = () => new Promise(r => setTimeout(r))

/** The commonest words of English, commonest first, as scripts/build.mjs wrote them out: a word and how many times in a hundred million. */
async function english(k: Known) {
  const r = await fetch('words.txt')
  if (!r.ok) return
  for (const l of (await r.text()).split('\n')) { const [w, n] = l.split(' '); if (w) k.common.set(w, +n / 1e8) }
}
/** The words in the notes and PDFs opened last. Private notes are not among them. */
async function library(k: Known) {
  const all = (await list()).filter(m => m.kind !== 'web').sort((a, b) => Math.max(b.updated, b.opened ?? 0) - Math.max(a.updated, a.opened ?? 0))
  const began = performance.now()
  let left = ENOUGH, rest = began
  for (const m of all) {
    for (const page of (await kv.get<string[]>(wordsKey(m.id)).catch(() => undefined)) ?? []) {
      learn(k, page.slice(0, 20_000)); left -= page.length
      const now = performance.now()
      if (left < 0 || now - began > LONG) return
      // The pen may be moving meanwhile.
      if (now - rest > 8) { await breath(); rest = performance.now() }
    }
  }
}
async function gather(): Promise<Known> {
  const k = knowing()
  // Any of these may be missing. What is left still helps.
  await Promise.all([english(k).catch(() => {}), library(k).catch(() => {})])
  const much = Math.max(3, k.all / 4000), taught = await kv.get<Taught>(TAUGHT).catch(() => undefined)
  for (const t of terms.split(/[\n,]+/)) learn(k, t.trim(), much)
  for (const l of taught?.lines ?? []) learn(k, l, much)
  for (const [was, now, n] of taught?.words ?? []) correct(k, was, now, n)
  return k
}
/** Read what the library says again now and then, but never keep anyone waiting for that. */
function words(): Promise<Known> {
  if (!known) known = { at: Date.now(), words: gather() }
  else if (Date.now() - known.at > STALE) { const next = gather(); known.at = Date.now(); void next.then(() => { if (known) known.words = next }) }
  return known.words
}

/** What each line of handwriting says, going by what the Mac makes of them. See `read` in `Env`. */
export async function read(lines: number[][][], mac: (lines: number[][][]) => Promise<Guess[]>): Promise<Read[]> {
  const [said, k] = await Promise.all([mac(lines), words()])
  return said.map(g => choose(g, k))
}

/** Some words were read wrongly and have been put right. Both are the whole of what was read together. */
export async function taught(was: string, now: string) {
  const a = was.split(/\s+/), b = now.split(/\s+/), k = await words(), pairs: [string, string][] = []
  // Only where most of it stayed the same. Otherwise something else was written there instead.
  const meant = beside(a, b), same = meant.filter((w, i) => w?.toLowerCase() === a[i].toLowerCase()).length
  if (a.length === b.length || same * 2 >= a.length) meant.forEach((w, i) => { if (w && /^\p{L}/u.test(w) && w.toLowerCase() !== a[i].toLowerCase()) pairs.push([bare(a[i]).toLowerCase(), bare(w)]) })
  if (!pairs.length || pairs.length > Math.max(1, a.length / 2)) return
  const old = (await kv.get<Taught>(TAUGHT).catch(() => undefined)) ?? { words: [], lines: [] }
  for (const [x, y] of pairs) {
    correct(k, x, y)
    const had = old.words.find(w => w[0] === x && w[1] === y)
    if (had) had[2]++; else old.words.push([x, y, 1])
  }
  learn(k, now, Math.max(3, k.all / 4000))
  await kv.set({ [TAUGHT]: { words: old.words.slice(-KEEP), lines: [...old.lines.filter(l => l !== now), now].slice(-KEEP) } satisfies Taught })
}
