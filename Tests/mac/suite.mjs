// Uses the joystick as a person would, on a long page in Chrome, and checks what the page saw.
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
const sh = (c, ...a) => execFileSync(c, a, { encoding: 'utf8' }), wait = ms => new Promise(r => setTimeout(r, ms))
const hand = s => sh('build/hand', s).trim(), reach = s => new Promise(r => spawn('build/hand', [s], { stdio: 'inherit' }).on('exit', r)), log = () => readFileSync('/tmp/joy.log', 'utf8').trim().split('\n'), shot = n => { try { sh('screencapture', '-x', '-t', 'jpg', `/tmp/out/${n}.jpg`) } catch {} }
let bad = 0; const check = (ok, what, more = '') => { console.log(ok ? 'ok   ' : 'FAIL ', what, more); if (!ok) { bad++; console.log('        ' + log().slice(-3).join('\n        ')) } return ok }
const rows = Array.from({ length: 400 }, (_, i) => `<p style="left:${(i % 5) * 60 + 30}px">${i + 1}. A line of notes about as long as one usually is, give or take a word or two.</p>`).join('')
writeFileSync('/tmp/page.html', `<!doctype html><meta charset=utf-8><title>Notes</title><style>body{margin:0;width:2600px;height:30000px;font:20px/1.5 Georgia;background:repeating-linear-gradient(#fff 0 74px,#cfd8e8 74px 75px)}p{position:relative;margin:0;height:75px;width:640px}a{position:fixed;left:560px;top:20px;font-size:26px}</style><a href="about:blank">A link</a>${rows}<script>
  window.saw={down:0,up:0,moveHeld:0,moves:0,aux:0,keys:[],wheels:0,ctrl:0};addEventListener('pointerdown',e=>{saw.down++},true);addEventListener('pointerup',e=>saw.up++,true);addEventListener('pointermove',e=>{saw.moves++;if(e.buttons)saw.moveHeld++},true);addEventListener('auxclick',e=>{saw.aux++;e.preventDefault()},true);addEventListener('keydown',e=>saw.keys.push(e.key),true);addEventListener('wheel',e=>{saw.wheels++;if(e.ctrlKey)saw.ctrl++},{passive:true})</script>`)
spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--remote-debugging-port=9333', '--user-data-dir=/tmp/chrome', '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen', '--window-position=0,30', '--window-size=760,690', 'file:///tmp/page.html'], { stdio: 'ignore', detached: true }).unref()
let ws, n = 0; const asked = new Map()
for (let i = 0; i < 60 && !ws; i++) { await wait(500); try { const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.type === 'page' && x.url.includes('page.html')); if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x }) } } catch { ws = null } }
ws.onmessage = e => { const m = JSON.parse(e.data); asked.get(m.id)?.(m.result) }
const cdp = (method, params = {}) => new Promise(r => { asked.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) }), page = async s => (await cdp('Runtime.evaluate', { expression: s, returnByValue: true, awaitPromise: true })).result.value
const at = () => page('[performance.now(),scrollX,scrollY]'), saw = () => page('JSON.parse(JSON.stringify(saw))'), home = async (y = 9000, x = 0) => { await page(`scrollTo({left:${x},top:${y},behavior:'instant'})`); await wait(120) }
sh('osascript', '-e', 'tell application "Google Chrome" to activate'); for (let i = 0; i < 40 && !/\tGoogle Chrome\t/.test(hand('all')); i++) await wait(500)
await wait(1500)
const pace = r => (r <= 8 ? 0 : 4 * 1000 ** Math.min((r - 8) / 102, 1))
let knob = log().find(l => / ready knob /.test(l)).match(/knob ([\d.]+),([\d.]+)/).slice(1).map(Number)
const grab = (x, y) => `move ${knob[0] + x} ${knob[1] + y}; wait 60`
// Takes it by the side of its band, whichever side can be reached both there and here, and sets it down.
const carry = async (x, y) => { const s = knob[0] < 60 || x < 60 ? 37 : -37; await reach(`${grab(s, 0)}; down; glide ${x + s} ${y} 260; wait 60; up`); await wait(150); const m = log().filter(l => / moved to /.test(l)).at(-1)?.match(/to ([\d.-]+),([\d.-]+)/)?.slice(1).map(Number); if (m) knob = m; return m && Math.hypot(m[0] - x, m[1] - y) < 8 }
console.log('knob at', knob, 'page', await page('[screenX,screenY,outerWidth,outerHeight,innerHeight,devicePixelRatio]'), 'windows', hand('windows').replace(/\n/g, ' | ')); shot('start')

