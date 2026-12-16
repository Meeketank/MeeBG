// The WebGPU wasm (24 MB) is bundled by the library but never loaded (we run on CPU). Drop it to keep the deploy smaller.
import fs from 'node:fs'
const d = 'dist/assets'
for (const f of fs.readdirSync(d)) if (/jsep.*\.wasm$/.test(f)) { fs.unlinkSync(`${d}/${f}`); console.log('removed', f) }
