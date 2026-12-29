import { Extension, Mark, mergeAttributes, Node, type Editor } from '@tiptap/core'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { Highlight } from '@tiptap/extension-highlight'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Mathematics } from '@tiptap/extension-mathematics'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TableKit } from '@tiptap/extension-table'
import { TextAlign } from '@tiptap/extension-text-align'
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import { UniqueID } from '@tiptap/extension-unique-id'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { closeHistory } from '@tiptap/pm/history'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { StarterKit } from '@tiptap/starter-kit'
import { common, createLowlight } from 'lowlight'
import { BORDERS, edgeTile, tileSvg, WAYS, type Border } from '../core/cloth'
import { draw } from '../notes/diagram'
import { editDiagram } from '../notes/drawing'
import type { DiagramKind } from '../notes/paste'
import { momentOf, videoOf } from '../platform/peek'
import type { Kept } from '../ready/read'
import type { View } from '../ready/view'
import { Cloth } from './cloths'
import { I } from './icons'
import { h } from './ui'

export const freshId = () => crypto.randomUUID().slice(0, 8)

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    hide: { toggleHide(): ReturnType }
    blocks: { addPicture(a: { src: string; w?: number; caption?: string }): ReturnType; addHand(a?: { h?: number; paper?: string }): ReturnType; addBorder(a?: { border?: Border; way?: number }): ReturnType; addDocLink(a: { id: string; page?: string; label: string; kind: string }): ReturnType; addDiagram(a: { code: string; kind: DiagramKind; hand?: boolean; w?: number }): ReturnType; addWebCard(a: { url: string; title?: string; site?: string; about?: string; src?: string }): ReturnType; addReady(a: { fig: string; name: string; kept?: Kept; k?: number }): ReturnType }
  }
}

/** What the page has to provide for blocks that reach outside the text. */
export interface Host {
  picture(src: string): Promise<string | null>
  openDoc(id: string, page?: string): void
  editMath(latex: string, block: boolean, done: (next: string | null) => void): void
  takePen(): void
  borderMenu(at: HTMLElement, set: (border: Border, way: number) => void): void
  /** True once the note has finished opening, so that what appears after is new. */
  settled?(): boolean
  /** Bring a picture in from the web, or from inside pasted text, and keep it. Gives the name it is kept under. */
  adopt?(src: string): Promise<string | null>
  /** Always on white, whatever the hour. */
  white?: boolean
  /** Ready-made drawings can be changed here, even while nothing is being written. A page they stand on by themselves moves, copies and takes them away as its own. */
  ready?: { haul?(el: HTMLElement, e: PointerEvent): void; drop?(el: HTMLElement): boolean; twin?(el: HTMLElement): boolean; out?(el: HTMLElement): (() => void) | null }
}

/* ---------- words to hide ---------- */

const shownKey = new PluginKey<Set<string>>('shown')
/**
 * Words covered up for testing yourself. While testing they are blocked out,
 * and each can be tapped to see it.
 */
export const Hide = Mark.create({
  name: 'hide', inclusive: false,
  parseHTML: () => [{ tag: 'span[data-hide]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-hide': '', class: 'hide' }), 0],
  addCommands() { return { toggleHide: () => ({ commands }) => commands.toggleMark(this.name) } },
  addKeyboardShortcuts() { return { 'Mod-Shift-h': () => this.editor.commands.toggleHide() } },
  addProseMirrorPlugins() {
    const type = this.type
    const spans = (doc: Parameters<typeof DecorationSet.create>[0], shown: Set<string>) => {
      const out: Decoration[] = []
      doc.descendants((n, pos) => { if (n.isText && type.isInSet(n.marks)) out.push(Decoration.inline(pos, pos + n.nodeSize, { class: shown.has(`${pos}`) ? 'shown' : 'covered', 'data-at': `${pos}` })) })
      return DecorationSet.create(doc, out)
    }
    return [new Plugin<Set<string>>({
      key: shownKey,
      state: { init: () => new Set(), apply: (tr, was) => tr.getMeta(shownKey) ?? (tr.docChanged ? new Set() : was) },
      props: {
        decorations: s => spans(s.doc, shownKey.getState(s)!),
        handleClick: (view, _pos, e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>('[data-at]')
          if (!el || !document.body.classList.contains('testing')) return false
          const next = new Set(shownKey.getState(view.state)), k = el.dataset.at!
          if (!next.delete(k)) next.add(k)
          view.dispatch(view.state.tr.setMeta(shownKey, next))
          return true
        },
      },
    })]
  },
})
export const coverAll = (e: Editor) => e.view.dispatch(e.state.tr.setMeta(shownKey, new Set()))

