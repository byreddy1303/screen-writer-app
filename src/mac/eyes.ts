import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Line } from '../platform/seen'

/**
 * Words in pictures, read by the Mac's own text recognition, which works
 * without a network. It is reached through the scripting that comes with every
 * Mac, so there is nothing to install. Boxes come back measured from the
 * bottom left, as shares of the picture.
 */
const SCRIPT = `
ObjC.import('Foundation'); ObjC.import('Vision')
function run(files) {
  return JSON.stringify(files.map(function (f) {
    var ask = $.VNRecognizeTextRequest.alloc.init
    ask.recognitionLevel = 0
    ask.usesLanguageCorrection = true
    var look = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(f), $.NSDictionary.dictionary)
    if (!look.performRequestsError($.NSArray.arrayWithObject(ask), null)) return null
    var all = ask.results, out = []
    for (var i = 0; i < all.count; i++) {
      var o = all.objectAtIndex(i), best = o.topCandidates(1)
      if (!best.count) continue
      var b = o.boundingBox
      out.push([ObjC.unwrap(best.objectAtIndex(0).string), b.origin.x, b.origin.y, b.size.width, b.size.height])
    }
    return out
  }))
}`

const script = (files: string[]) => new Promise<string>((ok, no) => {
  // Reading along must never slow down writing, so it gives way to everything else.
  execFile('/usr/bin/nice', ['-n', '12', '/usr/bin/osascript', '-l', 'JavaScript', '-e', SCRIPT, ...files], { timeout: 90_000, maxBuffer: 32e6 }, (e, out, said) => (e ? no(new Error(said.trim().slice(0, 300) || e.message)) : ok(out)))
})

let queue: Promise<unknown> = Promise.resolve()
/** The lines of words in each picture, from the top. Throws if this Mac can't read. */
export function readWords(pictures: Uint8Array[], temp: string): Promise<Line[][]> {
  const go = async () => {
    const dir = join(temp, `kalam-read-${randomUUID()}`)
    await mkdir(dir, { recursive: true })
    try {
      const files = await Promise.all(pictures.map(async (b, i) => { const f = join(dir, `${i}.jpg`); await writeFile(f, b); return f }))
      return (JSON.parse(await script(files)) as ([string, number, number, number, number][] | null)[]).map(l => (l ?? []).map(([t, x, y, w, h]) => ({ t, x, y: 1 - y - h, w, h })))
    } finally { await rm(dir, { recursive: true, force: true }) }
  }
  const mine = queue.then(go, go)
  queue = mine.catch(() => {})
  return mine
}
