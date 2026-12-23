import { lively, petals } from '../app/flourish'
import type { Memory } from '../app/practice'
import { h, icon, iconButton } from '../app/ui'
import type { Icon } from '../app/icons'
import type { Cloth } from '../core/cloth'
import { chart } from './chart'
import type { Entry } from './entries'
import { film, hush } from './film'
import { gild, loomSvg, weaveIn, type Woven } from './loom'
import { creditLine, gallery, learnCredits, photo } from './pictures'
import { clipsOf, LENSES, minutes, scenesOf, type Age, type Beat, type Lens, type Pic, type Quiz, type Scene, type Step, type Story, type Thread } from './story'
import { TRY } from './try/all'

/** What is remembered about each story: the parts read, the questions known, and what was told back. */
export type Mind = Memory & { seen?: string[]; tales?: Record<string, Woven & { told?: string; said?: number[] }> }
export interface Reading {
  view: HTMLElement; entry: Entry; story: Story; mind: Mind; save(): void
  back(): void; go(id: string): void; place: string; map: HTMLElement | null; next?: { entry: Entry; pic?: Pic }
  book?: () => void; extra?: HTMLElement | null; under: string; cloth: { cloth: Cloth; way: number }
}
export const LENS: Record<Lens, { en: string; te: string; icon: Icon }> = {
  story: { en: 'The story', te: 'కథ', icon: 'tStory' }, making: { en: 'How it is made', te: 'పనితనం', icon: 'tMaking' }, land: { en: 'The land', te: 'నేల', icon: 'tLand' }, people: { en: 'Women and men', te: 'మనుషులు', icon: 'tPeople' },
  power: { en: 'Who ruled', te: 'పాలన', icon: 'tPower' }, price: { en: 'What it costs', te: 'ధర', icon: 'tPrice' }, meaning: { en: 'What it changed', te: 'సమాజం', icon: 'tMeaning' },
}
/** Some crafts are performed, built, written or eaten, so two of the threads go by other names there. */
const OTHERS: Partial<Record<Entry['walk'], Partial<Record<Lens, string>>>> = {
  stage: { making: 'How it is done', land: 'What it needs' }, stone: { making: 'How it was built', land: 'Stone and ground', price: 'What it cost' }, words: { making: 'How it works', land: 'The world around it', price: 'Who paid' }, table: { making: 'How it is cooked', land: 'From the field' }, paint: { land: 'The land' },
}
const lensName = (e: Entry, l: Lens) => OTHERS[e.walk]?.[l] ?? LENS[l].en
const SURE = { told: ['Told', 'A legend or a tradition. We have found nothing that proves it.'], argued: ['Argued over', 'People who have studied this disagree.'], unsure: ['Not known', 'We looked for this and could not find it, or could not check it.'] } as const

