import { read, taught } from '../app/reading'
import { filesOf } from '../core/faces'
import { kv, type KVCall } from '../platform/kv'
import { inTest, lookForQuestion } from '../rough/question'
import { ask, type Reply, type State, type ToBackground, type ToPage } from './messages'
import { macReads } from './reader'

const OFF: State = { on: false, mode: 'browse' }
const getState = async (): Promise<State> => ((await chrome.storage.session.get('state')).state as State) ?? OFF
const showIcon = (s: State) => chrome.action.setIcon({ path: s.on ? icons('on') : icons('off') }).catch(() => {})
const setState = async (state: State) => {
  await chrome.storage.session.set({ state })
  // Session storage is emptied by an update, so the pens are remembered here as well.
  await chrome.storage.local.set({ pens: state })
  await showIcon(state)
}
const icons = (k: 'on' | 'off') => Object.fromEntries([16, 32, 48].map(n => [n, `icons/${k}-${n}.png`]))
const ours = (url?: string) => !!url?.startsWith(chrome.runtime.getURL(''))

const tell = (tabId: number, state: State) =>
  chrome.tabs.sendMessage(tabId, { type: 'state', state } satisfies ToPage, { frameId: 0 }).then(r => r === true, () => false)

/** Make sure a tab is running Screen Writer. False when Chrome doesn't allow it there. */
async function ensure(tabId: number, state: State): Promise<boolean> {
  if (await tell(tabId, state)) return true
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })
    return true // the script asks for the state itself when it starts
  } catch { return false }
}

async function isPdf(tab: chrome.tabs.Tab) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id! }, func: () => document.contentType })
    if (r) return r.result === 'application/pdf'
  } catch { /* not allowed to look; go by the address */ }
  return /\.pdf($|[?#])/i.test(tab.url ?? '')
}

async function toggle(tab: chrome.tabs.Tab) {
  if (!tab.id || ours(tab.url)) return
  const was = await getState()
  if (!was.on && (await isPdf(tab)))
    return void chrome.tabs.update(tab.id, { url: chrome.runtime.getURL(`sheet.html?src=${encodeURIComponent(tab.url!)}`) })
  const state: State = was.on ? OFF : { on: true, mode: 'draw' }
  await setState(state)
  if (!state.on) {
    for (const t of await chrome.tabs.query({})) if (t.id) void tell(t.id, state)
  } else if (!(await ensure(tab.id, state))) {
    await setState(OFF)
    await chrome.tabs.create({ url: chrome.runtime.getURL('home.html#blocked'), index: tab.index + 1 })
  }
}

chrome.action.onClicked.addListener(tab => void toggle(tab))
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === 'rough-sheet' && tab?.id) return void rough(tab)
  if (cmd !== 'switch-mode' || !tab?.id) return
  const s = await getState()
  if (!s.on) return toggle(tab)
  const next: State = { on: true, mode: s.mode === 'draw' ? 'browse' : 'draw' }
  await setState(next); await tell(tab.id, next)
})

// The pens follow the person: whichever tab comes to the front has them too.
chrome.tabs.onActivated.addListener(async ({ tabId }) => { const s = await getState(); if (s.on) await ensure(tabId, s) })
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete' || !tab.active) return
  const s = await getState()
  if (s.on) await ensure(tabId, s)
})

/* ---------- the rough sheet ---------- */

/** Which tabs have it out, and whose sheets each is using, for as long as the browser runs. */
type Rough = Record<number, { open: boolean; set: string }>
const roughs = async () => ((await chrome.storage.session.get('rough')).rough ?? {}) as Rough
const outWith = (tabId: number, frameIds?: number[]) => chrome.scripting.executeScript({ target: { tabId, ...(frameIds && { frameIds }) }, files: ['rough.js'] })
/** Bring it out in this tab, or put it away. */
async function rough(tab: chrome.tabs.Tab) {
  if (await chrome.tabs.sendMessage(tab.id!, { type: 'rough' } satisfies ToPage).then(r => r === true, () => false)) return
  try { await outWith(tab.id!) } catch { if (!ours(tab.url)) await chrome.tabs.create({ url: chrome.runtime.getURL('home.html#blocked'), index: tab.index + 1 }) }
}
// Reloading the page, or going on to the next one, brings it back out.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === 'complete' && !ours(tab.url) && (await roughs())[tabId]?.open) await outWith(tabId).catch(() => {})
})
chrome.tabs.onRemoved.addListener(async tabId => { const all = await roughs(); if (delete all[tabId]) await chrome.storage.session.set({ rough: all }) })
/** Run something in every frame of a tab. Frames that may not be entered are passed over. */
const inFrames = <R>(tabId: number, func: () => R) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: func as never }).catch(() => []) as Promise<{ frameId: number; result?: R }[]>

/**
 * Tabs that were open before an update are left with a copy Chrome has cut
 * off: it looks alive but can't save. Give each of them a working one.
 */
