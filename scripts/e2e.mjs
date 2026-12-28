// Headless browser check on real sample photos. Run after `npm run build`: node scripts/e2e.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const req = createRequire(import.meta.url)
let chromium
try { ({ chromium } = req('playwright')) } catch { ({ chromium } = createRequire(process.env.PW_ROOT + '/')('playwright')) } // set PW_ROOT to a global node_modules
const srv = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 2500))
const b = await chromium.launch(); const errs = []; let fails = 0
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', name, extra) }
const run = async (vp, fn) => {
  const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 })
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto('http://localhost:4173/'); await fn(p); await p.close()
}
const ready = (p, n) => p.waitForFunction((n) => window.__meebg.items.length >= n && window.__meebg.items.every((i) => i.status === 'done' || i.status === 'error'), n, { timeout: 240000 })
const opaque = (p) => p.evaluate(() => { const i = window.__meebg.cur; let n = 0; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; for (let k = 3; k < d.length; k += 4) if (d[k] > 200) n++; return n })
const at = async (p, fx, fy) => { const r = await p.locator('#cv').boundingBox(); return [r.x + r.width * fx, r.y + r.height * fy] }
await run({ width: 1366, height: 820 }, async (p) => {
  await p.waitForTimeout(1200); await p.screenshot({ path: 'shots/h1-home.png' })
  for (const y of [700, 1400, 99999]) { await p.evaluate((y) => scrollTo(0, y), y); await p.waitForTimeout(900); if (y === 700) await p.screenshot({ path: 'shots/h3-features.png' }) }
  await p.screenshot({ path: 'shots/h2-footer.png' }); await p.evaluate(() => scrollTo(0, 0))
  const foot = await p.evaluate(() => [...document.querySelectorAll('#appsNav li')].map((l) => l.textContent.trim().split(/\s/)[0] + (l.querySelector('a') ? ':link' : ':soon')))
  check('footer lists eleven apps', foot.length === 11, foot.join(' '))
  check('crossOriginIsolated', await p.evaluate(() => crossOriginIsolated))
  const t0 = Date.now()
  await p.setInputFiles('#file', ['samples/flowerpot.jpg', 'samples/chelsea.jpg', 'samples/coffee.jpg'])
  await ready(p, 3); console.log('3 cutouts in', Date.now() - t0, 'ms')
  check('app view opens', await p.evaluate(() => document.body.dataset.view) === 'app')
  check('all cutouts done', (await p.evaluate(() => window.__meebg.items.map((i) => i.status))).every((s) => s === 'done'))
  await p.waitForTimeout(800); await p.screenshot({ path: 'shots/1-cutout.png' })
  for (const [k, n] of [[0, 'flowerpot'], [1, 'chelsea'], [2, 'coffee']]) { await p.locator('.thumb').nth(k).click(); await p.click('#bgkind [data-k=color]'); await p.fill('#code', '#2f6f6a'); await p.press('#code', 'Enter'); await p.screenshot({ path: `shots/cut-${n}.png` }) }
  await p.locator('.thumb').nth(0).click()
  // colour code, named colour, bad code, pin, from-photo palette
  await p.fill('#code', 'rgb(200, 30, 60)'); await p.press('#code', 'Enter')
  check('rgb code applies', await p.evaluate(() => window.__meebg.cur.bg.color) === '#c81e3c')
  await p.fill('#code', 'teal'); await p.press('#code', 'Enter'); check('named colour applies', await p.evaluate(() => window.__meebg.cur.bg.color) === '#008080')
  await p.fill('#code', 'zzz'); await p.press('#code', 'Enter'); check('bad code flagged', await p.evaluate(() => document.getElementById('code').classList.contains('bad')))
  await p.fill('#code', '#d9e4f5'); await p.press('#code', 'Enter'); await p.click('#pin')
  check('pin saved', (await p.evaluate(() => localStorage.getItem('meebg-pins'))).includes('#d9e4f5'))
  check('palette from photo', await p.locator('#fromPhoto button').count() >= 3)
  await p.click('#groups .sw button:nth-child(1)'); await p.screenshot({ path: 'shots/2-palette.png' })
  // pick colour from the photo
  await p.click('[data-tool=pick]'); const [px, py] = await at(p, 0.5, 0.3); await p.mouse.click(px, py)
  const picked = await p.evaluate(() => window.__meebg.cur.bg.color); check('pick from photo', /^#[0-9a-f]{6}$/.test(picked) && picked !== '#ffffff', picked)
  check('pick returns to move', await p.evaluate(() => document.querySelector('[data-tool=move]').classList.contains('on')))
  await p.click('#bgkind [data-k=gradient]'); await p.click('#ctarget [data-t=c2]'); await p.fill('#code', '#f59e0b'); await p.press('#code', 'Enter')
  check('gradient end colour', await p.evaluate(() => window.__meebg.cur.bg.c2) === '#f59e0b'); await p.screenshot({ path: 'shots/3-gradient.png' })
  await p.setInputFiles('#bgfile', 'samples/coffee.jpg'); await p.waitForTimeout(300)
  await p.fill('#scale', '70'); await p.dispatchEvent('#scale', 'input'); await p.fill('#sh', '60'); await p.dispatchEvent('#sh', 'input'); await p.click('#aspect [data-a="4:5"]'); await p.screenshot({ path: 'shots/4-style.png' })
  await p.click('#aspect [data-a=orig]')
  // brush remove / undo / restore (works even though the subject was resized: edit view is identity)
  await p.click('[data-tool=brush]'); const before = await opaque(p)
  let x, y
  await p.click('#bpre [data-s="22"]'); await p.screenshot({ path: 'shots/5a-brush-ready.png' })
  for (let i = 0; i <= 24; i++) { [x, y] = await at(p, 0.3 + i * 0.012, 0.4 + 0.05 * Math.sin(i / 2.5)); if (i === 0) { await p.mouse.move(x, y); await p.mouse.down() } else await p.mouse.move(x, y, { steps: 3 }) }
  await p.screenshot({ path: 'shots/5b-brush-stroke.png' }); await p.mouse.up()
  const after = await opaque(p); check('small brush removes a thin line, not a block', after < before && before - after < before * 0.03, `${before} -> ${after}`)
  await p.click('#undo'); check('undo', await opaque(p) === before)
  // magic remove then restore
  await p.click('[data-tool=magic]'); [x, y] = await at(p, 0.5, 0.75); await p.mouse.click(x, y)
  const m1 = await opaque(p); check('magic removes a colour region', m1 < before, `${before} -> ${m1}`); await p.screenshot({ path: 'shots/5-magic.png' })
  await p.click('#mode [data-m=restore]'); await p.mouse.click(x, y); const m2 = await opaque(p); check('magic restores', m2 >= before * 0.998, `${m1} -> ${m2}`)
  // lasso remove
  await p.click('#mode [data-m=erase]'); await p.click('[data-tool=lasso]'); const b0 = await opaque(p)
  const pts = [0.5, 0.52, 0.58, 0.62, 0.6, 0.52, 0.42, 0.38, 0.4, 0.46].map((v, i) => [0.3 + 0.25 * Math.cos(i * 0.63) * 0.9 + 0.1, 0.35 + 0.12 * Math.sin(i * 0.63)])
  const [sx, sy] = await at(p, ...pts[0]); await p.mouse.move(sx, sy); await p.mouse.down()
  for (const q of [...pts.slice(1), pts[0]]) { const [qx, qy] = await at(p, ...q); await p.mouse.move(qx, qy, { steps: 6 }) }
  await p.screenshot({ path: 'shots/6-lasso.png' }); await p.mouse.up()
  const b1 = await opaque(p); check('lasso removes', b1 < b0, `${b0} -> ${b1}`); await p.screenshot({ path: 'shots/7-lasso-done.png' })
  await p.click('#undo'); check('undo lasso', await opaque(p) === b0)
  await p.click('[data-tool=move]'); await p.click('#tabs [data-tab=edge]')
  const s0 = await p.evaluate(() => { const i = window.__meebg.cur; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; let n = 0; for (let k = 3; k < d.length; k += 4) n += d[k]; return n })
  await p.fill('#solid', '80'); await p.dispatchEvent('#solid', 'input'); await p.waitForTimeout(600)
  const s1 = await p.evaluate(() => { const i = window.__meebg.cur; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; let n = 0; for (let k = 3; k < d.length; k += 4) n += d[k]; return n })
  check('fill see-through adds opacity', s1 > s0, `${s0} -> ${s1}`); await p.fill('#solid', '0'); await p.dispatchEvent('#solid', 'input');
  await p.fill('#shift', '-3'); await p.dispatchEvent('#shift', 'input'); await p.fill('#soft', '2'); await p.dispatchEvent('#soft', 'input'); await p.waitForTimeout(600)
  await p.screenshot({ path: 'shots/8-edges.png' })
  await p.click('#tabs [data-tab=out]')
  for (const f of ['png', 'jpg', 'webp']) { await p.click(`#fmt [data-f=${f}]`); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#dl')]); await d.saveAs(`shots/out-${f}.${f}`); check('download ' + f, d.suggestedFilename().endsWith('.' + f)) }
  await p.click('.top .brand'); check('logo returns home', await p.evaluate(() => document.body.dataset.view) === 'home')
})
await run({ width: 390, height: 844 }, async (p) => {
  await p.waitForTimeout(1200); await p.screenshot({ path: 'shots/p0-home.png' })
  await p.setInputFiles('#file', 'samples/flowerpot.jpg'); await ready(p, 1)
  await p.click('#bgkind [data-k=gradient]'); await p.screenshot({ path: 'shots/p1-editor.png' })
  await p.click('[data-tool=magic]'); await p.waitForTimeout(400); await p.screenshot({ path: 'shots/p2-tools.png' })
  check('no horizontal overflow on phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
})
await run({ width: 390, height: 844 }, async (p) => { await p.evaluate(() => scrollTo(0, 99999)); await p.waitForTimeout(1000); await p.screenshot({ path: 'shots/p3-footer.png' }) })
await run({ width: 1100, height: 800 }, async (p) => {
  const slugs = (await p.evaluate(() => [...document.querySelectorAll('.uc')].map((a) => a.getAttribute('href').slice(1))))
  check('home links to the use-case pages', slugs.length >= 8, slugs.length)
  const sm = await (await p.request.get('http://localhost:4173/sitemap.xml')).text(); check('sitemap served', sm.includes('<urlset') && slugs.every((s) => sm.includes('/' + s + '<')))
  check('robots blocks model files', (await (await p.request.get('http://localhost:4173/robots.txt')).text()).includes('Disallow: /imgly/'))
  const bad = []
  for (const s of slugs) { const r = await p.request.get(`http://localhost:4173/${s}.html`); const t = await r.text(); if (r.status() !== 200 || !t.includes('<h1>') || !t.includes('application/ld+json')) bad.push(s) }
  check('every guide page loads with h1 and structured data', bad.length === 0, bad.join(','))
  await p.goto('http://localhost:4173/passport-photo-background.html'); await p.screenshot({ path: 'shots/s1-guide.png' })
  await p.click('a.cta:not(.sm)'); await p.waitForURL(/preset=passport/)
  await p.setInputFiles('#file', 'samples/flowerpot.jpg'); await ready(p, 1)
  check('passport preset applies shape and white background', await p.evaluate(() => { const i = window.__meebg.cur; return i.aspect === '7:9' && i.bg.color === '#ffffff' && i.bg.kind === 'color' }))
  await p.waitForTimeout(500); await p.screenshot({ path: 'shots/s2-passport-preset.png' })
})
console.log('console errors:', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await b.close(); srv.kill(); process.exit(fails || errs.length ? 1 : 0)
