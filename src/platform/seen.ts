import { kv } from './kv'

/** A line of words read off a picture of a page, and where it is, as shares of the page. */
export interface Line { t: string; x: number; y: number; w: number; h: number }
export type Seen = Record<string, Line[]>

const key = (id: string) => `seen:${id}`
export const loadSeen = async (id: string): Promise<Seen> => (await kv.get<Seen>(key(id)).catch(() => undefined)) ?? {}
export const saveSeen = (id: string, s: Seen) => kv.set({ [key(id)]: s })
export const seenKey = key

/** What the lines say, in the order they are read: down the page, and across where two are level. */
export function said(lines: Line[]): string {
  const rows: Line[][] = []
  for (const l of [...lines].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const row = rows.at(-1), mid = l.y + l.h / 2
    if (row && Math.abs(row[0].y + row[0].h / 2 - mid) < Math.min(row[0].h, l.h) * 0.5) row.push(l); else rows.push([l])
  }
  return rows.map(r => r.sort((a, b) => a.x - b.x).map(l => l.t).join(' ')).join('\n')
}
