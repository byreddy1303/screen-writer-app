import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Calc, format } from '../../src/rough/calc.ts'
import { alike } from '../../src/rough/question.ts'
import { clock, inOrder, nameOf, type SheetRec } from '../../src/rough/store.ts'

/** Keys apart by spaces, digits run together. */
const sum = (keys: string, c = new Calc()) => { for (const k of keys.split(' ')) for (const x of /^[\d.]+$/.test(k) ? [...k] : [k]) c.press(x); return c }
const is = (keys: string, main: string, top?: string) => { const c = sum(keys); assert.equal(c.main, main, keys); if (top !== undefined) assert.equal(c.top, top, keys) }

test('sums follow the usual order, and show themselves above the answer', () => {
  is('2 + 3 × 4 =', '14', '2 + 3 × 4 ='); is('( 2 + 3 ) × 4 =', '20', '(2 + 3) × 4 ='); is('100 + 2 × 4 ÷ 3 =', '102.666666667'); is('145 × ( 20 − 3 ) ÷ 7 =', '352.142857143')
  is('9 − 4 − 3 =', '2'); is('2 ^ 3 ^ 2 =', '512'); is('17 mod 5 =', '2'); is('7 neg mod 3 =', '2'); is('0.1 + 0.2 =', '0.3'); is('3 neg × 5 =', '−15', '(−3) × 5 =')
  // Brackets left open are closed, and a sign left hanging is dropped.
  is('2 × ( 3 + 4 =', '14'); is('5 + =', '5'); is('8 × × 2 =', '16'); is('6 + − 2 =', '4')
})
test('the number comes first and the function after it, as in GATE', () => {
  is('30 log × 10 + 2 =', '16.7712125472', 'log(30) × 10 + 2 ='); is('20 log × 3 − 7 =', '−3.09691001301'); is('34 × 20 log + 50 =', '94.2350198526'); is('30 sin', '0.5'); is('60 cos', '0.5'); is('45 tan', '1'); is('180 sin', '0'); is('90 cos', '0')
  is('0.5 asin', '30'); is('1 atan', '45'); is('8 log2', '3'); is('1 exp', '2.71828182846'); is('3 ten', '1000'); is('5 fact', '120', '5!'); is('20 fact', '2.4329020082e18'); is('4 inv', '0.25'); is('27 cbrt', '3'); is('7 neg abs', '7'); is('5 sq', '25', '5²'); is('4 cube', '64'); is('2 sqrt', '1.41421356237'); is('15 pct', '0.15')
  is('27 root 3 =', '3', '27 ^ 1/3 ='); is('8 neg root 3 =', '−2'); is('81 logy 3 =', '4', '81 log base 3 ='); is('2 ^ 10 =', '1024'); is('( 3 + 1 ) sqrt', '2', '√(3 + 1)'); is('2 + 9 sqrt × 2 =', '8')
})
test('angles, constants, powers of ten and memory', () => {
  const r = new Calc(); r.deg = false; assert.equal(sum('π sin', r).main, '0'); assert.equal(sum('C π ÷ 2 = cos', r).main, '0')
  is('π', '3.14159265359'); is('2 π =', '6.28318530718', '2 × π ='); is('1.5 Exp 3 =', '1500'); is('2 Exp neg 3 =', '0.002'); is('6 Exp 23 × 2 =', '1.2e24')
  const c = sum('12 MS C 5 M+ C MR'); assert.equal(c.main, '17'); assert.equal(sum('C 7 M- C 2 × MR =', c).main, '20'); assert.equal(sum('MC', c).memory, null)
})
test('typing, taking back, going on from an answer', () => {
  is('1 2 3 back', '12'); is('0 0 7', '7'); is('1 . 5 . 2', '1.52'); is('5 back', '0'); is('2 + 3 = × 4 =', '20', '5 × 4 ='); is('2 + 3 = 7', '7', ''); is('2 + 3 = sq', '25'); is('5 neg neg', '5'); is('3 + 4 C', '0', '')
  assert.equal(sum('2 + 3 =').line, '2 + 3 = 5'); assert.equal(sum('30 sin').line, 'sin(30) = 0.5'); assert.equal(sum('12').line, '12')
})
test('sums with no answer say why, and the next key starts again', () => {
  is('5 ÷ 0 =', 'Can’t divide by 0'); is('90 tan', 'tan has no value there'); is('0 log', 'That needs a number above 0'); is('4 neg sqrt', 'No real answer'); is('2 asin', 'That needs a number from −1 to 1'); is('2.5 fact', 'n! needs a whole number'); is('200 fact', 'Too big'); is('10 ^ 400 =', 'Too big')
  assert.equal(sum('5 ÷ 0 = 7 + 1 =').main, '8'); assert.equal(sum('5 ÷ 0 =').line, '')
})
test('against ordinary arithmetic, a thousand times over', () => {
  let s = 7; const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n }
  for (let i = 0; i < 1000; i++) {
    const n = 2 + rnd(5); let keys = String(1 + rnd(99)), js = keys
    for (let k = 1; k < n; k++) { const o = rnd(4), v = 1 + rnd(99), open = rnd(4) === 0; keys += ` ${'+−×÷'[o]} ${open ? `( ${v} + ${k} )` : v}`; js += `${'+-*/'[o]}${open ? `(${v}+${k})` : v}` }
    const want = Number(eval(js)), got = Number(sum(`${keys} =`).main.replace('−', '-').replace('−', '-'))
    assert.ok(Math.abs(got - want) <= Math.abs(want) * 1e-10 + 1e-10, `${js}: ${got} is not ${want}`)
  }
})
test('numbers are shown short', () => { assert.equal(format(1 / 3), '0.333333333333'); assert.equal(format(123456789012), '123456789012'); assert.equal(format(-2.5), '−2.5'); assert.equal(format(1.5e-9), '1.5e−9'); assert.equal(format(3e20), '3e20') })

test('sheets are named and ordered as the test is', () => {
  const s = (no: number, q?: number, part?: number): SheetRec => ({ id: `${no}${q}${part}`, no, q, part, ms: 0, n: 1, touched: 0 })
  const one = { sheets: [s(1, 12, 1), s(1, 3, 1), s(1), s(2)] }; assert.deepEqual(inOrder(one.sheets).map(x => nameOf(x, one)), ['Q 3', 'Q 12', 'Sheet 1', 'Sheet 2'])
  const two = { sheets: [s(1, 1, 2), s(1, 2, 1), s(1, 1, 1)], parts: ['General Aptitude', 'Computer Science and Information Technology'] }; assert.deepEqual(inOrder(two.sheets).map(x => nameOf(x, two)), ['GA Q 1', 'GA Q 2', 'CSIT Q 1'])
  const same = { sheets: [s(1, 1, 2), s(1, 1, 1)], parts: ['', ''] }; assert.deepEqual(inOrder(same.sheets).map(x => nameOf(x, same)), ['Section 1 Q 1', 'Section 2 Q 1'])
  assert.equal(clock(222_000), '3:42'); assert.equal(clock(3_725_000), '1:02:05')
})
test('two questions with one number are told apart by their words, but only when there are enough of them', () => {
  const a = 'the ratio boys girls class seven three among options acceptable'.split(' '), b = 'consider the four variable boolean function minterms minimal literals'.split(' ')
  assert.equal(alike(a, b), false); assert.equal(alike(a, [...a, 'save', 'next']), true); assert.equal(alike(a, ['loading']), true); assert.equal(alike(undefined, b), true)
})
