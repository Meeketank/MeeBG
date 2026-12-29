// Builds public/imgly (gitignored): the offline model and wasm files, in the layout the cutout library expects.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
const data = 'node_modules/@imgly/background-removal-data/dist'
const ort = 'node_modules/onnxruntime-web/dist'
const out = 'public/imgly'
// The matting model (ViTMatte-small, int8, 27 MB, MIT): downloaded once and checked against its SHA-256. If the download fails the site still builds, without the fine-detail step.
{
  const f = 'public/matting/vitmatte-small-q.onnx', sha = 'a14ddb1a85ac668f652dbeb19734b7dd5e70276b02b810db2061100249107774'
  const ok = () => fs.existsSync(f) && (await_hash(f) === sha)
  function await_hash(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') }
  if (!ok()) {
    try {
      const r = await fetch('https://huggingface.co/Xenova/vitmatte-small-distinctions-646/resolve/main/onnx/model_quantized.onnx'); if (!r.ok) throw new Error('HTTP ' + r.status)
      const b = Buffer.from(await r.arrayBuffer()); if (crypto.createHash('sha256').update(b).digest('hex') !== sha) throw new Error('checksum mismatch')
      fs.mkdirSync('public/matting', { recursive: true }); fs.writeFileSync(f, b); console.log('matting model ready')
    } catch (e) { console.warn('matting model NOT downloaded, the fine-detail step will be off:', e.message) }
  }
}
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
