import { iconPath, SHAPES } from './shapes'
import type { PenKind, ShapeKind, Tool } from './types'

/*
 * The pens in the tray, drawn standing with the tip up. --c is the ink in the
 * pen; --body, --shade and --metal come from the theme.
 */
const lit = (x: number, w: number, y: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" opacity=".28"/>`

export const PEN_ART: Record<PenKind | 'eraser', string> = {
  fountain: `
    <path d="M9 25 15 4l6 21-1.5 5h-9z" fill="var(--metal)"/><path d="M15 4l-1.7 6h3.4z" fill="var(--c)"/>
    <path d="M15 9v11" stroke="var(--shade)" stroke-width="1"/><circle cx="15" cy="21" r="1.5" fill="var(--shade)"/>
    <path d="M9.5 30h11l1 8h-13z" fill="var(--shade)"/><rect x="7" y="38" width="16" height="4" fill="var(--metal)"/>
    <rect x="7" y="42" width="16" height="30" fill="var(--c)"/>${lit(9.5, 2.5, 42, 30)}`,
  ball: `
    <path d="M13.6 9 15 4l1.4 5z" fill="var(--metal)"/><path d="M10.5 26 13 9h4l2.5 17z" fill="var(--shade)"/>
    <rect x="9" y="26" width="12" height="16" rx="1" fill="var(--c)"/><path d="M9 31h12M9 35h12M9 39h12" stroke="#000" stroke-opacity=".2"/>
    <rect x="9" y="42" width="12" height="30" fill="var(--body)"/>${lit(11, 2, 26, 46)}`,
  pencil: `
    <path d="M12.6 12 15 4l2.4 8z" fill="var(--c)"/><path d="M8 28 12.6 12h4.8L22 28l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2z" fill="#e9c999"/>
    <path d="M8 28l2.3-2 2.4 2 2.3-2 2.3 2 2.4-2 2.3 2v44H8z" fill="var(--c)"/><path d="M12.7 28v44M17.3 28v44" stroke="#000" stroke-opacity=".18"/>${lit(12.7, 4.6, 29, 43)}`,
  brush: `
    <path d="M15 3c1 6 6 10 5.5 18-.2 3-1 5-1.5 7h-8c-.5-2-1.3-4-1.5-7C9 13 14 10 15 3z" fill="var(--c)"/>
    <path d="M13 12c-1 4-1 10-.4 15M17 14c.8 4 .8 9 .4 13" stroke="#000" stroke-opacity=".2" fill="none"/>
    <path d="M10.5 28h9l1 12h-11z" fill="var(--metal)"/><path d="M10 32h10M9.8 36h10.5" stroke="var(--shade)" stroke-opacity=".5"/>
    <path d="M9.5 40h11l-1 32h-9z" fill="var(--body)"/>${lit(11.5, 2, 40, 32)}`,
  nib: `
    <path d="M9 11 21 4v18H9z" fill="var(--metal)"/><path d="M9 11 21 4v4L9 15z" fill="var(--c)"/><path d="M13 14v8M17 12v10" stroke="var(--shade)" stroke-opacity=".6"/>
    <path d="M8.5 22h13v7h-13z" fill="var(--shade)"/><rect x="7" y="29" width="16" height="43" fill="var(--body)"/>
    <rect x="7" y="33" width="16" height="5" fill="var(--c)"/>${lit(9.5, 2.5, 29, 43)}`,
  chalk: `
    <path d="M8 13c0-3 2-4 3-5 2-1 3 0 5-1s6 1 6 5v60H8z" fill="var(--c)"/>
    <path d="M8 13c2-2 4 0 6-1s5-1 8 0" stroke="#000" stroke-opacity=".16" fill="none"/>
    <g fill="#fff" opacity=".5"><circle cx="11" cy="20" r="1"/><circle cx="18" cy="25" r="1.2"/><circle cx="13" cy="32" r=".9"/><circle cx="19" cy="39" r="1"/><circle cx="11" cy="44" r="1.1"/></g>${lit(10, 2.5, 14, 58)}`,
  marker: `
    <path d="M10 13 20 6v13H10z" fill="var(--c)"/><path d="M8.5 19h13l1.5 9H7z" fill="var(--shade)"/>
    <rect x="5.5" y="28" width="19" height="44" rx="1.5" fill="var(--body)"/><rect x="5.5" y="33" width="19" height="9" fill="var(--c)"/>${lit(8, 3, 28, 44)}`,
  eraser: `
    <path d="M6 14c0-4 3-6 6-6h7c3 0 5 2 5 5v13H6z" fill="#f2a7b3"/><path d="M6 26h18v46H6z" fill="var(--body)"/>
    <path d="M6 31h18v5H6z" fill="#3c66d6"/>${lit(8.5, 3, 26, 46)}`,
}
export const penSvg = (k: PenKind | 'eraser') => `<svg class="pen" viewBox="0 0 30 72" aria-hidden="true">${PEN_ART[k]}</svg>`

const line = (d: string, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${extra}</svg>`
export const ICON = {
  browse: line('M6 3.5 18.5 11l-5.7 1.7L10 18.5z'),
  select: line('M12 4.5c4.7 0 8 2.3 8 5.5s-3.3 5.5-8 5.5-8-2.3-8-5.5 3.3-5.5 8-5.5M7.5 15c-.8.8-1 2.2 0 3s2.5.2 2.5-1.2c0-1-.8-1.7-2-1.8M9 18c.3 1-.2 2-1 2.5'),
  /** A scrawl on its way to being a letter. */
  convert: line('M2.8 14.5c.9-3.8 2.4-5.5 2.9-3.9s-1 4.4.3 4.4 1.7-3.6 2.8-3.6.1 2.9 1.4 2.9M12.6 19l4.2-12L21 19M14.1 15h5.4'),
  area: line('M7.2 6.2c2-1.6 3.3.3 5-.3s3.9-1.6 5.5.2.3 3 1 4.7-.3 3.4-1.9 4.3-1.6 2.7-3.8 2.7-2.7-1.2-4.7-.7-4.1-.4-4-2.7.7-2.3.4-4 .5-2.7 2.5-4.2z', '<path d="M7.2 6.2c2-1.6 3.3.3 5-.3s3.9-1.6 5.5.2.3 3 1 4.7-.3 3.4-1.9 4.3-1.6 2.7-3.8 2.7-2.7-1.2-4.7-.7-4.1-.4-4-2.7.7-2.3.4-4 .5-2.7 2.5-4.2z" fill="currentColor" opacity=".22" stroke="none"/>'),
  text: line('M5 7V5h14v2M12 5v14M9.5 19h5'),
  note: line('M5 5h14v9l-5 5H5zM19 14h-5v5'),
  cover: line('M4 6h16v12H4zM4 12l6-6M4 18 16 6M10 18l10-10M16 18l4-4'),
  stamp: line('M9.5 4.5h5l-1 5.5h4.5v4H6v-4h4.5zM5 18.5h14'),
  rough: line('M5 4h14v12.5L15.5 20H5zM19 16.5h-3.5V20M8 9.5h3M9.5 8v3M13.5 9.5h3M8 14.3h3M13.500 13.400h3M13.500 15.200h1.500'),
  picture: line('M4 5.5h16v13H4zM4 16l5-5 4 4 2.5-2.5L20 17', '<circle cx="15.5" cy="9.3" r="1.4"/>'),
  frames: line('M4 4.5h16v15H4zM4 9.5h16M9.3 4.5v15M14.7 9.5v10M9.3 14.5H20'),
  mirror: line('M12 3.5v17M9 8 4 17h5zM15 8l5 9h-5z'),
  laser: line('M4 20 13 11', '<circle cx="16" cy="8" r="2"/><path d="M16 2.5v1.7M21.5 8h-1.7M20 4l-1.2 1.2M20 12l-1.2-1.2M12 4l1.2 1.2"/>'),
  fade: line('M4 15c2-6 4-6 5-2s3 4 5-1', '<path d="M16.5 9.5 17 9M19 7l.4-.4M21 5.2l.1-.1"/>'),
  spot: line('M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16', '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>'),
  undo: line('M9 6 4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3'),
  redo: line('M15 6l4.5 4.5L15 15M19 10.5h-9a5 5 0 0 0 0 10h3'),
  save: line('M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14'),
  more: line('', '<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></g>'),
  close: line('M6.5 6.5l11 11M17.5 6.5l-11 11'),
  shrink: line('M4.5 12h5M9.5 12 7 9.5M9.5 12 7 14.5M19.5 12h-5M14.5 12 17 9.5M14.5 12l2.5 2.5'),
  grow: line('M4.5 12h5M4.5 12 7 9.5M4.5 12 7 14.5M19.5 12h-5M19.5 12 17 9.5M19.5 12 17 14.5'),
  skip: line('M5 5.5h14v10H5zM9 19.5h6M8.5 8.5l7 4M15.5 8.5l-7 4'),
  back: line('M14 6.5 8.5 12l5.5 5.5'),
  forth: line('M10 6.5 15.5 12 10 17.5'),
  pin: line('M9 4h6l-1 6 3 3v1.5H7V13l3-3zM12 14.5V20'),
  trash: line('M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7'),
  copy: line('M8 8h11v11H8zM5 15V5h10'),
} satisfies Partial<Record<Tool, string>> & Record<string, string>

export const SHAPE_ICON = Object.fromEntries(SHAPES.map(k => [k, line(iconPath(k))])) as Record<ShapeKind, string>
