// Builds the Chrome extension into dist/chrome and the Mac app's files into dist/mac.
import { build, context } from 'esbuild'
import { cp, mkdir, readdir, rm, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildReader } from './reader.mjs'

const watch = process.argv.includes('--watch')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
await rm('dist', { recursive: true, force: true })

const common = { bundle: true, metafile: true, minify: !watch, sourcemap: watch ? 'inline' : false, target: 'chrome128', logLevel: 'warning', legalComments: 'none', external: ['fonts/*'], define: { APP: 'false', VERSION: JSON.stringify(version) } }
/** The ink engine carries its stylesheet inside the script, because it lives in other people's pages. */
const cssText = { name: 'css-text', setup(b) {
  b.onResolve({ filter: /\.css$/ }, a => (a.kind === 'import-statement' ? { path: join(a.resolveDir, a.path), namespace: 'css-text' } : undefined))
  b.onLoad({ filter: /./, namespace: 'css-text' }, async a => ({ contents: await readFile(a.path, 'utf8'), loader: 'text', watchFiles: [a.path] }))
} }
/** What draws diagrams is as big as everything else together, so it stays in a file of its own until it is needed. */
const apart = { name: 'apart', setup(b) { b.onResolve({ filter: /\/engines$/ }, a => (a.kind === 'dynamic-import' ? { path: './engines.js', external: true } : undefined)) } }
const app = { ...common, define: { ...common.define, APP: 'true' }, plugins: [cssText, apart] }

const jobs = [
  { ...common, plugins: [cssText], entryPoints: ['src/ext/content.ts', 'src/ext/boot.ts', 'src/ext/frame.ts', 'src/rough/rough.ts'], format: 'iife', outdir: 'dist/chrome', entryNames: '[name]' },
  { ...common, plugins: [cssText, apart], entryPoints: ['src/ext/background.ts'], format: 'esm', outdir: 'dist/chrome', entryNames: '[name]' },
  // What only some pages need, such as the notes beside a slide, waits in a file of its own until then.
  { ...common, plugins: [cssText, apart], entryPoints: ['src/ext/offscreen.ts', 'src/pages/home.ts', 'src/pages/sheet.ts'], format: 'esm', splitting: true, outdir: 'dist/chrome', entryNames: '[name]', chunkNames: 'part-[hash]' },
  { ...common, entryPoints: ['src/pages/home.css', 'src/pages/sheet.css'], outdir: 'dist/chrome', entryNames: '[name]' },
  ...['dist/chrome', 'dist/mac/app'].map(outdir => ({ ...common, entryPoints: ['src/notes/engines.ts'], format: 'esm', outdir, entryNames: '[name]' })),
  // The app's pages share their heavier parts, so a second tab opens without loading them again.
  { ...app, entryPoints: ['src/app/app.ts', 'src/app/note.ts', 'src/pages/sheet.ts', 'src/mac/overlay.ts'], format: 'esm', splitting: true, outdir: 'dist/mac/app', entryNames: '[name]', chunkNames: 'part-[hash]', target: 'chrome140' },
  { ...app, entryPoints: [{ in: 'src/app/app.css', out: 'app' }, { in: 'src/app/note.css', out: 'note' }, { in: 'src/app/reader.css', out: 'sheet' }, { in: 'src/mac/overlay.css', out: 'overlay' }], outdir: 'dist/mac/app', target: 'chrome140' },
  { ...common, entryPoints: ['src/mac/main.ts', 'src/mac/preload.ts'], platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], outdir: 'dist/mac', outExtension: { '.js': '.cjs' } },
]

