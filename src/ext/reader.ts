import type { Guess } from '../core/guesses'

/**
 * Has the Mac read handwriting. An extension can't do that by itself, but it
 * may start one small program on the Mac and ask that (src/mac/chrome.swift).
 *
 * The better of the Mac's two readers answers only the app in front. So that
 * program comes to the front for a moment, unless `quiet` is set. Then only the
 * other reader is asked, which goes by a picture of the ink.
 */
const HOST = 'com.kalyan.kalam.reader'
/** How long an answer may take, and how long the program is kept for another question. */
const LATE = 60_000, KEEP = 3000

export interface Said { lines: Guess[]; /** Set where the better reader should have answered, but the Mac turned it away. */ refused?: boolean }
interface Answer { id: number; said?: Said; error?: string }

const waiting = new Map<number, { ok(s: Said): void; no(e: Error): void }>()
let port: chrome.runtime.Port | null = null, count = 0, timer: ReturnType<typeof setTimeout> | undefined

const why = (e = '') => (/not found|forbidden|not registered/i.test(e) ? 'To convert here, Chrome needs Kalam’s reader on this Mac. The guide says how to put it in.' : 'Kalam’s reader stopped before it had an answer. Press W again.')
/** The program is gone, or given up on. */
function drop(e: string) {
  const all = [...waiting.values()]
  port = null; waiting.clear(); clearTimeout(timer)
  for (const w of all) w.no(new Error(e))
}
function open(): chrome.runtime.Port {
  if (port) return port
  const p = chrome.runtime.connectNative(HOST)
  p.onMessage.addListener((m: Answer) => {
    const w = waiting.get(m.id)
    waiting.delete(m.id)
    if (m.said) w?.ok(m.said); else w?.no(new Error(m.error || why()))
    // A line with a formula in it is asked about again at once, so it isn't let go straight away.
    if (!waiting.size) { clearTimeout(timer); timer = setTimeout(() => { p.disconnect(); drop('') }, KEEP) }
  })
  p.onDisconnect.addListener(() => { const e = chrome.runtime.lastError?.message; if (port === p) drop(why(e)) })
  return (port = p)
}

export const macReads = (lines: number[][][], quiet: boolean) => new Promise<Said>((ok, no) => {
  const id = ++count, p = open()
  waiting.set(id, { ok, no }); clearTimeout(timer)
  timer = setTimeout(() => { p.disconnect(); drop('Your Mac took too long to read that. Press W again.') }, LATE)
  p.postMessage({ id, quiet, lines })
})
