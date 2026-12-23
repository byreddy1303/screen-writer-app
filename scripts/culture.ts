// Reads every story in culture/stories, says what is wrong with any of them, and writes the list the app opens first.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { clipsOf, faults, minutes, parse, scenesOf } from '../src/guide/story'

/** The experiments that exist, read from the list itself, because their code needs a page to run in. */
const TRY = new Set([...readFileSync('src/guide/try/all.ts', 'utf8').split('= {')[1].matchAll(/([a-z]+)(?=\s*(?:,|:|\n\}))/g)].map(m => m[1]))
const DIR = 'culture/stories/', hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12), wrong: string[] = []
const stories = Object.fromEntries(readdirSync(DIR).filter(f => f.endsWith('.md')).sort().map(f => {
  const id = f.slice(0, -3), text = readFileSync(DIR + f, 'utf8'), s = parse(id, text), c = s.pics[s.cover], w = s.pics[s.wall], brief = (p: typeof c) => ({ file: p.file, w: p.w, h: p.h, x: p.x, y: p.y, say: p.say }), t = minutes(s); wrong.push(...faults(s), ...[...text.matchAll(/^(?:!try\s+|(?:story|making|land|people|power|price|meaning)\s+\d+\s*\|\s*)(\w+)\s*\|/gm)].filter(m => !TRY.has(m[1])).map(m => `${id}: there is no experiment called “${m[1]}”`))
  return [id, { h: hash(text), ...(c && { c: brief(c) }), ...(w && { w: brief(w) }), ...(s.hook && { hook: s.hook }), n: scenesOf(s).length, r: t.read, f: clipsOf(s).length, k: t.watch }]
}))
if (wrong.length) { console.error(wrong.join('\n')); if (!process.argv.includes('--anyway')) process.exit(1) }
let old: { rev?: number; stories?: unknown } = {}
try { old = JSON.parse(readFileSync('culture/index.json', 'utf8')) } catch { /* the first time */ }
const same = JSON.stringify(old.stories) === JSON.stringify(stories)
if (!same) writeFileSync('culture/index.json', JSON.stringify({ format: 1, rev: Math.floor(Date.now() / 60000), stories }, null, 1) + '\n')
const all = Object.values(stories) as { n: number; r: number; f: number }[]
console.log(`${all.length} entries, ${all.filter(x => x.n).length} told in full, ${all.reduce((n, x) => n + x.r * +!!x.n, 0)} minutes to read, ${all.reduce((n, x) => n + x.f, 0)} films${same ? '' : '. The list was written again.'}`)