/* ---------- blocks ---------- */

/** A handle on an edge of a block. Reports the distance dragged, then once more when let go. On a slide that is drawn smaller or larger, that is as far as it is there. */
function grip(cls: string, label: string, move: (dx: number, dy: number, done: boolean) => void) {
  const g = h('div', { class: `grip ${cls}`, 'aria-label': label, role: 'separator' })
  g.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); g.setPointerCapture(e.pointerId)
    const x = e.clientX, y = e.clientY
    const on = g.parentElement!, k = on.getBoundingClientRect().width / on.offsetWidth || 1, go = (m: PointerEvent) => move((m.clientX - x) / k, (m.clientY - y) / k, false)
    g.addEventListener('pointermove', go)
    g.addEventListener('pointerup', u => { g.removeEventListener('pointermove', go); move((u.clientX - x) / k, (u.clientY - y) / k, true) }, { once: true })
  })
  return g
}

/** Pictures that were brought here from elsewhere, by where that was. */
const brought = new Map<string, Promise<string | null>>()
const Picture = (host: Host) => Node.create({
  name: 'picture', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: null }, w: { default: null }, caption: { default: '' }, align: { default: 'center' } }),
  parseHTML: () => [{ tag: 'figure[data-src]', getAttrs: e => ({ src: e.dataset.src, w: +(e.dataset.w ?? 0) || null, caption: e.querySelector('figcaption')?.textContent ?? '' }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes, { 'data-src': node.attrs.src, 'data-w': node.attrs.w }), ['img', { alt: node.attrs.caption }], ['figcaption', {}, node.attrs.caption]],
  renderMarkdown: node => `![${node.attrs?.caption ?? ''}](${node.attrs?.src ?? ''})`,
  addCommands() { return { addPicture: a => ({ commands }) => commands.insertContent({ type: this.name, attrs: a }) } },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let now = node
      const img = h('img', { alt: '', draggable: 'false' }), cap = h('input', { class: 'caption', placeholder: 'Add a caption', 'aria-label': 'Caption', value: node.attrs.caption })
      const set = (a: Record<string, unknown>, own = true) => { const p = getPos(); if (p !== undefined) editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...now.attrs, ...a }).setMeta('addToHistory', own)) }
      const box = h('div', { class: 'frame' }, img, grip('right', 'Resize picture', (dx, _dy, done) => {
        const start = +(box.dataset.from ??= String(box.offsetWidth)), most = dom.clientWidth
        const w = Math.max(80, Math.min(most, start + dx * 2))
        box.style.width = `${w}px`
        if (done) { delete box.dataset.from; set({ w: Math.round(w) }) }
      }))
      const dom = h('figure', { ...HTMLAttributes, 'data-scales': '', class: 'picture', contenteditable: 'false' }, box, cap)
      cap.addEventListener('change', () => set({ caption: cap.value.trim() }))
      cap.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); cap.blur(); const p = getPos(); if (p !== undefined) editor.chain().focus(p + now.nodeSize).run() } })
      const size = () => { box.style.width = now.attrs.w ? `${now.attrs.w}px` : ''; dom.classList.toggle('titled', !!now.attrs.caption) }
      const lost = () => dom.classList.add('lost')
      // Pasted pictures are elsewhere at first. Once here, the note points to its own copy. That is nothing to undo, and undone with the rest and done again, it is that same copy.
      if (/^(https?|data):/.test(node.attrs.src) && host.adopt) {
        const { src } = node.attrs as { src: string }, got = brought.get(src) ?? host.adopt(src)
        if (/^https?:/.test(src)) dom.classList.add('coming')
        brought.set(src, got)
        void got.catch(() => null).then(own => { dom.classList.remove('coming'); if (own) set({ src: own }, false); else { brought.delete(src); lost() } })
      } else void host.picture(node.attrs.src).then(u => { if (u) img.src = u; else lost() })
      size()
      return {
        dom, update: n => { if (n.type !== now.type || n.attrs.src !== now.attrs.src) return false; now = n; if (document.activeElement !== cap) cap.value = n.attrs.caption; size(); return true },
        stopEvent: e => e.target === cap || !!(e.target as HTMLElement).closest?.('.grip'), ignoreMutation: () => true,
      }
    }
  },
})

