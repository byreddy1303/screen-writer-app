import { app, inner } from './e2e/apprig.ts'
import { pause } from './e2e/helpers.ts'
const a = await app({ width: 1440, height: 900, dark: true }); const p = a.page
await p.getByRole('button', { name: 'Tijori', exact: true }).click(); await pause(500)
await p.getByLabel('Choose a password').fill('kalam likhta hai'); await p.getByLabel('Type it again').fill('kalam likhta hai'); await p.getByLabel('Hint, if you want one').fill('what the pen does'); await p.getByRole('button', { name: 'Make my Tijori' }).click(); await pause(2500)
await p.getByRole('button', { name: 'New private note' }).click(); await pause(900); let f = await inner(p); await f.locator('#title').fill('Only for me'); await p.keyboard.press('Enter'); await p.keyboard.type('Nobody else can read this one. '); await pause(1000); await p.screenshot({ path: '/tmp/t3.png' })
await p.getByRole('button', { name: 'Tijori, open' }).click(); await pause(500); await p.screenshot({ path: '/tmp/t2.png' })
const raw = await p.evaluate(`(async () => {
  const db = await new Promise(r => { const q = indexedDB.open('screen-writer', 1); q.onsuccess = () => r(q.result) })
  const s = db.transaction('kv').objectStore('kv'), all = await new Promise(r => { const k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => r([k.result, v.result]) })
  const dump = v => v instanceof ArrayBuffer || v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v && typeof v === 'object' ? Object.values(v).map(dump).join('|') : String(v)
  const text = all[1].map(dump).join('|')
  return { keys: all[0], leak: text.includes('Nobody else') || text.includes('Only for me') }
})()`)
console.log(raw)
await p.keyboard.press('Control+l'); await pause(700); await p.screenshot({ path: '/tmp/t4.png' }); console.log('tabs after lock', await p.locator('.tab').count())
await p.getByLabel('Password').fill('wrong one'); await p.getByRole('button', { name: 'Open', exact: true }).click(); await pause(1500); console.log(await p.locator('.bad').textContent())
await p.getByLabel('Password').fill('kalam likhta hai'); await p.keyboard.press('Enter'); await pause(2200); console.log('cards', await p.locator('.card').count(), await p.locator('.card strong').first().textContent())
await p.getByRole('button', { name: 'Settings', exact: true }).click(); await pause(400); await p.screenshot({ path: '/tmp/s1.png' })
await p.keyboard.press('Control+j'); await pause(900); f = await inner(p); await f.getByRole('radio', { name: 'Adbhuta' }).click(); await f.locator('.tiptap').click(); await p.keyboard.type('Built my own writing app today.'); await pause(600); await p.screenshot({ path: '/tmp/j1.png' })
console.log(a.errors); await a.close()
