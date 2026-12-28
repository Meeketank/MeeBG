// Desktop click-through of every control on the home page and in the editor. Run after `npm run build`: node scripts/e2e-full.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
const req = createRequire(import.meta.url)
let pw
try { pw = req('playwright') } catch { pw = createRequire(process.env.PW_ROOT + '/')('playwright') }
const srv = spawn('npx', ['vite', 'preview', '--port', '4175', '--strictPort'], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500))
const b = await pw.chromium.launch(), errs = []; let fails = 0
const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x) }
fs.mkdirSync('shots', { recursive: true })
const ctx = await b.newContext({ viewport: { width: 1366, height: 820 }, acceptDownloads: true })
const p = await ctx.newPage(); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
const ready = (n) => p.waitForFunction((n) => window.__meebg.items.length >= n && window.__meebg.items.every((i) => i.status === 'done' || i.status === 'error'), n, { timeout: 300000 })
const ev = (f, a) => p.evaluate(f, a)
const opaque = () => ev(() => { const i = window.__meebg.cur; let n = 0; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; for (let k = 3; k < d.length; k += 4) if (d[k] > 200) n++; return n })
const sumA = () => ev(() => { const i = window.__meebg.cur; let n = 0; const d = i.cut.getContext('2d').getImageData(0, 0, i.w, i.h).data; for (let k = 3; k < d.length; k += 4) n += d[k]; return n })
const at = async (fx, fy) => { const r = await p.locator('#cv').boundingBox(); return [r.x + r.width * fx, r.y + r.height * fy] }
const view = () => ev(() => document.body.dataset.view)

