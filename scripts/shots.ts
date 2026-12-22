// Retakes the pictures in the README: npx tsx scripts/shots.ts (after npm run build)
import { pause, rig, stroke, toggle, tool, type Rig } from '../test/e2e/helpers.ts'
import type { Page } from 'playwright'

const r: Rig = await rig({ dpr: 2, height: 860 })
const ring = (x: number, y: number, a: number, b: number): [number, number][] => Array.from({ length: 40 }, (_, i) => { const t = -2.2 + (i / 39) * 6.7; return [x + a * Math.cos(t) * (1 + i / 900), y + b * Math.sin(t) * (1 + i / 500)] })
const curve = (p: Page, from: [number, number], to: [number, number], bow: number) => stroke(p, Array.from({ length: 30 }, (_, i) => { const t = i / 29; return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * Math.PI) * bow] }), 2)
const word = async (p: Page, text: string) => {
  const b = await p.evaluate(t => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.textContent!.indexOf(t); if (i >= 0) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + t.length); const q = g.getClientRects()[0]; return { x: q.x, y: q.y, w: q.width, h: q.height } } }
    throw new Error(t)
  }, text)
  return b
}
async function page(dark: boolean, file: string) {
  const p = await r.ctx.newPage(); await p.goto(r.base + `article.html?${file}`)
  if (dark) await p.addStyleTag({ content: 'body{background:#15181d;color:#e6e6e6}nav{background:#20242b;border-color:#333}' })
  await toggle(r, p)
  let b = await word(p, 'search discards'); await tool(p, 'Highlighter'); await stroke(p, [[b.x, b.y + 13], [b.x + b.w, b.y + 13]], 20)
  b = await word(p, 'logarithmic time'); await tool(p, 'Fountain pen'); await p.getByRole('button', { name: /Colour 3/ }).click(); await stroke(p, ring(b.x + b.w / 2, b.y + b.h / 2 + 1, b.w / 2 + 14, 17), 1)
  await tool(p, 'Shapes'); await stroke(p, [[b.x + b.w + 190, b.y + 60], [b.x + b.w + 24, b.y + 12]], 10)
  await tool(p, 'Text'); await p.mouse.click(b.x + b.w + 150, b.y + 78); await pause(80); await p.keyboard.type('only if balanced!'); await p.keyboard.press('Escape')
  b = await word(p, 'chain whose height'); await tool(p, 'Brush'); await curve(p, [b.x, b.y + b.h + 5], [b.x + b.w, b.y + b.h + 3], 4)
  await tool(p, 'Sticky note'); await p.mouse.click(90, 260); await pause(80); await p.keyboard.type('Revise: LR and RL cases need two rotations. Which one goes first?'); await p.keyboard.press('Escape')
  b = await word(p, 'rotating where they differ'); await tool(p, 'Cover, tap to reveal'); await stroke(p, [[b.x - 4, b.y - 2], [b.x + b.w + 150, b.y + b.h + 3]])
  await tool(p, 'Fountain pen'); await p.getByRole('button', { name: /Colour 2/ }).click(); await p.mouse.move(1300, 600); await pause(250)
  await p.screenshot({ path: file }); await p.close()
}
await page(false, 'docs/web.png'); await toggle(r, await r.ctx.newPage().then(async p => { await p.goto(r.base + 'app.html'); return p }))
await page(true, 'test/output/dark.png')
await r.close()
