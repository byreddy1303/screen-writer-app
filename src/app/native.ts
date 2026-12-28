import type { Peek } from '../platform/peek'
import type { Line } from '../platform/seen'
import type { Guess } from '../core/guesses'

export interface Pic { type: string; bytes: Uint8Array }
/** What only the Mac itself can do. Outside the app (in tests, or a browser) these quietly say no. */
export interface Native {
  touchReady(): Promise<boolean>
  /** Put the safe's key in the keychain, released only after Touch ID. */
  keepKey(key: Uint8Array): Promise<boolean>
  takeKey(why: string): Promise<Uint8Array | null>
  dropKey(): Promise<void>
  /** Keep the window out of screenshots and screen sharing. */
  shield(on: boolean): void
  pageTitle(url: string): Promise<string | null>
  /** What a web address leads to, and a picture from one. */
  peek(url: string): Promise<(Omit<Peek, 'picture'> & { picture?: Pic }) | null>
  grab(url: string): Promise<Pic | null>
  /** Whether pages can be printed to a PDF here. */
  canPrint: boolean
  /** Lay a page out on A4, or at the size it asks for, and return it as a PDF. */
  printPdf(html: string): Promise<Uint8Array>
  /** Whether the Mac can read words in pictures, and the lines it reads in each. */
  canRead?: boolean
  readWords(pictures: Uint8Array[]): Promise<Line[][]>
  overlay(): void
  /** A picture of this window, as PNG bytes. */
  view(): Promise<Uint8Array>
  /** Put a full copy beside the app's own files. */
  keepCopy(bytes: Uint8Array): Promise<void>
  showCopies(): void
  /** The Mac's own window for choosing files. Null where there isn't one. */
  pick(): Promise<{ name: string; bytes: Uint8Array }[] | null>
  /** Whether anything is still on its way to the disk, and that it has arrived. The window waits for it before closing. */
  unsaved(is: boolean): void
  settled(): void
  /** What the Mac makes of each line of handwriting. A line is a list of strokes, each x, y, x, y and so on, in points of an A4 page. Not there outside the app. */
  read?(lines: number[][][]): Promise<Guess[]>
  /** The photographer and licence of pictures from Wikimedia Commons, by file name. */
  credits(files: string[]): Promise<Record<string, { by: string; lic: string; url?: string; when?: string }>>
  /** A newer version of a story in Culture, if one has been fetched since the app was built. */
  tale(name: string): Promise<string | null>
  refreshTales(): void
  /** Fetch every picture that isn't here yet, saying how many are left. */
  allPictures(files: [string, number][]): Promise<number>
  /** What the app calls itself on the web, as YouTube asks of players inside apps. */
  home?: string
  /** Files opened from Finder, menu commands, and the Mac going to sleep. */
  on(cb: (what: string, arg?: unknown) => void): void
}
const none: Native = {
  touchReady: async () => false, keepKey: async () => false, takeKey: async () => null, dropKey: async () => {}, shield() {},
  pageTitle: async () => null, peek: async () => null, grab: async () => null, credits: async () => ({}), tale: async () => null, allPictures: async () => 0, refreshTales() {}, canPrint: false, printPdf: async () => { throw new Error('Saving as PDF works in the Mac app.') }, readWords: async () => [], overlay() {}, view: async () => { throw new Error('Pictures of the window are taken in the Mac app.') }, keepCopy: async () => {}, showCopies() {}, pick: async () => null, unsaved() {}, settled() {}, on() {},
}
// Pages in tabs reach the Mac through the window around them.
export const native: Native = (globalThis as { kalam?: Native }).kalam ?? (parent as unknown as { kalam?: Native }).kalam ?? none
