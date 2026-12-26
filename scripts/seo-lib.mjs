import fs from 'node:fs'
import { PAGES, HOME_FAQ } from './seo-pages.mjs'
export const SITE = (process.env.SITE_URL || 'https://meebg.meeket.in').replace(/\/$/, '') // PLACEHOLDER until the domain is published
const apps = JSON.parse(fs.readFileSync(new URL('../src/apps.json', import.meta.url), 'utf8'))
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`
const faqLd = (faq) => ({ '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
const howtoLd = (name, steps) => ({ '@type': 'HowTo', name, step: steps.map((t, i) => ({ '@type': 'HowToStep', position: i + 1, text: t })) })
const app = () => ({
  '@type': 'SoftwareApplication', name: 'MeeBG', url: SITE + '/', applicationCategory: 'MultimediaApplication', operatingSystem: 'Any, in a web browser',
  description: 'Free online background remover. Fine hair and edge detail, any colour, gradient or image behind the subject, brush touch-ups, batch upload. Runs in the browser, so photos are never uploaded.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: SITE + '/og-image.png', browserRequirements: 'Requires JavaScript and WebAssembly',
  featureList: ['Remove image background free', 'Transparent PNG export', 'Change background colour, gradient or image', 'Brush, magic and lasso touch-up tools', 'Colour palette with eyedropper and pinned colours', 'Batch upload', 'No upload, no watermark, no sign-up'],
})
export const homeJsonLd = () => ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', name: 'MeeBG', url: SITE + '/' }, app(), faqLd(HOME_FAQ), howtoLd('How to remove the background from an image', PAGES[0].steps)] })
export const homeFaqHtml = () => HOME_FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      ')
export const useCasesHtml = () => PAGES.map((p) => `<a class="uc" href="/${p.slug}"><b>${esc(p.nav)}</b><span>${esc(p.desc.split('. ')[0])}.</span></a>`).join('\n      ')
export const appLinks = () => apps.map((a) => (a.live ? `<li><a href="${a.url}" rel="noopener">${esc(a.name)}</a> <small>${esc(a.blurb)}</small></li>` : `<li><span>${esc(a.name)}</span> <small>${esc(a.blurb)} (soon)</small></li>`)).join('')
const nav = () => PAGES.map((p) => `<a href="/${p.slug}">${esc(p.nav)}</a>`).join('')

export function renderPage(p, date) {
  const url = `${SITE}/${p.slug}`, related = p.related.map((s) => PAGES.find((x) => x.slug === s))
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'MeeBG', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: p.nav, item: url }] }
  const web = { '@type': 'WebPage', name: p.title, url, description: p.desc, dateModified: date, isPartOf: { '@type': 'WebSite', name: 'MeeBG', url: SITE + '/' }, about: { '@type': 'SoftwareApplication', name: 'MeeBG', url: SITE + '/' } }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="MeeBG"><meta property="og:title" content="${esc(p.title)}"><meta property="og:description" content="${esc(p.desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(p.title)}"><meta name="twitter:description" content="${esc(p.desc)}"><meta name="twitter:image" content="${SITE}/og-image.png">
<meta name="theme-color" content="#0a0f1e">
<link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/seo.css"><script src="/analytics.js" defer></script><script src="/acct.js" defer></script>
${ld({ '@context': 'https://schema.org', '@graph': [crumbs, web, howtoLd(p.howto, p.steps), faqLd(p.faq)] })}
</head>
<body>
<header class="bar"><a class="brand" href="/"><img src="/logo.svg" width="28" height="28" alt="">MeeBG</a><nav aria-label="Tools">${nav()}</nav><a class="acct" data-acct href="/account">Sign in</a><a class="cta sm" href="/?preset=${p.preset}">Open editor</a></header>
<main>
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">MeeBG</a> / <span>${esc(p.nav)}</span></nav>
<article>
<h1>${esc(p.h1)}</h1>
<p class="lead">${esc(p.lead)}</p>
<p><a class="cta" href="/?preset=${p.preset}">Choose a photo</a> <span class="mut">Free, no sign-up, no watermark</span></p>
<h2>${esc(p.howto)}</h2>
<ol>${p.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
${p.sections.map(([h, t]) => `<h2>${esc(h)}</h2>\n<p>${esc(t)}</p>`).join('\n')}
<h2>Questions</h2>
<div class="faq">${p.faq.map(([q, a]) => `<details open><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
<h2>More tools</h2>
<div class="rel">${related.map((r) => `<a href="/${r.slug}"><b>${esc(r.nav)}</b><span>${esc(r.h1)}</span></a>`).join('')}<a href="/"><b>MeeBG editor</b><span>Remove a background now</span></a></div>
</article>
</main>
<footer><div class="fw"><div><a class="brand" href="/"><img src="/logo.svg" width="24" height="24" alt="">MeeBG</a><p>Developed by <a href="https://linkedin.com/in/meeketank" rel="noopener">Meeket Tank</a>. Photos are processed on your device and never uploaded.</p></div><div><h3>MeeBuilds Applications</h3><ul>${appLinks()}</ul></div></div><p class="fl"><a href="/privacy">Privacy</a> &middot; <a href="/terms">Terms</a> &middot; <a href="/account">MeeBuilds account</a></p></footer>
</body>
</html>
`
}

export const sitemap = (date) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}/</loc><lastmod>${date}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
${PAGES.map((p) => `<url><loc>${SITE}/${p.slug}</loc><lastmod>${date}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`).join('\n')}
<url><loc>${SITE}/privacy</loc><lastmod>${date}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
<url><loc>${SITE}/terms</loc><lastmod>${date}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
</urlset>
`
export const robots = () => `User-agent: *\nAllow: /\nDisallow: /imgly/\nDisallow: /account\n\nSitemap: ${SITE}/sitemap.xml\n`
export const manifest = () => JSON.stringify({ name: 'MeeBG: free background remover', short_name: 'MeeBG', description: 'Remove image backgrounds in your browser. Free, private, no watermark.', start_url: '/', display: 'standalone', background_color: '#0a0f1e', theme_color: '#2563eb', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] })
