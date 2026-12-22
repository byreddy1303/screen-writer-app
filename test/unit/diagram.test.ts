import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repairs } from '../../src/notes/diagram.ts'

const best = (code: string) => { const all = repairs(code); return all.find(t => /(\[|\(|\{|\||subgraph )"/.test(t)) ?? all[0] }

test('labels with brackets, signs and quotes are put in quotes, and nothing else is touched', () => {
  assert.equal(best('graph TD\n  A[Start (main)] --> B{Is n > 0?}\n  B -->|Yes (n)| C[Return [0]]'), 'graph TD\n  A["Start (main)"] --> B{"Is n #gt; 0?"}\n  B -->|"Yes (n)"| C["Return [0]"]')
  assert.equal(best('flowchart LR\n  A[(Cache (L1))] -.-> B([Say "hi"]):::ok\n  A & C((x)) ==> D{{a, b}}'), 'flowchart LR\n  A[("Cache (L1)")] -.-> B(["Say “hi”"]):::ok\n  A & C(("x")) ==> D{{"a, b"}}')
  assert.equal(best('graph TD\n  subgraph Part one (local)\n  A --> B\n  end\n  style A fill:#fff'), 'graph TD\n  subgraph "Part one (local)"\n  A --> B\n  end\n  style A fill:#fff')
})
test('code that is right is tried as it is first, unless a sign in it would be lost', () => {
  assert.equal(repairs('graph TD\n  A[One] --> B[Two]')[0], 'graph TD\n  A[One] --> B[Two]')
  assert.match(repairs('graph TD\n  A{n > 0?} --> B')[0], /n #gt; 0/)
  assert.deepEqual(repairs('sequenceDiagram\n  A->>B: f(x) > 0'), ['sequenceDiagram\n  A->>B: f(x) > 0'])
})
test('leftovers of the box it came in are dropped', () => assert.equal(repairs('```mermaid\ngraph LR\n  A --> B;\n```')[1], 'graph LR\n  A --> B'))
