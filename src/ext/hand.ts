import type { Read } from '../core/guesses'
import type { Env } from '../core/writer'
import { ask } from './messages'

/**
 * Convert, for ink on websites and in the extension's own pages. It is the Mac
 * that reads, so elsewhere it isn't offered. The asking is done by the
 * extension's worker (reader.ts), because a page may not start programs.
 */
export const hand = (): Pick<Env, 'read' | 'taught'> => (/Mac/.test(navigator.platform) ? {
  read: async (lines, tell) => {
    const r = await ask<{ said: Read[]; note: string } | undefined>({ type: 'read', lines })
    // Its files are new, but the worker is still the one from before.
    if (!r) throw new Error('Screen Writer has been updated. Press its round arrow in chrome://extensions, then W again.')
    if (r.note) tell?.(r.note)
    return r.said
  },
  taught: (was, now) => void ask({ type: 'taught', was, now }).catch(() => {}),
} : {})
