import type { Item } from '../core/types'

/** How ink says which page it is on, and which pages are note slides. */
export const pathOf = (key: string) => `[data-sheet="${key}"]`
export const keyOf = (i: Item) => i.anchor?.path.match(/^\[data-sheet="(.+)"\]$/)?.[1]
export const isNotes = (key: string) => key.startsWith('+notes-')
