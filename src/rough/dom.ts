/** Make an element. `html` is only ever our own icons. */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'html') el.innerHTML = v as string
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (typeof v === 'boolean' && !/^(aria|data)-/.test(k)) el.toggleAttribute(k, v)
    else el.setAttribute(k, String(v))
  }
  el.append(...kids)
  return el
}

/** Follow a pointer from press to release. `start` says what to do as it moves, or nothing if the press isn't for this. */
export function drag(el: HTMLElement, start: (e: PointerEvent) => ((e: PointerEvent, done: boolean) => void) | void) {
  el.addEventListener('pointerdown', e => {
    if (e.button) return
    const go = start(e)
    if (!go) return
    try { el.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    const move = (m: PointerEvent) => go(m, false)
    const end = (m: PointerEvent) => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); go(m, true) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end)
  })
}

const line = (d: string, extra = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${extra}</svg>`
export const ICONS = {
  pen: line('M4.5 19.500l1.200-4.300L16.300 4.600a1.800 1.800 0 0 1 2.500 0l.6.6a1.800 1.800 0 0 1 0 2.500L8.800 18.300zM14.200 6.700l3.100 3.100'),
  marker: line('M9 14.500l-1.500 3.500H12l1.500-1.500M9 14.500l7.600-9.300a1.300 1.300 0 0 1 1.900-.1l1.400 1.400a1.300 1.300 0 0 1-.1 1.900L10.500 16zM4 20.500h16'),
  eraser: line('M8.500 19.500 4.900 15.900a1.700 1.700 0 0 1 0-2.400l8.600-8.600a1.700 1.700 0 0 1 2.400 0l3.700 3.700a1.700 1.700 0 0 1 0 2.400l-8.500 8.500zM9 9.400l6.100 6.100M8.500 19.500H20'),
  hand: line('M8 13.200V6.400a1.400 1.400 0 0 1 2.800 0v4.800-6a1.400 1.400 0 0 1 2.800 0v6-5a1.400 1.400 0 0 1 2.800 0v6-2.600a1.400 1.400 0 0 1 2.700 0v4.700c0 3.600-2.200 6.200-5.800 6.200-2.700 0-4.200-1.100-5.600-3.400L5 13.700c-.7-1.200.9-2.400 1.900-1.400z'),
  frames: line('M4 4.500h16v15H4zM4 9.500h16M9.300 4.500v15M14.700 9.500v10M9.300 14.500H20'),
  calc: line('M6 3.500h12v17H6zM8.800 6.500h6.400v3H8.800z', '<g fill="currentColor" stroke="none"><circle cx="9.300" cy="13" r="1"/><circle cx="12" cy="13" r="1"/><circle cx="14.700" cy="13" r="1"/><circle cx="9.300" cy="16.700" r="1"/><circle cx="12" cy="16.700" r="1"/><circle cx="14.700" cy="16.700" r="1"/></g>'),
  snip: line('M7 3v14h14M3 7h14v14'),
  eye: line('M3 12s3.400-5.600 9-5.600S21 12 21 12s-3.400 5.600-9 5.600S3 12 3 12z', '<circle cx="12" cy="12" r="2.500"/>'),
  small: line('M6 12h12'),
  full: line('M9 4.500H4.500V9M15 4.500h4.500V9M9 19.500H4.500V15M15 19.500h4.500V15'),
  free: line('M4.500 9H9V4.500M19.500 9H15V4.500M4.500 15H9v4.500M19.500 15H15v4.500'),
  plus: line('M12 5.500v13M5.500 12h13'),
  down: line('M7.500 10l4.500 4.500 4.500-4.500'),
  bin: line('M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7'),
}
