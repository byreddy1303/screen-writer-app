import type { Found } from './question'

/** What the rough sheet asks of the place it is out in: a page in Chrome, Kalam's own window, or the glass over other apps. */
export interface Around {
  /** False once an update has cut this copy off. */
  alive(): boolean
  /** The sheets it was out with before this page was loaded again. */
  was(): Promise<{ set?: string } | null>
  /** It was brought out, put away, or changed to other sheets. */
  now(open: boolean, set: string): void
  /** Sheets last used in the same place are taken up again. The title is what a new set of them is called. */
  place(): { site: string; title: string }
  /** Whether there may be a test underneath, with questions to follow and a keyboard that must not be taken from it. */
  test: boolean
  /** The question in a frame that this page may not look into. */
  far(): Promise<Found | null>
  /** Another site's frame fills the screen, so a copy has to be put inside it. */
  filled(): void
  /** Save every sheet as a PDF in Downloads, and say how many had something on them. */
  pdf(set: string, times: boolean): Promise<number>
  /** A picture of what the window shows, as wide as the window. */
  view(): Promise<Blob>
  /** Its key or its button was pressed outside this page. */
  onCall(flip: () => void): () => void
  /** Whether it is night here, where that isn't left to the pens' own setting. */
  dark?(): boolean
  /** It is about to take the keyboard from what is underneath. */
  taking?(): void
  /** It has been put away. */
  shut?(): void
  /** Somewhere a sheet can be kept for good. */
  keep?(): { label: string; why: string; run(picture: Blob): Promise<string> }
  /** Said under the shortcuts: how to bring it out. */
  how: string
}
