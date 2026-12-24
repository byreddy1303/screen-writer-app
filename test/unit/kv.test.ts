import assert from 'node:assert/strict'
import { test } from 'node:test'

// A small stand-in for Chrome's storage, which tells of a change some time after it was made.
type Heard = (c: Record<string, { newValue?: unknown }>) => void
const kept: Record<string, unknown> = {}, ears = new Set<Heard>(), late: (() => void)[] = []
const say = (k: string, v: unknown) => late.push(() => ears.forEach(f => f({ [k]: { newValue: v } })))
;(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: 'x' },
  storage: { local: {
    async get(k: string | string[] | null) { return k === null ? { ...kept } : Object.fromEntries([k].flat().filter(x => x in kept).map(x => [x, kept[x]])) },
    async set(e: Record<string, unknown>) { for (const [k, v] of Object.entries(e)) { kept[k] = v; say(k, Object.fromEntries(Object.entries(v as object).reverse())) } },
    async remove(l: string[]) { for (const k of l) if (k in kept) { delete kept[k]; say(k, undefined) } },
    onChanged: { addListener: (f: Heard) => ears.add(f), removeListener: (f: Heard) => ears.delete(f) },
  } },
}
const { kv } = await import('../../src/platform/kv.ts'), hear = () => { for (const f of late.splice(0)) f() }

test('a tab doesn’t take its own saving for news, however many times it saved before it heard of the first', async () => {
  const news: unknown[] = [], stop = kv.watch('prefs', v => news.push(v))
  await kv.set({ prefs: { mark: 'one', tool: 'text' } }); await kv.set({ prefs: { mark: 'two', tool: 'ball' } }); hear()
  assert.deepEqual(news, [], 'the text tool isn’t put back in hand')
  say('prefs', { mark: 'theirs', tool: 'marker' }); hear(); assert.deepEqual(news, [{ mark: 'theirs', tool: 'marker' }], 'another tab is heard')
  await kv.del(['prefs']); hear(); assert.equal(news.length, 2)
  stop(); say('prefs', { mark: 'later' }); hear(); assert.equal(news.length, 2)
})
