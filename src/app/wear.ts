/**
 * Styles for something that has to look right on its own: a note saved as a
 * web page, a note slide turned into a picture. The typefaces it uses, and
 * only those, are written out inside it.
 */
export const asUrl = (b: Blob) => new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b) })

const files = new Map<string, Promise<string>>()
const file = (url: string) => { let f = files.get(url); if (!f) files.set(url, (f = fetch(url).then(r => r.blob()).then(asUrl).catch(() => ''))); return f }

/** Stylesheets taken apart: the rules that name typefaces, and everything else. */
export async function partsOf(names: string[]): Promise<{ faces: string[]; rest: string }> {
  const all = (await Promise.all(names.map(f => fetch(f).then(r => r.text())))).join('\n')
  return { faces: all.match(/@font-face\s*\{[^}]*\}/g) ?? [], rest: all.replace(/@font-face\s*\{[^}]*\}/g, '') }
}

/** The rules for the typefaces some HTML uses, with their files inside. `sums` is whether its formulas are drawn with their own. */
export async function worn(faces: string[], html: string, sums = true): Promise<string> {
  const telugu = /[\u0c00-\u0c7f]/.test(html), low = html.toLowerCase(), named = (low.match(/font-family\s*[:=][^;}>]*/g) ?? []).join(' '), kept: string[] = []
  for (const f of faces) {
    const name = f.match(/font-family:\s*["']?([^;"'}]+)/)?.[1].trim() ?? '', te = /U\+0C00/i.test(f), math = /^KaTeX/.test(name)
    const used = math ? sums && low.includes('class="katex') : name === 'Anek Latin Variable' || (te && telugu && /^(anek|tiro)/i.test(name)) || (name === 'Eczar Variable' && /<h[1-3]|<blockquote/.test(html)) || named.includes(name.toLowerCase())
    if (!used || (te && !telugu)) continue
    const url = f.match(/url\(["']?([^)"']+)/)?.[1]
    if (url) kept.push(f.replace(/src:[^;}]+/, `src:url(${await file(url)})`))
  }
  return kept.join('')
}
