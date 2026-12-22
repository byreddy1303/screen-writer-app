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

const first = (css: string) => css.split(',')[0].replace(/["']/g, '').trim().toLowerCase()
/** Which built-in face a style names, if any. */
export const faceName = (css: string | undefined | null): Face | undefined => (css ? FACES.find(f => first(f.css) === first(css) || f.name.toLowerCase() === first(css)) : undefined)
/** Any typeface, built in or the Mac's own, as a style. */
export const faceOf = (name: string): string => FACES.find(f => f.id === name || f.name === name)?.css ?? `"${name.replace(/"/g, '')}", "Anek Latin Variable", "Anek Telugu Variable", sans-serif`