const PAPERS = ['ruled', 'grid', 'dots', 'plain']
/** Blank space to write in by hand. It grows as it fills. */
const Hand = (host: Host) => Node.create({
  name: 'hand', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ h: { default: 260 }, paper: { default: 'ruled' } }),
  parseHTML: () => [{ tag: 'div[data-hand]', getAttrs: e => ({ h: +(e.dataset.h ?? 260), paper: e.dataset.hand || 'ruled' }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-hand': node.attrs.paper, 'data-h': node.attrs.h, class: `hand ${node.attrs.paper}`, style: `height:${node.attrs.h}px` })],
  renderMarkdown: () => '',
  addCommands() { return { addHand: (a = {}) => ({ commands }) => commands.insertContent({ type: this.name, attrs: a }) } },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let now = node
      const set = (a: Record<string, unknown>) => { const p = getPos(); if (p !== undefined) editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...now.attrs, ...a })) }
      const pen = h('button', { type: 'button', class: 'pen', html: `${I.pen}<span>Write here</span>`, onclick: () => host.takePen() })
      const paper = h('button', { type: 'button', class: 'swap', title: 'Change the lines', 'aria-label': 'Change the lines', html: I.page, onclick: () => set({ paper: PAPERS[(PAPERS.indexOf(now.attrs.paper) + 1) % PAPERS.length] }) })
      const dom = h('div', { ...HTMLAttributes, contenteditable: 'false' }, h('div', { class: 'does' }, pen, paper), grip('bottom', 'Make taller or shorter', (_dx, dy, done) => {
        const start = +(dom.dataset.from ??= String(now.attrs.h)), tall = Math.max(96, Math.round((start + dy) / 32) * 32)
        dom.style.height = `${tall}px`
        if (done) { delete dom.dataset.from; set({ h: tall }) }
      }))
      const wear = () => { dom.className = `hand ${now.attrs.paper}`; dom.style.height = `${now.attrs.h}px` }
      wear()
      return { dom, update: n => { if (n.type !== now.type) return false; now = n; wear(); return true }, stopEvent: e => !!(e.target as HTMLElement).closest?.('.grip, button'), ignoreMutation: () => true }
    }
  },
})

export const borderStrip = (b: Border, way: number, id = freshId()) => {
  const t = edgeTile(b), c = WAYS[way % WAYS.length].c
  return `<svg width="100%" height="20" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="b${id}" width="${t.w / 2}" height="20" patternUnits="userSpaceOnUse"><g transform="scale(.5)">${tileSvg(t, c)}</g></pattern></defs><rect width="100%" height="20" fill="${c[0]}"/><rect width="100%" height="20" fill="url(#b${id})"/></svg>`
}
/** A woven border where another app would draw a line. */
const Divider = (host: Host) => Node.create({
  name: 'border', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ border: { default: 'temple' }, way: { default: 0 } }),
  parseHTML: () => [{ tag: 'div[data-border]', getAttrs: e => ({ border: e.dataset.border, way: +(e.dataset.way ?? 0) }) }, { tag: 'hr' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-border': node.attrs.border, 'data-way': node.attrs.way, class: 'border' })],
  renderMarkdown: () => '---',
  addCommands() { return { addBorder: (a = {}) => ({ commands }) => commands.insertContent([{ type: this.name, attrs: a }, { type: 'paragraph' }]) } },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let now = node
      const dom = h('div', { ...HTMLAttributes, class: `border${host.settled?.() ? ' fresh' : ''}`, contenteditable: 'false', title: 'Click to change the border' })
      const wear = () => { dom.innerHTML = borderStrip(BORDERS.some(b => b.id === now.attrs.border) ? now.attrs.border : 'temple', now.attrs.way) }
      dom.addEventListener('click', () => { if (editor.isEditable) host.borderMenu(dom, (border, way) => { const p = getPos(); if (p !== undefined) editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...now.attrs, border, way })) }) })
      wear()
      return { dom, update: n => { if (n.type !== now.type) return false; now = n; wear(); return true }, ignoreMutation: () => true }
    }
  },
})

