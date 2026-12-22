// What people really copy, read in a real browser. Each sample is written the way its site writes it.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { chromium, type Browser, type Page } from 'playwright'

let b: Browser, p: Page
before(async () => {
  const { outputFiles } = await build({ stdin: { contents: `export * from './src/notes/paste'`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'P', target: 'chrome120' })
  b = await chromium.launch(); p = await b.newPage(); await p.evaluate('window.__name = f => f'); await p.addScriptTag({ content: outputFiles[0].text })
})
after(() => b.close())

interface Seen { kind: string; html: string; url?: string; text: string; math: string[]; block: string[]; diagrams: string[]; kinds: string[]; code: string[]; langs: string[]; tables: string[][][]; heads: number; items: string[]; pics: string[]; links: string[] }
const read = (html: string, text = '') => p.evaluate(([html, text]) => {
  const r = (window as unknown as { P: { read(d: object): { kind: string; html?: string; url?: string } } }).P.read({ html, text }), el = document.createElement('div')
  el.innerHTML = r.html ?? ''
  const all = <T>(q: string, f: (e: HTMLElement) => T) => [...el.querySelectorAll<HTMLElement>(q)].map(f)
  return {
    kind: r.kind, html: r.html ?? '', url: r.url, math: all('[data-type=inline-math]', e => e.dataset.latex!), block: all('[data-type=block-math]', e => e.dataset.latex!), diagrams: all('[data-diagram]', e => e.dataset.code!), kinds: all('[data-diagram]', e => e.dataset.diagram!),
    code: all('pre', e => e.textContent!), langs: all('pre code', e => e.className), tables: all('table', e => [...(e as HTMLTableElement).rows].map(r => [...r.cells].map(c => c.textContent!.trim()))), heads: el.querySelectorAll('th').length,
    items: all('li', e => e.textContent!.trim()), pics: all('figure', e => e.dataset.src!), links: all('a', e => `${e.textContent}>${e.getAttribute('href')}`), text: el.textContent!.replace(/\s+/g, ' ').trim(),
  }
}, [html, text] as const) as Promise<Seen>

const katex = (tex: string, seen: string, wide = false) => `${wide ? '<span class="katex-display">' : ''}<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"${wide ? ' display="block"' : ''}><semantics><mrow><mi>${seen}</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="mord mathnormal">${seen}</span></span></span></span>${wide ? '</span>' : ''}`

test('an answer copied from ChatGPT: formulas once, code without its buttons, no colours from its page', async () => {
  const r = await read(`<meta charset='utf-8'><h2 style="color: rgb(236,236,236); background-color: rgb(33,33,33)" data-start="0">Master Theorem</h2><p style="color: rgb(236, 236, 236);">For <strong>divide and conquer</strong>, ${katex('T(n) = aT(n/b) + f(n)', 'T(n)=aT(n/b)+f(n)')} holds when ${katex('a \\ge 1', 'a≥1')}.</p>${katex('T(n) = \\Theta(n^{\\log_b a})', 'T(n)=Θ', true)}
    <pre class="overflow-visible!" data-start="120"><div class="contain-inline-size rounded-2xl"><div class="flex items-center text-xs px-4">python</div><div class="sticky"><div><div class="flex"><button class="flex"><svg width="24" height="24"></svg>Copy code</button><button>Edit</button></div></div></div><div class="overflow-y-auto p-4" dir="ltr"><code class="whitespace-pre! language-python"><span><span class="hljs-keyword">def</span> </span><span class="hljs-title">merge</span>(a):<br>    <span class="hljs-keyword">return</span> a\n</code></div></div></pre>`)
  assert.deepEqual(r.math, ['T(n) = aT(n/b) + f(n)', 'a \\ge 1']); assert.deepEqual(r.block, ['T(n) = \\Theta(n^{\\log_b a})'])
  assert.deepEqual(r.code, ['def merge(a):\n    return a']); assert.deepEqual(r.langs, ['language-python'])
  assert.equal(r.text, 'Master TheoremFor divide and conquer, holds when . def merge(a): return a'); assert.ok(!/style=|rgb|Copy code|Edit/.test(r.html))
})

test('the same answer from its Copy button, which gives Markdown', async () => {
  const r = await read('', `## Flip-flops \uE200cite\uE202turn0search3\uE201

A **D flip-flop** stores one bit: \\( Q_{n+1} = D \\). For JK it is
\\[
Q_{n+1} = J\\overline{Q_n} + \\overline{K}Q_n
\\]

| Flip-flop | Characteristic | Uses |
|---|:---:|---:|
| D | \\(Q^+ = D\\) | registers |
| JK | $Q^+ = J\\bar{Q} + \\bar{K}Q$ | counters \\| timers |

1. First
   - inner **one**
2. Second citeturn0search0turn2news1

- [x] done
- [ ] not yet`)
  assert.deepEqual(r.block, ['Q_{n+1} = J\\overline{Q_n} + \\overline{K}Q_n']); assert.deepEqual(r.math, ['Q_{n+1} = D', 'Q^+ = D', 'Q^+ = J\\bar{Q} + \\bar{K}Q'])
  assert.deepEqual(r.tables, [[['Flip-flop', 'Characteristic', 'Uses'], ['D', '', 'registers'], ['JK', '', 'counters | timers']]]); assert.equal(r.heads, 3)
  assert.ok(/text-align: ?center/.test(r.html) && /text-align: ?right/.test(r.html)); assert.ok(/data-type="taskItem" data-checked="true"/.test(r.html)); assert.ok(!/cite|turn0|\uE200/.test(r.html)); assert.equal(r.items.filter(i => i === 'inner one').length, 1)
})

test('a diagram comes as a diagram: from its code, in a fence, alone, or already drawn', async () => {
  const code = 'graph TD\n  A[Start] --> B{Is x > 0?}\n  B -->|Yes| C[Print]\n  B -->|No| D[Stop]'
  const fenced = await read('', `Here is the flow:\n\n\`\`\`mermaid\n${code}\n\`\`\`\n\nThat is all.`); assert.deepEqual(fenced.diagrams, [code]); assert.equal(fenced.text, 'Here is the flow: That is all.')
  assert.deepEqual((await read('', code)).diagrams, [code]); assert.deepEqual((await read('', 'sequenceDiagram\n  Alice->>Bob: SYN\n  Bob->>Alice: SYN-ACK')).kinds, ['mermaid'])
  assert.deepEqual((await read('', 'digraph G {\n  rankdir=LR;\n  q0 -> q1 [label="a"];\n}')).kinds, ['dot'])
  // The page drew it, so its HTML holds a picture full of loose labels. The code in the text is better than that.
  const drawn = `<p>Here is the flow:</p><div class="mermaid"><svg id="m1" viewBox="0 0 320 240" style="max-width: 320px;"><g><foreignObject width="40" height="20"><div>Start</div></foreignObject><foreignObject width="40" height="20"><div>Stop</div></foreignObject></g></svg></div>`
  assert.deepEqual((await read(drawn, `Here is the flow:\n\n\`\`\`mermaid\n${code}\n\`\`\``)).diagrams.length + (await read(drawn, `Here is the flow:\n\n\`\`\`mermaid\n${code}\n\`\`\``)).pics.length, 1)
  const only = await read(drawn, 'Here is the flow:\nStart\nStop'); assert.equal(only.pics.length, 1); assert.ok(only.pics[0].startsWith('data:image/svg+xml')); assert.equal(only.text, 'Here is the flow:', 'none of its labels loose in the text')
  // Words that only sound like diagrams stay words.
  for (const t of ['graph theory is fun\nand so are trees', 'pie charts are for parts of a whole\nnot for trends', 'timeline of the course\nweek one: basics']) assert.equal((await read('', t)).diagrams.length, 0, t)
})

test('questions from GateOverflow, whose formulas have no source beside them', async () => {
  const r = await read(`<p>Consider the grammar with <span class="MathJax_Preview"></span><span class="MathJax" id="MathJax-Element-1-Frame"><nobr aria-hidden="true"><span class="math">n2</span></nobr><span class="MJX_Assistive_MathML" role="presentation"><math xmlns="http://www.w3.org/1998/Math/MathML"><msup><mi>n</mi><mn>2</mn></msup></math></span></span> and <mjx-container class="MathJax" jax="CHTML"><mjx-math>x</mjx-math><mjx-assistive-mml><math><mfrac><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow><msqrt><mi>c</mi></msqrt></mfrac><mo>≤</mo><munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><msub><mi>x</mi><mi>i</mi></msub></math></mjx-assistive-mml></mjx-container></p><ol style="list-style-type:upper-alpha"><li>True</li><li><math><mi>log</mi><mo>&#x2061;</mo><mi>n</mi></math></li></ol>`)
  assert.deepEqual(r.math, ['n^{2}', '\\frac{a+b}{\\sqrt{c}}\\le \\sum _{i=1}^{n}x_{i}', '\\log n']); assert.equal(r.text, 'Consider the grammar with and True')
})

test('matrices, cases and accents survive', async () => {
  const m = async (s: string) => (await read(`<p>x <math>${s}</math></p>`)).math[0], row = (...c: string[]) => `<mtr>${c.map(x => `<mtd>${x}</mtd>`).join('')}</mtr>`
  assert.equal(await m(`<mrow><mo>[</mo><mtable>${row('<mn>1</mn>', '<mn>0</mn>')}${row('<mn>0</mn>', '<mn>1</mn>')}</mtable><mo>]</mo></mrow>`), '[\\begin{matrix}1 & 0 \\\\ 0 & 1\\end{matrix}]')
  assert.equal(await m(`<mrow><mo>{</mo><mtable>${row('<mn>1</mn>', '<mi>n</mi><mo>=</mo><mn>0</mn>')}${row('<mi>n</mi>', '<mtext>otherwise</mtext>')}</mtable></mrow>`), '\\left\\{\\begin{array}{ll}1 & n=0 \\\\ n & \\text{otherwise}\\end{array}\\right.')
  assert.equal(await m('<mover><mi>A</mi><mo>¯</mo></mover><mo>⋅</mo><mover><mi>x</mi><mo>^</mo></mover>'), '\\overline{A}\\cdot \\hat{x}')
})

test('Wikipedia’s formulas and links', async () => {
  const r = await read(`<p>The sum <span class="mwe-math-element"><span class="mwe-math-mathml-inline" style="display:none"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">{\\displaystyle \\sum _{k}2^{k}}</annotation></semantics></math></span><img src="https://wikimedia.org/api/rest_v1/media/math/render/svg/abc" class="mwe-math-fallback-image-inline" alt="{\\displaystyle \\sum _{k}2^{k}}"></span> is a <a href="https://en.wikipedia.org/wiki/Geometric_series?utm_source=chatgpt.com" title="x">geometric series</a>.</p>`)
  assert.deepEqual(r.math, ['\\sum _{k}2^{k}']); assert.deepEqual(r.links, ['geometric series>https://en.wikipedia.org/wiki/Geometric_series']); assert.equal(r.pics.length, 0)
})

test('drawings made of letters keep every character in its column', async () => {
  const box = '┌───────┐     ┌───────┐\n│  CPU  │────▶│ Cache │\n└───────┘     └───────┘', tree = '      50\n     /  \\\n   30    70\n  /  \\     \\\n20   40    80'
  for (const d of [box, tree]) { const r = await read('', `The picture:\n\n${d}\n\nDone.`); assert.deepEqual(r.code, [d]); assert.equal(r.text.startsWith('The picture:'), true) }
  const r = await read('', `Memory layout:\n+-------+-------+\n| stack | heap  |\n+-------+-------+`); assert.equal(r.code[0], '+-------+-------+\n| stack | heap  |\n+-------+-------+'); assert.equal(r.tables.length, 0)
})

test('money stays money, and single letters in dollars are formulas', async () => {
  const r = await read('', 'It costs $5 now and $10 later. But $x$ and $n_1 + n_2$ are formulas, and so is $2^{10}$; `$HOME` is not.\nNext line')
  assert.deepEqual(r.math, ['x', 'n_1 + n_2', '2^{10}']); assert.ok(r.text.includes('costs $5 now and $10 later')); assert.ok(r.text.includes('$HOME'))
})

test('formulas whose backslashes were lost in copying', async () => {
  const r = await read('', 'The recurrence is\n\n[ T(n) = 2T\\left(\\frac{n}{2}\\right) + n ]\n\nwhere ( \\alpha ) is small. See [the notes](https://a.b/c) and arr[i].')
  assert.deepEqual(r.block, ['T(n) = 2T\\left(\\frac{n}{2}\\right) + n']); assert.deepEqual(r.math, ['\\alpha']); assert.deepEqual(r.links, ['the notes>https://a.b/c']); assert.ok(r.text.includes('arr[i]'))
})

test('a spreadsheet, a code editor, a document, and a plain question', async () => {
  const s = await read('<table><tr><td>Name</td><td>Marks</td></tr><tr><td>OS</td><td>9</td></tr></table>', 'Name\tMarks\nOS\t9'); assert.deepEqual(s.tables, [[['Name', 'Marks'], ['OS', '9']]])
  const t = await read('', 'Subject\tMarks\tShare\nOS\t9\t12%\nDBMS\t8\t10%'); assert.equal(t.tables[0].length, 3); assert.equal(t.heads, 3)
  const v = await read(`<div style="color: #cccccc;background-color: #1f1f1f;font-family: Menlo, Monaco, 'Courier New', monospace;font-size: 12px;white-space: pre;"><div><span style="color: #569cd6;">int</span><span> main() {</span></div><div><span>  return 0;</span></div></div>`, 'int main() {\n  return 0;\n}'); assert.deepEqual(v.code, ['int main() {\n  return 0;\n}'])
  const d = await read('<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:700;color:#000">Bold</span><span style="font-style:italic"> slanted</span> x<span style="vertical-align:super">2</span></p></b>'); assert.ok(d.html.includes('<strong>Bold</strong>') && d.html.includes('<em> slanted</em>') && d.html.includes('<sup>2</sup>') && !/<b\b/.test(d.html), d.html)
  const q = await read('', 'Which one is true?\n(A) P only\n(B) Q only\n(C) Both'); assert.equal((q.html.match(/<br>/g) ?? []).length, 3, 'each option keeps its own line')
  assert.deepEqual({ ...(await read('', ' https://youtu.be/abc?t=42 ')), html: '' }.url, 'https://youtu.be/abc?t=42'); assert.equal((await read('<div data-pm-slice="1 1 []">x</div>', 'x')).kind, 'own')
})

test('pictures are kept, icons and avatars are not, and source pills become plain links', async () => {
  const r = await read(`<p>Look <img src="https://x.y/pic.png" alt="A cache" width="640"> here</p><p><img src="https://www.google.com/s2/favicons?domain=x" width="16"> text <a href="https://en.wikipedia.org/wiki/Cache?utm_source=openai"><span>Wikipedia</span><span>+2</span></a></p>`)
  assert.deepEqual(r.pics, ['https://x.y/pic.png']); assert.ok(r.html.includes('<figcaption>A cache</figcaption>')); assert.deepEqual(r.links, ['Wikipedia>https://en.wikipedia.org/wiki/Cache']); assert.equal(r.text, 'Look hereA cache text Wikipedia')
})

test('a long answer is cut by its headings into notes that hang together', async () => {
  const h = (level: number, t: string) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: t }] }), para = (t: string, bold = false) => ({ type: 'paragraph', content: [{ type: 'text', text: t, ...(bold && { marks: [{ type: 'bold' }] }) }] })
  const cut = (...content: object[]) => p.evaluate(d => { const { P } = window as unknown as { P: { sections(d: object): { title: string; content: unknown[]; kids: { title: string; kids: { title: string }[] }[] } | null; sectionCount(s: object): number } }, s = P.sections(d); return s && { title: s.title, n: P.sectionCount(s), kids: s.kids.map(k => [k.title, ...k.kids.map(x => x.title)]) } }, { type: 'doc', content })
  assert.deepEqual(await cut(h(1, 'Paging'), para('What it is.'), h(2, 'Page table'), para('a'), h(3, 'Multi-level'), para('b'), h(2, 'TLB'), para('c')), { title: 'Paging', n: 4, kids: [['Page table', 'Multi-level'], ['TLB']] })
  assert.deepEqual(await cut(para('Two kinds.'), para('Direct mapped', true), para('a'), para('Associative', true), para('b')), { title: '', n: 3, kids: [['Direct mapped'], ['Associative']] })
  assert.equal(await cut(para('Just one thing.'), para('And another.')), null); assert.equal(await cut(h(1, 'Title'), para('short')), null)
})
