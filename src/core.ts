// Pure helpers: no DOM, so they are unit tested.

/** Box blur of a one-channel image, done as two running-sum passes. */
export function boxBlur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return a
  const t = new Float32Array(a.length)
  const o = new Float32Array(a.length)
  const n = 2 * r + 1
  for (let y = 0; y < h; y++) {
    const row = y * w
    let s = 0
    for (let x = -r; x <= r; x++) s += a[row + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      t[row + x] = s / n
      s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s / n
      s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]
    }
  }
  return o
}

/** Two box passes approximate a gaussian well enough for soft edges. */
export function blur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  return boxBlur(boxBlur(a, w, h, r), w, h, r)
}

/** shift > 0 grows the subject, shift < 0 shrinks it (pixels); soft blurs the edge (pixels). Values are 0..255. */
export function refineAlpha(alpha: Uint8ClampedArray, w: number, h: number, shift: number, soft: number, solid = 0): Uint8ClampedArray {
  if (shift === 0 && soft <= 0 && solid <= 0) return alpha
  let f: Float32Array<ArrayBufferLike> = Float32Array.from(alpha, (v) => v / 255)
  if (solid > 0) { // solid 0..1 pulls see-through parts (foliage, fur) toward opaque and drops faint noise
    const lo = 0.08 + 0.1 * solid, hi = 1 - 0.75 * solid
    f = f.map((v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo))))
  }
  if (shift !== 0) {
    const b = blur(f, w, h, Math.max(1, Math.round(Math.abs(shift))))
    f = shift > 0 ? b.map((v) => Math.min(1, v * 4)) : b.map((v) => Math.max(0, (v - 0.75) * 4))
    // never turn pixels on that were fully off, or off that were fully on, beyond what the shift asks
  }
  if (soft > 0) f = blur(f as Float32Array, w, h, Math.max(1, Math.round(soft)))
  return Uint8ClampedArray.from(f, (v) => Math.round(v * 255))
}

/** Start and end of a gradient line that spans the whole box at the given angle (degrees, 0 = left to right). */
export function gradientLine(w: number, h: number, deg: number): [number, number, number, number] {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a), s = Math.sin(a)
  const l = (Math.abs(w * c) + Math.abs(h * s)) / 2
  return [w / 2 - c * l, h / 2 - s * l, w / 2 + c * l, h / 2 + s * l]
}

/** Source rectangle that makes a picture of size iw x ih cover a w x h box. */
export function coverRect(iw: number, ih: number, w: number, h: number) {
  const k = Math.max(w / iw, h / ih)
  return { sw: w / k, sh: h / k, sx: (iw - w / k) / 2, sy: (ih - h / k) / 2 }
}

/** Largest size with the same aspect whose long side is at most max. */
export function fitMax(w: number, h: number, max: number): [number, number] {
  const k = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** Pixels reachable from (sx, sy) whose colour is within tol (0..100) of the seed. contiguous=false takes the whole image. */
export function floodRegion(px: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tol: number, contiguous: boolean): Uint8Array {
  sx = Math.min(w - 1, Math.max(0, Math.round(sx))); sy = Math.min(h - 1, Math.max(0, Math.round(sy)))
  let r = 0, g = 0, b = 0, n = 0
  for (let y = Math.max(0, sy - 1); y <= Math.min(h - 1, sy + 1); y++) for (let x = Math.max(0, sx - 1); x <= Math.min(w - 1, sx + 1); x++) { const i = (y * w + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++ }
  r /= n; g /= n; b /= n
  const lim = (tol / 100) * 441.7, lim2 = lim * lim
  const ok = (p: number) => { const i = p * 4, dr = px[i] - r, dg = px[i + 1] - g, db = px[i + 2] - b; return dr * dr + dg * dg + db * db <= lim2 }
  const out = new Uint8Array(w * h)
  if (!contiguous) { for (let p = 0; p < out.length; p++) out[p] = ok(p) ? 1 : 0; return out }
  const stack = new Int32Array(w * h); let sp = 0
  const push = (p: number) => { if (!out[p] && ok(p)) { out[p] = 1; stack[sp++] = p } }
  push(sy * w + sx)
  while (sp) {
    const p = stack[--sp], x = p % w
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < w * (h - 1)) push(p + w)
  }
  return out
}

/** Remove (alpha down to 0) or restore (alpha up to 255) a region, with a soft edge of `feather` pixels. */
export function applyRegion(alpha: Uint8ClampedArray, region: ArrayLike<number>, w: number, h: number, mode: 'erase' | 'restore', feather = 1): Uint8ClampedArray {
  let f: Float32Array = Float32Array.from(region as ArrayLike<number>, (v) => (v ? 1 : 0))
  if (feather > 0) f = blur(f, w, h, feather)
  return Uint8ClampedArray.from(alpha, (a, i) => (mode === 'erase' ? a * (1 - f[i]) : Math.max(a, 255 * Math.min(1, f[i] * 4)))) // x4: restoring covers the soft band a removal left)
}

/** Accepts #rgb, #rrggbb, rgb(r,g,b), "r g b", hsl(h,s%,l%). Returns #rrggbb or null. */
export function parseColor(input: string): string | null {
  const s = input.trim().toLowerCase()
  const hx = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
  let m = /^#?([0-9a-f]{3})$/.exec(s)
  if (m) return '#' + [...m[1]].map((c) => c + c).join('')
  m = /^#?([0-9a-f]{6})$/.exec(s)
  if (m) return '#' + m[1]
  const nums = s.match(/-?\d+(\.\d+)?/g)?.map(Number)
  if (/^(rgb|rgba)?\s*\(?\s*\d+[\s,]+\d+[\s,]+\d+/.test(s) && nums && nums.length >= 3 && nums.slice(0, 3).every((v) => v >= 0 && v <= 255)) return hx(nums[0], nums[1], nums[2])
  if (s.startsWith('hsl') && nums && nums.length >= 3) {
    const [hh, ss, ll] = [((nums[0] % 360) + 360) % 360, nums[1] / 100, nums[2] / 100]
    const a = ss * Math.min(ll, 1 - ll), k = (n: number) => (n + hh / 30) % 12, f = (n: number) => ll - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
    return hx(f(0) * 255, f(8) * 255, f(4) * 255)
  }
  return null
}

/** Up to n distinct dominant colours of an RGBA image, most common first. */
export function dominantColors(px: Uint8ClampedArray, n: number): string[] {
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
    const e = bins.get(k) ?? [0, 0, 0, 0]; e[0]++; e[1] += px[i]; e[2] += px[i + 1]; e[3] += px[i + 2]; bins.set(k, e)
  }
  const out: [number, number, number][] = []
  for (const [c, r, g, b] of [...bins.values()].sort((a, z) => z[0] - a[0])) {
    const col: [number, number, number] = [r / c, g / c, b / c]
    if (out.every((o) => Math.hypot(o[0] - col[0], o[1] - col[1], o[2] - col[2]) > 56)) out.push(col)
    if (out.length >= n) break
  }
  return out.map(([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''))
}

/** Output size for an aspect label such as "4:5" (or "orig"), long side = long. */
export function outSize(w: number, h: number, aspect: string, long: number): [number, number] {
  if (aspect === 'orig') { const k = long / Math.max(w, h); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] }
  const [a, b] = aspect.split(':').map(Number), r = a / b
  return r >= 1 ? [long, Math.max(1, Math.round(long / r))] : [Math.max(1, Math.round(long * r)), long]
}
