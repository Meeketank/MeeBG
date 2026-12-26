// MeeGroup account page, policies and app links. Run after `npm run build`: node scripts/e2e-account.mjs
// Real Google sign-in cannot be tested headlessly: this checks everything around it (headers, states, links, pages).
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const req = createRequire(import.meta.url)
let pw
try { pw = req('playwright') } catch { pw = createRequire(process.env.PW_ROOT + '/')('playwright') }
const srv = spawn('npx', ['vite', 'preview', '--port', '4176', '--strictPort'], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500))
const b = await pw.chromium.launch(); let fails = 0
const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x) }
const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }), p = await ctx.newPage(), errs = []
p.on('pageerror', (e) => errs.push(String(e)))
const O = 'http://localhost:4176'
const home = await p.goto(O + '/'); await p.waitForTimeout(800)
check('editor page is cross-origin isolated (threads)', await p.evaluate(() => crossOriginIsolated))
check('home header has a Sign in link to /account', (await p.locator('.hnav [data-acct]').getAttribute('href')) === '/account' && (await p.locator('.hnav [data-acct]').textContent()) === 'Sign in')
const names = await p.$$eval('#appsNav li', (l) => l.map((x) => x.textContent.trim()))
for (const n of ['MeeBI', 'MeeForms', 'MeeSite', 'MeeCut', 'MeePDF', 'MeeBG', 'MeeDwell']) check('footer lists ' + n, names.some((t) => t.startsWith(n)))
check('MeeVE no longer shown', !names.some((t) => t.startsWith('MeeVE')))
const hrefs = await p.$$eval('#appsNav a', (l) => l.map((a) => a.href))
check('MeeCut links to meecut.meeket.in', hrefs.includes('https://meecut.meeket.in/'))
check('MeeDwell is "soon", not a link', !hrefs.some((h) => h.includes('meedwell')) && names.some((t) => t.startsWith('MeeDwell') && t.includes('soon')))
await p.evaluate(() => localStorage.setItem('meegroup-hint', JSON.stringify({ name: 'Asha Rao' }))); await p.reload(); await p.waitForTimeout(500)
check('signed-in hint shows first name on the buttons', (await p.locator('.hnav [data-acct]').textContent()) === 'Asha')
await p.evaluate(() => localStorage.removeItem('meegroup-hint'))
for (const [u, t] of [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Use']]) { await p.goto(O + u); check(u + ' loads', (await p.locator('h1').textContent()) === t); check(u + ' has no em-dash', !(await p.content()).includes('\u2014')) }
await p.goto(O + '/account'); await p.waitForTimeout(1500)
check('account page is NOT isolated (so Google popup can open)', !(await p.evaluate(() => crossOriginIsolated)))
const r = await fetch(O + '/account'); check('account served without COOP/COEP headers', !r.headers.get('cross-origin-opener-policy') && !r.headers.get('cross-origin-embedder-policy'))
const r2 = await fetch(O + '/'); check('editor still served with COOP/COEP', r2.headers.get('cross-origin-opener-policy') === 'same-origin' && r2.headers.get('cross-origin-embedder-policy') === 'require-corp')
await p.waitForSelector('#signin:visible', { timeout: 15000 }).catch(() => {}); check('signed-out state shows Continue with Google', await p.locator('#signin').isVisible())
check('account page lists all seven apps', (await p.locator('#apps li').count()) === 7)
await p.setViewportSize({ width: 375, height: 700 }); check('no sideways scroll on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
await p.screenshot({ path: 'shots/account.png' })
console.log('page errors:', errs.length ? errs : 'none'); console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
await b.close(); srv.kill(); process.exit(fails || errs.length ? 1 : 0)