/* ---------- diagrams ---------- */

/** Diagrams showing now, to be drawn again when day turns to night. */
const showing = new Set<() => void>()
let watching: MutationObserver | undefined
/** A drawing made from its code: a flow chart, an automaton, a mind map. The code is what is kept. */
const Diagram = (host: Host) => Node.create({
  name: 'diagram', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ code: { default: '' }, kind: { default: 'mermaid' }, w: { default: null }, hand: { default: false } }),
  parseHTML: () => [{ tag: 'div[data-diagram]', getAttrs: e => ({ code: e.dataset.code ?? '', kind: e.dataset.diagram || 'mermaid', w: +(e.dataset.w ?? 0) || null, hand: e.dataset.hand === '1' }) }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-diagram': node.attrs.kind, 'data-code': node.attrs.code, 'data-w': node.attrs.w, 'data-hand': node.attrs.hand ? '1' : null })],
  renderMarkdown: node => `\`\`\`${node.attrs?.kind ?? 'mermaid'}\n${node.attrs?.code ?? ''}\n\`\`\``,
  addCommands() { return { addDiagram: a => ({ commands }) => commands.insertContent({ type: this.name, attrs: a }) } },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let now = node, own = 0
      const set = (a: Record<string, unknown>) => { const p = getPos(); if (p !== undefined) editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...now.attrs, ...a })) }
      const art = h('div', { class: 'art' }), box = h('div', { class: 'frame' }, art, grip('right', 'Resize the diagram', (dx, _dy, done) => {
        const start = +(box.dataset.from ??= String(box.offsetWidth)), w = Math.max(90, Math.min(dom.offsetWidth, start + (dx * 2) / (dom.getBoundingClientRect().width / dom.offsetWidth || 1)))
        box.style.width = `${w}px`
        if (done) { delete box.dataset.from; set({ w: Math.round(w) }) }
      }))
      const change = async () => { const d = await editDiagram({ code: now.attrs.code, kind: now.attrs.kind, hand: now.attrs.hand }, night()); if (d) set(d) }
      const dom = h('div', { ...HTMLAttributes, class: 'diagram', contenteditable: 'false', ondblclick: (e: Event) => { if (editor.isEditable) { e.stopPropagation(); void change() } } }, box, h('div', { class: 'does' }, h('button', { type: 'button', onclick: () => void change() }, 'Change the diagram')))
      const night = () => !host.white && document.documentElement.classList.contains('night')
      const size = () => { box.style.width = `${now.attrs.w ?? own}px` }
      const show = () => {
        dom.classList.toggle('coming', !art.firstChild)
        draw(now.attrs.kind, now.attrs.code, { night: night(), hand: now.attrs.hand }).then(d => { own = d.w; art.innerHTML = d.svg; dom.classList.remove('bad', 'coming'); size() }, (e: Error) => { dom.classList.remove('coming'); dom.classList.add('bad'); box.style.width = ''; art.replaceChildren(h('p', {}, e.message, ' ', h('button', { type: 'button', onclick: () => void change() }, 'Fix it')), h('pre', {}, now.attrs.code)) })
      }
      show(); showing.add(show)
      watching ??= new MutationObserver(() => showing.forEach(f => f()))
      watching.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
      return {
        dom, update: n => { if (n.type !== now.type) return false; const same = n.attrs.code === now.attrs.code && n.attrs.kind === now.attrs.kind && n.attrs.hand === now.attrs.hand; now = n; if (same) size(); else show(); return true },
        destroy: () => showing.delete(show), stopEvent: e => !!(e.target as HTMLElement).closest?.('.grip, button'), ignoreMutation: () => true,
      }
    }
  },
})

