// The ready-made drawings themselves: every one draws, gives nothing away, and says so when it can’t make sense of what was typed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose, figureOf, FIGURES, SUBJECTS } from '../../src/ready/catalogue.ts'
import { V, type Kept, type Vals } from '../../src/ready/read.ts'
import { plainly, same, toSvg, whole, type Scene, type Slot } from '../../src/ready/scene.ts'
import { GROUPS, FRAMES } from '../../src/rough/frames.ts'

const slots = (s: Scene) => whole(s, false).filter((p): p is Slot => p.t === 'slot'), texts = (svg: string) => svg.split('<text').length - 1
/** Its settings at first, and with every other choice there is. */
const settings = (id: string): Vals[] => {
  const asks = figureOf(id)!.asks ?? [], out: Vals[] = [{}], picks = asks.filter(a => a.t === 'pick'), open = (v: Vals) => new V(asks, { v })
  for (const a of asks) if (a.t === 'tick') out.push({ [a.k]: !a.was })
  for (const a of picks) for (const [o] of a.of) { const v: Vals = { [a.k]: o }; if (a.when && !a.when(open(v))) for (const b of picks) for (const [x] of b.of) if (b !== a && a.when(open({ [b.k]: x }))) v[b.k] = x; out.push(v) }
  return out
}
const quietly = <T>(f: () => T): { r: T; said: unknown[] } => { const was = console.error, said: unknown[] = []; console.error = (...a) => { said.push(a) }; try { return { r: f(), said } } finally { console.error = was } }

