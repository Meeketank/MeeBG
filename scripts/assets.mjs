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
// The click-to-select model (SlimSAM-77, int8, about 14 MB, Apache-2.0): same rule as above, the Smart click tool is off when it is missing.
for (const [name, remote, sha] of [['vision_encoder_q.onnx', 'vision_encoder_quantized.onnx', 'cce23c7b2e5d4f330932738fb67ba518e04b0d99ccdd1cccd22a7da4e01f2971'], ['mask_decoder_q.onnx', 'prompt_encoder_mask_decoder_quantized.onnx', 'cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2']]) {
  const f = 'public/sam/' + name, hash = (b) => crypto.createHash('sha256').update(b).digest('hex')
  if (fs.existsSync(f) && hash(fs.readFileSync(f)) === sha) continue
  try {
    const r = await fetch('https://huggingface.co/Xenova/slimsam-77-uniform/resolve/main/onnx/' + remote); if (!r.ok) throw new Error('HTTP ' + r.status)
    const b = Buffer.from(await r.arrayBuffer()); if (hash(b) !== sha) throw new Error('checksum mismatch')
    fs.mkdirSync('public/sam', { recursive: true }); fs.writeFileSync(f, b); console.log('selection model ready', name)
  } catch (e) { console.warn('selection model NOT downloaded, Smart click will be off:', e.message) }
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
