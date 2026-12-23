import { h } from '../app/ui'
import type { Chart } from './story'

const money = (n: number) => n.toLocaleString('en-IN')
const span = (lo: number, hi: number) => (lo === hi ? money(lo) : `${money(lo)} to ${money(hi)}`)
/** Numbers drawn plainly: bars that may cover a range, or one bar shared out. */
export function chart(c: Chart): HTMLElement {
  const top = Math.max(...c.rows.map(r => r.hi)), sum = c.rows.reduce((n, r) => n + r.lo, 0)
  const body = c.kind === 'split'
    ? h('div', { class: 'split' }, h('div', { class: 'whole' }, ...c.rows.map((r, i) => h('i', { style: `flex:${r.lo};--n:${i}`, title: `${r.label}: ${money(r.lo)}` }))), h('dl', {}, ...c.rows.flatMap((r, i) => [h('dt', { style: `--n:${i}` }, r.label), h('dd', {}, `${Math.round((r.lo / sum) * 100)}%`)])))
    : h('div', { class: 'tbars' }, ...c.rows.map(r => h('div', { class: 'tbar' }, h('span', {}, r.label), h('div', {}, h('i', { style: `--a:${(r.lo / top) * 100}%;--b:${(r.hi / top) * 100}%` }), h('b', { style: `--b:${(r.hi / top) * 100}%` }, span(r.lo, r.hi))))))
  return h('figure', { class: 'chart' }, h('figcaption', {}, c.title), body, h('p', {}, c.about))
}
