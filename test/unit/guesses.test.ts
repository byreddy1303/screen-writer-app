import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { beside, choose, correct, knowing, learn, unlike, type Known } from '../../src/core/guesses.ts'

const LIST = (JSON.parse(readFileSync('node_modules/subtlex-word-frequencies/index.json', 'utf8')) as { word: string; count: number }[]).slice(0, 30000)
/** The words the app begins with, before it has seen any notes. */
function fresh(): Known {
  const k = knowing(), all = LIST.reduce((t, x) => t + x.count, 0)
  for (const { word, count } of LIST) if (/^([a-z]{2,}|a|i)$/i.test(word)) k.common.set(word.toLowerCase(), count / all)
  for (const t of readFileSync('src/app/terms.txt', 'utf8').split(/[\n,]+/)) learn(k, t.trim(), 3)
  return k
}
const K = fresh(), says = (text: string, others: string[] = [], picture: string | null = null, k = K) => choose({ text, others, picture }, k)

test('the second reader settles what the first was unsure of', () => {
  assert.equal(says('Leap sort is stable', ['heap sort is stable'], 'heap sort is stable').text, 'Heap sort is stable')
  assert.equal(says('the Los an exit', ['the Las an exit'], 'the has an exit').text, 'the has an exit')
  // With one reading alone there is nothing to doubt it by.
  for (const t of ['the end', 'a Leap year', 'see the graph of nodes']) assert.equal(says(t).text, t)
  // It is worse at reading, so against a likely word it counts for little.
  assert.equal(says('the queue is empty', [], 'the qucve is emply').text, 'the queue is empty')
  assert.equal(says('this is the last page', [], 'with is the last page').text, 'this is the last page')
})

test('words that belong together are found though neither reader saw them', () => {
  assert.equal(says('a Leap has a root', [], 'a Weap has a root').text, 'a heap has a root')
  const { text, doubts } = says('Keep sort', ['Keep sart'], 'Weep sort'); assert.equal(text, 'Keep sort'); assert.deepEqual(doubts?.map(d => [d.at, d.or]), [[0, ['Heap']]], 'too far to change by itself, but offered')
  // Once it has been put right, that settles it.
  const k = fresh(); correct(k, 'Keep', 'Heap'); learn(k, 'Heap sort', 3)
  assert.equal(says('Keep sort', ['Keep sart'], 'Weep sort', k).text, 'Heap sort'); assert.equal(says('Keep going', [], 'Keep going', k).text, 'Keep going', 'and not where it makes no sense')
})

test('names in capitals', () => {
  assert.equal(says('an NAA and a DEA', ['an NFA and a DEA', 'an NAA and a DFA'], 'an NIA and a DFA').text, 'an NFA and a DFA')
  assert.equal(says('the Tlb is small', ['the TLB is small'], 'the TLB is small').text, 'the TLB is small')
  // One that isn't known stays as it was read.
  for (const name of ['URL', 'MIT', 'PDF', 'OS', 'API']) assert.equal(says(`uses the ${name} here`, [], `uses the ${name.slice(0, -1)}E here`).text, `uses the ${name} here`)
  assert.equal(says('NOT IN PLACE', [], 'NOT IN PLACE').text, 'NOT IN PLACE')
})

test('names, numbers and signs stay as they were read', () => {
  for (const t of ['Kalyan went to Bathukamma', 'in 1998 it was 42%', 'x = 5, y = 7', 'B+ tree of order 5', 'Hyderabad, Telangana']) assert.equal(says(t, [], t).text, t)
  assert.equal(says('sort, (Leap) sort.', ['sort, (heap) sort.'], 'sort, (heap) sort.').text, 'sort, (heap) sort.', 'with the signs that stood around it')
  assert.equal(says('It runs a CPU', [], 'It runs a CPU').text, 'It runs a CPU')
})

test('a small letter that was written big is still a small letter', () => {
  assert.equal(says('heap Sort is Stable').text, 'heap sort is stable'); assert.equal(says('Sort it').text, 'Sort it', 'but the first may well be a capital')
  assert.equal(says('so Kalyan sorts').text, 'so Kalyan sorts')
})

test('a formula is known by its other readings', () => {
  assert.equal(says('On', ['O \\left( n ^ { 2 } \\right)', 'O(n²)']).formula, true)
  const mixed = says('it is O(n^L)', ['i t \\ i s \\ O \\left( n ^ { L } \\right)']); assert.equal(mixed.formula, true); assert.equal(mixed.text, 'it is O(n^L)')
  assert.equal(says('it is sorted', ['it is sarted']).formula, undefined); assert.deepEqual(says('\\frac { 1 } { 2 }'), { text: null, formula: true })
  assert.deepEqual(choose({ text: null }, K), { text: null }); assert.deepEqual(choose({ text: '  ', others: [], picture: 'x' }, K), { text: null })
})

test('it learns from what is put right', () => {
  const k = fresh(), was = says('a trie is a troe', ['a trie is a trae'], null, k).text!
  assert.notEqual(was, 'a trie is a tree in Teluguland')
  assert.equal(says('see Bathukamna', [], 'see Bathukamna', k).text, 'see Bathukamna')
  correct(k, 'Bathukamna', 'Bathukamma'); learn(k, 'see Bathukamma', 3)
  assert.equal(says('see Bathukamna', [], 'see Bathukamna', k).text, 'see Bathukamma')
})

test('words are set side by side, though one reader saw more of them', () => {
  assert.deepEqual(beside(['dead', 'lock', 'needs'], ['deadlock', 'needs']).at(-1), 'needs'); assert.deepEqual(beside(['a', 'heap'], ['a', 'big', 'heap']), ['a', 'heap']); assert.deepEqual(beside([], ['x']), [])
  assert.ok(unlike('heap', 'leap') < unlike('heap', 'hers')); assert.equal(unlike('sort', 'sort'), 0)
})

test('what was read rightly is left alone, on prose about anything', () => {
  // Look-alike mistakes in the second reading and in the guesses, and none in the first.
  let seed = 11, all = 0, broken: string[] = []
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, sets = ['hklbf', 'aoeu', 'mnurv', 'gqy', 'sce', 'ijlt', 'rvns']
  const slip = (w: string) => { const at = [...w].flatMap((c, i) => (sets.some(s => s.includes(c)) ? [i] : [])); if (at.length < 2) return w; const i = at[Math.floor(rnd() * at.length)], s = sets.find(x => x.includes(w[i]))!; return w.slice(0, i) + s[Math.floor(rnd() * s.length)] + w.slice(i + 1) }
  const prose = readFileSync('README.md', 'utf8').split(/\n/).filter(l => /^[A-Z-]/.test(l)).join(' ').replace(/[*`|[\]()#]/g, ' ').split(/(?<=[.:])\s+/).map(s => s.trim().split(/\s+/)).filter(s => s.length > 4)
  for (const s of prose) for (let from = 0; from + 4 < s.length; from += 6) {
    const words = s.slice(from, from + 7), line = words.join(' '), got = says(line, [words.map(w => (rnd() < 0.2 ? slip(w) : w)).join(' '), words.map(w => (rnd() < 0.2 ? slip(w) : w)).join(' ')], words.map(w => (rnd() < 0.25 ? slip(w) : w)).join(' ')).text!.split(' ')
    words.forEach((w, i) => { all++; if (got[i].toLowerCase() !== w.toLowerCase()) broken.push(`${w} → ${got[i]} in “${line}”`) })
  }
  assert.ok(all > 400, `${all} words`); assert.ok(broken.length <= all * 0.004, `${broken.length} of ${all}:\n${broken.join('\n')}`)
})
