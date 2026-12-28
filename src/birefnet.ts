// BiRefNet_lite (MIT, onnx-community/BiRefNet_lite-ONNX): a far more detailed segmenter than the bundled model, 224 MB.
// It is not bundled in the site. It is downloaded once from Hugging Face, kept in the browser's Cache Storage, and used offline after that.
// Pinned to one commit, and every download is checked against its SHA-256 before it is cached or run.
const BASE = 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/'
export const MODEL_SHA256: Record<string, string> = {
  'model_fp16.onnx': 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402',
  'model.onnx': '5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333',
}
export async function sha256Hex(b: Uint8Array<ArrayBuffer>): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
export let BIREFNET_URL = BASE + 'model_fp16.onnx'
const CACHE = 'meebg-models-v1'
let session: Promise<import('onnxruntime-web/webgpu').InferenceSession> | null = null

export const modelCached = async () => !!(await caches?.open(CACHE).then((c) => c.match(BIREFNET_URL)).catch(() => null))

async function fetchModel(onProgress: (done: number, total: number) => void): Promise<Uint8Array> {
  const cache = await caches.open(CACHE).catch(() => null)
  const hit = await cache?.match(BIREFNET_URL)
  const res = hit ?? (await fetch(BIREFNET_URL, { mode: 'cors' }))
  if (!res.ok) throw new Error(`Model download failed (${res.status})`)
  const total = +(res.headers.get('content-length') ?? 0)
  const reader = res.clone().body!.getReader(), chunks: Uint8Array[] = []
  let done = 0
  for (;;) { const { value, done: d } = await reader.read(); if (d) break; chunks.push(value); done += value.length; onProgress(done, total || done) }
  if (total && done !== total) throw new Error('Model download was cut short, try again')
  const out = new Uint8Array(done); let o = 0
  for (const c of chunks) { out.set(c, o); o += c.length }
  if ((await sha256Hex(out)) !== MODEL_SHA256[BIREFNET_URL.split('/').pop()!]) {
    await cache?.delete(BIREFNET_URL).catch(() => {})
    throw new Error('The downloaded model did not match its checksum and was discarded. Try again.')
  }
  if (!hit && cache) await cache.put(BIREFNET_URL, res).catch(() => {}) // best effort: a full cache just means a re-download next time
  return out
}

export function loadBiRefNet(onProgress: (done: number, total: number) => void) {
  session ??= (async () => {
    if (!('gpu' in navigator)) throw new Error('Max detail needs a browser with WebGPU (recent Chrome or Edge on a computer). Pick Best instead.')
    const adapter = await (navigator as unknown as { gpu: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu.requestAdapter()
    if (!adapter) throw new Error('No graphics adapter is available for Max detail. Pick Best instead.')
    BIREFNET_URL = BASE + (adapter.features.has('shader-f16') ? 'model_fp16.onnx' : 'model.onnx')
    const ort = await import('onnxruntime-web/webgpu')
    const base = new URL('/imgly/', location.href).href
    ort.env.wasm.wasmPaths = { mjs: base + 'ort-wasm-simd-threaded.jsep.mjs', wasm: base + 'ort-wasm-simd-threaded.jsep.wasm' }
    ort.env.logLevel = 'verbose'; ort.env.wasm.numThreads = Math.min(8, navigator.hardwareConcurrency || 4)
    const bytes = await fetchModel(onProgress)
    return ort.InferenceSession.create(bytes, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all' })
  })().catch((e) => { session = null; throw e })
  return session
}

/** Returns the soft mask (0..255) for a photo, at the photo's own size. */
export async function birefnetMask(src: HTMLCanvasElement): Promise<Uint8ClampedArray> {
  const ort = await import('onnxruntime-web/webgpu'), s = await loadBiRefNet(() => {})
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, S, S)
  const d = x.getImageData(0, 0, S, S).data, t = new Float32Array(3 * S * S)
  const mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225]
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) t[k * S * S + i] = (d[i * 4 + k] / 255 - mean[k]) / sd[k]
  const out = await s.run({ input_image: new ort.Tensor('float32', t, [1, 3, S, S]) })
  const o = out[Object.keys(out)[0]].data as Float32Array
  const m = c.getContext('2d')!, img = m.createImageData(S, S)
  for (let i = 0; i < S * S; i++) img.data[i * 4 + 3] = Math.round(255 / (1 + Math.exp(-o[i])))
  m.putImageData(img, 0, 0)
  const r = document.createElement('canvas'); r.width = src.width; r.height = src.height
  const rx = r.getContext('2d')!; rx.imageSmoothingQuality = 'high'; rx.drawImage(c, 0, 0, r.width, r.height)
  const a = rx.getImageData(0, 0, r.width, r.height).data, mask = new Uint8ClampedArray(r.width * r.height)
  for (let i = 0; i < mask.length; i++) mask[i] = a[i * 4 + 3]
  return mask
}
