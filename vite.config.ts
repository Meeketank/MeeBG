import { defineConfig } from 'vite'
import { SITE, homeJsonLd, homeFaqHtml, useCasesHtml } from './scripts/seo-lib.mjs'
// Cross-origin isolation lets the model use several threads.
const iso = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
// Fills the SEO placeholders in index.html: canonical url, structured data, FAQ and use-case links.
const seo = { name: 'meebg-seo', transformIndexHtml: (html: string) => html.replaceAll('%SITE_URL%', SITE).replace('<!--JSONLD-->', homeJsonLd()).replace('<!--HOMEFAQ-->', homeFaqHtml()).replace('<!--USECASES-->', useCasesHtml()) }
export default defineConfig({ plugins: [seo], server: { headers: iso }, preview: { headers: iso }, build: { target: 'es2022' } })