/* ---------- ready-made drawings ---------- */

/** Whether it lies on something dark: a blackboard, or a note at night. */
const darkUnder = (el: Element) => !!el.closest('.chalk') || (document.documentElement.classList.contains('night') && !el.closest('.noted'))
/** A K-map, a schedule, a parse table: drawn from what the question gives, to be filled in and checked. All that is kept is which it is and what was put into it. */
const Ready = (host: Host) => Node.create({
  name: 'ready', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ fig: { default: '', rendered: false }, name: { default: '', rendered: false }, kept: { default: null, rendered: false }, k: { default: null, rendered: false }, open: { default: false, rendered: false } }),
  parseHTML: () => [{ tag: 'div[data-ready]', getAttrs: e => { let kept: Kept | null = null; try { kept = JSON.parse(e.dataset.kept || 'null') as Kept | null } catch { /* it comes with nothing in it */ } return { fig: e.dataset.ready, name: e.dataset.name ?? '', kept, k: +(e.dataset.k ?? 0) || null, open: e.dataset.open === '1' } } }],
  renderHTML: ({ node: { attrs: a }, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-ready': a.fig, 'data-name': a.name, 'data-kept': a.kept ? JSON.stringify(a.kept) : null, 'data-k': a.k, 'data-open': a.open ? '1' : null })],
  renderMarkdown: node => { const l = Object.values((node.attrs?.kept as Kept | null)?.v ?? {}).filter(x => typeof x === 'string' && x.trim()).map(x => String(x).trim().replace(/\s*\n\s*/g, '; ')); return `**${node.attrs?.name || 'Drawing'}**${l.length ? `: ${l.join('. ')}` : ''}` },
  addCommands() { return { addReady: a => ({ commands }) => commands.insertContent({ type: this.name, attrs: a }) } },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let now = node, view: View | undefined, gone = false
      const made = () => ({ fig: String(now.attrs.fig), kept: (now.attrs.kept ?? {}) as Kept, k: now.attrs.k as number | null, open: !!now.attrs.open })
      const at = (f: (p: number) => ReturnType<typeof editor.state.tr.delete>) => { const p = getPos(); if (p !== undefined) editor.view.dispatch(f(p)) }
      const dom = h('div', { ...HTMLAttributes, class: 'readymade coming', contenteditable: 'false', role: 'group' })
      // What draws them is large, so it is only loaded once there is one to draw.
      void import('../ready/view').then(({ View }) => {
        if (gone) return
        view = new View(dom, {
          night: () => darkUnder(dom), paper: () => (dom.closest('.typed') ? 'var(--page)' : dom.closest('.noted') ? '#fff' : 'var(--paper)'), free: () => !!host.ready || editor.isEditable,
          keep: a => at(p => editor.state.tr.setNodeMarkup(p, undefined, { ...now.attrs, ...a })),
          drop: () => { if (!host.ready?.drop?.(dom)) at(p => editor.state.tr.delete(p, p + now.nodeSize)) },
          twin: () => { if (!host.ready?.twin?.(dom)) at(p => editor.state.tr.insert(p + now.nodeSize, now.type.create({ ...now.attrs, id: null }))) },
          ...(host.ready?.haul && { haul: (e: PointerEvent) => host.ready!.haul!(dom, e) }), out: () => host.ready?.out?.(dom) ?? null,
        })
        view.show(made()); dom.classList.remove('coming')
      }, () => { dom.classList.remove('coming'); dom.append(h('p', { class: 'why' }, 'This drawing couldn’t be loaded. Close the page and open it again.')) })
      return {
        dom, update: n => { if (n.type !== now.type) return false; now = n; view?.show(made()); return true }, destroy: () => { gone = true; view?.destroy() },
        stopEvent: e => !!(e.target as HTMLElement).closest?.('.grip, input, button, [data-slot]'), ignoreMutation: () => true,
      }
    }
  },
})

