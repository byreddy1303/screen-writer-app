import type { Mode } from '../core/writer'

export interface Bridge {
  mode(mode: Mode): void
  /** Whether clicks should land on us or on the app underneath. */
  solid(solid: boolean): void
  close(): void
  /** Go to a place in the main window. */
  open(place: string): void
  /** Start a note with this picture in it. */
  keep(png: Uint8Array): void
  /** A picture of the display this overlay is on, as PNG bytes. */
  screenshot(): Promise<Uint8Array>
  save(name: string, bytes: Uint8Array): Promise<void>
  copy(png: Uint8Array): Promise<void>
  onShow(cb: (mode: Mode) => void): void
  /** What this overlay was opened for. */
  out(): Promise<{ pens: boolean; rough: boolean; mode: Mode }>
  /** The pens are put away, but the rough sheet stays. */
  onAway(cb: () => void): void
  /** Bring the rough sheet out, or put it away. */
  onRough(cb: (out: boolean) => void): void
  /** The rough sheet was brought out or put away from here. */
  rough(out: boolean): void
}