// 1. The pace, on a page that the joystick isn't even over.
for (const r of [30, 60, 88]) {
  // The whole way it went, in the time that the app itself says the pen was down. A browser that has only just started shows it late.
  await home(); const b = await saw(), from = (await at())[2], job = reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + r} 80; hold 2600 0.6; up; pos`); await wait(1100); if (r === 60) shot('pull'); await job
  await wait(40); const s = (await at())[2]; await wait(500); const q = await at(), f = await saw(), more = q[2] - s, ms = +/after (\d+) ms/.exec(log().at(-1))[1], v = (q[2] - from) / ((ms - 130) / 1000); check(Math.abs(v / pace(r) - 1) < 0.08, `a pull of ${r} goes at ${pace(r).toFixed(0)} px/s`, `measured ${v.toFixed(1)}, ${q[2] - from} px in ${ms} ms`); if (r < 88) check(more === 0, '  and stops dead', `${more} more`); check(q[1] === 0, '  straight down'); check(f.down === b.down && f.up === b.up && f.moveHeld === b.moveHeld, '  the page saw no pen', JSON.stringify([f.down - b.down, f.up - b.up, f.moveHeld - b.moveHeld]))
}
check(await page('document.hasFocus()'), 'the page kept the keyboard all along'); { const [x, y] = hand('pos').split(' ').map(Number); check(Math.abs(x - knob[0]) < 3 && Math.abs(y - knob[1] - 88) < 3, 'the pointer is where the pen left it', `${x},${y}`) }

// 2. Every way.
for (const [x, y, name] of [[0, -60, 'up'], [60, 0, 'right'], [-60, 0, 'left'], [45, 45, 'slanting']]) { await home(9000, 900); const [, a, b] = await at(); await reach(`${grab(0, 0)}; down; glide ${knob[0] + x} ${knob[1] + y} 80; hold 700; up`); await wait(150); const [, c, d] = await at(), dx = c - a, dy = d - b; check(Math.sign(dx) === Math.sign(x) && Math.sign(dy) === Math.sign(y), `pulling ${name}`, `went ${dx},${dy}`) }

// 3. A flick, and two taps.
await home(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 40} 80; up`); await wait(600); { const step = Math.round(.4 * (await page('outerHeight') - 100)), went = (await at())[2] - 9000; check(Math.abs(went - step) <= 4, `a flick is one step of ${step}`, `went ${went}`) }
await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 48} 80; hold 900; up`); await home(); await reach(`${grab(0, 0)}; down; wait 60; up; wait 90; down; wait 60; up`); await wait(700); { const p = await at(); shot('going'); await wait(1200); const q = await at(), v = (q[2] - p[2]) / ((q[0] - p[0]) / 1000); check(Math.abs(v / pace(48) - 1) < 0.1, 'two taps go on at the pace last held', `${v.toFixed(1)} of ${pace(48).toFixed(1)}`) }
{ const b = await saw(); await reach('move 300 400; down; glide 330 410 120; up'); await wait(150); const s = (await at())[2]; await wait(500); check((await at())[2] === s, 'and stop where the pen touches the page'); check((await saw()).down === b.down + 1, 'which is an ordinary touch for the page') }

// 4. Anywhere on the screen, and each time it still moves the page.
const [W, H] = await page('[screen.width,screen.height]')
for (const [x, y, name] of [[40, 12, 'over the menu bar'], [W - 4, 60, 'half off the right edge'], [W - 60, H - 8, 'at the very bottom, over the Dock'], [6, H - 6, 'in the bottom left corner'], [380, 380, 'over the middle of the page'], [W - 100, 420, 'beside the page']]) {
  if (!await carry(x, y)) { check(false, `put ${name}`, `it is at ${knob}`); continue }
  await home(); const up = y > H - 120, d = up ? -45 : 45; await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + d} 80; hold 700; up`); await wait(150); const went = (await at())[2] - 9000; check(Math.sign(went) === Math.sign(d) && Math.abs(went) > 12, `put ${name}`, `knob ${knob}, page went ${went}`); shot('at-' + name.replace(/\W+/g, '-'))
}

