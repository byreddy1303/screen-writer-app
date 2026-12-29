import type { Editor, Range } from '@tiptap/core'
import { Extension } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import { I, type Icon } from './icons'
import { h } from './ui'

export interface Pick { label: string; hint?: string; icon: Icon; words?: string; run(e: Editor, range: Range, query: string): void }

/** A list that opens as you type, after `char`. Arrow keys choose, Return picks, Escape leaves the text alone. */
export function suggest(name: string, char: string, find: (query: string) => Pick[] | Promise<Pick[]>, o: { spaces?: boolean; empty?: string; /** Out of sight while it finds nothing, as what is typed is then only a sentence with that sign in it. */ quiet?: boolean } = {}) {
  return Extension.create({
    name,
    addProseMirrorPlugins() {
      return [Suggestion<Pick, Pick>({
        editor: this.editor, char, pluginKey: new PluginKey(name), allowSpaces: o.spaces ?? false, allowedPrefixes: null,
        items: ({ query }) => find(query),
        command: ({ editor, range, props }) => props.run(editor, range, ''),
        // A slash in the middle of a word belongs to it, as in I/O, km/h or n/2.
        allow: ({ state, range }) => { const at = state.doc.resolve(range.from); return at.parent.type.name !== 'codeBlock' && !(char === '/' && /[\p{L}\p{M}\p{N})\]}%°]$/u.test(at.nodeBefore?.text ?? '')) },
        render: () => {
          let box: HTMLElement | null = null, items: Pick[] = [], on = 0, go: SuggestionProps<Pick, Pick>['command']
          const choose = (i: number) => { on = (i + items.length) % items.length; box?.querySelectorAll('button').forEach((b, n) => { b.classList.toggle('on', n === on); if (n === on) b.scrollIntoView({ block: 'nearest' }) }) }
          const draw = (p: SuggestionProps<Pick, Pick>) => {
            if (!box) return
            items = p.items; go = p.command; on = 0; box.hidden = !!o.quiet && !items.length
            box.replaceChildren(...items.map((it, i) => {
              const b = h('button', { type: 'button', role: 'option', html: I[it.icon], onpointerdown: (e: Event) => { e.preventDefault(); go(it) }, onpointerenter: () => choose(i) })
              b.append(h('span', {}, it.label, it.hint ? h('small', {}, it.hint) : null)); return b
            }), ...(items.length ? [] : [h('h4', {}, o.empty ?? 'Nothing by that name.')]))
            choose(0); place(p)
          }
          const place = (p: SuggestionProps<Pick, Pick>) => {
            const r = p.clientRect?.()
            if (!box || !r) return
            const b = box.getBoundingClientRect(), below = r.bottom + 8 + b.height < innerHeight - 8
            Object.assign(box.style, { left: `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left))}px`, top: `${below ? r.bottom + 8 : Math.max(8, r.top - b.height - 8)}px` })
          }
          const shut = () => { box?.remove(); box = null }
          return {
            onStart: p => { box = h('div', { class: 'menu', role: 'listbox' }); document.body.append(box); draw(p) },
            onUpdate: draw, onExit: shut,
            onKeyDown: ({ event: e }) => {
              if (!box || box.hidden) return false
              if (e.key === 'Escape') { shut(); return true }
              if (!items.length) return false
              if (e.key === 'ArrowDown') choose(on + 1); else if (e.key === 'ArrowUp') choose(on - 1)
              else if (e.key === 'Enter' || e.key === 'Tab') go(items[on]); else return false
              return true
            },
          }
        },
      })]
    },
  })
}
