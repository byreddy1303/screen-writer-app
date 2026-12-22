import assert from 'node:assert/strict'
import { test } from 'node:test'
import { momentOf, peek, peekIn, videoOf } from '../../src/platform/peek.ts'

const answer = (body: string | Uint8Array, type: string, url = '') => ({ ok: true, url, headers: new Headers({ 'content-type': type }), text: async () => String(body), json: async () => JSON.parse(String(body)), blob: async () => new Blob([body as BlobPart], { type }) }) as unknown as Response

test('a page is read for its name, what it is about and its picture', () => {
  const p = peekIn(`<html><head><title>Ignored &amp; plain</title>
    <meta content='Counters &#8212; ring &amp; Johnson' property='og:title'>
    <meta name="description" content="How many states are used."><meta property="og:image" content="/pics/ring.png"><meta property="og:site_name" content="GO Notes"></head>`, 'https://www.example.com/a/b')
  assert.deepEqual(p, { title: 'Counters — ring & Johnson', site: 'GO Notes', about: 'How many states are used.', src: 'https://www.example.com/pics/ring.png' })
  assert.deepEqual(peekIn('<title>Only this</title>', 'https://www.example.com/x'), { title: 'Only this', site: 'example.com', about: undefined, src: undefined })
})
test('videos are known by their addresses, and so is the moment a link starts at', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=90', 'https://m.youtube.com/watch?app=x&v=dQw4w9WgXcQ&t=1h2m3s', 'https://www.youtube.com/live/dQw4w9WgXcQ']) assert.equal(videoOf(u), 'dQw4w9WgXcQ')
  assert.equal(videoOf('https://example.com/watch?v=dQw4w9WgXcQ'), undefined)
  assert.equal(momentOf('https://youtu.be/dQw4w9WgXcQ?t=90'), '1:30'); assert.equal(momentOf('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1h2m3s'), '1:02:03'); assert.equal(momentOf('https://youtu.be/dQw4w9WgXcQ'), undefined)
})
test('what a site answers decides what the card has', async () => {
  const asked: string[] = [], get = async (u: string) => { asked.push(u); return /ring\.png/.test(u) ? answer(new Uint8Array([1, 2]), 'image/png') : answer('<title>Ring</title><meta property="og:image" content="https://pics.example.com/ring.png">', 'text/html; charset=utf-8', 'https://www.example.com/ring') }
  const p = await peek('https://example.com/ring', get)
  assert.equal(p?.title, 'Ring'); assert.equal(p?.picture?.type, 'image/png'); assert.deepEqual(asked, ['https://example.com/ring', 'https://pics.example.com/ring.png'])
  assert.equal((await peek('https://example.com/files/Unit%202.pdf', async () => answer('%PDF', 'application/pdf')))?.title, 'Unit 2.pdf')
  assert.equal(await peek('https://example.com/gone', async () => ({ ok: false, headers: new Headers() }) as Response), null)
  assert.equal(await peek('https://example.com/down', async () => { throw new Error('offline') }), null)
  // Something that says it is a picture but isn't one is left out.
  assert.equal((await peek('https://example.com/ring', async u => (/ring\.png/.test(u) ? answer('<html>', 'text/html') : answer('<title>Ring</title><meta property="og:image" content="/ring.png">', 'text/html', 'https://example.com/ring'))))?.picture, undefined)
})
