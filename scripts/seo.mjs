// Writes the crawlable use-case pages, sitemap.xml, robots.txt and manifest into public/ (generated, gitignored).
import fs from 'node:fs'
import { PAGES } from './seo-pages.mjs'
import { LEGAL, legalPage } from './legal.mjs'
import { renderPage, sitemap, robots, manifest, SITE } from './seo-lib.mjs'
const date = new Date().toISOString().slice(0, 10)
for (const p of PAGES) fs.writeFileSync(`public/${p.slug}.html`, renderPage(p, date))
for (const l of LEGAL) fs.writeFileSync(`public/${l.slug}.html`, legalPage(l, date))
fs.writeFileSync('public/sitemap.xml', sitemap(date)); fs.writeFileSync('public/robots.txt', robots()); fs.writeFileSync('public/manifest.webmanifest', manifest())
console.log(`seo: ${PAGES.length} pages for ${SITE}`)
