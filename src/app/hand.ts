import type { Env } from '../core/writer'
import { hand as inChrome } from '../ext/hand'
import { native } from './native'

/** Set when the app is built. */
declare const APP: boolean

/**
 * Reading handwriting, for a page that can offer it. The words that help with
 * that take up room, so they are fetched when they are first needed. From a
 * private note nothing is learnt. In Chrome the extension's worker does it.
 */
export function hand(secret = false): Pick<Env, 'read' | 'taught'> {
  if (APP) {
    if (native.read) return {
      read: async lines => (await import('./reading')).read(lines, native.read!),
      ...(!secret && { taught: (was: string, now: string) => void import('./reading').then(r => r.taught(was, now)).catch(() => {}) }),
    }
    return {}
  }
  return inChrome()
}
