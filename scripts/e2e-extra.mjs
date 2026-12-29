// Refine edge, Keep inside (lasso), 8x zoom and wheel zoom, and offline use through the service worker.
// Run after `npm run build`: node scripts/e2e-extra.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const req = createRequire(import.meta.url)
let pw
try { pw = req('playwright') } catch { pw = createRequire(process.env.PW_ROOT + '/')('playwright') }
const srv = spawn('npx', ['vite', 'preview', '--port', '4179', '--strictPort'], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500))
const b = await pw.chromium.launch(); let fails = 0
const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x) }
const O = 'http://localhost:4179', photo = 'samples/coffee.jpg'
const errs = []
const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage()
p.on('pageerror', (e) => errs.push(String(e)))
const done = () => p.waitForFunction(() => window.__meebg.items.length && window.__meebg.items.every((i) => i.status === 'done' || i.status === 'error'), null, { timeout: 300000 })
const sum = () => p.evaluate(() => { const i = window.__meebg.cur; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; let n = 0; for (let k = 3; k < d.length; k += 4) n += d[k]; return n })
const colSum = (x0, x1) => p.evaluate(([x0, x1]) => { const i = window.__meebg.cur; const w = Math.round(i.w * (x1 - x0)), d = i.cut.getContext('2d').getImageData(Math.round(i.w * x0), 0, w, i.h).data; let n = 0; for (let k = 3; k < d.length; k += 4) n += d[k]; return n }, [x0, x1])
await p.goto(O + '/?nohome'); await p.setInputFiles('#file', photo); await done()
const at = async (fx, fy) => { const r = await p.locator('#cv').boundingBox(); return [r.x + r.width * fx, r.y + r.height * fy] }
// zoom
await p.click('[data-tool=move]'); await p.fill('#zoom', '8'); await p.dispatchEvent('#zoom', 'input')
check('zoom goes to 8x', (await p.locator('#cv').boundingBox()).width > 2500 || (await p.evaluate(() => document.getElementById('view').scrollWidth)) > 2500)
await p.fill('#zoom', '1'); await p.dispatchEvent('#zoom', 'input')
await p.click('[data-tool=brush]'); const v0 = await p.locator('#cv').boundingBox(); const [cx, cy] = await at(0.5, 0.5); await p.mouse.move(cx, cy); await p.keyboard.down('Control'); await p.mouse.wheel(0, -400); await p.keyboard.up('Control'); await p.waitForTimeout(300)
check('Ctrl + wheel zooms in', (await p.locator('#cv').boundingBox()).width > v0.width * 1.2 || (await p.evaluate(() => +document.getElementById('zoom').value)) > 1)
await p.fill('#zoom', '1'); await p.dispatchEvent('#zoom', 'input')
// right-click menu and pinch/wheel containment
{ const [rx, ry] = await at(0.5, 0.5); await p.mouse.click(rx, ry, { button: 'right' })
  check('right-click opens MeeBG\'s own menu', await p.locator('.ctx').isVisible())
  const items = await p.locator('.ctx button').allTextContents(); console.log('  menu:', items.join(' | '))
  check('menu has editor actions only', ['Undo', 'Brush', 'Lasso', 'Zoom in', 'Download'].every((t) => items.includes(t)) && !items.some((t) => /reload|inspect|source|save image|back/i.test(t)))
  await p.locator('.ctx button', { hasText: 'Brush' }).click(); check('menu item switches the tool', await p.evaluate(() => document.querySelector('[data-tool=brush]').classList.contains('on')) && !(await p.locator('.ctx').count()))
  await p.mouse.click(rx, ry, { button: 'right' }); const z0 = +(await p.inputValue('#zoom')); await p.locator('.ctx button', { hasText: 'Zoom in' }).click(); check('menu Zoom in zooms the picture', +(await p.inputValue('#zoom')) > z0)
  await p.mouse.click(rx, ry, { button: 'right' }); await p.keyboard.press('Escape'); check('Escape closes the menu', !(await p.locator('.ctx').count()))
  await p.fill('#zoom', '1'); await p.dispatchEvent('#zoom', 'input')
  check('Ctrl + wheel over the picture is kept from zooming the page', await p.evaluate(() => { const e = new WheelEvent('wheel', { ctrlKey: true, deltaY: -50, bubbles: true, cancelable: true }); document.getElementById('view').dispatchEvent(e); return e.defaultPrevented }))
  await p.click('[data-tool=move]') }
