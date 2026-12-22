import assert from 'node:assert/strict'
import { test } from 'node:test'
import { after, dueAt, isDue, loadOf } from '../../src/notes/due.ts'
import type { Known, Meta } from '../../src/platform/library.ts'

const at = (d: number, h = 9) => new Date(2027, 0, d, h).getTime()
const day = (t: number) => new Date(t).getDate()

test('what is known waits longer each time, and a slip brings it back', () => {
  let k: Known | undefined, now = at(1); const waits: number[] = []
  for (let i = 0; i < 5; i++) { k = after(k, 'known', now); const next = dueAt(k); waits.push(Math.round((next - new Date(now).setHours(0, 0, 0, 0)) / 864e5)); now = next + 10 * 36e5 }
  assert.deepEqual(waits, [3, 7, 16, 35, 75])
  k = after(k, 'missed', at(5)); assert.equal(day(dueAt(k)), 6); assert.equal(k.n, 0)
  k = after(k, 'shaky', at(6)); assert.equal(day(dueAt(k)), 8)
  assert.equal(day(dueAt(after(k, 'known', at(8)))), 11, 'and it starts again from three days')
})
test('it is due from the first minute of its day, and two rounds in a day count once', () => {
  const k = after(undefined, 'missed', at(4, 23)); assert.ok(!isDue(k, at(4, 23.9))); assert.ok(isDue(k, new Date(2027, 0, 5, 0, 1).getTime()))
  const once = after(undefined, 'known', at(4, 8)), twice = after(once, 'known', at(4, 20)); assert.equal(twice.n, 1); assert.equal(after(once, 'known', at(7)).n, 2)
  // Marks made before there were waits count as known once.
  assert.equal(day(dueAt({ how: 'known', at: at(4) })), 7)
})
test('a document’s load: due now, never tried, and what comes in the week', () => {
  const meta = { id: 'pdf:a', knows: { 1: { how: 'missed', at: at(9), n: 0 }, 2: { how: 'known', at: at(9), n: 1 }, 3: { how: 'known', at: at(9), n: 3 } } } as unknown as Meta
  const l = loadOf(meta, ['1', '2', '3', '4', '5'], s => s !== '5', at(10)); assert.deepEqual(l.due, ['1']); assert.deepEqual(l.fresh, ['4']); assert.deepEqual(l.soon, [0, 1, 0, 0, 0, 0, 0])
})
