import type { Page } from 'playwright'
import { pixels } from './helpers.ts'

/**
 * Films a page while something happens on it: every frame the browser shows,
 * not our own idea of where things are. Then it can be seen in each one how far
 * the ink is from the words it was written on.
 */
export async function film(page: Page, run: () => Promise<unknown>, after = 250): Promise<{ png: Buffer; at: number }[]> {
  const cdp = await page.context().newCDPSession(page), out: { png: Buffer; at: number }[] = []
  cdp.on('Page.screencastFrame', f => { out.push({ png: Buffer.from(f.data, 'base64'), at: (f.metadata.timestamp ?? 0) * 1000 }); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await run()
  await new Promise(r => setTimeout(r, after))
  await cdp.send('Page.stopScreencast'); await cdp.detach()
  return out
}

export interface Spot { x: number; y: number; w: number; h: number; n: number }
/** Where everything of one colour is in a frame. */
export function spot(png: Buffer | ReturnType<typeof pixels>, is: (r: number, g: number, b: number) => boolean): Spot | null {
  const { w, h, ch, out } = Buffer.isBuffer(png) ? pixels(png) : png
  let x1 = w, y1 = h, x2 = -1, y2 = -1, n = 0
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w * ch; x < w; x++, i += ch) if (is(out[i], out[i + 1], out[i + 2])) { n++; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y }
  return n > 3 ? { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1, n } : null
}
/** The green square in message `n` of chat.html. */
export const mark = (n: number) => (r: number, g: number, b: number) => r < 14 && Math.abs(g - (120 + n * 4)) < 2 && Math.abs(b - (n % 2 ? 40 : 90)) < 8
export const red = (r: number, g: number, b: number) => r > 170 && g < 90 && b < 90

export interface Step { at: number; text: Spot | null; ink: Spot | null; dx: number; dy: number }
/** For each frame: where the words are, where the ink is, and how far apart their corners are. */
export const follow = (frames: { png: Buffer; at: number }[], n: number, ink = red): Step[] => frames.map(({ png, at }) => {
  const p = pixels(png), t = spot(p, mark(n)), i = spot(p, ink)
  return { at: at - frames[0].at, text: t, ink: i, dx: t && i ? i.x - t.x : NaN, dy: t && i ? i.y - t.y : NaN }
})
