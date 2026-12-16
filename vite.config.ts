import { defineConfig } from 'vite'
// Cross-origin isolation lets the model use several threads.
const iso = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
export default defineConfig({ server: { headers: iso }, preview: { headers: iso }, build: { target: 'es2022' } })