async function adopt() {
  if ((await chrome.storage.session.get('adopted')).adopted) return
  await chrome.storage.session.set({ adopted: true })
  await Promise.all((await chrome.tabs.query({})).map(async ({ id, url, discarded, status }) => {
    if (!id || discarded || status === 'unloaded' || !/^(https?|file):/i.test(url ?? '')) return
    const run = <R>(what: { files: string[] } | { func: () => R }, allFrames = false) =>
      (chrome.scripting.executeScript({ target: { tabId: id, allFrames }, ...what } as never) as unknown as Promise<{ result?: R }[]>).catch(() => [])
    await run({ files: ['frame.js'] }, true)
    const [had] = await run({ func: () => !!document.querySelector('[data-screen-writer]:not([data-screen-writer=rough])') })
    await run({ files: [had?.result ? 'content.js' : 'boot.js'] })
    const [out] = await run({ func: () => !!document.querySelector('[data-screen-writer=rough][data-open="1"]') })
    if (out?.result) await run({ files: ['rough.js'] })
  }))
}
/** Pens that were out before the update come back out, unless they have been touched since. */
async function restorePens() {
  const { pens } = (await chrome.storage.local.get('pens')) as { pens?: State }
  if (!pens?.on || (await chrome.storage.session.get('state')).state) return
  await setState(pens)
  for (const t of await chrome.tabs.query({ active: true })) if (t.id && !ours(t.url)) void ensure(t.id, pens)
}
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('home.html#welcome') })
  else if (reason === 'update') void restorePens()
})
// After Chrome itself restarts, the pens start in their case.
chrome.runtime.onStartup.addListener(() => void chrome.storage.local.remove('pens'))

// A PDF downloaded while the pens are out was probably downloaded to be written on.
chrome.downloads.onChanged.addListener(async d => {
  if (d.state?.current !== 'complete' || !(await getState()).on) return
  const [f] = await chrome.downloads.search({ id: d.id })
  if (!f || f.byExtensionId === chrome.runtime.id || !(f.mime === 'application/pdf' || /\.pdf$/i.test(f.filename))) return
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (tab?.id) await chrome.tabs.sendMessage(tab.id, { type: 'downloaded', id: f.id, name: f.filename.split('/').pop()! } satisfies ToPage).catch(() => {})
})

/* ---------- pictures and files ---------- */

async function composer() {
  const has = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType] })
  if (has.length) return
  await chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['BLOBS' as chrome.offscreen.Reason],
    justification: 'Joins screenshots and builds the PDF or HTML file.',
  }).catch(e => { if (!/single offscreen/i.test(String(e))) throw e })
}

let lastShot = 0
/** Chrome allows two screenshots a second. */
async function photograph(tab: chrome.tabs.Tab): Promise<string> {
  const wait = lastShot + 520 - Date.now()
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  const front = async () => (await chrome.tabs.get(tab.id!)).active
  if (!(await front())) throw new Error('Saving stopped because you switched tabs. Stay on the page until it finishes.')
  lastShot = Date.now()
  const url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })
  if (!(await front())) throw new Error('Saving stopped because you switched tabs. Stay on the page until it finishes.')
  return url
}

async function download(url: string, file: string) {
  await chrome.downloads.download({ url, filename: `Screen Writer/${file}`, conflictAction: 'uniquify' })
}
const badge = (text: string, tabId?: number) => chrome.action.setBadgeText({ text, tabId }).catch(() => {})