// keep inside
await p.click('[data-tool=lasso]'); check('Keep inside chip appears for lasso', await p.locator('#keepchip').isVisible())
const before = await colSum(0, 0.5), beforeR = await colSum(0.5, 1)
await p.click('#keepchip')
const pts = [[0.55, 0.15], [0.95, 0.15], [0.95, 0.85], [0.55, 0.85]]
let [x, y] = await at(...pts[0]); await p.mouse.move(x, y); await p.mouse.down()
for (const q of pts.slice(1).concat([pts[0]])) { [x, y] = await at(...q); await p.mouse.move(x, y, { steps: 6 }) } await p.mouse.up(); await p.waitForTimeout(400)
const afterL = await colSum(0, 0.5), afterR = await colSum(0.5, 1)
check('Keep inside removes what is outside the line', afterL < before * 0.2, `${before} -> ${afterL}`)
check('Keep inside leaves most of what is inside', afterR > beforeR * 0.6, `${beforeR} -> ${afterR}`)
await p.click('#undo'); check('Undo brings it back', Math.abs((await colSum(0, 0.5)) - before) < before * 0.02)
await p.click('[data-tool=brush]'); check('chip hides and mode resets away from lasso', !(await p.locator('#keepchip').isVisible()))
// refine
await p.click('[data-tool=refine]'); const s0 = await sum()
;[x, y] = await at(0.3, 0.3); await p.mouse.move(x, y); await p.mouse.down(); for (const q of [[0.5, 0.15], [0.75, 0.3], [0.8, 0.5], [0.75, 0.7], [0.5, 0.85], [0.25, 0.7], [0.2, 0.5], [0.3, 0.3]]) { [x, y] = await at(...q); await p.mouse.move(x, y, { steps: 6 }) } await p.mouse.up()
await p.waitForFunction(() => !document.getElementById('busy')?.offsetParent && !document.body.classList.contains('busy'), null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500)
const s1 = await sum(); check('Refine edge changes the edge and Undo is available', s1 !== s0 && !(await p.locator('#undo').isDisabled()), `${s0} -> ${s1}`)
await p.click('#undo'); await p.waitForTimeout(300); check('Undo restores the picture after Refine edge', Math.abs((await sum()) - s0) < s0 * 0.001, `${s0} ${s1} -> ${await sum()}`)
// Smart click: remove the object under the click, cycle its size, restore it
{ await p.click('[data-tool=smart]'); await p.click('#mode [data-m=erase]'); const busyGone = () => p.waitForFunction(() => document.getElementById('busy').hidden, null, { timeout: 120000 })
  const t0 = await sum(); const [sx, sy] = await at(0.5, 0.5); await p.mouse.click(sx, sy); await busyGone(); await p.waitForTimeout(500)
  const t1 = await sum(); check('Smart click removes the object under the click', t1 < t0 * 0.9, `${t0} -> ${t1}`)
  await p.mouse.click(sx, sy); await busyGone(); await p.waitForTimeout(500); const t2 = await sum(); check('Clicking the same spot again changes the piece size', t2 !== t1, `${t1} -> ${t2}`)
  await p.click('#mode [data-m=restore]'); await p.mouse.click(sx, sy); await busyGone(); await p.waitForTimeout(500); const t3 = await sum(); check('Smart click in Restore brings it back', t3 > t2, `${t2} -> ${t3}`)
  while (!(await p.locator('#undo').isDisabled())) await p.click('#undo'); await p.click('#mode [data-m=erase]'); await p.click('[data-tool=move]') }
// Select & Mask: edge contrast thins the soft edge, decontaminate runs, preview on white is screen only
{ await p.click('#tabs [data-tab=edge]'); const edgeN = () => p.evaluate(() => { const c = window.__meebg.items[0].cut, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let e = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 4 && d[i] < 250) e++; return e })
  const e0 = await edgeN(); await p.evaluate(() => { for (const [id, v] of [['contrast', 80], ['decon', 100]]) { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')) } }); await p.waitForTimeout(3500)
  const e1 = await edgeN(); check('Edge contrast leaves fewer half-transparent edge pixels', e1 < e0 * 0.8, `${e0} -> ${e1}`)
  await p.click('#prev [data-p=white]'); const bgPx = await p.evaluate(() => { const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(2, 2, 1, 1).data; return [...d] })
  check('Preview on white shows white on screen', bgPx[0] === 255 && bgPx[3] === 255, JSON.stringify(bgPx))
  await p.click('#prev [data-p=bg]'); await p.evaluate(() => { for (const id of ['contrast', 'decon']) { const el = document.getElementById(id); el.value = 0; el.dispatchEvent(new Event('input')) } }); await p.waitForTimeout(2500) }
// close-up pass (opt-in quality): runs to the end on a photo and keeps a sensible subject
{ const c3 = await b.newContext({ viewport: { width: 1100, height: 800 } }), r = await c3.newPage(); await r.goto(O + '/?nohome')
  check('Quality list offers the close-up option, Best stays the default', (await r.locator('#model option[value=closeup]').count()) === 1 && (await r.evaluate(() => document.getElementById('model').value)) === 'best')
  await r.evaluate(() => { const m = document.getElementById('model'); m.value = 'closeup'; m.dispatchEvent(new Event('change')) }); await r.setInputFiles('#file', 'samples/flowerpot.jpg'); await r.waitForFunction(() => ['done', 'error'].includes(window.__meebg.items[0]?.status), null, { timeout: 400000 })
  const st = await r.evaluate(() => { const i = window.__meebg.items[0], d = i.mask.getContext('2d').getImageData(0, 0, i.w, i.h).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 127) n++; return [i.status, n / (i.w * i.h)] })
  check('close-up pass finishes with a subject', st[0] === 'done' && st[1] > 0.05 && st[1] < 0.95, JSON.stringify(st)); await c3.close() }
// offline
const c2 = await b.newContext({ viewport: { width: 1000, height: 800 } }), q = await c2.newPage()
await q.goto(O + '/?sw=1&nohome'); await q.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), null, { timeout: 20000 })
await q.reload(); await q.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 })
await q.setInputFiles('#file', photo); await q.waitForFunction(() => window.__meebg.items[0]?.status === 'done', null, { timeout: 300000 })
await c2.setOffline(true); await q.reload(); await q.waitForSelector('#file', { state: 'attached', timeout: 20000 })
await q.setInputFiles('#file', photo); await q.waitForFunction(() => window.__meebg.items[0]?.status === 'done' || window.__meebg.items[0]?.status === 'error', null, { timeout: 300000 })
check('works with no connection after the first visit (page and model)', (await q.evaluate(() => window.__meebg.items[0].status)) === 'done')
console.log('page errors:', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await b.close(); srv.kill(); process.exit(fails || errs.length ? 1 : 0)
