import { Calc } from './calc'
import { drag, h } from './dom'

/** Key, what it says, how many columns it takes, and what kind it is. */
type Row = [id: string, face: string, wide?: number, kind?: string][]
/** Functions on the left with each inverse under its own, numbers on the right: the way GATE's calculator is set out. */
const ROWS: Row[] = [
  [['mod', 'mod'], ['deg', '', 3, 'turn'], ['', '', 2], ['MC', 'MC', 1, 'm'], ['MR', 'MR', 1, 'm'], ['MS', 'MS', 1, 'm'], ['M+', 'M+', 1, 'm'], ['M-', 'M−', 1, 'm']],
  [['sinh', 'sinh'], ['cosh', 'cosh'], ['tanh', 'tanh'], ['Exp', 'Exp'], ['(', '('], [')', ')'], ['back', '←', 2, 'wipe'], ['C', 'C', 1, 'wipe'], ['neg', '+/−', 1, 'n'], ['sqrt', '√', 1, 'n']],
  [['asinh', 'sinh<sup>−1</sup>'], ['acosh', 'cosh<sup>−1</sup>'], ['atanh', 'tanh<sup>−1</sup>'], ['log2', 'log<sub>2</sub>x'], ['ln', 'ln'], ['log', 'log'], ['7', '7', 1, 'n'], ['8', '8', 1, 'n'], ['9', '9', 1, 'n'], ['÷', '÷', 1, 'o'], ['pct', '%', 1, 'o']],
  [['π', 'π'], ['e', 'e'], ['fact', 'n!'], ['logy', 'log<sub>y</sub>x'], ['exp', 'e<sup>x</sup>'], ['ten', '10<sup>x</sup>'], ['4', '4', 1, 'n'], ['5', '5', 1, 'n'], ['6', '6', 1, 'n'], ['×', '×', 1, 'o'], ['inv', '1/x', 1, 'o']],
  [['sin', 'sin'], ['cos', 'cos'], ['tan', 'tan'], ['^', 'x<sup>y</sup>'], ['cube', 'x<sup>3</sup>'], ['sq', 'x<sup>2</sup>'], ['1', '1', 1, 'n'], ['2', '2', 1, 'n'], ['3', '3', 1, 'n'], ['−', '−', 1, 'o'], ['=', '=', 1, 'go']],
  [['asin', 'sin<sup>−1</sup>'], ['acos', 'cos<sup>−1</sup>'], ['atan', 'tan<sup>−1</sup>'], ['root', '<sup>y</sup>√x'], ['cbrt', '<sup>3</sup>√x'], ['abs', '|x|'], ['0', '0', 2, 'n'], ['.', '.', 1, 'n'], ['+', '+', 1, 'o']],
]
const NAMES: Record<string, string> = { back: 'Delete last figure', C: 'Clear', neg: 'Change sign', sqrt: 'Square root', pct: 'Per cent', inv: 'One over', fact: 'Factorial', '^': 'To the power', root: 'y-th root', cbrt: 'Cube root', logy: 'Log to base y', exp: 'e to the power', ten: 'Ten to the power', sq: 'Squared', cube: 'Cubed', abs: 'Without its sign', '÷': 'Divide', '×': 'Multiply', '−': 'Subtract', '+': 'Add', '=': 'Equals' }
/** Keys on the keyboard that mean one of these. */
const TYPED: Record<string, string> = { '*': '×', x: '×', '/': '÷', '-': '−', Enter: '=', Backspace: 'back', Delete: 'C', '%': 'mod', '!': 'fact', p: 'π' }

export interface CalcPlace { open: boolean; x: number; y: number; deg: boolean }

export class CalcView {
  readonly el = h('section', { class: 'calc', role: 'dialog', 'aria-label': 'Calculator', hidden: true })
  readonly calc = new Calc()
  private top = h('div', { class: 'sum' })
  private main = h('output', { class: 'num' })
  private mem = h('span', { class: 'mem' }, 'M')
  private turn = h('div', { class: 'seg turn', role: 'group', 'aria-label': 'Angles' })
  /** The pointer is on it. */
  over = false

  constructor(private at: CalcPlace, private on: { put(line: string): void; close(): void; moved(): void; size(): { w: number; h: number } }) {
    this.calc.deg = at.deg
    const head = h('header', {}, h('h2', {}, 'Calculator'), h('button', { type: 'button', class: 'put', onclick: () => { const l = this.calc.line; if (l) on.put(l) } }, 'Write it on the sheet'), h('button', { type: 'button', class: 'b', 'aria-label': 'Close calculator', html: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.500l11 11M17.500 6.500l-11 11"/></svg>', onclick: () => on.close() }))
    const keys = h('div', { class: 'keys' }, ...ROWS.flat().map(([id, face, wide = 1, kind = 'f']) => {
      if (!id) return h('span', { style: `grid-column: span ${wide}` })
      if (id === 'deg') { this.turn.style.gridColumn = `span ${wide}`; return this.turn }
      return h('button', { type: 'button', class: `key ${kind}`, 'data-key': id, 'aria-label': NAMES[id] ?? face.replace(/<[^>]+>/g, ''), html: face, style: wide > 1 ? `grid-column: span ${wide}` : '', onclick: () => this.press(id) })
    }))
    for (const deg of [true, false]) this.turn.append(h('button', { type: 'button', 'data-deg': deg, onclick: () => { this.calc.deg = at.deg = deg; on.moved(); this.show() } }, deg ? 'Deg' : 'Rad'))
    this.el.append(head, h('div', { class: 'show' }, this.mem, this.top, this.main), keys)
    this.el.addEventListener('pointerenter', () => { this.over = true }); this.el.addEventListener('pointerleave', () => { this.over = false })
    drag(head, e => {
      if ((e.target as Element).closest('button')) return
      const r = this.el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top
      return (m, done) => { const { w, h } = on.size(); at.x = Math.max(0, Math.min(1, (m.clientX - dx) / Math.max(1, w - r.width))); at.y = Math.max(0, Math.min(1, (m.clientY - dy) / Math.max(1, h - r.height))); this.place(); if (done) on.moved() }
    })
    this.show()
  }
  toggle(open = !this.at.open) { this.at.open = open; this.el.hidden = !open; if (open) this.place(); this.on.moved() }
  place() {
    if (this.el.hidden) return
    const { w, h } = this.on.size(), r = this.el.getBoundingClientRect()
    this.el.style.left = `${Math.round(this.at.x * Math.max(0, w - r.width))}px`; this.el.style.top = `${Math.round(this.at.y * Math.max(0, h - r.height))}px`
  }
  press(id: string) { this.calc.press(id); this.show() }
  /** A key from the keyboard, while the pointer is on the calculator. True if it means something here. */
  type(k: string): boolean {
    const id = /^[\d.()+=]$/.test(k) ? k : TYPED[k]
    if (!id) return false
    this.press(id)
    const b = this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`)
    b?.classList.add('hit'); setTimeout(() => b?.classList.remove('hit'), 110)
    return true
  }
  private show() {
    const c = this.calc
    this.top.textContent = c.top || '\u00a0'; this.main.textContent = c.main
    // The end of a long sum matters more than its beginning.
    this.top.scrollLeft = this.top.scrollWidth
    this.main.classList.toggle('why', !!c.error); this.main.classList.toggle('long', c.main.length > 17)
    this.mem.classList.toggle('on', c.memory !== null)
    for (const b of this.turn.children) b.setAttribute('aria-pressed', String(((b as HTMLElement).dataset.deg === 'true') === c.deg))
  }
}