async function handle(m: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const tab = sender.tab
  switch (m.type) {
    case 'hello': {
      const s = await getState()
      return tab?.active ? s : OFF
    }
    case 'load':
      return tab?.id && chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).then(() => true)
    case 'mode': {
      const s = await getState()
      return s.on ? setState({ on: true, mode: m.mode }) : undefined
    }
    case 'close':
      await setState(OFF)
      for (const t of await chrome.tabs.query({})) if (t.id) void tell(t.id, OFF)
      return
    case 'open': {
      const page = m.what === 'notebook' ? 'sheet.html?new=ruled' : m.what === 'pdf' ? 'home.html#pdf' : 'home.html'
      return void chrome.tabs.create({ url: chrome.runtime.getURL(page), index: (tab?.index ?? 0) + 1 })
    }
    case 'view': {
      const url = await photograph(tab!)
      if (m.file) await download(url, m.file)
      return m.file ? undefined : url
    }
    case 'shot': {
      await composer()
      void badge(m.progress, tab?.id)
      const url = await photograph(tab!)
      return ask({ to: 'composer', type: 'shot', job: m.job, url, from: m.from, at: m.at, viewWidth: m.viewWidth })
    }
    case 'finish': {
      void badge('…', tab?.id)
      try {
        const url = await ask<string>({ to: 'composer', type: 'finish', job: m.job, spec: m.spec })
        await download(url, m.spec.file)
        setTimeout(() => void ask({ to: 'composer', type: 'free', url }).catch(() => {}), 20000)
      } finally { void badge('', tab?.id) }
      return
    }
    case 'cancel':
      void badge('', tab?.id)
      return ask({ to: 'composer', type: 'cancel', job: m.job }).catch(() => {})
    case 'slide':
      return tab?.id && chrome.tabs.sendMessage(tab.id, m satisfies ToPage, { frameId: 0 }).then(() => true, () => false)
    case 'askFrames':
      return tab?.id && chrome.tabs.sendMessage(tab.id, { type: 'whichSlide' } satisfies ToPage).then(() => true, () => false)
    case 'savePdf': {
      await composer()
      const { type: _, ...deck } = m, made = await ask<{ url: string; file: string; pages: number }>({ to: 'composer', type: 'deck', ...deck })
      await download(made.url, made.file)
      setTimeout(() => void ask({ to: 'composer', type: 'free', url: made.url }).catch(() => {}), 20000)
      return made.pages
    }
    case 'openPdf': {
      const { url, from, title, within } = m, q = new URLSearchParams({ src: url, from, title, ...(within && { within }) })
      return void chrome.tabs.create({ url: chrome.runtime.getURL(`sheet.html?${q}`), index: (tab?.index ?? 0) + 1 })
    }
    case 'openDownload': {
      const q = new URLSearchParams({ download: String(m.id), ...(m.from && { from: m.from }) })
      return void chrome.tabs.create({ url: chrome.runtime.getURL(`sheet.html?${q}`), index: (tab?.index ?? 0) + 1 })
    }
    case 'face': return Promise.all((filesOf(m.face)?.files ?? []).map(async f => {
      const b = new Uint8Array(await (await fetch(chrome.runtime.getURL(f))).arrayBuffer())
      let s = ''
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
      return btoa(s)
    }))
    case 'read': {
      // The better reader needs something else to come to the front for a moment, and a test may take that for leaving it.
      const test = !!tab?.id && !ours(tab.url) && (await inFrames(tab.id, inTest)).some(r => r.result)
      let note = test ? 'This page looks like a test, so one of the two readers was left out. Check the words.' : ''
      const said = await read(m.lines, async lines => { const s = await macReads(lines, test); if (s.refused) note = 'The better of the two readers didn’t answer, so check the words.'; return s.lines })
      return { said, note }
    }
    case 'taught': return tab?.incognito ? undefined : taught(m.was, m.now)
    case 'rough': return tab?.id && rough(tab)
    case 'roughAt': { if (tab?.id) { const all = await roughs(); all[tab.id] = { open: m.open, set: m.set }; await chrome.storage.session.set({ rough: all }) } return }
    case 'roughHello': return (tab?.id && (await roughs())[tab.id]) || null
    case 'roughAsk': {
      // Only frames: the page has looked at itself already. The biggest that shows a question is the test.
      const all = tab?.id ? await inFrames(tab.id, lookForQuestion) : []
      return all.filter(r => r.frameId && r.result).map(r => r.result!).sort((a, b) => b.area - a.area)[0] ?? null
    }
    case 'roughFull': {
      const all = tab?.id ? await inFrames(tab.id, () => !!document.fullscreenElement && document.fullscreenElement.localName !== 'iframe') : [], into = all.find(r => r.frameId && r.result)
      return into && outWith(tab!.id!, [into.frameId]).then(() => true)
    }
    case 'roughPdf': {
      await composer()
      const made = await ask<{ url: string; file: string; pages: number }>({ to: 'composer', type: 'rough', set: m.set, times: m.times })
      await download(made.url, made.file)
      setTimeout(() => void ask({ to: 'composer', type: 'free', url: made.url }).catch(() => {}), 20000)
      return made.pages
    }
    case 'text': {
      await composer()
      return download(await ask<string>({ to: 'composer', type: 'blob', text: m.text, mime: m.mime }), m.file)
    }
  }
}

chrome.runtime.onMessage.addListener((m: (ToBackground | KVCall) & { to?: string }, sender, reply: (r: Reply) => void) => {
  if (m.to || sender.id !== chrome.runtime.id) return
  if (m.type === 'kv') {
    // Only for our own hidden page. Web pages reach storage through their own script.
    if (sender.tab || !ours(sender.url)) return
    ;(kv[m.op] as (a: unknown) => Promise<unknown>)(m.arg).then(value => reply({ ok: true, value }), e => reply({ ok: false, error: friendly(e) }))
    return true
  }
  handle(m, sender).then(value => reply({ ok: true, value }), e => { console.error(e); reply({ ok: false, error: friendly(e) }) })
  return true
})

function friendly(e: unknown) {
  const msg = String((e as Error)?.message ?? e)
  if (/MAX_CAPTURE_VISIBLE/.test(msg)) return 'Chrome is still busy with the last picture. Try again in a second.'
  if (/image readback|Failed to capture/i.test(msg)) return 'Chrome couldn’t take the picture. Make sure the window isn’t minimised, then try again.'
  return msg
}

void getState().then(showIcon)
void adopt()