test('there are many, each with a name and a place of its own', () => {
  assert.ok(FIGURES.length > 240); assert.equal(new Set(FIGURES.map(f => f.id)).size, FIGURES.length); const known = SUBJECTS.map(s => s[0]); for (const f of FIGURES) { assert.ok(f.name && known.includes(f.in), f.id); for (const s of f.also ?? []) assert.ok(known.includes(s) && s !== f.in, f.id); const keys = (f.asks ?? []).map(a => a.k); assert.equal(new Set(keys).size, keys.length, f.id) }
  for (const [s] of SUBJECTS) assert.ok(FIGURES.filter(f => f.in === s).length > 10, s)
})
test('every one draws, with every choice, and nothing in it is out of place', () => {
  for (const f of FIGURES) for (const v of settings(f.id)) {
    const { r: s, said } = quietly(() => compose(f.id, { v })), name = `${f.id} ${JSON.stringify(v)}`; assert.equal(said.length, 0, `${name}: ${String(said[0])}`); assert.equal(s.wrong, undefined, name); assert.ok(s.parts.length || s.says.length, name)
    for (const show of [false, true]) { const p = toSvg(s, { show }); assert.doesNotMatch(p.svg, /NaN|undefined|Infinity|\[object/, name); assert.ok(p.w > 10 && p.h > 10 && p.w < 2600 && p.h < 3200, `${name}: ${p.w} by ${p.h}`) }
    const ids = slots(s).map(x => x.id), twice = ids.find((x, i) => ids.indexOf(x) !== i); assert.equal(twice, undefined, `${name} has two places called ${twice}`)
  }
})
test('nothing of the answer shows before it is asked for, and nothing moves when it is', () => {
  for (const f of FIGURES) for (const v of settings(f.id)) {
    const s = compose(f.id, { v }), name = `${f.id} ${JSON.stringify(v)}`, a = toSvg(s), b = toSvg(s, { show: true }); assert.deepEqual([a.box.x, a.box.y, a.w], [b.box.x, b.box.y, b.w], name); assert.ok(b.h >= a.h && b.h - a.h < 160, `${name}: ${a.h} to ${b.h}`); assert.ok(!a.svg.includes('class="an"') && !a.svg.includes('data-ans'), name)
    // As many words as stand there from the start, and not one more.
    const all = whole(s, false), given = all.filter(p => !p.ans && ((p.t === 'word' && p.s) || (p.t === 'slot' && p.given))).length; assert.equal(texts(a.svg), given, name)
    const holds = s.parts.some(p => p.ans || (p.t === 'slot' && p.answer !== undefined)) || s.says.some(q => q.ans); if (!f.answers) assert.ok(!holds, `${name} has an answer, but doesn’t say so`)
  }
})
test('what is typed is judged by what it means', () => {
  for (const f of FIGURES) { const s = compose(f.id), all = slots(s).filter(x => x.answer), mine = Object.fromEntries(all.map(x => [x.id, x.answer!])); for (const x of all) assert.ok(same(x.answer!, x.answer!) && same(plainly(x.answer!), x.answer!), `${f.id}: ${x.answer}`); const p = toSvg(s, { show: true, mine }); assert.ok(!p.svg.includes('line-through'), f.id) }
  for (const [a, b] of [['1/2', '0.5'], ['2^10', '1024'], ['b, a', 'a, b'], ['{q1, q0}', 'q0,q1'], ["A'B", 'A′B'], [' 12.50 ', '12.5'], ['inf', '∞'], ['Yes', 'yes'], ['ε', 'ε'], ['3 , 4', '3,4'], ['0.33', '1/3']]) assert.ok(same(a, b), `${a} ${b}`)
  for (const [a, b] of [['1/3', '0.5'], ['ab', 'ba'], ['12', '21'], ['a', 'a, b'], ['', '0'], ['no', 'yes'], ['1000', '1024']]) assert.ok(!same(a, b), `${a} ${b}`)
})
test('odd things typed into the settings are answered in plain words', () => {
  const odd = ['', ' ', '0', '-1', '7', '999999999', 'x', 'zz top', '((', '))', ';;;', 'a b c d e', '1 2 3', 'A->B', 'A -> B, B -> A', '1/0', 'π', '😀', 'S -> S', '= = =', '%$#', '0.0000001', 'select', 'q0 a q0', '1e99', 'T(n) = T(n)', 'a = b', '[1, 2', '"', '\\', 'P1: x = 1']
  for (const f of FIGURES) for (const a of f.asks ?? []) if (a.t === 'text' || a.t === 'long') for (const o of odd) {
    const v: Vals = { [a.k]: o }; for (const b of f.asks!) if (b.t === 'pick' && a.when && !a.when(new V(f.asks!, { v }))) for (const [x] of b.of) if (a.when(new V(f.asks!, { v: { ...v, [b.k]: x } }))) { v[b.k] = x; break }
    const name: string = `${f.id}.${a.k} “${o}”`, t = performance.now(), { r: s, said } = quietly(() => compose(f.id, { v })), ms = performance.now() - t; assert.equal(said.length, 0, `${name}: ${String((said[0] as unknown[] | undefined)?.[1])}`); assert.ok(ms < 1500, `${name} took ${Math.round(ms)} ms`); assert.doesNotMatch(toSvg(s, { show: true }).svg, /NaN|undefined|\[object/, name); if (s.wrong) assert.match(s.wrong, /[.!?)…”]$/, `${name}: ${s.wrong}`)
  }
})
test('a drawing of a newer kind doesn’t break an older Kalam', () => { const s = compose('not yet thought of', { v: { a: 1 } }); assert.match(s.wrong!, /newer Kalam/); assert.equal(toSvg(s).w > 0, true) })
test('a node that was dragged stays where it was put', () => {
  const s = compose('graph'), n = slots(s).find(x => x.move)!, k: Kept = { at: { [n.move!]: [500, 400] } }, t = slots(compose('graph', k)).find(x => x.move === n.move)!; assert.ok(Math.abs(t.x + t.w / 2 - 500) < 1 && Math.abs(t.y + t.h / 2 - 400) < 1); assert.notDeepEqual([n.x, n.y], [t.x, t.y])
})
test('the rough sheet has them empty, as ink that can be rubbed out', () => {
  // A page measures its words. Here every letter is as wide as any other.
  Object.assign(globalThis, { OffscreenCanvas: class { getContext() { return { font: '', measureText: (s: string) => ({ width: s.length * 7 }) } } } })
  const p = { cols: 4, rows: 3 } as never, all = [...FRAMES, ...GROUPS.flatMap(g => g.of)]; assert.ok(all.length > 40); assert.equal(new Set(all.map(f => f.id)).size, all.length)
  for (const f of all) { const ink = f.make(p, {}) as { type: string; pts?: number[]; text?: string }[]; assert.ok(ink.length, f.id); assert.doesNotMatch(JSON.stringify(ink), /null|NaN/, f.id); for (const i of ink) assert.ok(i.type === 'text' ? i.text : i.pts!.length >= 4, f.id); for (const a of f.asks ?? []) assert.ok(a.t !== 'text' && a.t !== 'long', f.id) }
})
