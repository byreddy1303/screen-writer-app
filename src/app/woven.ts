import { edgeTile, motifPath, tileSvg, WAYS, type Border, type Motif, type Ways } from '../core/cloth'

/**
 * The app is dressed like a sari. The body is plain, so writing stands out.
 * Every edge carries a woven border: menus, windows, buttons, boxes to type
 * in. The rich end piece, the pallu, is kept for covers and empty rooms.
 *
 * Borders are handed to the stylesheets as pictures in CSS variables, so any
 * new part of the app is dressed by using them.
 */
export const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

/** A border as a repeating picture of a given height, wide enough to repeat on whole pixels. */
export function edge(b: Border, c: Ways, tall: number, down = false): { image: string; size: string } {
  const t = edgeTile(b)
  let k = 1
  while (k < 20 && (t.w * tall * k) % 40) k++
  const w = (t.w * tall * k) / 40, one = `<g transform="scale(${tall / 40})">${Array.from({ length: k }, (_, i) => `<g transform="translate(${i * t.w} 0)">${tileSvg(t, c)}</g>`).join('')}</g>`
  const art = `<rect width="${w}" height="${tall}" fill="${c[0]}"/>${one}`
  return down
    ? { image: uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${tall}" height="${w}"><g transform="translate(${tall} 0) rotate(90)">${art}</g></svg>`), size: `${tall}px ${w}px` }
    : { image: uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${tall}">${art}</svg>`), size: `${w}px ${tall}px` }
}
/** The least a border can be and still read as woven: one row of temples, in one colour. */
const zari = (color: string, up = true) => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="6"><path d="${up ? 'M0 6L4 1.4L8 6Z' : 'M0 0L4 4.6L8 0Z'}" fill="${color}"/></svg>`)
export const motif = (m: Motif, color: string, size = 100) => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-52 -52 104 104"><path d="${motifPath(m)}" fill="${color}" fill-rule="evenodd"/></svg>`)

/** The border each room of the app wears. */
export const ROOMS: Record<string, Border> = { library: 'kumbam', calendar: 'muggu', journal: 'banti', tijori: 'rudraksha', guide: 'mango', settings: 'nizam' }
/** The motif each room prints when something is pressed. */
export const PRINTS: Record<string, Motif> = { library: 'lotus', calendar: 'moon', journal: 'marigold', tijori: 'star', guide: 'mango', settings: 'jasmine' }

let worn = { border: 'kumbam' as Border, way: 2, dark: false }
export const wearing = () => worn
/** Dress this page in a border and a pair of colours. */
export function dressIn(o: Partial<typeof worn>) {
  worn = { ...worn, ...o }
  const c = WAYS[worn.way % WAYS.length].c, s = document.documentElement.style, go = worn.dark ? '#f0609b' : '#b0135a'
  // Pale cloth is woven the other way round, so the edge is always the darker part of a light page.
  const face: Ways = [3, 6, 8].includes(worn.way % WAYS.length) ? [c[2], c[0], c[1], c[3]] : c
  for (const [name, tall] of [['s', 10], ['m', 16], ['l', 26]] as const) { const e = edge(worn.border, face, tall); s.setProperty(`--edge-${name}`, e.image); s.setProperty(`--edge-${name}-size`, e.size) }
  const v = edge(worn.border, face, 10, true); s.setProperty('--edge-v', v.image); s.setProperty('--edge-v-size', v.size)
  s.setProperty('--zari', zari(worn.dark ? 'rgba(34,8,26,.42)' : 'rgba(255,214,130,.78)')); s.setProperty('--zari-go', zari(go)); s.setProperty('--zari-dim', zari(worn.dark ? 'rgba(236,233,226,.2)' : 'rgba(27,33,66,.16)'))
  s.setProperty('--lotus-shape', uri(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="-52 -52 104 104"><path d="${motifPath('lotus')}"/></svg>`))
  s.setProperty('--bead', uri(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="-52 -52 104 104"><circle r="50" fill="${worn.dark ? '#f2c230' : '#f0a020'}"/><path d="${motifPath('marigold')}" fill="${worn.dark ? '#a5480c' : '#c2540e'}" fill-rule="evenodd" transform="scale(1.06)"/></svg>`))
}