export function read(o: Reading): HTMLElement {
  const { story: s, entry: e, mind } = o, tales = (mind.tales ??= {}), mine = (tales[e.id] ??= { read: [], sure: [] }), deep = s.threads.length > 0, scenes = scenesOf(s), time = minutes(s)
  const pics = s.order.map(k => s.pics[k]), look = (p: Pic) => gallery(pics, pics.indexOf(p)), cover = s.pics[s.cover] ?? pics[0]
  let by: 'thread' | 'age' = 'thread', off: (() => void)[] = []

  /* ---------- words ---------- */

  let tip: HTMLElement | null = null
  const shutTip = () => { tip?.remove(); tip = null }
  const showTip = (at: HTMLElement, ...k: Node[]) => {
    const again = tip?.dataset.for === (at.dataset.id ??= String(Math.random())); shutTip(); if (again) return
    tip = h('div', { class: 'tale-tip', 'data-for': at.dataset.id, role: 'note' }, ...k); el.append(tip)
    const a = at.getBoundingClientRect(), b = el.getBoundingClientRect(), w = tip.offsetWidth, x = Math.max(16, Math.min(b.width - w - 16, a.left + a.width / 2 - b.left - w / 2)), above = a.top - o.view.getBoundingClientRect().top > tip.offsetHeight + 80
    tip.style.left = `${x}px`; tip.style.top = above ? `${a.top - b.top - tip.offsetHeight - 10}px` : `${a.bottom - b.top + 10}px`; tip.style.setProperty('--tail', `${a.left + a.width / 2 - b.left - x}px`); tip.classList.toggle('below', !above)
  }
  const cite = (n: number) => { const src = s.sources.find(x => x.n === n); return h('button', { type: 'button', class: 'cite', 'aria-label': `Source ${n}: ${src?.title ?? ''}`, onclick: (ev: Event) => { ev.stopPropagation(); showTip(ev.currentTarget as HTMLElement, h('p', {}, ...rich(src?.title ?? '')), h('a', { href: src?.url, target: '_blank', rel: 'noopener' }, 'Read it')) } }, String(n)) }
  const word = (id: string) => { const w = s.words.find(x => x.id === id); return h('button', { type: 'button', class: 'word', onclick: (ev: Event) => { ev.stopPropagation(); if (w) showTip(ev.currentTarget as HTMLElement, h('b', { lang: 'te' }, w.te), h('p', {}, ...rich(w.say))) } }, id) }
  function rich(t: string): (Node | string)[] {
    const out: (Node | string)[] = []; let at = 0
    for (const m of t.matchAll(/((?:\[\d+\])+)|\{([^}]+)\}|\*\*([^*]+)\*\*|\*([^*]+)\*/g)) {
      const cites = m[1] !== undefined; let before = t.slice(at, m.index); if (cites) before = before.trimEnd()
      if (before) out.push(before)
      out.push(cites ? h('sup', {}, ...[...m[1].matchAll(/\d+/g)].map(x => cite(+x[0]))) : m[2] !== undefined ? word(m[2]) : m[3] !== undefined ? h('b', {}, m[3]) : h('i', {}, m[4])); at = m.index + m[0].length
    }
    if (at < t.length) out.push(t.slice(at))
    return out
  }

  /* ---------- pictures beside the words ---------- */

  const figure = (k: string, css: number) => { const p = s.pics[k]; return p ? h('figure', { 'data-ratio': (p.w / p.h).toFixed(3) }, photo(p, { css, open: () => look(p) }), h('figcaption', {}, h('span', {}, ...rich(p.say)), creditLine(p))) : null }
  /** Hang the pictures as large as they will go, whole and side by side or one above the other, whichever leaves less wall. One alone may lose a little at the edges. */
  const fit = (easel: HTMLElement) => {
    const W = easel.clientWidth, H = easel.clientHeight, gap = 14, cap = 62; if (!W || !H) return
    for (const st of easel.children) {
      const fs = [...st.querySelectorAll<HTMLElement>('figure')], r = fs.map(f => +f.dataset.ratio!), set = (i: number, w: number, tall: number) => { fs[i].style.width = `${Math.floor(w)}px`; fs[i].querySelector<HTMLElement>('.photo')!.style.height = `${Math.floor(tall)}px` }
      if (r.length === 1) { const tall = H - cap, all = W / r[0]; if (all <= tall) set(0, W, Math.min(tall, all * 1.14)); else set(0, Math.min(W, tall * r[0] * 1.1), tall) }
      else if (r.length === 2) { const row = Math.min(H - cap - 24, (W - gap) / (r[0] + r[1])), pile = Math.min(W, (H - gap - 2 * cap) / (1 / r[0] + 1 / r[1])); if (row * row * (r[0] + r[1]) >= pile * pile * (1 / r[0] + 1 / r[1])) r.forEach((x, i) => set(i, row * x, row)); else r.forEach((x, i) => set(i, pile, pile / x)) }
      else if (r.length === 3) { const w = Math.min(W, (H - gap - 2 * cap) / (1 / r[0] + 1 / (r[1] + r[2]))), low = (w - gap) / (r[1] + r[2]); set(0, w, w / r[0]); set(1, low * r[1], low); set(2, low * r[2], low) }
    }
  }
  function stand(beat: Beat, n: number): HTMLElement {
    return h('div', { class: `stand${n ? '' : ' on'}`, 'data-n': n }, ...beat.pics.slice(0, 3).map((k, i) => figure(k, beat.pics.length > 1 && !(beat.pics.length === 3 && i === 0) ? 440 : 760)))
  }

  /* ---------- the wide parts ---------- */

  const steps = (list: Step[]) => h('ol', { class: 'tsteps' }, ...list.map((x, i) => h('li', {}, x.pic && s.pics[x.pic] ? photo(s.pics[x.pic], { css: 330, open: () => look(s.pics[x.pic!]) }) : null, h('h4', {}, h('span', {}, String(i + 1)), x.title), h('p', {}, ...rich(x.text)), x.why ? h('p', { class: 'why' }, h('b', {}, 'Why '), ...rich(x.why)) : null)))
  const wide = (p: Beat['parts'][number]): HTMLElement | null => (p.t === 'steps' ? steps(p.steps) : p.t === 'clip' ? film(p.clip) : p.t === 'chart' ? (() => { const c = chart(p.chart); if (p.chart.source) c.querySelector('p')!.append(' ', h('sup', {}, cite(p.chart.source))); return c })() : p.t === 'try' ? h('section', { class: 'attempt' }, h('p', { class: 'invite' }, p.say), TRY[p.what]?.() ?? h('p', {}, '')) : null)

  /* ---------- a scene ---------- */

  const eraOf = (a: Age) => s.eras?.[a - 1] ?? { name: ['Then', 'In between', 'Now'][a - 1], years: '', say: '' }
  function sceneEl(t: Thread, c: Scene, label: boolean): HTMLElement {
    const box = h('div', { class: `scene a${c.age}`, id: `s-${t.lens}${c.age}`, 'data-key': `${t.lens}${c.age}`, 'data-year': c.year }), top = () => h('header', { class: 'when' }, h('p', {}, h('b', {}, label ? lensName(e, t.lens) : eraOf(c.age).name), c.year ? h('time', {}, c.year) : null), c.title ? h('h3', {}, ...rich(c.title)) : null)
    let head: HTMLElement | null = top(), run: { beat: Beat; words: HTMLElement[] }[] = []
    const close = () => {
      if (!run.length) return
      const pictured = run.some(r => r.beat.pics.length), said = h('div', { class: 'tsaid' }, head, ...run.map((r, i) => h('div', { class: `beat${i ? '' : ' on'}`, 'data-n': i }, ...r.words))); head = null
      if (!pictured) { box.append(h('div', { class: 'trun alone' }, said)); run = []; return }
      // A beat with nothing of its own keeps the picture before it.
      let last = run.find(r => r.beat.pics.length)!.beat; const easel = h('div', { class: 'easel' }, ...run.map((r, i) => { if (r.beat.pics.length) last = r.beat; return stand(last, i) })), row = h('div', { class: 'trun' }, easel, said)
      if (run.length > 1) { const io = new IntersectionObserver(es => { for (const x of es) if (x.isIntersecting) { const n = (x.target as HTMLElement).dataset.n; for (const k of [...easel.children, ...said.querySelectorAll('.beat')]) k.classList.toggle('on', (k as HTMLElement).dataset.n === n) } }, { root: o.view, rootMargin: '-46% 0px -46% 0px' }); said.querySelectorAll('.beat').forEach(b => io.observe(b)); off.push(() => io.disconnect()) }
      const ro = new ResizeObserver(() => fit(easel)); ro.observe(easel); off.push(() => ro.disconnect())
      box.append(row); run = []
    }
    for (const beat of c.beats) {
      let open: { beat: Beat; words: HTMLElement[] } | null = null
      for (const p of beat.parts) {
        if (p.t === 'text') { if (!open) run.push((open = { beat: open === null && !run.some(r => r.beat === beat) ? beat : { pics: [], parts: [] }, words: [] })); open.words.push(h('p', p.sure ? { class: `sure ${p.sure}` } : {}, p.sure ? h('button', { type: 'button', class: 'tmark', onclick: (ev: Event) => { ev.stopPropagation(); showTip(ev.currentTarget as HTMLElement, h('p', {}, SURE[p.sure!][1])) } }, SURE[p.sure][0]) : null, ...rich(p.text))); continue }
        close(); if (head) { box.append(h('div', { class: 'trun alone bare' }, head)); head = null }
        const w = wide(p); if (w) box.append(h('div', { class: 'twide' }, w)); open = null
      }
    }
    close()
    box.append(h('i', { class: 'end' })); return box
  }

  /* ---------- questions ---------- */

  function ask(q: Quiz, o2: { fact?: string; lens?: Lens; title?: string }): HTMLElement {
    const box = h('section', { class: 'asked' }), draw = () => {
      const tell = h('div', { class: 'tell', 'aria-live': 'polite' }), opts = q.options.map((x, k) => h('button', { type: 'button', class: 'opt', onclick: () => pick(k) }, h('span', {}, ...rich(x.label)))); let over = false
      const pick = (k: number) => {
        if (over) return
        over = true; const ok = q.options[k].ok; opts.forEach((b, n) => { b.disabled = true; b.classList.toggle('right', q.options[n].ok); b.classList.toggle('wrong', n === k && !ok) })
        tell.append(h('p', {}, h('b', {}, ok ? 'Yes. ' : 'Not quite. '), !ok && q.options[k].why ? `${q.options[k].why} ` : '', ...rich(q.after)))
        if (o2.fact) { const was = mind.box[o2.fact]?.[0] ?? 0, day = Math.floor(Date.now() / 864e5); mind.box[o2.fact] = ok ? [Math.max(1, was), day + 1] : [0, day] }
        if (ok && o2.lens) { if (!mine.sure.includes(o2.lens)) mine.sure.push(o2.lens); gild(el, o2.lens); const r = opts[k].getBoundingClientRect(); petals(r.right - 30, r.top + r.height / 2, 7) }
        o.save()
      }
      box.replaceChildren(h('p', { class: 'ask-t' }, o2.title ?? 'Before you go on'), h('p', { class: 'q' }, ...rich(q.ask)), h('div', { class: 'opts' }, ...opts), tell)
    }
    draw(); return box
  }

  /* ---------- the whole of it ---------- */

  const threadHead = (t: Thread) => h('header', { class: 'thread-head' }, h('p', { class: 'lens' }, icon(LENS[t.lens].icon), lensName(e, t.lens), h('span', { lang: 'te' }, LENS[t.lens].te)), h('h2', {}, t.title), t.idea ? h('p', { class: 'idea' }, ...rich(t.idea)) : null)
  const body = h('div', { class: 'tale-body' })
  function fill() {
    off.forEach(f => f()); off = []; hush()
    if (by === 'thread') body.replaceChildren(...s.threads.map(t => h('section', { class: 'thread', id: `t-${t.lens}`, 'data-lens': t.lens }, threadHead(t), ...t.scenes.map(c => sceneEl(t, c, false)), t.quiz ? ask(t.quiz, { fact: `q:${e.id}:${t.lens}`, lens: t.lens }) : null)))
    else body.replaceChildren(...([1, 2, 3] as Age[]).map(a => h('section', { class: `thread era a${a}`, id: `e-${a}` }, h('header', { class: 'thread-head' }, h('p', { class: 'lens' }, eraOf(a).years), h('h2', {}, eraOf(a).name), h('p', { class: 'idea' }, eraOf(a).say)), ...s.threads.flatMap(t => t.scenes.filter(c => c.age === a).map(c => sceneEl(t, c, true))))),
      h('section', { class: 'thread' }, h('header', { class: 'thread-head' }, h('h2', {}, 'What stayed with you?')), ...s.threads.flatMap(t => (t.quiz ? [ask(t.quiz, { fact: `q:${e.id}:${t.lens}`, lens: t.lens, title: lensName(e, t.lens) })] : []))))
    const seen = new IntersectionObserver(es => { for (const x of es) if (x.isIntersecting) { const key = (x.target.parentElement as HTMLElement).dataset.key!; seen.unobserve(x.target); window.setTimeout(() => { if (!el.isConnected || mine.read.includes(key)) return; mine.read.push(key); weaveIn(el, key); o.save() }, 700) } }, { root: o.view, rootMargin: '0px 0px -30% 0px' })
    const near = new IntersectionObserver(es => { for (const x of es) if (x.isIntersecting) { const b = x.target as HTMLElement, a = +b.className.match(/a(\d)/)![1] as Age; now.replaceChildren(h('b', {}, eraOf(a).name), h('span', {}, b.dataset.year || eraOf(a).years)); now.className = `tnow a${a}`; const lens = b.dataset.key!.slice(0, -1); for (const k of tabs.children) k.toggleAttribute('data-on', (k as HTMLElement).dataset.lens === lens || (k as HTMLElement).dataset.age === String(a)) } }, { root: o.view, rootMargin: '-40% 0px -55% 0px' })
    for (const b of body.querySelectorAll('.scene')) { seen.observe(b.querySelector('.end')!); near.observe(b) }
    off.push(() => seen.disconnect(), () => near.disconnect()); bar()
  }
  const jump = (sel: string) => { const t = el.querySelector(sel); if (t) o.view.scrollTo({ top: t.getBoundingClientRect().top - o.view.getBoundingClientRect().top + o.view.scrollTop - 58, behavior: lively() ? 'smooth' : 'instant' }) }
  const now = h('p', { class: 'tnow' }), tabs = h('nav', { class: 'tale-tabs', 'aria-label': 'Parts of the story' })
  const bar = () => tabs.replaceChildren(...(by === 'thread' ? s.threads.map(t => h('button', { type: 'button', 'data-lens': t.lens, title: t.title, onclick: () => jump(`#t-${t.lens}`) }, icon(LENS[t.lens].icon), h('span', {}, lensName(e, t.lens)))) : ([1, 2, 3] as Age[]).map(a => h('button', { type: 'button', 'data-age': a, class: `a${a}`, onclick: () => jump(`#e-${a}`) }, h('span', {}, eraOf(a).name)))))
  const way = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Order' }), ways = () => way.replaceChildren(...([['thread', 'By subject'], ['age', 'By age']] as const).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': by === k, title: k === 'age' ? 'Everything about one age, then the next' : 'One subject through all three ages', onclick: () => { if (by === k) return; by = k; ways(); fill(); jump('.tale-bar') } }, l)))

  const loom = () => h('div', { class: 'tale-loom', html: loomSvg(s, mine, o.cloth) })
  const looms = loom(); looms.addEventListener('click', ev => { const k = (ev.target as Element).closest<SVGGElement>('[data-key]')?.dataset.key; if (k) jump(`#s-${k}`) })
  looms.addEventListener('pointermove', ev => { const k = (ev.target as Element).closest<SVGGElement>('[data-key]')?.dataset.key, x = k && scenes.find(z => z.key === k); looms.title = x ? `${lensName(e, x.thread.lens)}, ${eraOf(x.scene.age).name.toLowerCase()}: ${x.scene.title || x.thread.title}` : '' })
  const left = scenes.filter(x => !mine.read.includes(x.key)), start = () => { const x = left.length && left.length < scenes.length ? left[0] : null; jump(x ? `#s-${x.key}` : deep ? '.eras' : '.glance') }
  const hero = h('header', { class: 'tale-hero' }, cover ? photo(cover, { css: Math.max(1100, o.view.clientWidth), eager: true, under: o.under }) : h('span', { class: 'photo', html: o.under }), h('div', { class: 'tale-title' }, h('p', { lang: 'te' }, e.te), h('h1', {}, e.en), h('p', { class: 'hook' }, s.hook || e.what), h('div', { class: 'row' }, deep ? h('button', { type: 'button', class: 'act', onclick: start }, left.length === scenes.length ? 'Begin' : left.length ? 'Carry on' : 'Read again') : null, h('span', {}, deep ? `${time.read} minutes to read${time.watch ? `, ${time.watch} to watch` : ''}` : o.place))), deep ? looms : null, cover ? creditLine(cover) : null)
  const glance = h('section', { class: 'glance' }, h('div', {}, h('h3', {}, 'What it is'), h('p', {}, e.what)), h('div', {}, h('h3', {}, e.walk === 'words' ? 'What to notice' : e.walk === 'table' ? 'What it tastes of' : 'How to know one'), h('p', {}, e.tell), o.book ? h('button', { type: 'button', class: 'plain', onclick: o.book }, 'Make a notebook in this cloth') : null), o.map ? h('div', { class: 'at' }, o.map) : null)
  const eras = deep && s.eras ? h('section', { class: 'eras' }, ...s.eras.map((x, i) => { const first = scenes.find(z => z.scene.age === i + 1 && z.scene.beats.some(b => b.pics.length)), k = first?.scene.beats.find(b => b.pics.length)?.pics[0]; return h('button', { type: 'button', class: `a${i + 1}`, onclick: () => { if (by !== 'age') { by = 'age'; ways(); fill() } jump(`#e-${i + 1}`) } }, k ? photo(s.pics[k], { css: 420 }) : null, h('span', {}, h('small', {}, x.years), h('b', {}, x.name), h('em', {}, x.say))) })) : null
  const short = deep ? null : h('section', { class: 'short' }, e.line ? h('blockquote', {}, h('p', { lang: 'te' }, e.line.te), h('p', {}, h('i', {}, e.line.say)), h('p', {}, e.line.means)) : null, e.how ? h('div', {}, h('h3', {}, 'How it is made'), h('ol', {}, ...e.how.map(x => h('li', {}, x)))) : null, e.story ? h('div', {}, h('h3', {}, 'Its story'), h('p', {}, e.story)) : null)
  const films = s.watch.length ? h('section', { class: 'thread films' }, h('header', { class: 'thread-head' }, h('h2', {}, deep ? 'More to watch' : 'Watch it')), ...s.watch.map(c => h('div', { class: 'twide' }, film(c)))) : null
  const shown = new Set(deep ? [] : [s.cover]), rest = pics.filter((p, i) => !shown.has(p.key) && pics.findIndex(q => q.file === p.file) === i)
  const wall = rest.length > 1 ? h('section', { class: 'thread' }, h('header', { class: 'thread-head' }, h('h2', {}, 'Every picture')), h('div', { class: 'pics' }, ...rest.map(p => h('div', { style: `--r:${(p.w / p.h).toFixed(3)}` }, photo(p, { css: 300, open: () => look(p) }))))) : null
  const sources = s.sources.length ? h('section', { class: 'thread sources' }, h('header', { class: 'thread-head' }, h('h2', {}, 'Where this comes from'), h('p', { class: 'idea' }, 'A small number in the text points to where that came from. If you find a mistake, trust the source, not the page.')), h('ol', {}, ...s.sources.map(x => h('li', { value: x.n }, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, ...rich(x.title))))))
    : null
  const next = o.next ? h('button', { type: 'button', class: 'onward', onclick: () => o.go(o.next!.entry.id) }, o.next.pic ? photo(o.next.pic, { css: 900 }) : null, h('span', {}, h('small', {}, 'Next'), h('b', { lang: 'te' }, o.next.entry.te), h('strong', {}, o.next.entry.en))) : null

  /** Say it in your own words, then see what was left out. Telling is what makes it stay. */
  function retell(): HTMLElement | null {
    if (!s.retell.length) return null
    const text = h('textarea', { rows: '9', placeholder: 'Without scrolling back: what is it, how does it work, and what happened to it?', 'aria-label': 'Tell the story back' }), list = h('div', { class: 'points' }), said = new Set(mine.said ?? []); text.value = mine.told ?? ''
    const count = h('p', { class: 'count' }), tally = () => { count.textContent = said.size === s.retell.length ? 'All of it. Tell it to someone.' : `You had ${said.size} of ${s.retell.length}. The others are the ones to read again.` }
    const compare = () => { mine.told = text.value; o.save(); list.replaceChildren(h('p', { class: 'ask-t' }, 'Tick what you said'), ...s.retell.map((r, i) => h('label', {}, h('input', { type: 'checkbox', checked: said.has(i), onchange: (ev: Event) => { if ((ev.target as HTMLInputElement).checked) said.add(i); else said.delete(i); mine.said = [...said]; o.save(); tally() } }), h('span', {}, ...rich(r)))), count); tally() }
    if (mine.told) compare()
    return h('section', { class: 'thread retell' }, h('header', { class: 'thread-head' }, h('h2', {}, 'Now tell it back'), h('p', { class: 'idea' }, 'Write it as you would tell a friend, badly if need be. What you can say in your own words is what you will still know next month.')), h('div', { class: 'two-up' }, h('div', {}, text, h('button', { type: 'button', class: 'act', onclick: compare }, 'Compare')), list))
  }

  const el: HTMLElement = h('article', { class: `tale w-${e.walk}${deep ? ' deep' : ''}`, style: `--shade:${s.shade};--dye:${s.ink}`, onclick: () => shutTip() }, h('div', { class: 'tale-back' }, iconButton('back', 'Back to all', () => o.back())), hero, deep ? h('div', { class: 'tale-bar' }, tabs, now, way) : null, glance, short, eras, s.open ? h('div', { class: 'topen' }, ask(s.open, { title: 'Guess first' })) : null, deep ? body : null, o.extra ? h('section', { class: 'thread' }, o.extra) : null, films, retell(), wall, sources, next)
  if (deep) { ways(); fill() }
  void learnCredits(pics.map(p => p.file).concat(o.next?.pic?.file ?? []))
  el.addEventListener('leave', () => { off.forEach(f => f()); hush() })
  return el
}
/** How much of a story is woven, from 0 to 1. */
export const progress = (m: Mind, id: string, of: number) => (of ? Math.min(1, (m.tales?.[id]?.read.length ?? 0) / of) : 0)
export { clipsOf, LENSES }
