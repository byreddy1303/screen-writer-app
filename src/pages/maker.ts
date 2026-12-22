import type { Item } from '../core/types'
import type { Meta } from '../platform/library'
import type { Doc } from './document'
export interface Making { doc: Doc; meta: Meta; items(): readonly Item[]; now(): string; picked(): string[]; give(b: Blob | Uint8Array, name: string): void; toast(t: string, a?: { label: string; run(): void }): void; slides: boolean }
export function maker(_m: Making) {}
