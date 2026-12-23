import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headOf, seek, sortOf, squash } from '../../src/core/words.ts'

const PAGE = squash('The master latch follows its input while the clock is high. The slave copies it when the clock falls, so the output changes once in every period. Why it works: the master latch follows its input, and then it is shut.')
const near = (text: string, at: number, reach = 40): [string, string] => [text.slice(Math.max(0, at - reach), at), text.slice(at, at + reach)]

test('words are found where they are, however they are spaced', () => {
  assert.equal(squash('a  b\n c\u00a0d\u200be\u00adf'), 'abcdef')
  const at = PAGE.indexOf('slave'), r = seek(PAGE, near(PAGE, at))
  assert.deepEqual(r, { at: [at], fit: 1 })
})
test('the words around tell apart what is said twice', () => {
  const second = PAGE.lastIndexOf('master'), r = seek(PAGE, near(PAGE, second))
  assert.deepEqual(r.at, [second])
})
test('an answer that was still being written has more after it now', () => {
  const half = PAGE.slice(0, PAGE.indexOf('slave') + 3), at = half.length - 3, r = seek(PAGE, near(half, at))
  assert.deepEqual(r.at, [at]); assert.equal(r.fit, 1)
})
test('a changed word leaves the spot where it was', () => {
  const at = PAGE.indexOf('slave'), now = PAGE.replace('slave', 'second'), r = seek(now, near(PAGE, at))
  assert.deepEqual(r.at, [at]); assert.ok(r.fit > 0.45 && r.fit < 0.7, String(r.fit))
})
test('other words are not taken for these', () => {
  assert.ok(seek(squash('Nothing of this kind is said on this page at all, not even once.'), near(PAGE, PAGE.indexOf('slave'))).fit < 0.2)
  assert.deepEqual(seek('', ['', '']), { at: [], fit: 0 })
})
test('names that belong to a series, and names that don’t', () => {
  const m = '[data-message-id="1f-a\\"b"]>div:nth-of-type(1)>p:nth-of-type(2)'
  assert.equal(headOf(m), '[data-message-id="1f-a\\"b"]'); assert.equal(sortOf(m), '[data-message-id]')
  assert.equal(sortOf('[data-testid="conversation-turn-12"]>p'), '[data-testid^="conversation-turn-"]')
  assert.equal(sortOf('[id="post-1289"]'), '[id^="post-"]')
  assert.equal(sortOf('[id="main-column"]>p'), null, 'the main column is one of a kind')
  assert.equal(sortOf('[id="s9"]'), null, 'too little to go by')
})
