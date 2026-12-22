import { enliven } from '../app/flourish'
import { dress } from '../app/ui'
import { luminance } from '../core/paint'
import { Writer, type Env } from '../core/writer'
import { blobOf, html, picturePdf, type Placed } from '../export/compose'
import { dated, fileName, loadPrefs, savePrefs, watchPrefs } from '../platform/library'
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
    { id: 'note', label: 'New note with this picture', hint: 'Opens in Kalam' },
    { id: 'png', label: 'Picture of the screen', hint: 'PNG' },
    { id: 'copy', label: 'Copy picture of the screen' },
    { id: 'pdf', label: 'PDF of the screen' },
    { id: 'html', label: 'HTML of the screen', hint: 'Opens in any browser. Ink can be switched off' },
  ],
  async export(id, w) {
    if (id === 'copy') { await mac.copy(await bytes(await blobOf(await picture(w, true)))); return 'Copied. Paste it anywhere.' }
    if (id === 'note') { mac.keep(await bytes(await blobOf(await picture(w, true)))); return 'Added to a new note.' }
    let out: Blob
    if (id === 'html') {
      const base = await picture(w, false)
      const placed: Placed[] = w.doc.items.map(item => ({ item, tf: { s: 1, dx: 0, dy: 0 } }))
      out = await html([{ base, placed, scale: base.width / innerWidth, width: innerWidth }], 'Screen', '')
    } else {
      const c = await picture(w, true)
      out = id === 'pdf' ? await picturePdf(c, 'Screen', '') : await blobOf(c)
    }
    await mac.save(fileName(dated('Screen'), id), await bytes(out))
    return 'Saved in Downloads.'
  },
  menu: [
    { id: 'clear', label: 'Write on the screen' }, { id: 'white', label: 'White board' }, { id: 'black', label: 'Blackboard' },
    { id: 'home', label: 'Open Kalam' },
  ],
  run(id, w) {
    if (id === 'home') return mac.open('library')
    document.body.className = id === 'clear' ? '' : id
    // With a board behind it, highlighter is blended with that. Over other apps there is nothing to blend with.
    w.relight()
    if (id === 'black' && luminance(w.color ?? '#ffffff') < 0.35) w.setColor('#ffffff')
  },
  onMode: m => mac.mode(m),
  onClose: () => mac.close(),
}

// The tray is the same one as inside the app, dressed in the same cloth.
await dress(); enliven()
const w = (window.writer = new Writer(env))
await w.start()
mac.onShow(mode => { w.showBar(true); w.setMode(mode) })
w.showBar(true); w.setMode('draw')

// While using the app underneath, only the toolbar and covers should catch the pointer.
let solid = true
addEventListener('mousemove', e => {
  if (w.mode === 'draw') { solid = true; return }
  const t = e.composedPath()[0], over = t instanceof Element && t !== document.body && t !== document.documentElement
  if (over !== solid) mac.solid((solid = over))
}, true)
