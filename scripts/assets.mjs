// Builds public/imgly (gitignored): the offline model and wasm files, in the layout the cutout library expects.
import fs from 'node:fs'
import path from 'node:path'
const data = 'node_modules/@imgly/background-removal-data/dist'
const ort = 'node_modules/onnxruntime-web/dist'
const out = 'public/imgly'
if (fs.existsSync(path.join(out, 'resources.json'))) process.exit(0)
fs.mkdirSync(out, { recursive: true })
const src = JSON.parse(fs.readFileSync(path.join(data, 'resources.json'), 'utf8'))
const res = {}
const models = { '/models/isnet_fp16': '/models/medium', '/models/isnet_quint8': '/models/small' }
for (const [key, from] of Object.entries(models)) {
  res[key] = src[from]
  for (const c of src[from].chunks) { c.name = c.hash; fs.copyFileSync(path.join(data, c.hash), path.join(out, c.hash)) }
}
const mime = { wasm: 'application/wasm', mjs: 'text/javascript' }
for (const [ext, base] of [['wasm', 'ort-wasm-simd-threaded'], ['mjs', 'ort-wasm-simd-threaded'], ['wasm', 'ort-wasm-simd-threaded.jsep'], ['mjs', 'ort-wasm-simd-threaded.jsep']]) {
  const f = `${base}.${ext}`
  const size = fs.statSync(path.join(ort, f)).size
  fs.copyFileSync(path.join(ort, f), path.join(out, f))
  res[`/onnxruntime-web/${base}.${ext}`] = { chunks: [{ name: f, offsets: [0, size] }], size, mime: mime[ext] }
}
fs.writeFileSync(path.join(out, 'resources.json'), JSON.stringify(res))
console.log('assets ready')
