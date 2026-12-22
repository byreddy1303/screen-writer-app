// Draws what the installer's window shows behind the two icons: npx tsx scripts/dmg/window.ts <folder>
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import type { Ways } from '../../src/core/cloth.ts'
import { blockOf, loops } from '../../src/core/muggu.ts'
import { edge, motif } from '../../src/core/woven.ts'

const out = process.argv[2] ?? '.', W = 660, H = 440, MAROON = '#7d1233'
const silk: Ways = [MAROON, '#f3b53a', '#4a0a1e', '#fff1cf'], face = async (n: string) => `data:font/woff2;base64,${(await readFile(`dist/mac/app/fonts/${n}.woff2`)).toString('base64')}`
const top = edge('temple', silk, 40), foot = edge('kumbam', silk, 46)
const chain = loops(blockOf(4, 1), 27).map(d => `<path d="${d}"/>`).join('')
const page = `<style>
  @font-face { font-family: Eczar; src: url(${await face('eczar')}); font-weight: 400 800 }
  @font-face { font-family: Anek; src: url(${await face('anek-latin')}); font-weight: 100 800 }
  @font-face { font-family: Tiro; src: url(${await face('tiro-telugu')}) }
  * { box-sizing: border-box; margin: 0 }
  body { width: ${W}px; height: ${H}px; overflow: hidden; position: relative; color: #4a0a1e; text-align: center;
    background: repeating-linear-gradient(90deg, #ffffff12 0 1px, #0000 1px 3px), repeating-linear-gradient(0deg, #6b2a0014 0 1px, #0000 1px 3px), linear-gradient(#f6cd68, #e9ae3a 60%, #dd9a2c) }
  i { position: absolute; left: 0; right: 0; background-repeat: repeat-x; background-position: 50% 0 }
  .top { top: 0; height: 40px; background-image: ${top.image}; background-size: ${top.size}; transform: scaleY(-1) }
  .foot { bottom: 0; height: 46px; background-image: ${foot.image}; background-size: ${foot.size} }
  .buti { inset: 52px 0 56px; opacity: .1; background: ${motif('mango', MAROON, 26)} 0 0 / 66px 66px, ${motif('mango', MAROON, 26)} 33px 33px / 66px 66px; background-repeat: repeat; mask: linear-gradient(#0000, #000 60px calc(100% - 60px), #0000) }
  h1 { position: absolute; top: 60px; width: 100%; font: 600 34px/1 Eczar; letter-spacing: -.01em } h1 span { font: 400 30px/1 Tiro; margin-left: 12px }
  p { position: absolute; width: 100%; font: 500 15px/1.35 Anek } .do { top: 101px } .note { bottom: 60px; font-size: 12px; opacity: .86 }
  svg { position: absolute; left: 0; top: 0; overflow: visible }
</style><i class="buti"></i><i class="top"></i><i class="foot"></i>
<h1>Kalam<span>కలం</span></h1><p class="do">Drag Kalam into Applications</p>
<svg width="${W}" height="${H}"><g transform="translate(322 222)" fill="none" stroke="${MAROON}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${chain}
  <path d="M60 -13L77 0L60 13" stroke-width="4"/>${blockOf(4, 1).map(([x]) => `<circle cx="${x * 27}" cy="0" r="2.6" fill="#fff8e6" stroke="none"/>`).join('')}</g></svg>
<p class="note">If macOS stops it the first time: System Settings, Privacy &amp; Security, Open Anyway.</p>`
const b = await chromium.launch()
for (const k of [1, 2]) {
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: k })
  await p.setContent(page); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/window${k === 2 ? '@2x' : ''}.png` })
}
await b.close()
