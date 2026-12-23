import type { Placed } from '../export/compose'
import type { Rect } from '../core/types'
import type { Mode } from '../core/writer'
import type { Slide } from './pager'

export interface State { on: boolean; mode: Mode }
export interface CaptureSpec {
  format: 'png' | 'pdf' | 'html'
  title: string; url: string; file: string
  /** Size of the finished picture in CSS pixels. */
  width: number; height: number
  dpr: number
  placed: Placed[]
}

/** Page to background. */
export type ToBackground =
  | { type: 'hello' }
  | { type: 'load' }
  | { type: 'mode'; mode: Mode }
  | { type: 'close' }
  | { type: 'open'; what: 'home' | 'notebook' | 'pdf' }
  | { type: 'view'; file?: string }
  | { type: 'shot'; job: string; from: Rect; at: { x: number; y: number }; viewWidth: number; progress: string }
  | { type: 'finish'; job: string; spec: CaptureSpec }
  | { type: 'cancel'; job: string }
  | { type: 'slide'; slide: Slide | null; where: string; download: string | null }
  | { type: 'askFrames' }
  | { type: 'openPdf'; url: string; from: string; title: string; within?: string }
  | { type: 'savePdf'; url: string; from: string; title: string; within?: string; only: boolean }
  | { type: 'openDownload'; id: number; from: string | null }
  | { type: 'text'; file: string; text: string; mime: string }
  /** The files of a typeface, as base64: a page's own rules can't then keep them out, and no site can see them. */
  | { type: 'face'; face: string }
  /** What each line of handwriting says, and words that were read wrongly and have been put right. */
  | { type: 'read'; lines: number[][][] }
  | { type: 'taught'; was: string; now: string }
  // The rough sheet: bring it out or put it away; remember that a tab has it out; which sheets that tab was using;
  // what question another site's frame shows; follow such a frame into full screen; save it all.
  | { type: 'rough' }
  | { type: 'roughAt'; open: boolean; set: string }
  | { type: 'roughHello' }
  | { type: 'roughAsk' }
  | { type: 'roughFull' }
  | { type: 'roughPdf'; set: string; times: boolean }

/** Background to page. */
export type ToPage =
  | { type: 'state'; state: State }
  | { type: 'slide'; slide: Slide | null; where: string; download: string | null }
  | { type: 'whichSlide' }
  | { type: 'downloaded'; id: number; name: string }
  | { type: 'rough' }

/** Background to the hidden page that does the heavy picture work. */
export type ToComposer =
  | { to: 'composer'; type: 'shot'; job: string; url: string; from: Rect; at: { x: number; y: number }; viewWidth: number }
  | { to: 'composer'; type: 'finish'; job: string; spec: CaptureSpec }
  | { to: 'composer'; type: 'cancel'; job: string }
  | { to: 'composer'; type: 'deck'; url: string; from: string; title: string; within?: string; only: boolean }
  | { to: 'composer'; type: 'blob'; text: string; mime: string }
  | { to: 'composer'; type: 'rough'; set: string; times: boolean }
  | { to: 'composer'; type: 'free'; url: string }

export type Reply<T = unknown> = { ok: true; value: T } | { ok: false; error: string }

export async function ask<T>(msg: ToBackground | ToComposer): Promise<T> {
  if (!chrome.runtime?.id) throw new Error('Screen Writer was updated. Reload this page to keep writing.')
  const r = (await chrome.runtime.sendMessage(msg)) as Reply<T> | undefined
  if (!r) throw new Error('Screen Writer didn’t answer. Try again.')
  if (!r.ok) throw new Error(r.error)
  return r.value
}
