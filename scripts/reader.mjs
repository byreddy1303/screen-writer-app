// Builds the part of the Mac app that reads handwriting (src/mac/reader.swift). It needs Apple's own tools, so only a Mac can.
// Without it the app is whole except for Convert, which then says what is missing.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises'

const SOURCES = ['src/mac/reader.swift', 'src/mac/reader.c', 'scripts/reader.mjs'], KEPT = 'node_modules/.cache/kalam'
/** The first macOS that reads the strokes themselves. */
export const STROKES = 27

export const tool = (dir, ...args) => spawnSync('xcrun', ['--sdk', 'macosx', ...args], { encoding: 'utf8', env: { ...process.env, ...(dir && { DEVELOPER_DIR: dir }) } })
export const target = ['-target', `${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos13.0`]
const sdkOf = dir => { const r = tool(dir, '--show-sdk-version'); return r.status === 0 ? parseFloat(r.stdout) || 0 : 0 }

/** The tools this Mac is set to use, unless they are too old to know about strokes and newer ones are installed beside them. */
export async function newest() {
  let best = { dir: '', sdk: sdkOf('') }
  if (best.sdk >= STROKES) return best
  const apps = (await readdir('/Applications').catch(() => [])).filter(f => /^Xcode.*\.app$/.test(f)).map(f => `/Applications/${f}/Contents/Developer`)
  for (const dir of [...apps, '/Library/Developer/CommandLineTools']) if (existsSync(dir)) { const sdk = sdkOf(dir); if (sdk > best.sdk) best = { dir, sdk } }
  return best
}

/** Put the reader at `out`. Building it takes a few seconds, so it is kept until its source or the tools change. */
export async function buildReader(out) {
  if (process.platform !== 'darwin') return
  const { dir, sdk } = await newest()
  if (!sdk) return console.warn('Convert is left out of this build, because it needs Apple’s command line tools. Run xcode-select --install, then build again.')
  const sum = createHash('sha256').update(`${process.arch} ${sdk} ${dir}`)
  for (const f of SOURCES) sum.update(await readFile(f))
  const made = `${KEPT}/reader-${sum.digest('hex').slice(0, 16)}`
  if (!existsSync(`${made}.node`)) {
    await mkdir(KEPT, { recursive: true })
    const link = tool(dir, 'clang', '-c', '-O2', ...target, '-I', 'node_modules/node-api-headers/include', 'src/mac/reader.c', '-o', `${made}.o`)
    const swift = (...more) => tool(dir, 'swiftc', '-O', '-swift-version', '5', '-parse-as-library', '-emit-library', '-module-name', 'KalamReader', ...target, ...more,
      'src/mac/reader.swift', `${made}.o`, '-Xlinker', '-undefined', '-Xlinker', 'dynamic_lookup', '-o', `${made}.node`)
    const r = link.status === 0 ? swift(...(sdk >= STROKES ? ['-D', 'STROKES'] : [])) : link
    if (r.status !== 0) {
      // Not kept, so that the next build tries again and says so again.
      const plain = link.status === 0 && sdk >= STROKES && swift().status === 0
      console.warn(`${plain ? 'The stroke reader didn’t build, so Convert will read from pictures instead.' : 'Convert is left out of this build.'}\n${r.stderr || r.error?.message || ''}`)
      if (plain) await cp(`${made}.node`, out)
      return rm(`${made}.node`, { force: true })
    }
  }
  if (sdk < STROKES) console.warn(`Convert was built with tools for macOS ${sdk}. With Xcode or the command line tools for macOS ${STROKES}, it reads better.`)
  await cp(`${made}.node`, out)
}
