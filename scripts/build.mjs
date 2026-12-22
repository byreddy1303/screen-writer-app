// Builds the Chrome extension into dist/chrome and the Mac app's files into dist/mac.
import { build, context } from 'esbuild'
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises'

const watch = process.argv.includes('--watch')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
await rm('dist', { recursive: true, force: true })

const common = { bundle: true, minify: !watch, sourcemap: watch ? 'inline' : false, target: 'chrome120', logLevel: 'warning', legalComments: 'none' }
/** The ink engine carries its stylesheet inside the script, because it lives in other people's pages. */
const cssText = { name: 'css-text', setup(b) { b.onLoad({ filter: /core[\\/]style\.css$/ }, async a => ({ contents: await readFile(a.path, 'utf8'), loader: 'text' })) } }

const jobs = [
  { ...common, plugins: [cssText], entryPoints: ['src/ext/content.ts', 'src/ext/boot.ts', 'src/ext/frame.ts'], format: 'iife', outdir: 'dist/chrome' },
  { ...common, plugins: [cssText], entryPoints: ['src/ext/background.ts', 'src/ext/offscreen.ts', 'src/pages/home.ts', 'src/pages/sheet.ts'], format: 'esm', outdir: 'dist/chrome', entryNames: '[name]' },
  { ...common, entryPoints: ['src/pages/home.css', 'src/pages/sheet.css'], outdir: 'dist/chrome', entryNames: '[name]' },
  { ...common, plugins: [cssText], entryPoints: ['src/pages/home.ts', 'src/pages/sheet.ts', 'src/mac/overlay.ts'], format: 'esm', outdir: 'dist/mac/app', entryNames: '[name]' },
  { ...common, entryPoints: ['src/pages/home.css', 'src/pages/sheet.css'], outdir: 'dist/mac/app', entryNames: '[name]' },
  { ...common, entryPoints: ['src/mac/main.ts', 'src/mac/preload.ts'], platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], outdir: 'dist/mac', outExtension: { '.js': '.cjs' } },
]

async function statics() {
  for (const out of ['dist/chrome', 'dist/mac/app']) {
    await mkdir(out, { recursive: true })
    await cp('assets/icons', `${out}/icons`, { recursive: true })
    await cp('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${out}/pdf.worker.min.mjs`)
    for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) await cp(`node_modules/pdfjs-dist/${d}`, `${out}/pdf/${d}`, { recursive: true })
    for (const f of ['home.html', 'sheet.html']) await cp(`src/pages/${f}`, `${out}/${f}`)
  }
  await cp('src/ext/offscreen.html', 'dist/chrome/offscreen.html')
  await cp('src/mac/overlay.html', 'dist/mac/app/overlay.html')
  const manifest = JSON.parse(await readFile('src/ext/manifest.json', 'utf8'))
  await writeFile('dist/chrome/manifest.json', JSON.stringify({ ...manifest, version }, null, 2))
}

await statics()
if (watch) for (const j of jobs) await (await context(j)).watch()
else await Promise.all(jobs.map(j => build(j)))
console.log(watch ? 'Watching for changes.' : 'Built dist/chrome and dist/mac.')
