// Fine-detail matting: ViTMatte-small (MIT, hustvl via Xenova's ONNX export, int8, 27 MB) turns the soft mask's edge band into a true alpha with hair strands and fur.
// It is bundled with the site (public/matting, fetched and SHA-256 checked at build time) and runs on the CPU in the browser. Nothing is uploaded.
// It sees only tiles of the edge band, never the whole photo, so it stays fast and the tiles can be at the photo's own pixels.
import { trimapFromAlpha } from './core'

const URL_ = '/matting/vitmatte-small-q.onnx', TILE = 576, STEP = 448
type Ort = typeof import('onnxruntime-web')
let session: Promise<{ ort: Ort; s: import('onnxruntime-web').InferenceSession } | null> | null = null

/** True when the bundled model file is on the site (it is not in a build that could not download it). */
export const mattingAvailable = () => fetch(URL_, { method: 'HEAD' }).then((r) => r.ok && !/text\/html/.test(r.headers.get('content-type') ?? '')).catch(() => false)

function load() {
  return (session ??= (async () => {
    if (!(await mattingAvailable())) return null
    const ort = await import('onnxruntime-web')
    ort.env.wasm.wasmPaths = '/imgly/'; ort.env.wasm.numThreads = Math.min(8, Math.max(1, navigator.hardwareConcurrency ?? 4))
    const buf = new Uint8Array(await (await fetch(URL_)).arrayBuffer())
    return { ort, s: await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) }
  })().catch((e) => { console.warn('matting model unavailable', e); session = null; return null }))
}

/**
 * Refines `alpha` (0..255, w x h) inside its edge band. `rgba` is the photo at the same size. Returns the new alpha, or null when the model is not available.
 * `onTile(done, total)` reports progress.
 */
export async function refineWithMatting(rgba: Uint8ClampedArray, alpha: Uint8ClampedArray, w: number, h: number, onTile?: (d: number, t: number) => void): Promise<Uint8ClampedArray | null> {
  const m = await load(); if (!m) return null
  const S = Math.max(w, h), tri = trimapFromAlpha(alpha, w, h, Math.max(4, Math.round(S / 200)))
  const tiles: [number, number, number, number][] = []
  for (let y0 = 0; y0 < h; y0 += STEP) for (let x0 = 0; x0 < w; x0 += STEP) {
    const x = Math.min(x0, Math.max(0, w - TILE)), y = Math.min(y0, Math.max(0, h - TILE)), tw = Math.min(TILE, w), th = Math.min(TILE, h)
    // only tiles with soft, uncertain edge (hair, fur, foliage): a crisp edge such as a shirt against a wall gains nothing and costs the same
    let soft = 0; for (let j = y; j < y + th; j += 2) for (let i = x; i < x + tw; i += 2) { const v = alpha[j * w + i]; if (v > 20 && v < 235 && tri[j * w + i] === 128) soft++ }
    if (soft > (tw * th) / 4 * 0.012) tiles.push([x, y, tw, th])
  }
  const acc = new Float32Array(w * h), wsum = new Float32Array(w * h)
  let done = 0
  for (const [x, y, tw, th] of tiles) {
    onTile?.(done++, tiles.length); await new Promise((r) => setTimeout(r, 0))
    const pw = Math.ceil(tw / 32) * 32, ph = Math.ceil(th / 32) * 32, inp = new Float32Array(4 * pw * ph)
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
      const sj = Math.min(th - 1, j) + y, si = Math.min(tw - 1, i) + x, p = sj * w + si, o = j * pw + i // edge rows and columns repeat
      inp[o] = (rgba[p * 4] / 255 - 0.5) / 0.5; inp[pw * ph + o] = (rgba[p * 4 + 1] / 255 - 0.5) / 0.5; inp[2 * pw * ph + o] = (rgba[p * 4 + 2] / 255 - 0.5) / 0.5; inp[3 * pw * ph + o] = tri[p] / 255
    }
    const out = (await m.s.run({ pixel_values: new m.ort.Tensor('float32', inp, [1, 4, ph, pw]) })).alphas.data as Float32Array
    const fe = 48 // weight fades toward the tile border so neighbouring tiles blend without a seam
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const p = (y + j) * w + x + i, wt = Math.max(0.02, Math.min(1, Math.min(i + 1, j + 1, tw - i, th - j) / fe))
      acc[p] += Math.max(0, Math.min(1, out[j * pw + i])) * wt; wsum[p] += wt
    }
  }
  onTile?.(tiles.length, tiles.length)
  if (location.search.includes('debug')) console.info('matting tiles', tiles.length, 'of', Math.ceil(w / STEP) * Math.ceil(h / STEP), 'image', w, h)
  const res = new Uint8ClampedArray(alpha)
  for (let p = 0; p < res.length; p++) if (tri[p] === 128 && wsum[p] > 0) res[p] = (acc[p] / wsum[p]) * 255
  return res
}
