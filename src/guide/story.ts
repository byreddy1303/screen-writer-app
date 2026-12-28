/**
 * The long stories in Culture. Each is a plain text file in culture/stories,
 * so that one can be written, corrected or added without touching the app.
 *
 * A story is told along up to seven threads (its history, how it is made, what
 * it grows on, whose hands, who ruled, what it cost, what it changed), and
 * each thread through three ages. The file kalamkari.md shows every mark.
 */
export type Age = 1 | 2 | 3
export const LENSES = ['story', 'making', 'land', 'people', 'power', 'price', 'meaning'] as const
export type Lens = (typeof LENSES)[number]
export interface Pic { key: string; file: string; w: number; h: number; /** The part to keep in sight, in per cent. */ x: number; y: number; say: string; /** The film that a still comes from. */ by?: { title: string; by: string } }
export interface Quiz { ask: string; options: { label: string; ok: boolean; why?: string }[]; after: string }
export interface Step { title: string; pic?: string; text: string; why?: string }
export interface Moment { at: number; say: string }
export interface Clip { id: string; from: number; to: number; title: string; by: string; about: string; look: Moment[] }
export interface Row { label: string; lo: number; hi: number }
export interface Chart { kind: 'bars' | 'split' | 'line'; title: string; rows: Row[]; about: string; source?: number }
/** How sure we are of something: told as a legend, argued over, or looked for and not found. */
export type Sure = 'told' | 'argued' | 'unsure'
export type Part =
  | { t: 'text'; text: string; sure?: Sure }
  | { t: 'steps'; steps: Step[] }
  | { t: 'clip'; clip: Clip }
  | { t: 'chart'; chart: Chart }
  | { t: 'try'; what: string; say: string }
/** Words, and the pictures that stand beside them while they are read. */
export interface Beat { pics: string[]; parts: Part[] }
export interface Scene { age: Age; year: string; title: string; beats: Beat[] }
export interface Thread { lens: Lens; title: string; idea: string; scenes: Scene[]; quiz?: Quiz }
export interface Era { name: string; years: string; say: string }
export interface Word { id: string; te: string; say: string }
export interface Source { n: number; title: string; url: string }
export interface Story {
  id: string; title: string; hook: string; cover: string; /** A picture for the wall of entries, if the cover isn't the best one there. */ wall: string; shade: string; ink: string
  eras: [Era, Era, Era] | null; open?: Quiz; threads: Thread[]; watch: Clip[]
  retell: string[]; words: Word[]; sources: Source[]; pics: Record<string, Pic>; order: string[]
}

