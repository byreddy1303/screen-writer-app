// Draws every icon size from assets/icon.svg (the pen, for Chrome) and assets/kalam.svg (the app). Run after changing the artwork.
import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'

const off = await readFile('assets/icon.svg', 'utf8')
const on = off.replaceAll('#1d2f8f', '#A').replaceAll('#16236e', '#ffd000').replaceAll('#ffe03d', '#d3233b')
  .replace('fill="#A"', 'fill="#ffe03d"').replaceAll('#A', '#1d2f8f').replaceAll('#fdfdfb', '#1d2f8f').replace('stroke="#1d2f8f"', 'stroke="#ffe03d"').replace('r="4.500" fill="#1d2f8f"', 'r="4.500" fill="#ffe03d"')
const menu = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><g transform="rotate(38 64 64)" fill="#000">
  <path fill-rule="evenodd" d="M44 54 64 116l20-62-6-20H50zm17.500 38V68a8 8 0 1 1 5 0v24z"/><rect x="48" y="4" width="32" height="24" rx="4"/></g></svg>`

await mkdir('assets/icons', { recursive: true })
const b = await chromium.launch(), page = await b.newPage()
const draw = async (svg, size, path, pad = 0) => {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size - 2 * pad}px;height:${size - 2 * pad}px;padding:${pad}px}</style>${svg}`)
  await page.screenshot({ path, omitBackground: true })
}
for (const n of [16, 32, 48, 128]) { await draw(off, n, `assets/icons/off-${n}.png`); await draw(on, n, `assets/icons/on-${n}.png`) }
await draw(menu, 18, 'assets/icons/menuTemplate.png'); await draw(menu, 36, 'assets/icons/menuTemplate@2x.png')
await draw(await readFile('assets/kalam.svg', 'utf8'), 1024, 'assets/kalam.png')
await b.close()
