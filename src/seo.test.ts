import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS data module
import { PAGES, HOME_FAQ } from '../scripts/seo-pages.mjs'
// @ts-expect-error plain JS module
import { renderPage, sitemap, robots, homeJsonLd } from '../scripts/seo-lib.mjs'

describe('seo pages', () => {
  it('has unique slugs, titles and descriptions of a good length', () => {
    const slugs = new Set(PAGES.map((p: { slug: string }) => p.slug)), titles = new Set(PAGES.map((p: { title: string }) => p.title))
    expect(slugs.size).toBe(PAGES.length); expect(titles.size).toBe(PAGES.length)
    for (const p of PAGES) {
      expect(p.title.length, p.slug + ' title').toBeLessThanOrEqual(62)
      expect(p.desc.length, p.slug + ' description').toBeGreaterThanOrEqual(100); expect(p.desc.length, p.slug + ' description').toBeLessThanOrEqual(160)
      expect(p.related.every((r: string) => slugs.has(r)), p.slug + ' related links').toBe(true)
      expect(p.faq.length).toBeGreaterThan(1); expect(p.steps.length).toBeGreaterThan(2)
    }
  })
  it('renders valid structured data, one h1, a canonical and no em-dashes', () => {
    for (const p of PAGES) {
      const html = renderPage(p, '2026-01-01')
      expect(html.match(/<h1>/g)?.length).toBe(1); expect(html).toContain(`<link rel="canonical" href="https://`)
      for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) expect(() => JSON.parse(m[1])).not.toThrow()
      expect(html).not.toMatch(/[\u2014\u2013]/)
    }
  })
  it('lists every page in the sitemap and blocks the model files in robots.txt', () => {
    const s = sitemap('2026-01-01')
    for (const p of PAGES) expect(s).toContain(`/${p.slug}</loc>`)
    expect(robots()).toContain('Disallow: /imgly/'); expect(robots()).toContain('Sitemap:')
  })
  it('home structured data parses and has the faq', () => {
    const j = JSON.parse(homeJsonLd().replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''))
    expect(j['@graph'].some((n: { '@type': string }) => n['@type'] === 'FAQPage')).toBe(true); expect(HOME_FAQ.length).toBeGreaterThan(3)
  })
})