/** A web address with what it leads to: its name, what it is about, and a picture. */
const WebCard = (host: Host) => Node.create({
  name: 'webCard', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ url: { default: '' }, title: { default: '' }, site: { default: '' }, about: { default: '' }, src: { default: null } }),
  parseHTML: () => [{ tag: 'a[data-web]', priority: 60, getAttrs: e => ({ url: e.getAttribute('href'), title: e.dataset.title ?? '', site: e.dataset.site ?? '', about: e.dataset.about ?? '', src: e.dataset.src ?? null }) }],
  renderHTML: ({ node: { attrs: a }, HTMLAttributes }) => ['a', mergeAttributes(HTMLAttributes, { 'data-web': '', href: a.url, 'data-title': a.title, 'data-site': a.site, 'data-about': a.about, 'data-src': a.src }), a.title || a.url],
  renderMarkdown: node => `[${node.attrs?.title || node.attrs?.url}](${node.attrs?.url})`,
  addCommands() { return { addWebCard: a => ({ commands }) => commands.insertContent({ type: this.name, attrs: a }) } },
  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      let now = node
      const pic = h('img', { alt: '', draggable: 'false' }), name = h('b'), about = h('span', { class: 'about' }), site = h('span', { class: 'site' })
      const dom = h('a', { ...HTMLAttributes, class: 'webcard', target: '_blank', rel: 'noopener', contenteditable: 'false', draggable: 'false' }, pic, h('span', { class: 'said' }, name, about, site))
      const show = () => {
        const a = now.attrs, t = momentOf(a.url)
        dom.href = a.url; name.textContent = a.title || a.url.replace(/^https?:\/\/(www\.)?/, ''); about.textContent = a.about ?? ''; site.textContent = [a.site || new URL(a.url).hostname.replace(/^www\./, ''), t && `from ${t}`].filter(Boolean).join(', ')
        dom.classList.toggle('video', !!videoOf(a.url)); dom.classList.toggle('pictured', !!a.src)
        if (a.src) void host.picture(a.src).then(u => { if (u) pic.src = u; else dom.classList.remove('pictured') })
      }
      show()
      return { dom, update: n => { if (n.type !== now.type) return false; now = n; show(); return true }, ignoreMutation: () => true }
    }
  },
})

/** A link to another note, a PDF, or one page of it. */
const DocLink = (host: Host) => Node.create({
  name: 'docLink', group: 'inline', inline: true, atom: true, selectable: false,
  addAttributes: () => ({ id: { default: null, renderHTML: () => ({}) }, page: { default: null }, label: { default: '' }, kind: { default: 'note' } }),
  parseHTML: () => [{ tag: 'a[data-doc]', getAttrs: e => ({ id: e.dataset.doc, page: e.dataset.page || null, label: e.textContent, kind: e.dataset.kind }) }],
  renderHTML: ({ node }) => ['a', { 'data-doc': node.attrs.id, 'data-page': node.attrs.page, 'data-kind': node.attrs.kind, class: 'doclink' }, node.attrs.label],
  renderMarkdown: node => `[[${node.attrs?.label ?? ''}]]`,
  addCommands() { return { addDocLink: a => ({ commands }) => commands.insertContent([{ type: this.name, attrs: a }, { type: 'text', text: ' ' }]) } },
  addNodeView() {
    return ({ node }) => {
      const a = node.attrs, dom = h('a', { class: 'doclink', 'data-kind': a.kind, href: '#', html: a.kind === 'pdf' ? I.page : a.kind === 'book' ? I.library : I.notes })
      dom.append(a.label)
      dom.addEventListener('click', e => { e.preventDefault(); host.openDoc(a.id, a.page ?? undefined) })
      return { dom, ignoreMutation: () => true }
    }
  },
})

/**
 * What one undo takes back. Typing goes a stretch at a time. Whatever was
 * pasted, put in or taken out in one go begins a stretch of its own, so undoing
 * it doesn't also take back what was typed a moment before. After something was
 * put in, so does what follows; but words typed over a selection, or a few more
 * letters taken out after it, belong with that.
 */