// 4b. Two windows: it moves the one being written in, or the one it is set down on.
{ const { targetId } = await cdp('Target.createTarget', { url: 'file:///tmp/page.html?two', newWindow: true, left: 420, top: 120, width: 560, height: 520 }); await wait(2500)
  const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.id === targetId), w2 = new WebSocket(t.webSocketDebuggerUrl), q = new Map(); let k = 0; await new Promise(r => { w2.onopen = r }); w2.onmessage = e => { const m = JSON.parse(e.data); q.get(m.id)?.(m.result) }
  const two = s => new Promise(r => { q.set(++k, r); w2.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression: s, returnByValue: true } })) }).then(m => m.result.value), y = async () => [(await at())[2], await two('scrollY')]
  const pull = async () => { const a = await y(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] - 50} 80; hold 600; up`); await wait(150); const b = await y(); return b.map((v, i) => v - a[i]) }
  await home(); await two("scrollTo({top:9000,behavior:'instant'})"); console.log('second window', await two('[screenX,screenY,outerWidth,outerHeight]')); shot('two')
  await reach('move 700 400; down; glide 760 415 150; up'); await wait(200); let d = await pull(); check(d[0] === 0 && d[1] < -25, 'after writing in the second window it moves that one', d.join())
  await reach('move 200 400; down; glide 260 415 150; up'); await wait(700); d = await pull(); check(d[0] < -25 && d[1] === 0, 'after writing in the first it moves the first', d.join())
  await reach('move 200 400; down; wait 60; up'); await wait(300); await carry(900, 537); d = await pull(); console.log('  set down at', knob); check(d[1] < -25 && d[0] === 0, 'set down on the second window it moves that one', d.join()); shot('two-set-down')
  await cdp('Target.closeTarget', { targetId }); await wait(800); await carry(W - 100, 420); await home(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 50} 80; hold 500; up`); await wait(150); check((await at())[2] > 9025, 'and with that window gone, the one that is left', `went ${(await at())[2] - 9000}`) }

// 4c. A box that scrolls by itself: the one written in moves, and nothing round it.
{ await home(); await page(`(() => { const b = document.createElement('div'); b.id = 'box'; b.style = 'position:fixed;left:420px;top:240px;width:260px;height:260px;overflow:auto;background:#fff3d0;z-index:9;border:2px solid #b0135a'; b.innerHTML = '<div style="height:6000px;padding:10px">' + Array.from({ length: 150 }, (_, i) => '<p style="position:static;width:auto;height:auto">Box line ' + (i + 1) + '</p>').join('') + '</div>'; document.body.append(b); b.scrollTop = 1000 })()`); await wait(200)
  const top = await page('screenY + outerHeight - innerHeight'), both = async () => [await page("document.querySelector('#box').scrollTop"), (await at())[2]], pull = async () => { const a = await both(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 55} 80; hold 700; up`); await wait(150); const b = await both(); return b.map((v, i) => v - a[i]) }
  await reach(`move 500 ${top + 330}; down; glide 560 ${top + 345} 200; up`); await wait(200); let d = await pull(); check(d[0] > 25 && d[1] === 0, 'written in the box, the box moves', d.join()); shot('box')
  await reach(`move 200 ${top + 330}; down; glide 260 ${top + 345} 200; up`); await wait(700); d = await pull(); check(d[0] === 0 && d[1] > 25, 'written beside it, the page does', d.join()); await page("document.querySelector('#box').remove()")
  // Something laid over the whole screen, as Kalam's pens are.
  await home(); const lid = spawn('build/straight', ['none', '0', '0', '0', '0', '0', '0', '0', '240', 'cover'], { stdio: 'ignore' }); await wait(1200); const w = hand('all').split('\n').filter(x => x.startsWith('1000\t')).length; await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 55} 80; hold 700; up`); await wait(150); const went = (await at())[2] - 9000; check(w > 0 && went > 25, 'with a sheet over the whole screen the page under it moves', `${w} sheet, went ${went}`); lid.kill(); await wait(300) }

