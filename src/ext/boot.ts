// Runs on every page, so it stays tiny: load the real thing only where there is ink to show.
import { metaKey, pageId } from '../platform/library'

let last = ''
async function check() {
  if (!chrome.runtime?.id) return clearInterval(timer)
  if ((window as { __screenWriter?: unknown }).__screenWriter) return clearInterval(timer)
  if (location.href === last || document.hidden) return
  last = location.href
  const key = metaKey(pageId(last))
  if ((await chrome.storage.local.get(key))[key]) await chrome.runtime.sendMessage({ type: 'load' })
}
// Many sites change address without loading a new page.
const timer = setInterval(() => void check().catch(() => {}), 1500)
void check().catch(() => {})
