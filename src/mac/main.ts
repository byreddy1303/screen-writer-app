import type { Guess } from '../core/guesses'
import { grab, peek } from '../platform/peek'
import { readWords } from './eyes'
import { allPictures, credits, hang, introduce, PLAYER, refresh, settle, tale } from './gallery'
import { app, BrowserWindow, clipboard, ClipboardItem, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, net, powerMonitor, protocol, safeStorage, screen, session, shell, systemPreferences, Tray, type Display, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const NAME = 'Kalam', ROOT = join(__dirname, 'app'), HOME = 'app://screen-writer/'
const TOGGLE = 'Control+Alt+W', SWITCH = 'Control+Alt+Q', ROUGH = 'Control+Alt+R'
const isMac = process.platform === 'darwin'
type Mode = 'draw' | 'browse'

let overlay: BrowserWindow | null = null, display: Display | null = null, tray: Tray | null = null, main: BrowserWindow | null = null
let mode: Mode = 'draw', ready = false
/** What is out over the other apps. */
let pens = false, rough = false
/** Things asked for before the window could hear them, such as a PDF opened from Finder. */
const waiting: [string, unknown][] = []

app.setName(NAME)
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

/* ---------- our own pages ---------- */

const CSP = "default-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self' blob: https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'none'"
/** Pages waiting to be laid out as PDFs. They are held here, in memory, and never written to disk. */
const prints = new Map<string, string>()

function serve() {
  protocol.handle('app', async req => {
    const url = new URL(req.url), print = url.pathname.match(/^\/__print\/([\w-]+)$/)?.[1]
    if (print) return new Response(prints.get(print) ?? '', { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src 'self' data:" } })
    const hung = await hang(url.pathname); if (hung) return hung
    const path = normalize(join(ROOT, decodeURIComponent(url.pathname)))
    if (!path.startsWith(ROOT + sep)) return new Response('Not found', { status: 404 })
    const res = await net.fetch(pathToFileURL(path).toString()).catch(() => null)
    if (!res) return new Response('Not found', { status: 404 })
    if (!path.endsWith('.html')) return res
    const headers = new Headers(res.headers); headers.set('content-security-policy', CSP)
    return new Response(res.body, { status: res.status, headers })
  })
}

const webPreferences = { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }

/** Our windows only ever show our own pages. Anything else opens in the person's browser. */
function guard(w: BrowserWindow) {
  const c = w.webContents
  c.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  const stay = (e: { preventDefault(): void }, url: string) => {
    if (url.startsWith(HOME) || url === 'about:blank') return
    e.preventDefault()
    if (/^(https?|mailto):/.test(url)) void shell.openExternal(url)
  }
  c.on('will-navigate', (e, url) => stay(e, url))
  // A film in Culture plays in YouTube's own player, in a frame of its own.
  c.on('will-frame-navigate', e => { if (e.isMainFrame || !e.url.startsWith(`${PLAYER}/embed/`)) stay(e, e.url) })
  c.on('context-menu', (_e, p) => {
    const words = p.misspelledWord ? [...p.dictionarySuggestions.map((s): MenuItemConstructorOptions => ({ label: s, click: () => c.replaceMisspelling(s) })), { label: 'Add to dictionary', click: () => c.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' } as MenuItemConstructorOptions] : []
    const list: MenuItemConstructorOptions[] = [...words, ...(p.linkURL && /^https?:/.test(p.linkURL) ? [{ label: 'Open link', click: () => void shell.openExternal(p.linkURL) }, { label: 'Copy link', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' } as MenuItemConstructorOptions] : []),
      ...(p.isEditable ? [{ role: 'cut' } as MenuItemConstructorOptions] : []), ...(p.selectionText || p.isEditable ? [{ role: 'copy' } as MenuItemConstructorOptions] : []), ...(p.isEditable ? [{ role: 'paste' }, { role: 'pasteAndMatchStyle' }] as MenuItemConstructorOptions[] : []),
      ...(isMac && p.selectionText.trim() ? [{ type: 'separator' }, { label: `Look up “${p.selectionText.trim().slice(0, 24)}”`, click: () => c.showDefinitionForSelection() }] as MenuItemConstructorOptions[] : [])]
    if (list.length) Menu.buildFromTemplate(list).popup({ window: w })
  })
}

/* ---------- the main window ---------- */

const kept = () => join(app.getPath('userData'), 'window.json')
function lastPlace(): Partial<Electron.Rectangle> & { full?: boolean } {
  try {
    const b = JSON.parse(readFileSync(kept(), 'utf8')) as Electron.Rectangle & { full?: boolean }
    // A display that has since been unplugged would leave the window nowhere to be seen.
    const on = screen.getAllDisplays().some(d => b.x < d.workArea.x + d.workArea.width - 80 && b.x + b.width > d.workArea.x + 80 && b.y >= d.workArea.y - 10 && b.y < d.workArea.y + d.workArea.height - 60)
    return on ? b : { width: b.width, height: b.height }
  } catch { return {} }
}

function openMain(then?: [string, unknown]) {
  if (then) waiting.push(then)
  if (main) { if (main.isMinimized()) main.restore(); main.show(); main.focus(); if (isMac) app.focus({ steal: true }); return deliver() }
  const at = lastPlace(), area = screen.getPrimaryDisplay().workAreaSize
  main = new BrowserWindow({
    width: Math.min(1320, area.width - 40), height: Math.min(880, area.height - 40), ...at, minWidth: 760, minHeight: 520, title: NAME, show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161a2c' : '#e6ece7', ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 11, y: 17 } } : {}), webPreferences,
  })
  const w = main
  ready = false
  w.once('ready-to-show', () => { if (at.full) w.setFullScreen(true); w.show(); if (isMac) app.focus({ steal: true }) })
  w.on('close', e => {
    try { writeFileSync(kept(), JSON.stringify({ ...w.getNormalBounds(), full: w.isFullScreen() })) } catch { /* the next window opens at its usual size */ }
    if (!ready || settled || !unsaved) return
    // The last words may still be on their way to the disk. Wait for them, but not for ever.
    e.preventDefault(); w.webContents.send('kalam', 'closing')
    clearTimeout(patience); patience = setTimeout(finish, 4000)
  })
  w.on('closed', () => { main = null; ready = settled = unsaved = false })
  guard(w)
  void w.loadURL(HOME + 'app.html')
}
let unsaved = false, settled = false, quitting = false, patience: NodeJS.Timeout | undefined
function finish() { clearTimeout(patience); settled = true; if (quitting) app.quit(); else main?.close() }
function deliver() { if (ready && main) for (const m of waiting.splice(0)) main.webContents.send('kalam', ...m) }
const ask = (what: string) => openMain(['do', what])
async function openFile(path: string) {
  try { openMain(['file', { name: basename(path), bytes: new Uint8Array(await readFile(path)) }]) } catch { void dialog.showMessageBox({ message: `“${basename(path)}” couldn’t be opened.` }) }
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
  w.on('closed', () => { overlay = null; pens = rough = false })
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
  else if (pens || overlay.isFocused()) overlay.blur()
  menu()
}

/** Put the glass over the display the pointer is on, then do this. */
function over(then: () => void) {
  // With the rough sheet out already, the pens come to it, and it doesn't jump away to another display.
  if (!overlay?.isVisible()) display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const fresh = !overlay
  overlay ??= makeOverlay()
  place()
  // For the rough sheet alone, the app underneath keeps the keyboard.
  const go = () => { if (pens) overlay?.show(); else overlay?.showInactive(); place(); then() }
  if (fresh) overlay.once('ready-to-show', go)
  else go()
}
function show(m: Mode = 'draw') {
  if (!rough) display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  pens = true
  over(() => { applyMode(m); overlay?.webContents.send('show', m) })
}
/** Put the pens away. If the rough sheet is out, it stays where it is. */
function hide() {
  pens = false
  if (rough && overlay) { overlay.webContents.send('away'); applyMode('browse') }
  else { overlay?.hide(); menu() }
}
const toggle = () => (pens && overlay?.isVisible() ? hide() : show())
const swap = () => (pens && overlay?.isVisible() ? show(mode === 'draw' ? 'browse' : 'draw') : show())
/** The rough sheet over whatever app is in front, with or without the pens. */
function roughOver(out = !(rough && overlay?.isVisible())) {
  rough = out
  if (out) over(() => { if (!pens) applyMode('browse'); overlay?.webContents.send('rough', true); menu() })
  else { overlay?.webContents.send('rough', false); if (!pens) overlay?.hide(); menu() }
}

/* ---------- saving ---------- */

async function freePath(name: string, sub = '') {
  const dir = join(app.getPath('downloads'), sub), safe = name.replace(/[/\\:]/g, ' '), dot = safe.lastIndexOf('.')
  await mkdir(dir, { recursive: true })
  let p = join(dir, safe)
  for (let i = 2; existsSync(p); i++) p = join(dir, `${safe.slice(0, dot)} ${i}${safe.slice(dot)}`)
  return p
}

async function screenshot(): Promise<Uint8Array> {
  if (!display) throw new Error('Take the pens out first.')
  if (isMac && systemPreferences.getMediaAccessStatus('screen') === 'denied') {
    void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
    throw new Error(`macOS needs your permission first. Turn on ${NAME} under Screen Recording, then reopen the app.`)
  }
  const { width, height } = display.size, k = display.scaleFactor
  const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(width * k), height: Math.round(height * k) } })
  const src = all.find(s => s.display_id === String(display!.id)) ?? all[0]
  if (!src || src.thumbnail.isEmpty()) throw new Error('macOS didn’t hand over a picture. Check Screen Recording in Privacy & Security.')
  return src.thumbnail.toPNG()
}

/** Lay a page out in a window nobody sees. What it is served with keeps any script of its own from running, so it can only be looked at. */
async function printPdf(html: string): Promise<Uint8Array> {
  const id = crypto.randomUUID(), w = new BrowserWindow({ show: false, width: 820, height: 1100, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
  prints.set(id, html)
  try {
    await w.loadURL(`${HOME}__print/${id}`)
    // Typefaces are only fetched once there is something to write in them, and until one is there its words come out blank. So this waits for every one of them, and for the pictures, however long the Mac takes.
    const ready = w.webContents.executeJavaScriptInIsolatedWorld(7, [{ code: `(async () => {
      const lay = () => document.body.getBoundingClientRect().height
      lay(); await document.fonts.ready
      await Promise.all([...document.images].map(i => i.decode().catch(() => {})))
      lay(); await document.fonts.ready
    })()` }])
    await Promise.race([ready.catch(() => {}), new Promise(r => setTimeout(r, 30_000))])
    await new Promise(r => setTimeout(r, 120))
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
  } finally { prints.delete(id); w.destroy() }
}

/** A web page's own title, for a link pasted into a note. Reads no more than the top of the page. */
async function pageTitle(url: string): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return null
  try {
    const res = await net.fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: 'text/html' }, credentials: 'omit' })
    if (!res.ok || !/html/i.test(res.headers.get('content-type') ?? '') || !res.body) return null
    const read = res.body.getReader(), dec = new TextDecoder()
    let text = ''
    while (text.length < 300_000 && !/<\/title>/i.test(text)) { const { done, value } = await read.read(); if (done) break; text += dec.decode(value, { stream: true }) }
    void read.cancel().catch(() => {})
    const raw = text.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{2,300})["']/i)?.[1] ?? text.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1]
    return raw?.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ' })[n]!).replace(/\s+/g, ' ').trim() || null
  } catch { return null }
}

/** Sites are asked as a visitor who isn't signed in, and only for what a pasted link leads to. */
const visit = (url: string, o: { signal?: AbortSignal } = {}) => (/^https?:\/\//i.test(url) ? net.fetch(url, { ...o, credentials: 'omit', headers: { 'accept-language': 'en-IN,en;q=0.9,te;q=0.8' } }) : Promise.reject(new Error('Not a web address.')))
const carry = async (b: Blob | null | undefined) => (b ? { type: b.type, bytes: new Uint8Array(await b.arrayBuffer()) } : null)
const lookAt = async (url: string) => { const p = await peek(url, visit); return p && { ...p, picture: (await carry(p.picture)) ?? undefined } }

/* ---------- Tijori's key ---------- */

const keyFile = () => join(app.getPath('userData'), 'tijori.key')
const touchReady = () => isMac && safeStorage.isEncryptionAvailable() && systemPreferences.canPromptTouchID()
async function keepKey(key: Uint8Array) {
  if (!touchReady()) return false
  try { await systemPreferences.promptTouchID('open Tijori with your fingerprint from now on') } catch { return false }
  await writeFile(keyFile(), safeStorage.encryptString(Buffer.from(key).toString('base64')), { mode: 0o600 })
  return true
}
async function takeKey(why: string): Promise<Uint8Array | null> {
  if (!touchReady() || !existsSync(keyFile())) return null
  try { await systemPreferences.promptTouchID(why); return new Uint8Array(Buffer.from(safeStorage.decryptString(await readFile(keyFile())), 'base64')) } catch { return null }
}

/* ---------- reading handwriting ---------- */

let reader: { read(ask: string): Promise<string> } | null | undefined, wrong = ''
/**
 * What each line of handwriting says, or why that can't be told. The Mac's own
 * readers are used, through a small library (reader.swift). It is loaded here
 * because macOS reads strokes only for the app in front, and that is this process.
 */
async function read(lines: number[][][]): Promise<Guess[] | string> {
  const file = join(__dirname, 'reader.node')
  if (reader === undefined) try { reader = require(file) as typeof reader } catch (e) { reader = null; if (existsSync(file)) wrong = (e as Error).message.split('\n')[0].slice(0, 240) }
  if (!reader) return isMac && wrong ? `The handwriting reader wouldn’t start: ${wrong}` : isMac ? 'This copy of Kalam was built without its handwriting reader. Run xcode-select --install in Terminal, then build Kalam again.' : 'Handwriting can only be read on a Mac.'
  // A reader built from an older source gives only its best guess.
  try { return (JSON.parse(await reader.read(JSON.stringify({ lines }))) as { lines: (Guess | string | null)[] }).lines.map(l => (l && typeof l === 'object' ? l : { text: l })) } catch { return 'Your Mac couldn’t read that just now. Try again.' }
}

/* ---------- safety copies ---------- */

const copies = () => join(app.getPath('userData'), 'Safety copies')
/** Keep the last few full copies beside the app's own files, in case something goes wrong with them. */
async function keepCopy(bytes: Uint8Array) {
  await mkdir(copies(), { recursive: true })
  await writeFile(join(copies(), `${NAME} ${new Date().toISOString().slice(0, 10)}.kalam`), bytes)
  const old = (await readdir(copies())).filter(f => f.endsWith('.kalam')).sort().slice(0, -3)
  for (const f of old) await unlink(join(copies(), f)).catch(() => {})
}

function wire() {
  // Only our own pages may talk to us.
  const ours = (e: { senderFrame: { url: string } | null }) => !!e.senderFrame?.url.startsWith(HOME)
  const hear = (name: string, f: (...a: never[]) => void) => ipcMain.on(name, (e, ...a) => { if (ours(e)) f(...(a as never[])) })
  const answer = (name: string, f: (...a: never[]) => unknown) => ipcMain.handle(name, (e: IpcMainInvokeEvent, ...a) => { if (!ours(e)) throw new Error('No.'); return f(...(a as never[])) })
  hear('mode', (m: Mode) => { if (m === 'draw' || m === 'browse') applyMode(m) })
  hear('solid', (s: boolean) => { if (mode === 'browse') overlay?.setIgnoreMouseEvents(!s, { forward: true }) })
  hear('close', hide)
  answer('out', () => ({ pens, rough, mode }))
  // Put away with its own button, or brought out with the one among the pens.
  hear('rough', (out: boolean) => { rough = !!out; if (!rough && !pens) overlay?.hide(); menu() })
  answer('view', async () => { if (!main) throw new Error('The window is closed.'); return (await main.webContents.capturePage()).toPNG() })
  hear('open', (what: string) => { hide(); if (/^\w+$/.test(what)) ask(what) })
  hear('keep', (png: Uint8Array) => { hide(); openMain(['picture', png]) })
  hear('overlay', () => show())
  hear('ready', () => { ready = true; deliver() }); hear('settled', finish); hear('unsaved', (is: boolean) => { unsaved = !!is })
  answer('pick', async () => {
    const r = await dialog.showOpenDialog(main!, { title: 'Open', buttonLabel: 'Open', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDFs and Kalam copies', extensions: ['pdf', 'kalam', 'zip', 'json'] }] })
    return r.canceled ? [] : Promise.all(r.filePaths.map(async p => ({ name: basename(p), bytes: new Uint8Array(await readFile(p)) })))
  })
  hear('shield', (on: boolean) => main?.setContentProtection(!!on))
  hear('copies', () => { void mkdir(copies(), { recursive: true }).then(() => shell.openPath(copies())) })
  answer('screenshot', screenshot)
  answer('save', async (name: string, b: Uint8Array) => writeFile(await freePath(String(name)), b))
  answer('copy', async (b: Uint8Array) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([b as BlobPart], { type: 'image/png' }) })]))
  answer('touchReady', touchReady); answer('keepKey', keepKey); answer('takeKey', takeKey)
  answer('dropKey', async () => { await unlink(keyFile()).catch(() => {}) })
  answer('read', read)
  answer('pageTitle', pageTitle); answer('peek', lookAt); answer('grab', async (url: string) => carry(await grab(url, visit))); answer('printPdf', printPdf); answer('credits', credits); answer('tale', tale); answer('allPictures', (files: [string, number][]) => allPictures(files, n => main?.webContents.send('kalam', 'pictures', n)))
  hear('refresh', () => void refresh().then(is => { if (is) main?.webContents.send('kalam', 'tales') })); answer('readWords', (l: Uint8Array[]) => readWords(l, app.getPath('temp'))); answer('keepCopy', keepCopy)
  const s = session.defaultSession; introduce(); settle(ROOT)
  s.setPermissionRequestHandler((_c, what, ok) => ok(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage', 'local-fonts'].includes(what)))
  s.on('will-download', (_e, item) => {
    const dir = app.getPath('downloads'), name = item.getFilename(), dot = name.lastIndexOf('.')
    let p = join(dir, name)
    for (let i = 2; existsSync(p); i++) p = join(dir, `${name.slice(0, dot)} ${i}${name.slice(dot)}`)
    item.setSavePath(p)
  })
  screen.on('display-metrics-changed', (_e, d) => { if (d.id === display?.id) { display = d; place() } })
  screen.on('display-removed', (_e, d) => { if (d.id === display?.id) { display = screen.getPrimaryDisplay(); place(); hide() } })
  for (const t of ['suspend', 'lock-screen'] as const) powerMonitor.on(t as 'suspend', () => main?.webContents.send('kalam', 'sleep'))
}

/* ---------- menus ---------- */

function menu() {
  const on = pens && !!overlay?.isVisible()
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: on ? 'Put the pens away' : 'Write on the screen', accelerator: TOGGLE, click: toggle },
    { label: mode === 'draw' ? 'Use the app underneath' : 'Pick the pen back up', accelerator: SWITCH, enabled: on, click: swap },
    { label: rough && overlay?.isVisible() ? 'Put the rough sheet away' : 'Rough sheet over any app', accelerator: ROUGH, click: () => roughOver() },
    { type: 'separator' },
    { label: `Open ${NAME}`, click: () => openMain() }, { label: 'New note', click: () => ask('note') }, { label: 'Today’s journal', click: () => ask('today') },
    { type: 'separator' },
    { label: 'Open at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { label: `Quit ${NAME}`, role: 'quit' },
  ]))
}
function bar() {
  const act = (label: string, what: string, accelerator?: string): MenuItemConstructorOptions => ({ label, accelerator, click: () => ask(what) }), line: MenuItemConstructorOptions = { type: 'separator' }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ label: NAME, submenu: [{ role: 'about' }, line, act('Settings…', 'settings', 'Command+,'), line, { role: 'services' }, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }] } as MenuItemConstructorOptions] : []),
    { label: 'File', submenu: [act('New Note', 'note', 'CommandOrControl+N'), act('New Notebook…', 'book', 'CommandOrControl+Shift+N'), act('Today’s Journal', 'today', 'CommandOrControl+J'), line, act('Open PDF…', 'open', 'CommandOrControl+O'), line, act('Close Tab', 'close', 'CommandOrControl+W'), ...(isMac ? [] : [line, { role: 'quit' } as MenuItemConstructorOptions])] },
    { role: 'editMenu' },
    { label: 'Go', submenu: [act('Library', 'library', 'CommandOrControl+1'), act('Revise', 'revise', 'CommandOrControl+2'), act('Calendar', 'calendar', 'CommandOrControl+3'), act('Journal', 'journal', 'CommandOrControl+4'), act('Tijori', 'tijori', 'CommandOrControl+5'), act('Culture', 'guide', 'CommandOrControl+6'), line, act('Lock Tijori', 'lock', 'CommandOrControl+L'), line, { label: 'Write on the Screen', accelerator: TOGGLE, registerAccelerator: false, click: toggle }] },
    { label: 'View', submenu: [act('Fold or Open the Side', 'side', 'Control+Command+S'), line, act('Rough Sheet', 'rough', 'Alt+R'), { label: 'Rough Sheet over Other Apps', accelerator: ROUGH, click: () => roughOver() }, line, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, line, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [line, { role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[])] },
    { role: 'windowMenu' },
  ]))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_e, argv) => { const f = argv.find(a => /\.(pdf|kalam)$/i.test(a)); if (f) void openFile(f); else openMain() })
  app.on('open-file', (e, path) => { e.preventDefault(); void app.whenReady().then(() => openFile(path)) })
  app.on('activate', () => openMain())
  app.on('before-quit', () => { quitting = true })
  app.on('window-all-closed', () => { /* keep living in the menu bar */ })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  void app.whenReady().then(() => {
    app.setAboutPanelOptions({ applicationName: NAME, applicationVersion: app.getVersion(), version: '', copyright: 'Notes, notebooks, a journal and a Telugu calendar.\nEverything stays on this Mac.' })
    serve(); wire(); bar()
    tray = new Tray(nativeImage.createFromPath(join(ROOT, 'icons/menuTemplate.png')))
    tray.setToolTip(NAME)
    menu()
    const taken = ([[TOGGLE, toggle], [SWITCH, swap], [ROUGH, () => roughOver()]] as const).filter(([k, f]) => !globalShortcut.register(k, f)).map(([k]) => k)
    if (taken.length) console.warn(`${taken.join(' and ')} belong to another app, so writing on the screen starts from the menu bar.`)
    if (!process.env.KALAM_QUIET) openMain()
  })
}
