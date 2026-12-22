import { luminance } from '../core/paint'
import { Writer, type Env } from '../core/writer'
import { blobOf, drawInk, html, picturePdf, type Placed } from '../export/compose'
import { fileName, loadPrefs, savePrefs, watchPrefs } from '../platform/library'
import type { Bridge } from './bridge'

declare global { interface Window { mac: Bridge; writer: Writer } }
const { mac } = window
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer())

async function picture(w: Writer, withInk: boolean): Promise<OffscreenCanvas> {
  const png = await w.clean(!withInk, () => mac.screenshot())
  const img = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }))
  const c = new OffscreenCanvas(img.width, img.height)
  c.getContext('2d')!.drawImage(img, 0, 0)
  return c
}

const env: Env = {
  kind: 'mac',
  // Scribbles over a passing screen would make no sense tomorrow, so they last until cleared or quit.
  loadInk: async () => undefined, saveInk: async () => {}, watchInk: () => () => {},
  loadPrefs, savePrefs, watchPrefs,
  exports: [
    { id: 'png', label: 'Picture of the screen', hint: 'PNG' },
    { id: 'copy', label: 'Copy picture of the screen' },
    { id: 'pdf', label: 'PDF of the screen' },
    { id: 'html', label: 'HTML of the screen', hint: 'Opens in any browser. Ink can be switched off' },
  ],
  async export(id, w) {
    if (id === 'copy') { await mac.copy(await bytes(await blobOf(await picture(w, true)))); return 'Copied. Paste it anywhere.' }
    let out: Blob
    if (id === 'html') {
      const base = await picture(w, false), k = base.width / innerWidth, ink = new OffscreenCanvas(base.width, base.height)
      const placed: Placed[] = w.doc.items.map(item => ({ item, tf: { s: 1, dx: 0, dy: 0 } }))
      drawInk(ink.getContext('2d')!, placed, k, w.dark, false)
      out = await html([{ base, ink, width: innerWidth }], 'Screen', '', w.dark)
    } else {
      const c = await picture(w, true)
      out = id === 'pdf' ? await picturePdf(c, 'Screen', '') : await blobOf(c)
    }
    await mac.save(fileName('Screen', id), await bytes(out))
    return 'Saved in Downloads, in the Screen Writer folder.'
  },
  menu: [
    { id: 'clear', label: 'Write on the screen' }, { id: 'white', label: 'White board' }, { id: 'black', label: 'Blackboard' },
    { id: 'home', label: 'Notebooks and PDFs' },
  ],
  run(id, w) {
    if (id === 'home') return mac.open('home.html')
    document.body.className = id === 'clear' ? '' : id
    w.setDark(id === 'black')
    if (id === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff')
  },
  onMode: m => mac.mode(m),
  onClose: () => mac.close(),
}

const w = (window.writer = new Writer(env))
await w.start()
w.setDark(false)
mac.onShow(mode => { w.showBar(true); w.setMode(mode) })
w.showBar(true); w.setMode('draw')

// While using the app underneath, only the toolbar and covers should catch the pointer.
let solid = true
addEventListener('mousemove', e => {
  if (w.mode === 'draw') { solid = true; return }
  const t = e.composedPath()[0], over = t instanceof Element && t !== document.body && t !== document.documentElement
  if (over !== solid) mac.solid((solid = over))
}, true)
