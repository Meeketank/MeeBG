import { defineConfig } from 'vite'
import { SITE, homeJsonLd, homeFaqHtml, useCasesHtml } from './scripts/seo-lib.mjs'
// Cross-origin isolation lets the model use several threads.
const iso = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
// Fills the SEO placeholders in index.html: canonical url, structured data, FAQ and use-case links.
const seo = { name: 'meebg-seo', transformIndexHtml: (html: string) => html.replaceAll('%SITE_URL%', SITE).replace('<!--JSONLD-->', homeJsonLd()).replace('<!--HOMEFAQ-->', homeFaqHtml()).replace('<!--USECASES-->', useCasesHtml()) }
// The account page runs Google's sign-in popup, which does not work under these headers, so it is served without them.
const isolate = (server: { middlewares: { use: (f: (req: { url?: string }, res: { setHeader: (k: string, v: string) => void }, next: () => void) => void) => void } }) => {
  server.middlewares.use((req, res, next) => { if (!/^\/account(\.html)?([?#]|$)/.test(req.url ?? '')) for (const [k, v] of Object.entries(iso)) res.setHeader(k, v); next() })
}
const headers = { name: 'meebg-headers', configureServer: isolate, configurePreviewServer: isolate }
export default defineConfig({ plugins: [seo, headers], build: { target: 'es2022', rollupOptions: { input: { main: 'index.html', account: 'account.html' } } } })
