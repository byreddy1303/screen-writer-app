// Runs on every page, so it stays tiny: load the real thing only where there is ink to show.
import { lessonsKey, metaKey, pageId } from '../platform/library'

let last = ''
async function check() {
  if (!chrome.runtime?.id) return clearInterval(timer)
  if ((window as { __screenWriter?: unknown }).__screenWriter) return clearInterval(timer)
  if (location.href === last || document.hidden) return
  last = location.href
  const id = pageId(last), have = await chrome.storage.local.get([metaKey(id), lessonsKey(id)])
  if (Object.keys(have).length) await chrome.runtime.sendMessage({ type: 'load' })
}
// Many sites change address without loading a new page.
const timer = setInterval(() => void check().catch(() => {}), 1500)
void check().catch(() => {})
