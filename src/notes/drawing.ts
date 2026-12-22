import { h, menu } from '../app/ui'
import { draw } from './diagram'
import { diagramKind, type DiagramKind } from './paste'

/** Somewhere to begin, for someone who has never written one. */
const STARTS: { name: string; kind: DiagramKind; code: string }[] = [
  { name: 'Flow chart', kind: 'mermaid', code: 'flowchart TD\n  A[Start] --> B{n > 1?}\n  B -->|yes| C[Work on n - 1]\n  C --> B\n  B -->|no| D[Stop]' },
  { name: 'Automaton', kind: 'dot', code: 'digraph {\n  rankdir=LR\n  node [shape=circle]\n  start [shape=point]\n  q1 [shape=doublecircle]\n  start -> q0\n  q0 -> q0 [label="0"]\n  q0 -> q1 [label="1"]\n  q1 -> q1 [label="0,1"]\n}' },
  { name: 'Tree', kind: 'dot', code: 'digraph {\n  node [shape=circle]\n  edge [arrowhead=none]\n  50 -> 30\n  50 -> 70\n  30 -> 20\n  30 -> 40\n  70 -> 60\n  70 -> 80\n}' },
  { name: 'Mind map', kind: 'mermaid', code: 'mindmap\n  root((Topic))\n    First idea\n      Detail\n    Second idea\n    Third idea' },
  { name: 'Messages in turn', kind: 'mermaid', code: 'sequenceDiagram\n  Client->>Server: SYN\n  Server->>Client: SYN-ACK\n  Client->>Server: ACK' },
  { name: 'States', kind: 'mermaid', code: 'stateDiagram-v2\n  [*] --> Ready\n  Ready --> Running: dispatch\n  Running --> Ready: timeout\n  Running --> Waiting: I/O\n  Waiting --> Ready: done' },
  { name: 'Tables and keys', kind: 'mermaid', code: 'erDiagram\n  STUDENT ||--o{ ENROLMENT : has\n  COURSE ||--o{ ENROLMENT : has\n  STUDENT {\n    int roll PK\n    string name\n  }' },
  { name: 'Dates', kind: 'mermaid', code: 'gantt\n  title Revision\n  dateFormat YYYY-MM-DD\n  section Operating systems\n  Paging :a, 2027-01-04, 3d\n  Disks :after a, 2d' },
  { name: 'Shares of a whole', kind: 'mermaid', code: 'pie title Marks\n  "Maths" : 13\n  "Aptitude" : 15\n  "Subjects" : 72' },
]

/** Write a diagram's code and see it drawn as you go. Resolves with null if nothing was changed. */
export function editDiagram(now: { code: string; kind: DiagramKind; hand?: boolean } | null, night = false): Promise<{ code: string; kind: DiagramKind; hand: boolean } | null> {
  return new Promise(done => {
    let kind: DiagramKind = now?.kind ?? 'mermaid', hand = !!now?.hand, out: { code: string; kind: DiagramKind; hand: boolean } | null = null, turn = 0, timer = 0
    const code = h('textarea', { 'aria-label': 'The diagram’s code', spellcheck: 'false', autocapitalize: 'off', value: now?.code ?? STARTS[0].code }), view = h('div', { class: 'sketch' }), said = h('p', { class: 'said', role: 'status' })
    const show = async () => {
      const t = ++turn
      kind = diagramKind(code.value) ?? kind
      byHand.hidden = kind !== 'mermaid'
      if (!code.value.trim()) { view.replaceChildren(); said.textContent = ''; return }
      try { const d = await draw(kind, code.value, { night, hand }); if (t === turn) { view.innerHTML = d.svg; said.textContent = '' } } catch (e) { if (t === turn) said.textContent = (e as Error).message }
    }
    const byHand = h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: hand, onchange: (e: Event) => { hand = (e.target as HTMLInputElement).checked; void show() } }), 'Drawn by hand')
    const starts = h('button', { type: 'button', class: 'plain', onclick: () => menu(starts, STARTS.map(s => ({ label: s.name, run: () => { code.value = s.code; kind = s.kind; void show(); code.focus() } }))) }, 'Start from')
    code.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void show(), 260) })
    code.addEventListener('keydown', e => {
      if (e.key === 'Tab') { e.preventDefault(); code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end'); code.dispatchEvent(new Event('input')) }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); take() }
    })
    const take = () => { if (code.value.trim()) out = { code: code.value.trim(), kind, hand }; d.close() }
    const d = h('dialog', { class: 'drawing' }, h('h2', {}, now ? 'Change the diagram' : 'Draw a diagram'), h('p', {}, 'Paste the code ChatGPT gives you, or write your own. It’s drawn as you type.'),
      h('div', { class: 'halves' }, h('div', {}, code, said), view), h('div', { class: 'row' }, starts, byHand, h('span', { class: 'gap' }), h('button', { type: 'button', class: 'plain', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: 'act', onclick: take }, now ? 'Save the diagram' : 'Add the diagram')))
    d.addEventListener('close', () => { turn++; d.remove(); done(out) })
    document.body.append(d); d.showModal(); code.focus(); void show()
  })
}
