// The stories of Culture: whether each one is whole, and the two sums that its experiments rest on.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ENTRIES } from '../../src/guide/entries.ts'
import { clipsOf, faults, minutes, parse, scenesOf } from '../../src/guide/story.ts'
import { trace, type State } from '../../src/guide/try/mirror.ts'
import { fit, scan } from '../../src/guide/try/verse.ts'

const DIR = 'culture/stories/', text = (id: string) => readFileSync(`${DIR}${id}.md`, 'utf8')
const ids = readdirSync(DIR).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3))
const index = JSON.parse(readFileSync('culture/index.json', 'utf8')) as { format: number; rev: number; stories: Record<string, { h: string; c?: { file: string }; n: number; f: number }> }

test('every entry has a page with a cover and pictures, and none of them has a fault', () => {
  assert.deepEqual([...ids].sort(), ENTRIES.map(e => e.id).sort())
  for (const id of ids) { const s = parse(id, text(id)); assert.deepEqual(faults(s), [], id); assert.ok(s.pics[s.cover], id) }
})

test('the list that the app opens first says what the stories say', () => {
  assert.equal(index.format, 1); assert.ok(index.rev > 29e6); assert.deepEqual(Object.keys(index.stories).sort(), [...ids].sort())
  for (const id of ids) { const s = parse(id, text(id)), b = index.stories[id]; assert.equal(b.h, createHash('sha1').update(text(id)).digest('hex').slice(0, 12), `${id}: run scripts/culture.ts again`); assert.equal(b.n, scenesOf(s).length, id); assert.equal(b.f, clipsOf(s).length, id); assert.equal(b.c?.file, s.pics[s.cover].file, id) }
})

test('a story told in full goes through all three ages, asks a question on every subject, and calls only experiments that exist', () => {
  const tries = new Set([...readFileSync('src/guide/try/all.ts', 'utf8').split('= {')[1].matchAll(/([a-z]+)(?=\s*(?:,|:|\n\}))/g)].map(m => m[1]))
  const told = ids.map(id => parse(id, text(id))).filter(s => s.threads.length); assert.ok(told.length >= 12)
  for (const s of told) {
    assert.ok(s.threads.length >= 6, s.id); assert.equal(new Set(s.threads.map(t => t.lens)).size, s.threads.length, `${s.id} tells one subject twice`)
    assert.deepEqual([...new Set(scenesOf(s).map(x => x.scene.age))].sort(), [1, 2, 3], s.id); assert.ok(s.threads.every(t => t.quiz), s.id); assert.ok(minutes(s).read >= 5, s.id); assert.ok(s.sources.length >= 4, s.id)
    for (const m of text(s.id).matchAll(/^!try\s+(\S+)/gm)) assert.ok(tries.has(m[1]), `${s.id}: ${m[1]}`)
  }
})

test('a film may run to its end, and a still belongs to a film that is shown', () => {
  const s = parse('x', '# X\ncover = a\nwall = b\n## watch\n!clip abcdefghijk | 0:20 | end | A film | Somebody | About it\n0:40 | Here\n!clip bcdefghijkl | 1:00 | 2:30 | Another | Someone\n## pictures\na = film:abcdefghijk/2 | 1280x720 | 50 50 | A still\nb = Photo.jpg | 100x50 | 10 20 | A photo | with a bar\n')
  assert.deepEqual(faults(s), []); assert.deepEqual(clipsOf(s).map(c => [c.from, c.to]), [[20, 0], [60, 150]]); assert.equal(minutes(s).watch, 2, 'only a known length is counted')
  assert.deepEqual(s.pics.a.by, { title: 'A film', by: 'Somebody' }); assert.equal(s.pics.b.by, undefined); assert.deepEqual([s.pics.b.x, s.pics.b.y, s.pics.b.say, s.wall], [10, 20, 'A photo | with a bar', 'b'])
  assert.match(faults(parse('y', '# Y\ncover = a\n## pictures\na = film:abcdefghijk/2 | 1280x720 | 50 50 | A still\n')).join(), /not from a film shown here/)
  assert.match(faults(parse('z', '# Z\ncover = a\n## watch\n!clip abcdefghijk | 0:20 | 1:00 | A film | Somebody\n1:30 | Too late\n## pictures\na = P.jpg | 9x9 | 50 50 | A\n')).join(), /1:30 is outside/)
})

test('a line round a grid of dots comes back to itself as often as the greatest number that divides both sides', () => {
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  for (let x = 1; x < 8; x++) for (let y = 1; y < 6; y++) { const z = Array<State>(x * y).fill(0), l = trace(x, y, z, z); assert.equal(l.length, g(x, y), `${x} by ${y}`); assert.equal(l.reduce((n, a) => n + a.length, 0), 4 * x * y, 'every quarter turn is walked once') }
  const nine = Array<State>(9).fill(1); assert.equal(trace(3, 3, nine, nine).length, 9, 'parted everywhere, each dot has its own ring')
})

test('the metres of known verses are heard', () => {
  const heard = (p: string) => fit(p.split('\n').map(l => scan(l)))?.en ?? 'none'
  assert.match(heard('ఉప్పు కప్పురంబు నొక్కపోలిక నుండు\nచూడ చూడ రుచుల జాడ వేరు\nపురుషులందు పుణ్య పురుషులు వేరయ\nవిశ్వదాభిరామ వినురవేమ'), /ataveladi/i)
  assert.match(heard('పలికెడిది భాగవతమఁట\nపలికించెడివాఁడు రామభద్రుండఁట నేఁ\nబలికిన భవహర మగునఁట\nపలికెద వేఱొండు గాథ పలుకఁగ నేలా'), /kanda/i)
  assert.match(heard('ఇమ్మనుజేశ్వరాధములకిచ్చి పురంబులు వాహనంబులున్\nసొమ్ములు గొన్ని పుచ్చుకొని సొక్కి శరీరము వాసి కాలుచే'), /utpala/i)
})