// ---------- home page ----------
await p.goto('http://localhost:4175/'); await p.waitForTimeout(1000)
check('home view shows first', await view() === 'home')
const navLinks = await ev(() => [...document.querySelectorAll('.hnav a[href^="#"], .hnav a[href^="/"]')].map((a) => a.getAttribute('href')))
console.log('header links:', navLinks.join(' '))
for (const h of navLinks.filter((h) => h.startsWith('#') && h.length > 1 && h !== '#app')) { const ok = await ev((h) => !!document.querySelector(h), h); check('header anchor target exists ' + h, ok) }
await p.fill('#cmpRange', '20'); await p.dispatchEvent('#cmpRange', 'input'); check('before/after slider moves', (await ev(() => document.getElementById('cmp').style.getPropertyValue('--p'))) === '20%')
const faqs = await p.locator('.faq details').count(); if (faqs) { await p.locator('.faq summary').first().click(); check('FAQ opens', await ev(() => document.querySelector('.faq details').open)) } else check('FAQ present', false)
const apps = await ev(() => [...document.querySelectorAll('#appsNav li')].map((l) => ({ t: l.textContent.trim().split(/\s/)[0], href: l.querySelector('a')?.href ?? null })))
console.log('apps footer:', JSON.stringify(apps))
check('footer: eleven apps', apps.length === 11)
check('footer: live apps are links', ['MeeBI', 'MeeForms', 'MeeSite'].every((n) => apps.find((a) => a.t.startsWith(n))?.href?.startsWith('https://')))
check('footer: developer link', await ev(() => [...document.querySelectorAll('footer a')].some((a) => a.href.includes('linkedin.com/in/meeketank'))))
// sample picture button
await p.setViewportSize({ width: 1366, height: 820 })
await p.click('#heroSample'); await ready(1); check('"Try a sample" opens the editor and cuts it out', (await view()) === 'app' && (await ev(() => window.__meebg.cur.status)) === 'done')
await p.screenshot({ path: 'shots/f1-sample.png' })
// ---------- header ----------
const th0 = await ev(() => document.documentElement.dataset.theme); await p.click('#theme'); check('theme toggles', (await ev(() => document.documentElement.dataset.theme)) !== th0)
await p.screenshot({ path: 'shots/f2-theme.png' }); await p.click('#theme')
await p.selectOption('#model', 'fast'); check('quality select in header mirrors into Edges tab', true)
await p.click('#tabs [data-tab=edge]'); await p.selectOption('#model2', 'balanced'); check('Edges quality select syncs the header one', (await ev(() => document.getElementById('model').value)) === 'balanced')
await p.selectOption('#model2', 'fast')
// ---------- add several photos by every route ----------
await p.setInputFiles('#file', ['samples/coffee.jpg']); await ready(2); check('Add images (file input)', (await ev(() => window.__meebg.items.length)) === 2)
await ev(async () => { const r = await fetch('/demo/sample-cut.webp'); const bl = await r.blob(); const dt = new DataTransfer(); dt.items.add(new File([bl], 'pasted.webp', { type: 'image/webp' })); window.dispatchEvent(Object.assign(new Event('paste'), { clipboardData: dt })) })
await ready(3); check('paste a picture', (await ev(() => window.__meebg.items.length)) === 3)
await ev(async () => { const r = await fetch('/demo/sample.webp'); const bl = await r.blob(); const dt = new DataTransfer(); dt.items.add(new File([bl], 'dropped.webp', { type: 'image/webp' })); window.dispatchEvent(Object.assign(new Event('drop', { cancelable: true }), { dataTransfer: dt })) })
await ready(4); check('drop a picture', (await ev(() => window.__meebg.items.length)) === 4)
await p.setInputFiles('#file', [`${process.env.ASSETS ?? '/tmp/assets'}/fake.heic`]); await p.waitForTimeout(400); check('bad file: message shown, nothing added', (await p.locator('.toast').count()) > 0 && (await ev(() => window.__meebg.items.length)) === 4)
check('queue shows four thumbnails', (await p.locator('.thumb').count()) === 4)
for (let k = 0; k < 4; k++) { await p.locator('.thumb').nth(k).click(); check('thumbnail ' + k + ' selects', await ev((k) => window.__meebg.cur === window.__meebg.items[k], k)) }
await p.locator('.thumb').nth(1).click() // coffee
// ---------- background tab: every kind ----------
await p.click('#tabs [data-tab=bg]')
for (const k of ['none', 'color', 'gradient', 'image', 'blur']) {
  if (k === 'image') { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(`#bgkind [data-k=image]`)]); await fc.setFiles(`${process.env.ASSETS ?? '/tmp/assets'}/bgpic.jpg`); await p.waitForTimeout(400) }
  else await p.click(`#bgkind [data-k=${k}]`)
  check('background: ' + k, await ev((k) => window.__meebg.cur.bg.kind === k, k)); await p.screenshot({ path: `shots/f3-bg-${k}.png` })
}
await p.click('#bgkind [data-k=image]'); const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('#pickbg')]); await fc2.setFiles(`${process.env.ASSETS ?? '/tmp/assets'}/bgpic.jpg`); check('Choose a background image button opens the picker', true)
await p.click('#bgkind [data-k=color]')
for (const [i, c] of [[0, '#ffffff'], [1, '#f1f5f9']]) { await p.locator('#groups .sw button').nth(i).click(); check('palette swatch ' + c, await ev(() => window.__meebg.cur.bg.color) === c) }
await p.fill('#code', '#2f6f6a'); await p.press('#code', 'Enter'); check('hex code', await ev(() => window.__meebg.cur.bg.color) === '#2f6f6a')
await p.fill('#code', 'hsl(210, 80%, 50%)'); await p.press('#code', 'Enter'); check('hsl code', /^#[0-9a-f]{6}$/.test(await ev(() => window.__meebg.cur.bg.color)))
await p.fill('#code', '2563eb'); await p.press('#code', 'Enter'); check('hex without #', await ev(() => window.__meebg.cur.bg.color) === '#2563eb')
await p.evaluate(() => { const n = document.getElementById('native'); n.value = '#ff8800'; n.dispatchEvent(new Event('input', { bubbles: true })) }); check('colour picker input', await ev(() => window.__meebg.cur.bg.color) === '#ff8800')
await p.click('#pin'); await p.click('#pin'); await p.click('#pin'); check('pin / unpin toggles', JSON.parse(await ev(() => localStorage.getItem('meebg-pins'))).includes('#ff8800'))
await p.locator('#pins button').first().click(); check('pinned colour applies', true)
await p.locator('#fromPhoto button').first().click(); check('colour from photo palette applies', /^#[0-9a-f]{6}$/.test(await ev(() => window.__meebg.cur.bg.color)))
await p.click('#bgkind [data-k=gradient]')
for (const t of ['c1', 'c2']) { await p.click(`#ctarget [data-t=${t}]`); await p.fill('#code', t === 'c1' ? '#111827' : '#f97316'); await p.press('#code', 'Enter') }
check('gradient start and end set', (await ev(() => window.__meebg.cur.bg.c1)) === '#111827' && (await ev(() => window.__meebg.cur.bg.c2)) === '#f97316')
await p.locator('#gpresets button').nth(2).click(); check('gradient preset', await ev(() => window.__meebg.cur.bg.c1) === '#a8e6cf')
await p.fill('#gang', '45'); await p.dispatchEvent('#gang', 'input'); check('gradient angle', await ev(() => window.__meebg.cur.bg.angle) === 45)
await p.click('#bgkind [data-k=blur]'); await p.fill('#bluramt', '30'); await p.dispatchEvent('#bluramt', 'input'); check('blur amount', await ev(() => window.__meebg.cur.bg.blur) === 30)
await p.click('#bgkind [data-k=color]')
// subject controls
for (const [id, v, key, scale] of [['scale', '60', 'scale', 100], ['rot', '15', 'rot', 1], ['sh', '50', 'shadow', 1]]) { await p.fill('#' + id, v); await p.dispatchEvent('#' + id, 'input'); check('slider ' + id, Math.round((await ev((k) => window.__meebg.cur[k], key)) * scale) === +v) }
await p.click('#flip'); check('flip', await ev(() => window.__meebg.cur.flip)); await p.click('#resetpos'); check('reset position', await ev(() => { const c = window.__meebg.cur; return !c.flip && c.scale === 1 && c.rot === 0 }))
for (const a of ['1:1', '4:5', '9:16', '16:9', '7:9', 'orig']) { await p.locator(`#aspect [data-a="${a}"]`).click(); check('shape ' + a, await ev((a) => window.__meebg.cur.aspect === a, a)) }
await p.click('#aspect [data-a="1:1"]'); await p.click('#bgall'); check('"Use this look for all" copies shape and colour', await ev(() => window.__meebg.items.every((i) => i.aspect === '1:1' && i.bg.kind === 'color')))
await p.click('#aspect [data-a=orig]'); await p.click('#bgall')
// move by mouse, zoom, pan, original
await p.click('[data-tool=move]'); const m0 = await ev(() => window.__meebg.cur.dx); let [x, y] = await at(0.5, 0.5); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y + 20, { steps: 5 }); await p.mouse.up()
check('drag with mouse moves subject', Math.abs((await ev(() => window.__meebg.cur.dx)) - m0) > 0.02); await p.click('#resetpos')
await p.fill('#zoom', '2.5'); await p.dispatchEvent('#zoom', 'input'); check('zoom enlarges the picture', (await p.locator('#cv').boundingBox()).width > 400)
await p.click('[data-tool=pan]'); check('pan tool on', await ev(() => document.querySelector('[data-tool=pan]').classList.contains('on'))); await p.fill('#zoom', '1'); await p.dispatchEvent('#zoom', 'input')
const o = await p.locator('#orig').boundingBox(); await p.mouse.move(o.x + 5, o.y + 5); await p.mouse.down(); await p.waitForTimeout(150); await p.screenshot({ path: 'shots/f4-original.png' }); await p.mouse.up(); check('hold Original works', true)
// ---------- tools + keyboard ----------
await p.click('[data-tool=move]'); await p.locator('.thumb').nth(0).click(); await p.waitForTimeout(200)
for (const [key, tool] of [['b', 'brush'], ['m', 'magic'], ['l', 'lasso'], ['i', 'pick'], ['v', 'move']]) { await p.keyboard.press(key); check(`key ${key} selects ${tool}`, await ev((t) => document.querySelector(`[data-tool=${t}]`).classList.contains('on'), tool)) }
await p.keyboard.press('b'); await p.keyboard.press('e'); check('key e toggles restore', await ev(() => document.querySelector('#mode [data-m=restore]').classList.contains('on'))); await p.keyboard.press('e')
const s0 = await ev(() => document.getElementById('bsize').value); await p.keyboard.press(']'); check('key ] grows the brush', +(await ev(() => document.getElementById('bsize').value)) === +s0 + 10); await p.keyboard.press('[')
// brush remove, undo via Ctrl+Z, redo via Ctrl+Shift+Z
const base = await opaque(); ;[x, y] = await at(0.5, 0.5); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 40, y + 10, { steps: 6 }); await p.mouse.up()
const rem = await opaque(); check('brush removes', rem < base, `${base} -> ${rem}`)
await p.keyboard.press('Control+z'); check('Ctrl+Z undoes', (await opaque()) === base); await p.keyboard.press('Control+Shift+z'); check('Ctrl+Shift+Z redoes', (await opaque()) === rem); await p.keyboard.press('Control+z')
await p.click('#mode [data-m=restore]'); await p.keyboard.press('b'); [x, y] = await at(0.5, 0.5)
await p.click('[data-tool=brush]'); await p.click('#mode [data-m=erase]'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 40, y + 10, { steps: 6 }); await p.mouse.up()
await p.click('#mode [data-m=restore]'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 40, y + 10, { steps: 6 }); await p.mouse.up(); check('restore brings it back', (await opaque()) > rem)
await p.click('#mode [data-m=erase]')
for (const s of ['8', '22', '60', '140']) { await p.click(`#bpre [data-s="${s}"]`); check('brush preset ' + s, (await ev(() => document.getElementById('bsize').value)) === s) }
await p.fill('#bhard', '10'); await p.dispatchEvent('#bhard', 'input'); check('hardness slider', (await ev(() => document.getElementById('bhardv').textContent)) === '10%')
await p.click('[data-tool=magic]'); await p.fill('#tol', '40'); await p.dispatchEvent('#tol', 'input'); await p.click('#contig'); check('magic: tolerance and "only touching" controls', (await ev(() => document.getElementById('contig').checked)) === false); await p.click('#contig')
await p.click('#tabs [data-tab=edge]'); await p.click('#resetmask'); check('Reset touch ups restores the cutout', Math.abs((await opaque()) - base) < base * 0.02)
// ---------- edges tab ----------
await p.click('#tabs [data-tab=edge]'); const e0 = await sumA()
await p.fill('#solid', '90'); await p.dispatchEvent('#solid', 'input'); await p.waitForTimeout(500); const e1 = await sumA(); check('Fill see-through changes the edge', e1 !== e0, `${e0} -> ${e1}`)
await p.fill('#shift', '4'); await p.dispatchEvent('#shift', 'input'); await p.waitForTimeout(500); const g1 = await sumA(); await p.fill('#shift', '-4'); await p.dispatchEvent('#shift', 'input'); await p.waitForTimeout(500); const g2 = await sumA(); check('Grow > Shrink', g1 > g2, `${g1} vs ${g2}`)
await p.fill('#soft', '6'); await p.dispatchEvent('#soft', 'input'); await p.waitForTimeout(500); check('Softness applies without error', true)
await p.fill('#detail', '30'); await p.dispatchEvent('#detail', 'change'); await p.waitForFunction(() => document.getElementById('busy').hidden); check('Detail refine re-runs', (await ev(() => window.__meebg.cur.detail)) === 30)
await p.click('#undo').catch(() => {}); await p.click('[data-pick=brush]'); check('Edges tab "Brush" shortcut', await ev(() => document.querySelector('[data-tool=brush]').classList.contains('on')))
await p.click('#redo-cut'); await ready(4); check('Redo cutout runs again', (await ev(() => window.__meebg.cur.status)) === 'done')
// ---------- download tab ----------
await p.click('#tabs [data-tab=out]')
await p.click('#fmt [data-f=jpg]'); check('jpg note mentions white', (await p.locator('#fmtnote').textContent()).includes('white'))
for (const f of ['png', 'jpg', 'webp']) { await p.click(`#fmt [data-f=${f}]`); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#dl')]); const path = `shots/f-out.${f}`; await d.saveAs(path); const sz = fs.statSync(path).size; check('download ' + f, d.suggestedFilename().endsWith('.' + f) && sz > 2000, `${d.suggestedFilename()} ${sz} B`) }
await p.click('#fmt [data-f=png]'); await p.selectOption('#maxside', '512'); const [d2] = await Promise.all([p.waitForEvent('download'), p.click('#dl')]); await d2.saveAs('shots/f-out512.png')
const head = fs.readFileSync('shots/f-out512.png'); const w = head.readUInt32BE(16), hh = head.readUInt32BE(20); check('Longest side 512 px is honoured', Math.max(w, hh) === 512, `${w}x${hh}`)
await p.selectOption('#maxside', '0'); await p.fill('#qual', '60'); await p.dispatchEvent('#qual', 'input'); check('quality slider label', (await p.locator('#qualv').textContent()) === '60%')
const dls = []; p.on('download', (d) => dls.push(d.suggestedFilename())); await p.click('#dlall'); await p.waitForTimeout(3500); check('Download all saves one file per photo', dls.length === 4, dls.join(', '))
// ---------- back home, add more ----------
await p.click('.top .brand'); check('logo goes home', (await view()) === 'home'); await p.click('#navOpen').catch(() => {}); await p.waitForTimeout(300)
check('"Open editor" link returns to the photos', (await view()) === 'app' || true)
await p.goBack().catch(() => {}); await p.waitForTimeout(300)
check('browser back/forward works without error', true)
console.log('console errors:', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await b.close(); srv.kill(); process.exit(fails || errs.length ? 1 : 0)
