import { clothTile, tileSvg, WAYS, type Cloth } from '../core/cloth'
import { lively } from '../app/flourish'
import { LENSES, type Age, type Lens, type Story } from './story'

/**
 * How far someone has come with a story, shown as cloth on a loom. The three
 * ages are the warp and the seven threads the weft, so every part read weaves
 * one square. A question answered rightly puts gold into that row's edge.
 */
export interface Woven { read: string[]; sure: Lens[] }
let made = 0
const CELL = 30, GAP = 2, TOP = 13, EDGE = 9
export function loomSvg(s: Story, w: Woven, cloth: { cloth: Cloth; way: number }, tall = CELL): string {
  const id = `loom${++made}`, t = clothTile(cloth.cloth), c = WAYS[cloth.way % WAYS.length].c, k = 22 / Math.max(t.w, t.h), rows = LENSES.map(l => s.threads.find(x => x.lens === l)).filter(x => !!x), W = 3 * CELL + 2 * GAP + EDGE * 2, H = rows.length * (tall + GAP) - GAP
  const cell = (x: number, y: number, key: string, on: boolean) => `<g class="cell${on ? ' on' : ''}" data-key="${key}"><rect x="${x}" y="${y}" width="${CELL}" height="${tall}" class="gap"/><g class="cloth"><rect x="${x}" y="${y}" width="${CELL}" height="${tall}" fill="${c[0]}"/><rect x="${x}" y="${y}" width="${CELL}" height="${tall}" fill="url(#${id})"/></g></g>`
  return `<svg class="loom" viewBox="-6 0 ${W + 12} ${H + TOP + 16}" aria-hidden="true"><defs><pattern id="${id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="scale(${k})">${tileSvg(t, c)}</pattern></defs>
    <g class="warp">${Array.from({ length: 34 }, (_, i) => `<path d="M${(i + 0.5) * (W / 34)} 5V${H + TOP + 12}"/>`).join('')}</g>
    ${rows.map((r, i) => { const y = TOP + i * (tall + GAP); return `<g data-lens="${r.lens}">${[0, W - EDGE].map(x => `<rect class="zari${w.sure.includes(r.lens) ? ' on' : ''}" x="${x + 1}" y="${y}" width="${EDGE - 3}" height="${tall}"/>`).join('')}${([1, 2, 3] as Age[]).map((a, j) => (r.scenes.some(x => x.age === a) ? cell(EDGE + j * (CELL + GAP), y, `${r.lens}${a}`, w.read.includes(`${r.lens}${a}`)) : '')).join('')}</g>` }).join('')}
    <g class="beam"><rect x="-6" y="0" width="${W + 12}" height="8" rx="4"/><rect x="-6" y="${H + TOP + 5}" width="${W + 12}" height="8" rx="4"/></g></svg>`
}
/** Weave a square in, a few rows of thread at a time. */
export function weaveIn(box: ParentNode, key: string) {
  for (const g of box.querySelectorAll<SVGGElement>(`.loom [data-key="${key}"]`)) {
    if (g.classList.contains('on')) continue
    g.classList.add('on'); if (lively()) g.querySelector('.cloth')!.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 760, easing: 'steps(9, end)' })
  }
}
export function gild(box: ParentNode, lens: Lens) { for (const r of box.querySelectorAll(`.loom [data-lens="${lens}"] .zari`)) r.classList.add('on') }