// 5. Under the pen.
await home(); { const b = await saw(); await reach('move 300 400; wait 50; keydown 38 ctrl+opt; wait 40; glide 300 465 80; hold 900 0.5'); const job = reach('move 300 465; hold 500; keyup 38 ctrl+opt'); shot('under'); await job; await wait(150); const s = (await at())[2]; await wait(300); const f = await saw(); check(s > 9080, 'held key: opens where the pen is', `went ${s - 9000}`); check((await at())[2] === s, '  letting the key go stops it'); check(f.ctrl === b.ctrl, '  and the held keys don’t turn it into zooming') }
await home(); { const b = await saw(); await reach('move 300 400; wait 50; down middle; glide 300 465 80; hold 700; up'); await wait(200); const f = await saw(); check((await at())[2] > 9080, 'middle button: opens where the pen is', `went ${(await at())[2] - 9000}`); check(f.aux === b.aux && f.down === b.down, '  and the page sees no click'); await reach('move 300 300; wait 40; down middle; wait 40; up'); await wait(250); const g = await saw(); check(g.aux === f.aux + 1, 'a plain middle click still reaches the page', String(g.aux - f.aux)) }

// 6. Slides.
await reach(`${grab(0, 0)}; wait 200; move ${knob[0]} ${knob[1] + 49}; wait 200; down; wait 50; up`); await wait(400); shot('slides'); { const k = (await saw()).keys.length, y = (await at())[2]; await reach(`${grab(0, 0)}; down; glide ${knob[0] + 40} ${knob[1]} 80; up`); await wait(300); const a = (await saw()).keys.slice(k); check(a.join() === 'ArrowRight', 'slides: a flick to the right is one arrow', a.join()); await reach(`${grab(0, 0)}; down; glide ${knob[0] - 104} ${knob[1]} 80; hold 1500; up`); await wait(200); const c = (await saw()).keys.slice(k + 1); check(c.length >= 3 && c.every(x => x === 'ArrowLeft'), 'slides: a long pull to the left turns several back', c.length + ' ' + [...new Set(c)]) }
await reach(`${grab(0, 0)}; wait 200; move ${knob[0]} ${knob[1] + 49}; wait 200; down; wait 50; up`); await wait(300); check(/slides false/.test(log().at(-1)) , 'and back to scrolling', log().at(-1))

// 7. Full screen.
{ const { windowId } = await cdp('Browser.getWindowForTarget'); await cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } }); await wait(3500); check(await page('screenY+innerHeight>=screen.height&&outerWidth===screen.width'), 'the page is in full screen', String(await page('[screenY,innerHeight,screen.height]'))); const w = hand('windows'); check(/ 1\d\d 1\d\d$/m.test(w), 'the knob is over it', w.replace(/\n/g, ' | ')); await home(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 60} 80; hold 700`); shot('full'); await reach(`touching; move ${knob[0]} ${knob[1] + 60}; up`); await wait(200); check((await at())[2] > 9080, 'and moves it', `went ${(await at())[2] - 9000}`); await cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }); await wait(2500) }

// 7a. Apps that aren't browsers. What they show is compared before and after.
{ writeFileSync('/tmp/long.pdf', Buffer.from((await cdp('Page.printToPDF', { paperWidth: 8, paperHeight: 11, pageRanges: '1-20' })).data, 'base64')); writeFileSync('/tmp/long.txt', Array.from({ length: 900 }, (_, i) => `${i + 1}. A line of notes about as long as one usually is, give or take a word or two.`).join('\n'))
  for (const [name, file] of [['Preview', '/tmp/long.pdf'], ['TextEdit', '/tmp/long.txt'], ['Finder', '/usr/bin']]) {
    sh('open', '-a', name, file); await wait(4500); try { sh('osascript', '-e', `tell application "System Events" to tell process "${name}"`, '-e', 'set position of window 1 to {30, 60}', '-e', 'set size of window 1 to {720, 600}', '-e', 'end tell') } catch (e) { console.log('  could not place it', e.message.split('\n')[1]) }
    await wait(1200); const l = hand('all').split('\n').map(x => x.split('\t')).find(x => x[5] === name && +x[0] === 0 && +x[4] > 200); if (!l) { check(false, `${name}: no window`); continue }
    const region = `${+l[1] + Math.round(l[3] / 2) - 110},${+l[2] + Math.round(l[4] * .55) - 110},220,220`, look = () => { sh('screencapture', '-x', '-R', region, '/tmp/look.png'); return readFileSync('/tmp/look.png').toString('base64') }
    await reach('move 940 640'); await wait(300); const a = look(); await wait(400); const still = look() === a; await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 64} 80; hold 900; up`); await wait(150); await reach('move 940 640'); await wait(150); const b = look(); await wait(500); const c = look()
    check(still && a !== b, `${name}: a pull moves it`, still ? '' : 'it was moving before'); check(b === c, '  and letting go stops it'); shot(name); try { name === 'Finder' ? sh('osascript', '-e', 'tell application "Finder" to close every window') : sh('pkill', '-x', name) } catch {}; await wait(700) }
  sh('osascript', '-e', 'tell application "Google Chrome" to activate'); await wait(1200) }

