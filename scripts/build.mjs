// Builds the Chrome extension into dist/chrome and the Mac app's files into dist/mac.
import { build, context } from 'esbuild'
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises'

const watch = process.argv.includes('--watch')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
await rm('dist', { recursive: true, force: true })

const common = { bundle: true, minify: !watch, sourcemap: watch ? 'inline' : false, target: 'chrome120', logLevel: 'warning', legalComments: 'none', external: ['fonts/*'], define: { APP: 'false' } }
/** The ink engine carries its stylesheet inside the script, because it lives in other people's pages. */
const cssText = { name: 'css-text', setup(b) { b.onLoad({ filter: /core[\\/]style\.css$/ }, async a => ({ contents: await readFile(a.path, 'utf8'), loader: 'text' })) } }
const app = { ...common, define: { APP: 'true' }, plugins: [cssText] }

const jobs = [
  { ...common, plugins: [cssText], entryPoints: ['src/ext/content.ts', 'src/ext/boot.ts', 'src/ext/frame.ts'], format: 'iife', outdir: 'dist/chrome' },
  { ...common, plugins: [cssText], entryPoints: ['src/ext/background.ts', 'src/ext/offscreen.ts', 'src/pages/home.ts', 'src/pages/sheet.ts'], format: 'esm', outdir: 'dist/chrome', entryNames: '[name]' },
  { ...common, entryPoints: ['src/pages/home.css', 'src/pages/sheet.css'], outdir: 'dist/chrome', entryNames: '[name]' },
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
  for (const out of ['dist/chrome/fonts', 'dist/mac/app/fonts']) { await mkdir(out, { recursive: true }); for (const [name, file] of Object.entries(FONTS)) await cp(`node_modules/${file}.woff2`, `${out}/${name}.woff2`) }
  await cp('node_modules/katex/dist/fonts', 'dist/mac/app/fonts', { recursive: true, filter: f => !/\.(ttf|woff)$/.test(f) })
  for (const f of ['app/app.html', 'app/note.html', 'mac/overlay.html']) await cp(`src/${f}`, `dist/mac/app/${f.split('/')[1]}`)
  const manifest = JSON.parse(await readFile('src/ext/manifest.json', 'utf8'))
  await writeFile('dist/chrome/manifest.json', JSON.stringify({ ...manifest, version }, null, 2))
}

await statics()
if (watch) for (const j of jobs) await (await context(j)).watch()
else await Promise.all(jobs.map(j => build(j)))
console.log(watch ? 'Watching for changes.' : 'Built dist/chrome and dist/mac.')