const FONTS = {
  'anek-latin': '@fontsource-variable/anek-latin/files/anek-latin-latin-wght-normal', 'anek-telugu': '@fontsource-variable/anek-telugu/files/anek-telugu-telugu-wght-normal',
  eczar: '@fontsource-variable/eczar/files/eczar-latin-wght-normal', 'tiro-telugu': '@fontsource/tiro-telugu/files/tiro-telugu-telugu-400-normal',
  kalam: '@fontsource/kalam/files/kalam-latin-400-normal', 'kalam-bold': '@fontsource/kalam/files/kalam-latin-700-normal',
}
/** Typefaces to choose from. Their rules are written out from the same list the app shows. */
const FACES = JSON.parse(await readFile('src/core/faces.json', 'utf8')).filter(f => f.pack)
const TELUGU = 'U+0951-0952, U+0964-0965, U+0C00-0C7F, U+200C-200D, U+25CC'
async function faces(out) {
  const css = []
  for (const f of FACES) {
    const base = `node_modules/${f.pack}/files/${f.pack.split('/')[1]}`, tail = f.wght ? 'wght-normal' : '400-normal'
    for (const [part, range] of [['latin', ''], ...(f.te ? [['telugu', `; unicode-range: ${TELUGU}`]] : [])]) {
      const name = `face-${f.id}${part === 'telugu' ? '-te' : ''}.woff2`
      await cp(`${base}-${part}-${tail}.woff2`, `${out}/fonts/${name}`)
      css.push(`@font-face { font-family: "${f.name}"; src: url(fonts/${name}) format("woff2"); font-weight: ${f.wght ?? 400}; font-display: swap${range} }`)
    }
  }
  await writeFile(`${out}/faces.css`, css.join('\n') + '\n')
}
async function statics() {
  for (const out of ['dist/chrome', 'dist/mac/app']) {
    await mkdir(out, { recursive: true })
    await cp('assets/icons', `${out}/icons`, { recursive: true })
    await cp('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${out}/pdf.worker.min.mjs`)
    for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) await cp(`node_modules/pdfjs-dist/${d}`, `${out}/pdf/${d}`, { recursive: true })
    await cp('src/pages/sheet.html', `${out}/sheet.html`)
  }
  await cp('src/pages/home.html', 'dist/chrome/home.html')
  await cp('src/ext/offscreen.html', 'dist/chrome/offscreen.html')
  for (const out of ['dist/chrome/fonts', 'dist/mac/app/fonts']) { await mkdir(out, { recursive: true }); for (const [name, file] of Object.entries(FONTS)) await cp(`node_modules/${file}.woff2`, `${out}/${name}.woff2`); await faces(out.slice(0, -6)) }
  await cp('node_modules/@fontsource/noto-sans-brahmi/files/noto-sans-brahmi-brahmi-400-normal.woff2', 'dist/mac/app/fonts/brahmi.woff2')
  for (const out of ['dist/chrome/fonts', 'dist/mac/app/fonts']) await cp('node_modules/katex/dist/fonts', out, { recursive: true, filter: f => !/\.(ttf|woff)$/.test(f) })
  // The stories in Culture. The app looks for newer ones on GitHub, so these are only the ones it was built with.
  await cp('culture', 'dist/mac/app/culture', { recursive: true })
  for (const f of ['app/app.html', 'app/note.html', 'mac/overlay.html']) await cp(`src/${f}`, `dist/mac/app/${f.split('/')[1]}`)
  const manifest = JSON.parse(await readFile('src/ext/manifest.json', 'utf8'))
  await writeFile('dist/chrome/manifest.json', JSON.stringify({ ...manifest, version }, null, 2))
}

/**
 * The commonest English words, commonest first, with how often each stands in a hundred million. They help to tell
 * what some handwriting says. They were counted in films, where "don't" was taken for two words.
 */
const CUT = { don: "don't", didn: "didn't", doesn: "doesn't", isn: "isn't", wasn: "wasn't", couldn: "couldn't", wouldn: "wouldn't", shouldn: "shouldn't", hasn: "hasn't", aren: "aren't", weren: "weren't", hadn: "hadn't", ll: '', ve: '', re: '' }
async function words() {
  const all = JSON.parse(await readFile('node_modules/subtlex-word-frequencies/index.json', 'utf8')), total = all.reduce((t, x) => t + x.count, 0), out = new Map()
  for (const { word, count } of all.slice(0, 30000)) { const w = CUT[word.toLowerCase()] ?? word.toLowerCase(); if (/^([a-z][a-z']+|a|i)$/.test(w)) out.set(w, (out.get(w) ?? 0) + (count / total) * 1e8) }
  for (const at of ['dist/chrome', 'dist/mac/app']) await writeFile(`${at}/words.txt`, [...out].map(([w, n]) => `${w} ${Math.round(n)}`).join('\n') + '\n')
}

/** The licences of everything built in, gathered from what was really used. */
async function licences(results) {
  const used = new Set(['subtlex-word-frequencies', ...Object.values(FONTS).map(f => f.split('/').slice(0, 2).join('/')), ...FACES.map(f => f.pack)])
  for (const r of results) for (const f of Object.keys(r.metafile.inputs)) { const m = f.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)/); if (m) used.add(m[1]) }
  const parts = []
  for (const name of [...used].sort()) {
    const dir = `node_modules/${name}`, info = JSON.parse(await readFile(`${dir}/package.json`, 'utf8')), file = (await readdir(dir)).find(f => /^(licen[cs]e|copying)/i.test(f))
    parts.push(`${name} ${info.version}\n${info.license ?? ''}\n\n${file ? (await readFile(`${dir}/${file}`, 'utf8')).trim() : ''}`)
  }
  parts.push('Map outline of Andhra Pradesh and Telangana\nCC BY 4.0\n\nFrom svg-maps by Victor Cazanave, https://github.com/VictorCazanave/svg-maps, trimmed and simplified.')
  for (const out of ['dist/chrome', 'dist/mac/app']) await writeFile(`${out}/licences.txt`, parts.join(`\n\n${'-'.repeat(60)}\n\n`) + '\n')
}

await statics()
await words()
await buildReader('dist/mac/reader.node')
if (watch) for (const j of jobs) await (await context(j)).watch()
else await licences(await Promise.all(jobs.map(j => build(j))))
console.log(watch ? 'Watching for changes.' : 'Built dist/chrome and dist/mac.')
