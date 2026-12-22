/** Chrome won't put scripts into our own pages, so the reader loads the rough sheet itself. */
export function summon() {
  const had = (window as { __rough?: { alive: boolean; flip(): void } }).__rough
  if (had?.alive) return had.flip()
  const s = document.createElement('script')
  s.src = 'rough.js'; s.onload = () => s.remove()
  document.head.append(s)
}
/** Listen for its key on a page of our own, and bring it back if it was out when the page was reloaded. */
export function onOwnPage() {
  const have = () => !!(window as { __rough?: { alive: boolean } }).__rough?.alive
  chrome.runtime.onMessage.addListener((m: { type?: string; to?: string }, _s, reply: (r: boolean) => void) => { if (m.type === 'rough' && !m.to && !have()) { summon(); reply(true) } })
  chrome.runtime.sendMessage({ type: 'roughHello' }).then((r: { ok: boolean; value?: { open: boolean } | null }) => { if (r?.ok && r.value?.open && !have()) summon() }).catch(() => {})
}