const Strides = Extension.create({
  name: 'strides',
  addStorage: () => ({ after: false }),
  dispatchTransaction({ transaction: t, next }) {
    if (!t.docChanged || t.getMeta('addToHistory') === false || t.getMeta('history$')) return next(t)
    let out = 0, put = 0
    for (const m of t.mapping.maps) m.forEach((a, b, c, d) => { out += b - a; put += d - c })
    const brought = put > 24 || !!t.getMeta('paste')
    next(brought || out > 24 || this.storage.after ? closeHistory(t) : t)
    this.storage.after = brought
  },
})
/** Enter on an empty heading or quote returns to plain text, and ⌘↵ always starts a fresh line below. */
const Habits = Extension.create({
  name: 'habits',
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => {
        const { $to } = this.editor.state.selection, end = $to.after(1)
        return this.editor.chain().insertContentAt(end, { type: 'paragraph' }).setTextSelection(end + 1).run()
      },
      // Move the paragraph, list item or picture up or down.
      'Alt-ArrowUp': () => shift(this.editor, -1), 'Alt-ArrowDown': () => shift(this.editor, 1),
    }
  },
})
function shift(e: Editor, d: -1 | 1): boolean {
  const { state } = e, { $from } = state.selection, i = $from.index(0), j = i + d
  if ($from.depth < 1 && !state.selection.empty) return false
  if (j < 0 || j >= state.doc.childCount) return false
  const at = (n: number) => { let p = 0; for (let k = 0; k < n; k++) p += state.doc.child(k).nodeSize; return p }
  const node = state.doc.child(i), from = at(i), inside = $from.pos - from, tr = state.tr.delete(from, from + node.nodeSize)
  const to = d < 0 ? at(j) : from + state.doc.child(j).nodeSize
  tr.insert(to, node)
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(tr.doc.content.size, to + inside))))
  e.view.dispatch(tr.scrollIntoView())
  return true
}

const lowlight = createLowlight(common)
/** Everything a note can hold. */
export function blocks(host: Host, place: (node: { type: { name: string }; attrs: Record<string, unknown> }) => string) {
  let editor: Editor | undefined
  const math = (block: boolean) => ({
    onClick: (node: { attrs: Record<string, unknown> }, pos: number) => {
      if (!editor?.isEditable) return
      host.editMath(String(node.attrs.latex), block, next => {
        if (next === null || !editor) return
        const c = editor.chain().setNodeSelection(pos)
        if (!next) c.deleteSelection().run()
        else if (block) c.updateBlockMath({ latex: next }).focus().run()
        else c.updateInlineMath({ latex: next }).focus().run()
      })
    },
  })
  return [
    Extension.create({ name: 'self', onBeforeCreate() { editor = this.editor } }),
    StarterKit.configure({ horizontalRule: false, codeBlock: false, undoRedo: { depth: 300 }, link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { rel: 'noopener', target: '_blank' } }, dropcursor: { color: '#b0135a', width: 3 } }),
    CodeBlockLowlight.configure({ lowlight }), TaskList, TaskItem.configure({ nested: true }), TableKit.configure({ table: { resizable: true, lastColumnResizable: false } }),
    Highlight.configure({ multicolor: true }), Subscript, Superscript, TextStyle, Color, Cloth, FontFamily, FontSize, TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Details.configure({ persist: true, openWithoutDelay: true }), DetailsSummary, DetailsContent, Mathematics.configure({ inlineOptions: math(false), blockOptions: math(true), katexOptions: { throwOnError: false } }),
    Placeholder.configure({ placeholder: ({ node }) => place(node), includeChildren: true, showOnlyCurrent: true }),
    UniqueID.configure({ attributeName: 'id', types: ['paragraph', 'heading', 'codeBlock', 'picture', 'hand', 'border', 'blockMath', 'details', 'table', 'diagram', 'webCard', 'ready'], generateID: freshId }),
    Markdown, Hide, Picture(host), Hand(host), Divider(host), DocLink(host), Diagram(host), WebCard(host), Ready(host), Strides, Habits,
  ]
}
