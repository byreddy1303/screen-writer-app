import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from './bridge'

const bridge: Bridge = {
  mode: m => ipcRenderer.send('mode', m),
  solid: s => ipcRenderer.send('solid', s),
  close: () => ipcRenderer.send('close'),
  open: p => ipcRenderer.send('open', p),
  screenshot: () => ipcRenderer.invoke('screenshot'),
  save: (n, b) => ipcRenderer.invoke('save', n, b),
  copy: b => ipcRenderer.invoke('copy', b),
  onShow: cb => { ipcRenderer.on('show', (_e, m) => cb(m)) },
}
contextBridge.exposeInMainWorld('mac', bridge)
