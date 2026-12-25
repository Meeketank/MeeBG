// iPhone-sized, touch-only run in headless Chromium (no real Safari here). Run after `npm run build`: node scripts/e2e-phone.mjs
// Needs the test pictures in /tmp/assets (portrait photo with EXIF rotation, 24 MP photo, fake .heic, a background picture). Set ASSETS to move it.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const req = createRequire(import.meta.url)
let pw
try { pw = req('playwright') } catch { pw = createRequire(process.env.PW_ROOT + '/')('playwright') }
const A = process.env.ASSETS ?? '/tmp/assets'
const srv = spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500))
const { defaultBrowserType, ...phone } = pw.devices['iPhone 13']
const b = await pw.chromium.launch(), errs = []; let fails = 0
const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x) }
fs.mkdirSync('shots', { recursive: true })
const ctx = await b.newContext({ ...phone, acceptDownloads: true })
await ctx.addInitScript(() => { // Safari's share sheet: record what would be handed to "Save Image"
  window.__shared = []
  navigator.canShare = (d) => !!d?.files?.length
  navigator.share = async (d) => { window.__shared.push(d.files.map((f) => f.name + '|' + f.type + '|' + f.size)) }
})
const p = await ctx.newPage(); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const cdp = await ctx.newCDPSession(p)
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
const drag = async (pts) => { await touch('touchStart', [pts[0]]); for (const q of pts.slice(1)) await touch('touchMove', [q]); await touch('touchEnd', []) }
const ready = (n) => p.waitForFunction((n) => window.__meebg.items.length >= n && window.__meebg.items.every((i) => i.status === 'done' || i.status === 'error'), n, { timeout: 300000 })
const box = () => p.locator('#cv').boundingBox()
const opaque = () => p.evaluate(() => { const i = window.__meebg.cur; let n = 0; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; for (let k = 3; k < d.length; k += 4) if (d[k] > 200) n++; return n })
const noOverflow = async (n) => check('no sideways scroll: ' + n, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
const reach = async (sel, n) => { // a person can scroll to it and it fits on the screen width
  const l = p.locator(sel).first(); if (!(await l.isVisible())) { check('reachable: ' + n, false, 'hidden'); return }
  await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox()
  check('reachable: ' + n, !!r && r.width > 20 && r.height > 20 && r.x >= -1 && r.x + r.width <= 391, r ? `${Math.round(r.x)}..${Math.round(r.x + r.width)} h${Math.round(r.height)}` : 'no box')
}

await p.goto('http://localhost:4174/'); await p.waitForTimeout(1200)
check('crossOriginIsolated', await p.evaluate(() => crossOriginIsolated))
await noOverflow('home')
await p.screenshot({ path: 'shots/ph-home.png' })
// 1. pick a photo the way an iPhone does: portrait shot stored landscape with an EXIF turn, 12 MP
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.tap('#heroPick')])
const t0 = Date.now(); await fc.setFiles(`${A}/iphone-portrait-exif6.jpg`); await ready(1)
const it = await p.evaluate(() => { const i = window.__meebg.cur; return { w: i.w, h: i.h, st: i.status } })
console.log('cutout on phone viewport', Date.now() - t0, 'ms', JSON.stringify(it))
check('photo opens and is cut out', it.st === 'done')
check('EXIF rotation applied (portrait)', it.h > it.w, `${it.w}x${it.h}`)
check('phone copy is capped at 2200 px', Math.max(it.w, it.h) <= 2200)
check('"Max detail" is not offered on a phone', await p.evaluate(() => document.getElementById('maxopt').hidden))
await p.waitForTimeout(600); await p.screenshot({ path: 'shots/ph-editor.png' }); await noOverflow('editor')
// 2. every control reachable by touch
for (const [s, n] of [['#theme', 'theme'], ['#add', 'add images'], ['[data-tool=move]', 'Move'], ['[data-tool=brush]', 'Brush'], ['[data-tool=magic]', 'Magic'], ['[data-tool=lasso]', 'Lasso'], ['[data-tool=pick]', 'Pick colour'], ['[data-tool=pan]', 'Pan'], ['#undo', 'Undo'], ['#redo', 'Redo'], ['#orig', 'Original'], ['#zoom', 'Zoom']]) await reach(s, n)
await p.evaluate(() => scrollTo(0, 0))
// 3. background tab by touch
for (const k of ['color', 'gradient', 'blur', 'none']) { await p.tap(`#bgkind [data-k=${k}]`); check('background kind ' + k, await p.evaluate((k) => window.__meebg.cur.bg.kind === k, k)) }
await p.tap('#bgkind [data-k=color]')
await p.fill('#code', '#0ea5e9'); await p.press('#code', 'Enter'); check('colour code on phone', await p.evaluate(() => window.__meebg.cur.bg.color) === '#0ea5e9')
await reach('#groups .sw button', 'palette swatch'); await p.locator('#groups .sw button').nth(3).tap(); check('swatch tap', await p.evaluate(() => window.__meebg.cur.bg.color) !== '#0ea5e9')
await p.tap('#pin'); check('pin colour', JSON.parse(await p.evaluate(() => localStorage.getItem('meebg-pins') ?? '[]')).length === 1)
await p.setInputFiles('#bgfile', `${A}/bgpic.jpg`); await p.waitForTimeout(400)
check('background image loads', await p.evaluate(() => !!window.__meebg.cur.bg.img))
for (const s of ['#scale', '#rot', '#sh']) { await reach(s, 'slider ' + s) }
await p.tap('#flip'); check('flip', await p.evaluate(() => window.__meebg.cur.flip)); await p.tap('#resetpos'); check('reset position', await p.evaluate(() => !window.__meebg.cur.flip))
for (const a of ['1:1', '4:5', '9:16', '16:9', '7:9', 'orig']) { await p.locator(`#aspect [data-a="${a}"]`).tap(); check('shape ' + a, await p.evaluate((a) => window.__meebg.cur.aspect === a, a)) }
await p.screenshot({ path: 'shots/ph-bg.png' })
// 4. move + pinch by finger
await p.evaluate(() => scrollTo(0, 0)); await p.tap('[data-tool=move]'); const r = await box()
const cx = r.x + r.width / 2, cy = r.y + r.height / 2
const d0 = await p.evaluate(() => [window.__meebg.cur.dx, window.__meebg.cur.dy])
await drag([[cx, cy], [cx + 20, cy + 10], [cx + 50, cy + 30], [cx + 60, cy + 30]]); const d1 = await p.evaluate(() => [window.__meebg.cur.dx, window.__meebg.cur.dy])
check('drag moves the subject', Math.abs(d1[0] - d0[0]) > 0.02, JSON.stringify([d0, d1]))
const s0 = await p.evaluate(() => window.__meebg.cur.scale)
await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]); for (let k = 1; k <= 6; k++) await touch('touchMove', [[cx - 30 - k * 12, cy], [cx + 30 + k * 12, cy]]); await touch('touchEnd', [])
const s1 = await p.evaluate(() => window.__meebg.cur.scale); check('pinch resizes', s1 > s0 * 1.3, `${s0} -> ${s1}`)
await p.tap('#resetpos')
// 5. brush by finger removes a thin line only, undo, restore
await p.tap('[data-tool=brush]'); await p.waitForTimeout(300); const r2 = await box(); const before = await opaque()
await drag(Array.from({ length: 14 }, (_, k) => [r2.x + r2.width * (0.35 + k * 0.02), r2.y + r2.height * (0.45 + 0.03 * Math.sin(k / 2))]))
const after = await opaque(); check('finger brush removes a thin line', after < before && before - after < before * 0.04, `${before} -> ${after}`)
await p.screenshot({ path: 'shots/ph-brush.png' })
await p.tap('#undo'); check('undo', await opaque() === before)
await p.tap('#redo'); check('redo', await opaque() === after); await p.tap('#undo')
await p.tap('#mode [data-m=restore]'); await p.tap('#mode [data-m=erase]')
for (const s of ['8', '22', '60', '140']) { await p.locator(`#bpre [data-s="${s}"]`).tap(); check('brush size ' + s, await p.evaluate(() => document.getElementById('bsize').value) === s) }
await p.tap('[data-tool=magic]'); await p.tap('[data-tool=lasso]')
const mx = r2.x + r2.width * 0.5, my = r2.y + r2.height * 0.38, dd = r2.width * 0.1
await drag([[mx - dd, my - dd], [mx + dd, my - dd], [mx + dd, my + dd], [mx - dd, my + dd], [mx - dd, my - dd]])
check('lasso by finger removes', await opaque() < before); await p.tap('#undo'); check('lasso undo', await opaque() === before)
await p.tap('[data-tool=pan]'); await p.tap('[data-tool=pick]'); await p.tap('[data-tool=move]')
// 6. edges tab, then download tab
await p.locator('#tabs [data-tab=edge]').scrollIntoViewIfNeeded(); await p.tap('#tabs [data-tab=edge]')
for (const s of ['#detail', '#shift', '#soft', '#solid']) await reach(s, 'slider ' + s)
await p.tap('#resetmask'); await p.tap('#tabs [data-tab=out]')
await reach('#dl', 'download button'); await reach('#dlall', 'download all'); await reach('#maxside', 'size select')
await p.screenshot({ path: 'shots/ph-download.png' })
for (const f of ['png', 'jpg']) { await p.tap(`#fmt [data-f=${f}]`); await p.tap('#dl'); await p.waitForTimeout(800) }
const shared = await p.evaluate(() => window.__shared)
check('iPhone download goes to the share sheet (Save Image)', shared.length === 2, JSON.stringify(shared))
check('shared files are real images', shared.length === 2 && shared.every((s) => /\|image\/(png|jpeg)\|\d{4,}/.test(s[0])))
// 7. bad file, giant photo, several photos at once
await p.evaluate(() => scrollTo(0, 0))
await p.setInputFiles('#file', `${A}/fake.heic`); await p.waitForTimeout(500)
check('unreadable file gives a message', await p.locator('.toast').count() > 0, await p.locator('.toast').first().textContent().catch(() => ''))
const t1 = Date.now(); await p.setInputFiles('#file', [`${A}/big24mp.jpg`]); await ready(2)
const big = await p.evaluate(() => { const i = window.__meebg.items[1]; return { w: i.w, h: i.h, st: i.status } }); console.log('24 MP photo', Date.now() - t1, 'ms', JSON.stringify(big))
check('24 megapixel photo is cut out', big.st === 'done' && Math.max(big.w, big.h) <= 2200, JSON.stringify(big))
await p.setInputFiles('#file', ['samples/coffee.jpg', 'samples/chelsea.jpg']); await ready(4)
check('four photos open together', await p.evaluate(() => window.__meebg.items.length === 4 && window.__meebg.items.every((i) => i.status === 'done')))
await p.locator('.thumb').nth(1).tap(); check('thumbnail tap switches photo', await p.evaluate(() => window.__meebg.cur === window.__meebg.items[1]))
await p.locator('#tabs [data-tab=bg]').tap(); await p.locator('#bgall').scrollIntoViewIfNeeded(); await p.tap('#bgall')
await p.screenshot({ path: 'shots/ph-four.png' })
await p.locator('#tabs [data-tab=out]').tap(); await p.tap('#dlall'); await p.waitForTimeout(2500)
await noOverflow('after all that')
console.log('console errors:', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await b.close(); srv.kill(); process.exit(fails || errs.length ? 1 : 0)
