// Runs on every page, so it stays tiny: load the real thing only where there is ink to show.
import { lessonsKey, metaKey, pageId } from '../platform/library'

let last = ''
const me = window as { __screenWriter?: unknown; __screenWriterBoot?: true }
async function check() {
  if (!chrome.runtime?.id) return clearInterval(timer)
  if (me.__screenWriter) return clearInterval(timer)
  if (location.href === last || document.hidden) return
  last = location.href
  const id = pageId(last), have = await chrome.storage.local.get([metaKey(id), lessonsKey(id)])
  if (Object.keys(have).length) await chrome.runtime.sendMessage({ type: 'load' })
}
// Many sites change address without loading a new page.
const timer = setInterval(() => void check().catch(() => {}), 1500)
// After an update this is started again in pages that are already open. One is enough.
if (me.__screenWriterBoot) clearInterval(timer)
else { me.__screenWriterBoot = true; void check().catch(() => {}) }
