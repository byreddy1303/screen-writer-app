import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, protocol, screen, session, shell, systemPreferences, Tray, type Display } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = join(__dirname, 'app'), HOME = 'app://screen-writer/'
const TOGGLE = 'Control+Alt+W', SWITCH = 'Control+Alt+Q'
const isMac = process.platform === 'darwin'
type Mode = 'draw' | 'browse'

let overlay: BrowserWindow | null = null, display: Display | null = null, tray: Tray | null = null
let mode: Mode = 'draw'
const pages = new Set<BrowserWindow>()

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

function serve() {
  protocol.handle('app', req => {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url).pathname)))
    if (!path.startsWith(ROOT + sep)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(path).toString())
  })
}

const webPreferences = { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false }

function guard(w: BrowserWindow) {
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  w.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(HOME)) return
    e.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })
}

/* ---------- the overlay ---------- */

function makeOverlay() {
  const w = new BrowserWindow({
    show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, enableLargerThanScreen: true, roundedCorners: false,
    // A panel can take the pen without pulling the app underneath out of full screen.
    ...(isMac && { type: 'panel' }),
    webPreferences: { ...webPreferences, backgroundThrottling: false },
  })
  w.setAlwaysOnTop(true, 'screen-saver')
  if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  guard(w)
  void w.loadURL(HOME + 'overlay.html')
  w.on('closed', () => { overlay = null })
  return w
}

function place() {
  if (overlay && display) overlay.setBounds(display.bounds)
}

function applyMode(m: Mode) {
  mode = m
  if (!overlay) return
  // Clicks pass through to the app underneath, but we still hear movement, to notice the toolbar.
  overlay.setIgnoreMouseEvents(m === 'browse', { forward: true })
  if (m === 'draw') overlay.focus()
  else overlay.blur()
  menu()
}

function show(m: Mode = 'draw') {
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const fresh = !overlay
  overlay ??= makeOverlay()
  place()
  const go = () => { overlay?.show(); place(); applyMode(m); overlay?.webContents.send('show', m) }
  if (fresh) overlay.once('ready-to-show', go)
  else go()
}
const hide = () => { overlay?.hide(); menu() }
const toggle = () => (overlay?.isVisible() ? hide() : show())
const swap = () => (overlay?.isVisible() ? show(mode === 'draw' ? 'browse' : 'draw') : show())

/* ---------- library, notebooks and PDFs ---------- */

function openPage(page: string) {
  hide()
  const w = new BrowserWindow({ width: 1180, height: 860, minWidth: 620, minHeight: 480, title: 'Screen Writer', backgroundColor: '#d2dbe7', webPreferences })
  pages.add(w)
  if (isMac) { app.setActivationPolicy('regular'); app.focus({ steal: true }) }
  w.on('closed', () => { pages.delete(w); if (!pages.size && isMac) app.setActivationPolicy('accessory') })
  guard(w)
  void w.loadURL(HOME + page)
}

/* ---------- saving ---------- */

async function folder() {
  const d = join(app.getPath('downloads'), 'Screen Writer')
  await mkdir(d, { recursive: true })
  return d
}
async function freePath(name: string) {
  const dir = await folder(), safe = name.replace(/[/\\:]/g, ' '), dot = safe.lastIndexOf('.')
  let p = join(dir, safe)
  for (let i = 2; existsSync(p); i++) p = join(dir, `${safe.slice(0, dot)} ${i}${safe.slice(dot)}`)
  return p
}

async function screenshot(): Promise<Uint8Array> {
  if (!display) throw new Error('Take the pens out first.')
  if (isMac && systemPreferences.getMediaAccessStatus('screen') === 'denied') {
    void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
    throw new Error('macOS needs your permission first. Turn on Screen Writer under Screen Recording, then reopen the app.')
  }
  const { width, height } = display.size, k = display.scaleFactor
  const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(width * k), height: Math.round(height * k) } })
  const src = all.find(s => s.display_id === String(display!.id)) ?? all[0]
  if (!src || src.thumbnail.isEmpty()) throw new Error('macOS didn’t hand over a picture. Check Screen Recording in Privacy & Security.')
  return src.thumbnail.toPNG()
}

function wire() {
  // Only our own pages may talk to us.
  const ours = (e: { senderFrame: { url: string } | null }) => !!e.senderFrame?.url.startsWith(HOME)
  ipcMain.on('mode', (e, m: Mode) => { if (ours(e) && (m === 'draw' || m === 'browse')) applyMode(m) })
  ipcMain.on('solid', (e, s: boolean) => { if (ours(e) && mode === 'browse') overlay?.setIgnoreMouseEvents(!s, { forward: true }) })
  ipcMain.on('close', e => { if (ours(e)) hide() })
  ipcMain.on('open', (e, p: string) => { if (ours(e) && /^(home|sheet)\.html/.test(p)) openPage(p) })
  ipcMain.handle('screenshot', e => { if (ours(e)) return screenshot() })
  ipcMain.handle('save', async (e, name: string, b: Uint8Array) => { if (ours(e)) await writeFile(await freePath(String(name)), b) })
  ipcMain.handle('copy', async (e, b: Uint8Array) => { if (ours(e)) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([b as BlobPart], { type: 'image/png' }) })]) })
  session.defaultSession.on('will-download', (_e, item) => { item.setSavePath(join(app.getPath('downloads'), item.getFilename())) })
  screen.on('display-metrics-changed', (_e, d) => { if (d.id === display?.id) { display = d; place() } })
  screen.on('display-removed', (_e, d) => { if (d.id === display?.id) hide() })
}

/* ---------- menu bar ---------- */

function menu() {
  const on = !!overlay?.isVisible()
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: on ? 'Put the pens away' : 'Write on the screen', accelerator: TOGGLE, click: toggle },
    { label: mode === 'draw' ? 'Use the app underneath' : 'Pick the pen back up', accelerator: SWITCH, enabled: on, click: swap },
    { type: 'separator' },
    { label: 'Notebooks and PDFs', click: () => openPage('home.html') },
    { label: 'New notebook', click: () => openPage('sheet.html?new=ruled') },
    { type: 'separator' },
    { label: 'Open at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { label: 'Quit Screen Writer', role: 'quit' },
  ]))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => openPage('home.html'))
  app.on('activate', () => { if (!pages.size) openPage('home.html') })
  app.on('window-all-closed', () => { /* keep living in the menu bar */ })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  void app.whenReady().then(() => {
    serve(); wire()
    if (isMac) app.setActivationPolicy('accessory')
    tray = new Tray(nativeImage.createFromPath(join(ROOT, 'icons/menuTemplate.png')))
    tray.setToolTip('Screen Writer')
    menu()
    const taken = ([[TOGGLE, toggle], [SWITCH, swap]] as const).filter(([k, f]) => !globalShortcut.register(k, f)).map(([k]) => k)
    if (taken.length) void dialog.showMessageBox({ message: 'Another app is using a Screen Writer shortcut.', detail: `${taken.join(' and ')} won’t work. Use the pen in the menu bar instead.` })
    if (!process.env.SCREEN_WRITER_QUIET) show()
  })
}
