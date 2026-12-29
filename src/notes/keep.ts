import type { JSONContent } from '@tiptap/core'
import { kv } from '../platform/kv'
import { markOf, type Board, type Card, type MarkKind } from './graph'

/** Where a note slide's cards are kept: with the document, by the note slide's own key. */
export const boardKey = (doc: string, key: string) => `board:${doc}|${key}`
export const boardsUnder = (doc: string) => `board:${doc}|`
export async function loadBoards(doc: string, keys: string[]): Promise<Map<string, Board>> {
  const all = keys.length ? await kv.getMany<Board>(keys.map(k => boardKey(doc, k))) : {}
  return new Map(keys.map(k => [k, all[boardKey(doc, k)]] as const).filter((e): e is [string, Board] => !!e[1]))
}

/** What a note says, as plain words: formulas by their source, pictures by their captions. */
export function wordsOf(n: JSONContent | null | undefined, sep = ' '): string {
  if (!n) return ''
  if (n.type === 'text') return n.text ?? ''
  if (n.type === 'inlineMath' || n.type === 'blockMath') return String(n.attrs?.latex ?? '')
  if (n.type === 'diagram') return String(n.attrs?.code ?? '').match(/["[({|]([^"\])}|\n]{2,})["\])}|]/g)?.map(s => s.slice(1, -1).replace(/^["[({]+|["\])}]+$/g, '')).join(' ') ?? ''
  if (n.type === 'picture') return String(n.attrs?.caption ?? '')
  // What a ready-made drawing is called, what the question gave, and what was typed into it.
  if (n.type === 'ready') return [n.attrs?.name, ...Object.values({ ...n.attrs?.kept?.v, ...n.attrs?.kept?.t })].filter(x => typeof x === 'string' && x.length > 1).join(' ')
  if (n.type === 'webCard') return [n.attrs?.title, n.attrs?.site].filter(Boolean).join(' ')
  if (n.type === 'docLink') return String(n.attrs?.label ?? '')
  if (n.type === 'hardBreak') return '\n'
  return (n.content ?? []).map(c => wordsOf(c, sep)).join(/^(paragraph|heading|codeBlock)$/.test(n.type ?? '') ? '' : sep)
}
/** The line a note goes by when it is shrunk, or listed. */
export function titleOf(c: Card): string {
  for (const n of c.doc?.content ?? []) { const t = wordsOf(n.type === 'table' ? { type: 'doc', content: (n.content?.[0]?.content ?? []).flatMap((x, i, l) => [x, ...(i < l.length - 1 && wordsOf(x).trim() ? [{ type: 'text', text: ', ' }] : [])]) } : n.type === 'codeBlock' ? { type: 'text', text: wordsOf(n).split('\n').find(l => l.trim()) ?? '' } : n, n.type === 'table' ? '' : ' ').replace(/\s+/g, ' ').trim(); if (t) return t.length > 90 ? `${t.slice(0, 88).trimEnd()}…` : t }
  const kinds = new Set((c.doc?.content ?? []).map(n => n.type))
  return kinds.has('ready') ? 'Drawing' : kinds.has('picture') ? 'Picture' : kinds.has('diagram') ? 'Diagram' : kinds.has('table') ? 'Table' : markOf(c.mark)?.name ?? 'Note'
}
/** Nothing but one ready-made drawing, which then has the card to itself. */
export const drawingIn = (c: Pick<Card, 'doc'> | undefined): JSONContent | null => { const l = (c?.doc?.content ?? []).filter(n => n.type !== 'paragraph' || n.content?.length); return l.length === 1 && l[0].type === 'ready' ? l[0] : null }
export const blank = (c: Card) => !(c.doc?.content ?? []).some(n => n.type !== 'paragraph' || n.content?.length)
export const countMarks = (boards: Iterable<Board>) => { const n = new Map<MarkKind, number>(); for (const b of boards) for (const c of b.cards) if (c.mark && !(c.mark === 'doubt' && c.done)) n.set(c.mark, (n.get(c.mark) ?? 0) + 1); return n }
/** Whether there is an answer in it that is folded away under its question. */
export const shutIn = (n: JSONContent | null): boolean => !!n && ((n.type === 'details' && !n.attrs?.open) || !!n.content?.some(shutIn))
