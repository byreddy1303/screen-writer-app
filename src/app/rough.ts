import type { Around } from '../rough/around'
import { Pad } from '../rough/pad'

/** What differs between Kalam's own window and the glass over other apps. */
export interface Where extends Pick<Around, 'taking' | 'shut' | 'keep'> { title(): string; view(): Promise<Uint8Array>; save(pdf: Blob, name: string): void | Promise<void>; now?(open: boolean): void; how: string }

/**
 * The same rough sheet as in Chrome, for the Mac app. There is no test
 * underneath whose keyboard has to be left alone, so here it may take it.
 */
export async function bringOut(w: Where): Promise<Pad> {
  let out = false
  const around: Around = {
    alive: () => true,
    was: async () => { try { return JSON.parse(sessionStorage.getItem('rough') ?? 'null') } catch { return null } },
    now: (open, set) => { try { sessionStorage.setItem('rough', JSON.stringify({ set })) } catch { /* it starts from the sheets used last */ } if (open !== out) w.now?.((out = open)) },
    place: () => ({ site: 'Kalam', title: w.title() }),
    test: false, far: async () => null, filled() {},
    async pdf(set, times) {
      const { roughPdf } = await import('../rough/pdf'), made = await roughPdf(set, times)
      await w.save(made.pdf, made.file)
      return made.pages
    },
    // What the Mac says comes with the name of the call in front, which means nothing to the person reading it.
    view: async () => new Blob([(await w.view().catch(e => { throw new Error(String((e as Error).message).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')) })) as BlobPart], { type: 'image/png' }),
    onCall: () => () => {},
    dark: () => document.documentElement.classList.contains('night'),
    how: w.how, taking: w.taking, shut: w.shut, keep: w.keep,
  }
  const pad = (window.__rough = new Pad(around))
  try { await pad.start() } catch (e) { window.__rough = undefined; throw e }
  return pad
}
