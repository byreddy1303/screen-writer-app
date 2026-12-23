// Lets the Chrome extension use Convert. An extension can't read handwriting, so this builds a small program that can
// (src/mac/chrome.swift), puts it in ~/Library/Application Support/Screen Writer, and tells Chrome that the extension in
// dist/chrome may start it. Run it on the Mac, once, with npm run chrome:reader, and again if this folder moves.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { newest, STROKES, target, tool } from './reader.mjs'

const NAME = 'com.kalyan.kalam.reader'
/** Where browsers that take Chrome's extensions keep things, in Application Support. */
const BROWSERS = ['Google/Chrome', 'Google/Chrome Beta', 'Google/Chrome Canary', 'Chromium', 'BraveSoftware/Brave-Browser', 'Microsoft Edge', 'Arc/User Data', 'Vivaldi']

/** What Chrome calls an extension that is loaded from this folder. It goes by the address of the folder, so it changes when that moves. */
export const idOf = folder => createHash('sha256').update(folder).digest('hex').slice(0, 32).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)))

const stop = why => { console.error(why); process.exit(1) }
async function main() {
  if (process.platform !== 'darwin') stop('It is the Mac that reads handwriting, so this works on a Mac only.')
  if (!existsSync('dist/chrome/manifest.json')) stop('Build the extension first, with npm run build.')
  const { dir, sdk } = await newest()
  if (!sdk) stop('This needs Apple’s command line tools. Run xcode-select --install, then try again.')
  const support = join(homedir(), 'Library/Application Support'), home = join(support, 'Screen Writer'), app = join(home, 'Kalam Reader.app'), first = join(home, 'kalam-reader')
  await rm(app, { recursive: true, force: true }); await mkdir(join(app, 'Contents/MacOS'), { recursive: true })
  // The newest ways first. Where the tools don't know those, there are older ones.
  const ways = [...(sdk >= STROKES ? [['-D', 'STROKES', '-D', 'HANDBACK'], ['-D', 'STROKES']] : []), ...(sdk >= 14 ? [['-D', 'HANDBACK']] : []), []]
  const last = ways.reduce((r, way) => (r?.status === 0 ? r : tool(dir, 'swiftc', '-O', '-swift-version', '5', '-parse-as-library', '-module-name', 'KalamReader', ...target, ...way, 'src/mac/reader.swift', 'src/mac/chrome.swift', '-o', first)), null)
  if (last.status !== 0) stop(`The reader didn’t build.\n${last.stderr || last.error?.message || ''}`)
  await cp(first, join(app, 'Contents/MacOS/Kalam Reader')); await cp('src/mac/chrome.plist', join(app, 'Contents/Info.plist'))
  for (const f of [first, app]) if (spawnSync('codesign', ['--force', '--sign', '-', f]).status !== 0) stop('The reader couldn’t be signed, and a Mac won’t start it unsigned.')
  const mine = `chrome-extension://${idOf(resolve('dist/chrome'))}/`
  for (const b of BROWSERS) if (existsSync(join(support, b))) {
    const at = join(support, b, 'NativeMessagingHosts'), file = join(at, `${NAME}.json`), had = await readFile(file, 'utf8').then(t => JSON.parse(t).allowed_origins ?? [], () => [])
    await mkdir(at, { recursive: true })
    await writeFile(file, JSON.stringify({ name: NAME, description: 'Reads handwriting for Screen Writer', path: first, type: 'stdio', allowed_origins: [...new Set([...had, mine])] }, null, 2))
  }
  console.log('Trying it. Something may come to the front for a moment.')
  console.log(spawnSync(first, ['--test'], { encoding: 'utf8', timeout: 120_000 }).stdout || 'It gave no answer.')
  console.log('Now press the round arrow on Screen Writer in chrome://extensions, write something on a page, and press W.')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
