/**
 * Which question a page has on show. `words` are the first words of it, to tell
 * question 1 of one section from question 1 of the next, and `tab` is what the
 * page calls that section, if it seems to say.
 */
export interface Found { n: number; words: string[]; tab: string; area: number }

/**
 * Find the one question on show. Null when there is none, or when the page
 * lists several, because then it can't be known which is being worked on.
 *
 * This is also sent whole into other sites' frames, so it uses nothing from
 * outside itself.
 */
export function lookForQuestion(doc: Document = document): Found | null {
  const LABEL = /^[^\p{L}\p{N}]{0,3}(?:question|ques|quest|que|qn|qus|q)\s*(?:number|numb|num|nbr|no)?\s*[.:#)\-–—]*\s*(?:number|num|no)?[\s.:#)\-–—]*(\d{1,3})(?![\d%]|\.\d|\s*(?:marks?|mins?|minutes?|hours?|questions)\b|,?\s+(?:19|20)\d\d\b)/iu
  const COUNT = /^\W{0,2}(\d{1,3})\s*(?:\/|of|out of)\s*(\d{1,3})\W{0,2}$/i
  const win = doc.defaultView
  if (!doc.body || !win) return null
  const seen = (el: Element) => {
    const c = el as Element & { checkVisibility?(o: object): boolean }
    if (c.checkVisibility && !c.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false
    // Other questions may be waiting at the side, cut off by the box they slide in.
    const r = el.getBoundingClientRect()
    let left = Math.max(0, r.left), right = Math.min(win.innerWidth, r.right)
    for (let up = el.parentElement; up && up !== doc.body; up = up.parentElement) if (win.getComputedStyle(up).overflowX !== 'visible') { const b = up.getBoundingClientRect(); left = Math.max(left, b.left); right = Math.min(right, b.right) }
    return r.height > 0 && right - left > Math.min(12, r.width / 2)
  }
  const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  const list: { n: number; el: Element; pressed: boolean; size: number; count: boolean }[] = []
  const add = (n: number, el: Element, count: boolean) => {
    if (n && seen(el)) list.push({ n, el, pressed: !!el.closest('button, a, [role=button], [role=tab], option, select, nav'), size: parseFloat(win.getComputedStyle(el).fontSize) || 0, count })
  }
  const walk = doc.createTreeWalker(doc.body, 4 /* text */)
  for (let i = 0; i < 40000; i++) {
    const node = walk.nextNode()
    if (!node) break
    const t = (node.nodeValue ?? '').trim()
    if (!t || t.length > 400) continue
    let el = node.parentElement
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|TITLE)$/.test(el.tagName)) continue
    if (/^[^\p{L}\p{N}]{0,3}q/iu.test(t)) {
      const whole = LABEL.exec(t)
      if (whole) { add(+whole[1], el, false); continue }
      // The word and its number are often in boxes of their own.
      if (!/^[^\p{L}\p{N}]{0,3}(?:question|ques|quest|que|qn|qus|q)\b[\s.:#)\-–—]*(?:number|num|no)?\W*$/iu.test(t)) continue
      for (let up = 0; el && up < 4; up++, el = el.parentElement) {
        const all = text(el), m = LABEL.exec(all)
        if (m) { add(+m[1], el, false); break }
        if (all.length > 90) break
      }
    } else if (t.length < 14 && /\d/.test(t)) {
      const m = COUNT.exec(t) ?? (/^\W{0,2}\d{1,3}\W{0,2}$/.test(t) && el.parentElement && el.parentElement.children.length < 5 ? COUNT.exec(text(el.parentElement).slice(0, 20)) : null)
      if (m && +m[2] > 1 && +m[1] <= +m[2]) add(+m[1], el, true)
    }
  }
  const one = (l: typeof list) => (l.length && l.every(c => c.n === l[0].n) ? l[0] : null)
  const biggest = (l: typeof list) => { const top = Math.max(...l.map(c => c.size)); return l.filter(c => c.size > top - 0.5) }
  const said = list.filter(c => !c.count), told = said.filter(c => !c.pressed), counts = list.filter(c => c.count)
  // "12 of 65" alone could be a slide or a page, so it counts only where there are other signs of a test.
  const test = () => /mark(?:ed)? for review|not (?:answered|attempted|visited)|submit (?:the |my )?(?:test|quiz|exam|answer|section)|end (?:the )?(?:test|exam)|save (?:&|and) next|time (?:left|remaining)|clear response/i.test(doc.body.textContent ?? '')
  let best = one(told) ?? (told.length ? one(biggest(told)) : said.length ? one(said) : counts.length && test() ? one(counts.filter(c => !c.pressed)) ?? one(counts) : null)
  if (!best && !told.length && test()) {
    // No words for it, only a board of numbers with the present one marked.
    const marked = [...doc.querySelectorAll('[aria-current]:not([aria-current=false]), [aria-selected=true], .current, .active, .selected, .is-active, .is-current')].filter(e => /^\d{1,3}$/.test(text(e)) && seen(e))
    if (marked.length === 1) best = { n: +text(marked[0]), el: marked[0], pressed: true, size: 0, count: false }
  }
  if (!best) return null
  // The words that follow the label, from the nearest box big enough to hold the question.
  let box: Element | null = best.el
  while (box?.parentElement && box !== doc.body && text(box).length < 160) box = box.parentElement
  const from = doc.createRange(), read = (t: string) => [...new Set(t.slice(0, 1500).toLowerCase().match(/\p{L}{3,}/gu) ?? [])].slice(0, 48)
  let words: string[] = []
  if (box) {
    from.setStartBefore(best.el); from.setEndAfter(box)
    words = read(from.toString().trim().replace(LABEL, ''))
    // With only a board to go by, the question stands before it.
    if (words.length < 6) words = read(box.textContent ?? '')
  }
  // A section's tab is marked as the present one, and stands above the question.
  const foot = best.el.getBoundingClientRect().top + 6
  const tabs = [...doc.querySelectorAll('[aria-selected=true], [aria-current]:not([aria-current=false]), [class*=active i], [class*=select i], [class*=current i]')].flatMap(e => {
    const t = text(e), r = e.getBoundingClientRect()
    if (t.length > 40 || !/\p{L}{2,}/u.test(t) || /inactive|unselect|deselect|interactive|selectable/i.test(e.className?.toString?.() ?? '') || /^(?:question|q)\b/i.test(t) || r.bottom > foot || (e.parentElement?.children.length ?? 0) < 2 || e.closest('label, select') || !seen(e)) return []
    return [{ t, far: foot - r.bottom }]
  }).sort((a, b) => a.far - b.far)
  return { n: best.n, words, tab: tabs[0]?.t ?? '', area: win.innerWidth * win.innerHeight }
}

/**
 * Whether a test is being taken here, going by what its buttons and clock say.
 * Sent into frames as well, so it too uses nothing from outside itself.
 */
export function inTest(): boolean {
  return /mark(?:ed)? for review|not visited|submit (?:the |my |this )?(?:test|quiz|exam|section|paper)|(?:end|finish) (?:the |my |this )?(?:test|quiz|exam)|save (?:&|and) next|time (?:left|remaining)|clear response/i.test(document.body?.innerText ?? '')
}

/** Whether two sets of words are likely the same question. With too few to go by, they are taken to be. */
export function alike(a: string[] | undefined, b: string[] | undefined): boolean {
  if (!a || !b || a.length < 6 || b.length < 6) return true
  const s = new Set(a)
  return b.filter(w => s.has(w)).length / Math.min(a.length, b.length) >= 0.45
}
