// Click-to-select: SlimSAM-77 (Apache-2.0, Xenova's ONNX export, int8, about 14 MB). One click on the photo gives the object or part under it.
// Bundled with the site (public/sam, fetched and SHA-256 checked at build time), loaded only when the tool is first used, runs on the CPU in the browser. Nothing is uploaded.
type Ort = typeof import('onnxruntime-web')
type Sess = import('onnxruntime-web').InferenceSession
const ENC = '/sam/vision_encoder_q.onnx', DEC = '/sam/mask_decoder_q.onnx'
let models: Promise<{ ort: Ort; enc: Sess; dec: Sess } | null> | null = null
const cache = new WeakMap<object, { e: import('onnxruntime-web').Tensor; pe: import('onnxruntime-web').Tensor; k: number }>()

export const segmentAvailable = () => fetch(ENC, { method: 'HEAD' }).then((r) => r.ok && !/text\/html/.test(r.headers.get('content-type') ?? '')).catch(() => false)

function load() {
  return (models ??= (async () => {
    if (!(await segmentAvailable())) return null
    const ort = await import('onnxruntime-web')
    ort.env.wasm.wasmPaths = '/imgly/'; ort.env.wasm.numThreads = Math.min(8, Math.max(1, navigator.hardwareConcurrency ?? 4))
    const mk = async (u: string) => ort.InferenceSession.create(new Uint8Array(await (await fetch(u)).arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
    return { ort, enc: await mk(ENC), dec: await mk(DEC) }
  })().catch((e) => { console.warn('selection model unavailable', e); models = null; return null }))
}

/**
 * The region under the click as 0/1 per pixel (w x h), or null when the model is missing.
 * `pick` 0..2 chooses the size: 0 = best guess, 1 = whole object, 2 = a smaller part. The photo is analysed once per image and kept.
 */
export async function selectAt(photo: HTMLCanvasElement, w: number, h: number, x: number, y: number, label: 1 | 0, pick: number, onStart?: () => void): Promise<Uint8Array | null> {
  const m = await load(); if (!m) return null
  let c = cache.get(photo)
  if (!c) {
    onStart?.()
    const k = 1024 / Math.max(w, h), nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k))
    const t = document.createElement('canvas'); t.width = nw; t.height = nh
    const tx = t.getContext('2d', { willReadFrequently: true })!; tx.imageSmoothingQuality = 'high'; tx.drawImage(photo, 0, 0, nw, nh)
    const d = tx.getImageData(0, 0, nw, nh).data, f = new Float32Array(3 * 1024 * 1024), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225]
    for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) for (let ch = 0; ch < 3; ch++) f[ch * 1048576 + j * 1024 + i] = (d[(j * nw + i) * 4 + ch] / 255 - mean[ch]) / std[ch]
    const o = await m.enc.run({ pixel_values: new m.ort.Tensor('float32', f, [1, 3, 1024, 1024]) })
    c = { e: o.image_embeddings, pe: o.image_positional_embeddings, k }; cache.set(photo, c)
  }
  const r = await m.dec.run({
    input_points: new m.ort.Tensor('float32', Float32Array.of(x * c.k, y * c.k), [1, 1, 1, 2]),
    input_labels: new m.ort.Tensor('int64', BigInt64Array.of(BigInt(label)), [1, 1, 1]),
    image_embeddings: c.e, image_positional_embeddings: c.pe,
  })
  const iou = r.iou_scores.data as Float32Array, lg = r.pred_masks.data as Float32Array // 3 candidates of 256 x 256 over the padded 1024 square
  const best = pick === 0 ? [0, 1, 2].reduce((a, b) => (iou[b] > iou[a] ? b : a)) : pick === 1 ? 0 : 2
  const base = best * 65536, out = new Uint8Array(w * h), s = 256 / 1024 * c.k // image pixel -> 256 grid
  for (let j = 0; j < h; j++) {
    const fy = Math.min(254.999, Math.max(0, j * s - 0.5)), y0 = Math.floor(fy), ty = fy - y0
    for (let i = 0; i < w; i++) {
      const fx = Math.min(254.999, Math.max(0, i * s - 0.5)), x0 = Math.floor(fx), tx = fx - x0, p = base + y0 * 256 + x0
      out[j * w + i] = (lg[p] * (1 - tx) + lg[p + 1] * tx) * (1 - ty) + (lg[p + 256] * (1 - tx) + lg[p + 257] * tx) * ty > 0 ? 1 : 0
    }
  }
  return out
}
