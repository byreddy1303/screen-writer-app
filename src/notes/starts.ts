import type { Icon } from '../app/icons'
import type { MarkKind, Way } from './graph'

/** One note of a ready-made layout, and what hangs from it. `next` joins it to the one before with an arrow. */
export interface Seed { html: string; mark?: MarkKind; w?: number; next?: boolean; kids?: Seed[] }
const cell = (s: string, tag = 'td') => `<${tag}><p>${s}</p></${tag}>`
const table = (head: string[], rows: string[][]) => `<table><tbody><tr>${head.map(x => cell(x, 'th')).join('')}</tr>${rows.map(r => `<tr>${r.map(x => cell(x)).join('')}</tr>`).join('')}</tbody></table>`

/** Ways to begin a note slide, for when a blank one is no help. */
export const TEMPLATES: { name: string; hint: string; icon: Icon; way?: Way; seeds: Seed[] }[] = [
  { name: 'One idea, all round', hint: 'What it is, the formula, an example, a trap', icon: 'graph', way: 'middle', seeds: [{ html: '<h2>The idea</h2>', kids: [{ html: '<p>What it is, in one line</p>', mark: 'key' }, { html: '<p>Formula, and when it holds</p>', mark: 'formula' }, { html: '<p>The smallest example</p>', mark: 'example' }, { html: '<p>Where it goes wrong</p>', mark: 'trap' }] }] },
  { name: 'Earlier question, worked', hint: 'The question, the idea it tests, the steps, the trap', icon: 'check', way: 'right', seeds: [{ html: '<h2>Question</h2><p>Year and marks</p>', mark: 'pyq', kids: [{ html: '<p><strong>What it is really asking</strong></p>' }, { html: '<ol><li><p>First step</p></li><li><p>Next step</p></li></ol>' }, { html: '<p><strong>Answer</strong></p>', mark: 'key' }, { html: '<p>Why the other options are wrong</p>', mark: 'trap' }] }] },
  { name: 'Comparison', hint: 'Two things side by side', icon: 'table', seeds: [{ html: table(['', 'First', 'Second'], [['What it is', '', ''], ['Good for', '', ''], ['Costs', '', ''], ['Use it when', '', '']]), w: 480 }] },
  { name: 'Steps', hint: 'One after another, with arrows', icon: 'arrow', way: 'down', seeds: [{ html: '<p><strong>1.</strong> Start with</p>' }, { html: '<p><strong>2.</strong> Then</p>', next: true }, { html: '<p><strong>3.</strong> Until</p>', next: true }, { html: '<p><strong>4.</strong> Finally</p>', next: true }] },
  { name: 'Question and answer', hint: 'To test yourself with later', icon: 'recall', way: 'right', seeds: [{ html: '<p><strong>Question?</strong></p>', kids: [{ html: '<p>Answer</p>', mark: 'key' }] }] },
  { name: 'Cause and effect', hint: 'What leads to what', icon: 'join', way: 'right', seeds: [{ html: '<h3>Cause</h3>', kids: [{ html: '<p>Leads to</p>' }, { html: '<p>And also to</p>' }] }] },
  { name: 'Three lines', hint: 'The whole slide in three sentences', icon: 'quote', seeds: [{ html: '<h3>In three lines</h3><ol><li><p></p></li><li><p></p></li><li><p></p></li></ol>', w: 360 }] },
]
