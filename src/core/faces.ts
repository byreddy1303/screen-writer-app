import list from './faces.json'

/**
 * The typefaces built in. Their files, and the rules that name them, are put
 * in place when the app is built. A typeface is loaded only once something is
 * written in it.
 */
export interface Face { id: string; name: string; /** Its name in Telugu, for one that writes Telugu. */ te?: string; group: string; about: string; /** What goes in a style: this face, then others for what it lacks. */ css: string; /** How large to show it in the list, since they differ. */ size?: number }
const END: Record<string, string> = { Everyday: 'serif', 'By hand': 'cursive', 'Brush and flourish': 'cursive', 'Typewriter and code': 'monospace' }
export const FACES: Face[] = (list as (Omit<Face, 'css'> & { css?: string })[]).map(f => ({ id: f.id, name: f.name, te: f.te, group: f.group, about: f.about, size: f.size, css: f.css ?? `"${f.name}", "Anek Telugu Variable", ${END[f.group] ?? 'sans-serif'}` }))
/** What text is in until another typeface is chosen. */
export const usual = 'Anek, the usual one'

/** Our name for a typeface on other people's pages, so that putting it there can't change how their own words look. */
export const ownName = (id: string) => `sw-${id}`
/** What words drawn on a page are in. */
export const drawnIn = (face: string) => { const f = FACES.find(x => x.id === face); return f ? `"${ownName(f.id)}", ${f.css}` : faceOf(face) }
/** Its files, for pages that don't have the rules naming them. Where there are two, the second has the Telugu letters. */
export const filesOf = (face: string): { files: string[]; weight: string } | null => {
  const f = (list as { id: string; te?: string; had?: string[]; wght?: string }[]).find(x => x.id === face)
  return f ? { files: (f.had ?? [`face-${face}`, ...(f.te ? [`face-${face}-te`] : [])]).map(n => `fonts/${n}.woff2`), weight: f.wght ?? '400' } : null
}
export const TELUGU = 'U+0951-0952, U+0964-0965, U+0C00-0C7F, U+200C-200D, U+25CC'

const first = (css: string) => css.split(',')[0].replace(/["']/g, '').trim().toLowerCase()
/** Which built-in face a style names, if any. */
export const faceName = (css: string | undefined | null): Face | undefined => (css ? FACES.find(f => first(f.css) === first(css) || f.name.toLowerCase() === first(css)) : undefined)
/** Any typeface, built in or the Mac's own, as a style. */
export const faceOf = (name: string): string => FACES.find(f => f.id === name || f.name === name)?.css ?? `"${name.replace(/"/g, '')}", "Anek Latin Variable", "Anek Telugu Variable", sans-serif`
