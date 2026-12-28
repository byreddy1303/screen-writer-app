/** Make an element. `on…` listens, `html` is only ever our own icons, and everything else is an attribute. */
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