const cells = (s: string) => s.split('|').map(x => x.trim())
export const seconds = (s: string) => s.split(':').reduce((n, x) => n * 60 + +x, 0)
export const clock = (n: number) => { const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = String(Math.floor(n % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}` }

export function parse(id: string, raw: string): Story {
  const s: Story = { id, title: '', hook: '', cover: '', wall: '', shade: '#1b2142', ink: '#b0135a', eras: null, threads: [], watch: [], retell: [], words: [], sources: [], pics: {}, order: [] }
  const lines = raw.replace(/\r/g, '').split('\n'), eras: Era[] = []
  let i = 0, part = '', thread: Thread | null = null, scene: Scene | null = null, beat: Beat | null = null, text: string[] = [], sure: Sure | undefined
  const put = (p: Part) => { if (!scene) return; if (!beat) scene.beats.push((beat = { pics: [], parts: [] })); beat.parts.push(p) }
  const flush = () => { if (text.length) put({ t: 'text', text: text.join(' '), ...(sure && { sure }) }); text = []; sure = undefined }
  const quiz = (ask: string): Quiz => {
    const q: Quiz = { ask, options: [], after: '' }
    for (; i < lines.length && /^[-+=]\s/.test(lines[i]); i++) { const l = lines[i], [label, why] = cells(l.slice(2)); if (l[0] === '=') q.after = l.slice(2).trim(); else q.options.push({ label, ok: l[0] === '+', ...(why && { why }) }) }
    return q
  }
  const clip = (l: string): Clip => {
    const [vid, a, b, title, by, about = ''] = cells(l), c: Clip = { id: vid, from: seconds(a), to: /\d/.test(b ?? '') ? seconds(b) : 0, title, by, about, look: [] }
    for (; i < lines.length && /^\d+(:\d\d)+\s*\|/.test(lines[i]); i++) { const [at, say] = cells(lines[i]); c.look.push({ at: seconds(at), say }) }
    return c
  }
  while (i < lines.length) {
    const l = lines[i++].trimEnd(); let m: RegExpMatchArray | null
    if (!l) { flush(); continue }
    if ((m = l.match(/^# (.+)/)) && !s.title) { s.title = m[1]; continue }
    if ((m = l.match(/^## (\w+)(?:\s*\|\s*(.+))?/))) {
      flush(); part = m[1]; thread = scene = beat = null
      if ((LENSES as readonly string[]).includes(part)) s.threads.push((thread = { lens: part as Lens, title: m[2] ?? '', idea: '', scenes: [] }))
      continue
    }
    if (!part) {
      if ((m = l.match(/^\?open\s+(.+)/))) { s.open = quiz(m[1]); continue }
      if ((m = l.match(/^age([123])\s*=\s*(.+)/))) { const [name, years, say = ''] = cells(m[2]); eras[+m[1] - 1] = { name, years, say }; continue }
      if ((m = l.match(/^(hook|cover|wall|shade|ink)\s*=\s*(.+)/))) s[m[1] as 'hook'] = m[2].trim()
      continue
    }
    if (part === 'retell') { s.retell.push(l.trim()); continue }
    // Experiments that came later than the first ones, under "bench" and a number. An app from before them doesn't know the part, and leaves it out.
    if (/^bench\d*$/.test(part)) { const [at, what, say = ''] = cells(l), [lens, n] = at.split(/\s+/), to = s.threads.find(t => t.lens === lens)?.scenes[+n - 1]; if (to && what) to.beats.push({ pics: [], parts: [{ t: 'try', what, say }] }); continue }
    if (part === 'watch') { if ((m = l.match(/^!clip\s+(.+)/))) s.watch.push(clip(m[1])); continue }
    if (part === 'glossary') { const [w, te, say] = cells(l); if (say) s.words.push({ id: w, te, say }); continue }
    if (part === 'sources') { const [n, title, url = ''] = cells(l); if (+n) s.sources.push({ n: +n, title, url }); continue }
    if (part === 'pictures') {
      const at = l.indexOf('='); if (at < 0) continue
      const key = l.slice(0, at).trim(), [file, size = '', focus = '', ...say] = cells(l.slice(at + 1)), [w, h] = size.split('x').map(Number), [x, y] = focus.split(/\s+/).map(Number)
      s.pics[key] = { key, file, w: w || 1500, h: h || 1000, x: x >= 0 ? x : 50, y: y >= 0 ? y : 50, say: say.join(' | ') }; s.order.push(key); continue
    }
    if (!thread) continue
    if ((m = l.match(/^>\s*(.+)/)) && !scene) { thread.idea = m[1]; continue }
    if ((m = l.match(/^@([123])\s+([^|]*?)\s*(?:\|\s*(.+))?$/))) { flush(); beat = null; thread.scenes.push((scene = { age: +m[1] as Age, year: m[2], title: m[3] ?? '', beats: [] })); continue }
    if ((m = l.match(/^\?\s+(.+)/))) { flush(); thread.quiz = quiz(m[1]); scene = beat = null; continue }
    if (!scene) continue
    if ((m = l.match(/^!\[(.+)\]$/))) { flush(); scene.beats.push((beat = { pics: cells(m[1].replaceAll(',', '|')).filter(Boolean), parts: [] })); continue }
    if (l === '!steps') {
      flush(); const steps: Step[] = []
      for (; i < lines.length && /^\d+\s*\|/.test(lines[i]); i++) { const [, title, pic, t, why] = cells(lines[i]); steps.push({ title, ...(pic && { pic }), text: t, ...(why && { why }) }) }
      put({ t: 'steps', steps }); continue
    }
    if ((m = l.match(/^!try\s+(\w+)\s*\|\s*(.+)/))) { flush(); put({ t: 'try', what: m[1], say: m[2] }); continue }
    if ((m = l.match(/^!clip\s+(.+)/))) { flush(); put({ t: 'clip', clip: clip(m[1]) }); continue }
    if ((m = l.match(/^!chart\s+(\w+)\s*\|\s*(.+)/))) {
      flush(); const [title, rows, about = '', source] = cells(m[2])
      put({ t: 'chart', chart: { kind: m[1] as Chart['kind'], title, about, ...(+source && { source: +source }), rows: rows.split(';').map(r => { const at = r.lastIndexOf(':'), [lo, hi] = r.slice(at + 1).split('-').map(Number); return { label: r.slice(0, at).trim(), lo, hi: hi || lo } }) } }); continue
    }
    if ((m = l.match(/^~(told|argued|unsure)\s+(.+)/))) { flush(); sure = m[1] as Sure; text = [m[2]]; continue }
    text.push(l.trim())
  }
  flush()
  if (eras.filter(Boolean).length === 3) s.eras = eras as Story['eras']
  const films = clipsOf(s)
  for (const p of Object.values(s.pics)) if (p.file.startsWith('film:')) { const c = films.find(f => f.id === p.file.slice(5, 16)); if (c) p.by = { title: c.title, by: c.by } }
  return s
}

/** Every film of a story, wherever it is shown. */
export const clipsOf = (s: Story): Clip[] => [...s.watch, ...s.threads.flatMap(t => t.scenes.flatMap(c => c.beats.flatMap(b => b.parts.flatMap(p => (p.t === 'clip' ? [p.clip] : [])))))]
export const scenesOf = (s: Story) => s.threads.flatMap(t => t.scenes.map(c => ({ thread: t, scene: c, key: `${t.lens}${c.age}` })))
const wordsIn = (s: string) => s.split(/\s+/).filter(Boolean).length
/** About how long it takes to read, in minutes, and to watch. */
export function minutes(s: Story) {
  let n = 0
  for (const { scene } of scenesOf(s)) for (const b of scene.beats) for (const p of b.parts) n += p.t === 'text' ? wordsIn(p.text) : p.t === 'steps' ? p.steps.reduce((k, x) => k + wordsIn(x.text) + wordsIn(x.why ?? ''), 0) : 0
  return { read: Math.max(1, Math.round(n / 200)), watch: Math.round(clipsOf(s).reduce((k, c) => k + (c.to ? c.to - c.from : 0), 0) / 60) }
}

/** What is wrong with a story, in words. Nothing, if it is fit to show. */
export function faults(s: Story): string[] {
  const out: string[] = [], bad = (m: string) => out.push(`${s.id}: ${m}`)
  const used = new Set<number>(), said = new Set<string>()
  const words = (t: string, where: string) => {
    if (/~(told|argued|unsure)/.test(t)) bad(`a mark of doubt in ${where} stands in the middle of a paragraph, where it isn't read`)
    for (const m of t.matchAll(/\[(\d+)\]/g)) { used.add(+m[1]); if (!s.sources.some(x => x.n === +m[1])) bad(`source [${m[1]}] in ${where} is not listed`) }
    for (const m of t.matchAll(/\{([^}]+)\}/g)) { said.add(m[1]); if (!s.words.some(w => w.id === m[1])) bad(`the word {${m[1]}} in ${where} is not explained`) }
  }
  const pic = (k: string, where: string) => { if (!s.pics[k]) bad(`picture "${k}" in ${where} is not listed`) }
  const ask = (q: Quiz, where: string) => { if (q.options.length < 3) bad(`the question in ${where} has too few answers`); if (q.options.filter(o => o.ok).length !== 1) bad(`the question in ${where} needs one right answer`); if (!q.after) bad(`the question in ${where} is not explained`); if (q.options.some(o => !o.ok && !o.why)) bad(`a wrong answer in ${where} doesn’t say why`) }
  for (const p of Object.values(s.pics)) if (p.file.startsWith('film:') && (!/^film:[\w-]{11}(\/[123])?$/.test(p.file) || !p.by)) bad(`the still "${p.key}" is not from a film shown here`)
  if (!s.title) bad('it has no title'); if (!s.order.length) bad('it has no pictures'); if (s.cover) pic(s.cover, 'the cover'); else bad('it has no cover'); if (s.wall) pic(s.wall, 'the wall')
  if (s.open) ask(s.open, 'the opening')
  for (const c of clipsOf(s)) { if (!/^[\w-]{11}$/.test(c.id)) bad(`"${c.id}" is not a YouTube film`); if (c.to && c.to <= c.from) bad(`the film "${c.title}" ends before it begins`); if (!c.title || !c.by) bad(`a film has no name or maker`); for (const l of c.look) if (l.at < c.from || (c.to && l.at > c.to)) bad(`${clock(l.at)} is outside the film "${c.title}"`) }
  if (s.threads.length) {
    if (!s.eras) bad('its three ages are not named'); if (!s.hook) bad('it has no opening line'); if (!s.sources.length) bad('it has no sources'); if (s.retell.length < 4) bad('it has too little to tell back')
    for (const t of s.threads) {
      const w = `“${t.title || t.lens}”`; if (!t.title) bad(`${w} has no title`); if (!t.idea) bad(`${w} has no main idea`); if (!t.scenes.length) bad(`${w} is empty`); if (t.quiz) ask(t.quiz, w); else bad(`${w} asks nothing`)
      for (const c of t.scenes) { if (!c.beats.length) bad(`${w}, ${c.title || c.age}, is empty`); for (const b of c.beats) { b.pics.forEach(k => pic(k, w)); for (const p of b.parts) { if (p.t === 'text') words(p.text, w); if (p.t === 'steps') p.steps.forEach(x => { if (x.pic) pic(x.pic, w); words(`${x.text} ${x.why ?? ''}`, w) }); if (p.t === 'chart' && p.chart.rows.some(r => !Number.isFinite(r.lo))) bad(`a number is missing in the chart “${p.chart.title}”`) } } }
    }
    for (const x of s.sources) if (!used.has(x.n) && !s.threads.some(t => t.scenes.some(c => c.beats.some(b => b.parts.some(p => p.t === 'chart' && p.chart.source === x.n))))) bad(`source ${x.n} is listed and never used`)
    for (const x of s.words) if (!said.has(x.id)) bad(`“${x.id}” is explained and never used`)
    /* Each age has a tile near the top, and the tile shows the first picture of that age. */
    if (s.eras) for (const n of [1, 2, 3] as const) if (!s.threads.some(t => t.scenes.some(c => c.age === n && c.beats.some(b => b.pics.length)))) bad(`“${s.eras[n - 1].name}” has no picture, so its tile would be empty`)
  }
  for (const x of s.sources) if (!/^https:\/\//.test(x.url)) bad(`source ${x.n} has no address`)
  return out
}