// 7a'. Safari tells by itself how far it is scrolled.
{ let y = -1; const s = createServer((q, r) => { const m = /^\/at\?(-?\d+)/.exec(q.url); if (m) { y = +m[1]; return void r.end() } r.setHeader('content-type', 'text/html'); r.end(readFileSync('/tmp/page.html', 'utf8') + '<script>const say=()=>fetch("/at?"+Math.round(scrollY));addEventListener("scroll",say);setInterval(say,150);say()</script>') }); await new Promise(r => s.listen(8124, '127.0.0.1', r))
  sh('open', '-a', 'Safari', 'http://127.0.0.1:8124/'); for (let i = 0; i < 60 && y < 0; i++) await wait(500); await wait(1500)
  if (y < 0) console.log('  Safari did not open the page'); else { const a = y; await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 64} 80; hold 900; up`); await wait(400); const b = y; await wait(500); check(b - a > 60, 'Safari: a pull moves it', `went ${b - a}`); check(y === b, '  and letting go stops it'); shot('Safari') }
  try { sh('pkill', '-x', 'Safari') } catch {}; s.close(); sh('osascript', '-e', 'tell application "Google Chrome" to activate'); await wait(1200) }

// 7a''. Carried about a good deal. It must end up exactly where the pen let it go, each time.
{ let r = 11, lost = []; const any = (a, b) => { r = (r * 16807) % 2147483647; return Math.round(a + (r / 2147483647) * (b - a)) }
  for (let i = 0; i < 25; i++) { const x = any(60, W - 60), y = any(60, H - 60); if (!await carry(x, y)) lost.push(`${x},${y} but at ${knob}`) }
  check(!lost.length, 'carried to 25 places, it is at each of them', lost.join(' | ')); check(await carry(W - 100, 420), 'and back beside the page') }

// 7a'''. A press counts from where the pen touched, even if the pen has moved on before the app hears of it.
{ let far = 0; for (let i = 0; i < 12; i++) { await reach(`${grab(0, 0)}; down; glide ${knob[0] + (i % 2 ? 70 : -70)} ${knob[1] + 50} 20; hold 60; up; wait 120`); const m = log().filter(x => / press knob at /.test(x)).at(-1).match(/at ([\d.-]+),([\d.-]+)/); far = Math.max(far, Math.hypot(m[1] - knob[0], m[2] - knob[1])) } check(far < 1.5, 'every press counts from where the pen touched', `at most ${far.toFixed(1)} px off`) }

// 7b. Many hurried presses, one after another. It must still be there, and still.
{ let r = 7; const any = (a, b) => { r = (r * 16807) % 2147483647; return a + (r / 2147483647) * (b - a) }; await home()
  for (let i = 0; i < 60; i++) { const a = any(0, 6.283), l = any(3, 150); await reach(`move ${knob[0] + any(-20, 20)} ${knob[1] + any(-20, 20)}; down; glide ${knob[0] + Math.cos(a) * l} ${Math.max(30, knob[1] + Math.sin(a) * l)} ${any(10, 240)}; hold ${any(0, 200)}; up; wait ${any(0, 160)}`) }
  { const l = log(), n = w => l.filter(x => x.includes(` ${w} `)).length; const alone = l.filter(x => / (press|lift) /.test(x)).filter((x, i, a) => / press /.test(x) && !/ lift /.test(a[i + 1] ?? '')); check(n('press') === n('lift'), 'every press so far ended when the pen was lifted', `${n('press')} pressed, ${n('lift')} lifted ${alone.join(' | ')}`); const how = {}; for (const x of l) { const m = / px, (\w+) (\d+) ms late/.exec(x); if (m) { how[m[1]] ??= [0, 0]; how[m[1]][0]++; how[m[1]][1] = Math.max(how[m[1]][1], +m[2]) } } console.log('  how it knew, how often, and the latest in ms:', JSON.stringify(how)) }
  await reach('move 300 400; down; wait 60; up'); await wait(900); const p = await at(); await wait(600); const q = await at(); check(p[1] === q[1] && p[2] === q[2], 'after 60 hurried presses the page stands still'); const w = hand('windows'); check(new RegExp(` ${Math.round(knob[0] - 72)} ${Math.round(knob[1] - 72)} 144 144$`, 'm').test(w), 'and the knob is where it was', w.replace(/\n/g, ' | ')) }

// 8. What it costs, and closing and opening again.
{ const spent = () => { const [, m, s] = sh('sh', '-c', "ps -axo time,command | grep '[M]acOS/Joystick' | head -1").match(/(\d+):([\d.]+)/); return m * 60 + +s }, a = spent(), t = Date.now(); await home(); await reach(`${grab(0, 0)}; down; glide ${knob[0]} ${knob[1] + 60} 80; hold 6000 0.6; up`); console.log(`while pulling: ${((spent() - a) / (Date.now() - t) * 1e5).toFixed(1)}% of one core`) }
const cost = () => sh('sh', '-c', "ps -axo %cpu,rss,command | grep '[M]acOS/Joystick' | head -1").trim(); await wait(6000); console.log('at rest, share of a core and KB: ' + cost().slice(0, 40))
await reach(`${grab(38, 0)}; wait 900`); shot('hint'); await reach(`${grab(0, 0)}; wait 250; move ${knob[0] + 34} ${knob[1] - 34}; wait 900`); shot('buttons'); await reach(`move ${knob[0] + 34} ${knob[1] - 34}; down; wait 50; up`); await wait(1200); check(!cost(), 'the small cross closes it')
sh('open', '/Applications/Joystick.app', '--args', '--log', '/tmp/joy.log'); await wait(2500); const again = log()[0]?.match(/knob ([\d.]+),([\d.]+) allowed (\w+)/); check(again && Math.abs(again[1] - knob[0]) < 1.5 && Math.abs(again[2] - knob[1]) < 1.5 && again[3] === 'true', 'opened again, it is where it was', again?.[0])

// 9. Only to know: other ways to send scrolling, in the open and under a window that covers everything.
sh('pkill', '-x', 'Joystick'); await wait(500)
{ const l = hand('all').split('\n').map(x => x.split('\t')).find(x => x[5] === 'Google Chrome' && +x[0] === 0), [, x, y, w, h, , id, pid] = l; console.log('chrome window', l.join(' '))
  for (const cover of [false, true]) for (const way of ['hid', 'session', 'annotated', 'pid', 'made', 'made-plain', 'numbered', 'numbered-plain']) {
    await reach('move 940 600; wait 50'); await home(); const b = await saw(); let r = ''; try { r = execFileSync('build/straight', [way, pid, id, x, y, String(+x + +w / 2), String(+y + +h * .6), '20', '10', ...(cover ? ['cover'] : [])], { encoding: 'utf8', timeout: 8000 }).trim() } catch (e) { r = 'failed ' + (e.message || '').slice(0, 60) } await wait(200); const f = await saw()
    console.log(`${cover ? 'covered' : 'open   '} ${way.padEnd(17)} moved ${String((await at())[2] - 9000).padStart(4)} of 200, wheels ${f.wheels - b.wheels}, moves ${f.moves - b.moves}, pointer went ${r}`) } }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); console.log(log().slice(-12).join('\n')); process.exit(bad ? 1 : 0)
