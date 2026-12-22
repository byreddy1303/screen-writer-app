import type { DiagramKind } from './paste'

/** A diagram's code, drawn. Sizes are its own, in px. */
export interface Drawn { svg: string; w: number; h: number }
export interface Wish { night?: boolean; hand?: boolean }

const engines = () => import('./engines')
/** What closes each shape of box. */
const SHUT: Record<string, string[]> = { '(((': [')))'], '([': ['])'], '[[': [']]'], '[(': [')]'], '[/': ['/]', '\\]'], '[\\': ['\\]', '/]'], '((': ['))'], '{{': ['}}'], '[': [']'], '(': [')'], '{': ['}'], '>': [']'] }
const made = new Map<string, Promise<Drawn>>()

/**
 * What to try when the code has a mistake, gentlest first. Answers from
 * ChatGPT often have brackets or signs inside a label that Mermaid takes for
 * part of the drawing; putting the label in quotes settles it.
 */
export function repairs(code: string): string[] {
  const tidy = code.replace(/\u00A0/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/^\s*```\w*\s*$/gm, '').replace(/;[ \t]*$/gm, '').trim()
  const say = (t: string) => t.trim().replace(/^"([^"]*)"$/, '$1').replace(/"([^"]*)"/g, '“$1”').replace(/"/g, '”').replace(/\\n|<br\s*\/?>/gi, '\uE000').replace(/</g, '#lt;').replace(/>/g, '#gt;').replace(/\uE000/g, '<br/>').trim()
  /** One box of a flow chart, such as A[Start (main)] or B{n > 0?}, with its words put in quotes. */
  const node = (t: string) => {
    const m = t.match(/^(\s*)([\p{L}\p{M}\w.-]*[\p{L}\p{M}\w])\s*(\(\(\(|\(\[|\[\[|\[\(|\[\/|\[\\|\(\(|\{\{|\[|\(|\{|>)([\s\S]*)$/u), tail = m?.[4].match(/^([\s\S]*?)(\s*:::\s*[\w-]+)?\s*;?\s*$/)
    if (!m || !tail) return t
    for (const shut of SHUT[m[3]]) if (tail[1].trimEnd().endsWith(shut)) { const words = tail[1].trimEnd().slice(0, -shut.length); return words.trim() ? `${m[1]}${m[2]}${m[3]}"${say(words)}"${shut}${tail[2] ?? ''}` : t }
    return t
  }
  const quote = (s: string) => (/^\s*(graph|flowchart)/m.test(s) ? s.split('\n').map(line => {
    if (/^\s*(style|classDef|class|linkStyle|click|%%|direction|end\s*$|graph\b|flowchart\b)/.test(line)) return line
    const sub = line.match(/^(\s*subgraph\s+)(?:([\w-]+)\s*\[(.+)\]|(.+?))\s*$/)
    if (sub) return sub[2] ? `${sub[1]}${sub[2]}["${say(sub[3])}"]` : /^[\w-]+$/.test(sub[4]) ? line : `${sub[1]}"${say(sub[4])}"`
    // Boxes and arrows take turns along the line.
    return line.split(/(\s*(?:<?--+[>xo]?|<?==+>?|<?-\.+->?|~~~+)(?:\s*\|[^|\n]*\|)?\s*|\s+&\s+)/).map((t, i) => (i % 2 ? t.replace(/\|([^|\n]*)\|/, (_, w) => `|"${say(w)}"|`) : node(t))).join('')
  }).join('\n') : s)
  const plain = tidy.replace(/^(\s*)([\w-]+)\s*:::\s*[\w-]+/gm, '$1$2').replace(/^\s*(style|classDef|class|linkStyle|click)\b.*$/gm, '')
  // A lone < or > in a label isn't a mistake, yet it goes missing unless it is spelled out.
  const said = quote(tidy)
  return [...new Set(/#[lg]t;/.test(said) ? [said, code, tidy, quote(plain)] : [code, tidy, said, quote(plain)])]
}

const sizeOf = (svg: string) => {
  const box = svg.match(/viewBox="([^"]+)"/)?.[1].split(/[\s,]+/).map(Number), wide = svg.match(/max-width:\s*([\d.]+)px/)?.[1]
  return { w: Math.ceil(box?.[2] || +(wide ?? 0) || 320), h: Math.ceil(box?.[3] || 200) }
}

/** Draw a diagram. The same code is drawn only once. Throws, in plain words, when the code can't be drawn. */
export function draw(kind: DiagramKind, code: string, o: Wish = {}): Promise<Drawn> {
  const key = `${kind}|${!!o.night}|${!!o.hand}|${code}`
  let d = made.get(key)
  if (!d) {
    made.set(key, (d = (async () => {
      const e = await engines(), tries = kind === 'dot' ? [code] : repairs(code)
      let first: Error | null = null
      for (const t of tries) {
        try {
          const svg = await (kind === 'dot' ? e.drawDot(t, o) : e.drawMermaid(t, o)), s = sizeOf(svg)
          // Fixed to its own size, so it can be scaled by whatever holds it.
          return { svg: svg.replace(/<svg\b([^>]*)>/, (_, a: string) => `<svg${a.replace(/\s(width|height|style)="[^"]*"/g, '')} width="${s.w}" height="${s.h}" class="drawn">`), ...s }
        } catch (why) { first ??= why as Error }
      }
      throw new Error(trouble(first!))
    })()))
    d.catch(() => made.delete(key))
    if (made.size > 200) made.delete(made.keys().next().value!)
  }
  return d
}

/** The part of the engine's complaint that helps: which line, and what is on it. */
function trouble(e: Error): string {
  const line = e.message.match(/(?:error on line|in line|line)\s+(\d+)/i)?.[1]
  return line ? `Line ${line} of this diagram’s code has a mistake.` : 'This diagram’s code has a mistake.'
}
