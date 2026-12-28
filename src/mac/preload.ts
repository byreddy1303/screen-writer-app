import { contextBridge, ipcRenderer } from 'electron'
import type { Native } from '../app/native'
import type { Guess } from '../core/guesses'
import type { Bridge } from './bridge'

const bridge: Bridge = {
  mode: m => ipcRenderer.send('mode', m),
  solid: s => ipcRenderer.send('solid', s),
  close: () => ipcRenderer.send('close'),
  open: p => ipcRenderer.send('open', p), keep: b => ipcRenderer.send('keep', b),
  screenshot: () => ipcRenderer.invoke('screenshot'),
  save: (n, b) => ipcRenderer.invoke('save', n, b),
  copy: b => ipcRenderer.invoke('copy', b),
  onShow: cb => { ipcRenderer.on('show', (_e, m) => cb(m)) },
  out: () => ipcRenderer.invoke('out'), rough: out => ipcRenderer.send('rough', out),
  onAway: cb => { ipcRenderer.on('away', () => cb()) }, onRough: cb => { ipcRenderer.on('rough', (_e, out) => cb(out)) },
}
const native: Native = {
  touchReady: () => ipcRenderer.invoke('touchReady'), keepKey: k => ipcRenderer.invoke('keepKey', k), takeKey: why => ipcRenderer.invoke('takeKey', why), dropKey: () => ipcRenderer.invoke('dropKey'),
  shield: on => ipcRenderer.send('shield', on), pageTitle: url => ipcRenderer.invoke('pageTitle', url), peek: url => ipcRenderer.invoke('peek', url), grab: url => ipcRenderer.invoke('grab', url), credits: f => ipcRenderer.invoke('credits', f), tale: n => ipcRenderer.invoke('tale', n), allPictures: f => ipcRenderer.invoke('allPictures', f), refreshTales: () => ipcRenderer.send('refresh'), home: 'https://com.kalyan.kalam', canPrint: true, printPdf: html => ipcRenderer.invoke('printPdf', html), canRead: process.platform === 'darwin', readWords: l => ipcRenderer.invoke('readWords', l), overlay: () => ipcRenderer.send('overlay'),
  view: () => ipcRenderer.invoke('view'), keepCopy: b => ipcRenderer.invoke('keepCopy', b), showCopies: () => ipcRenderer.send('copies'),
  pick: () => ipcRenderer.invoke('pick'), unsaved: is => ipcRenderer.send('unsaved', is), settled: () => ipcRenderer.send('settled'),
  // Words of explanation come back instead when it can't be done.
  read: async lines => { const said = (await ipcRenderer.invoke('read', lines)) as Guess[] | string; if (typeof said === 'string') throw new Error(said); return said },
  on: cb => { ipcRenderer.on('kalam', (_e, what, arg) => cb(what, arg)); ipcRenderer.send('ready') },
}
contextBridge.exposeInMainWorld('mac', bridge)
contextBridge.exposeInMainWorld('kalam', native)
