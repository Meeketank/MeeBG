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

// ---------- matting: turns the model's soft mask into a detailed alpha plus clean foreground colour ----------

/** Guided filter (He et al.): smooths `p` but keeps the edges that `guide` has. */
export function guidedFilter(guide: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const mI = boxBlur(guide, w, h, r), mP = boxBlur(p, w, h, r)
  const II = guide.map((v) => v * v), IP = guide.map((v, i) => v * p[i])
  const cII = boxBlur(II, w, h, r), cIP = boxBlur(IP, w, h, r)
  const a = new Float32Array(guide.length), b = new Float32Array(guide.length)
  for (let i = 0; i < a.length; i++) { const v = cII[i] - mI[i] * mI[i]; a[i] = (cIP[i] - mI[i] * mP[i]) / (v + eps); b[i] = mP[i] - a[i] * mI[i] }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r)
  return Float32Array.from(guide, (v, i) => ma[i] * v + mb[i])
}

const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }

/** Local average colour of the pixels selected by weight `wt`, filled outward where nothing was selected nearby. */
function localColour(chan: Float32Array, wt: Float32Array, w: number, h: number, r1: number, r2: number): Float32Array {
  const cw = chan.map((v, i) => v * wt[i])
  const n1 = blur(cw, w, h, r1), d1 = blur(wt, w, h, r1), n2 = blur(cw, w, h, r2), d2 = blur(wt, w, h, r2)
  return Float32Array.from(chan, (v, i) => (d1[i] > 0.02 ? n1[i] / d1[i] : d2[i] > 0.004 ? n2[i] / d2[i] : v))
}

export interface Matte { alpha: Uint8ClampedArray; fg: Uint8ClampedArray /* RGBA, opaque, edge colours cleaned */; changed: number }

/**
 * rgba: the photo. alpha: the model's mask (0..255). detail 0..1 blends from the model mask to the refined one.
 * 1. unknown band = soft or boundary pixels. 2. estimate local foreground and background colour from the sure pixels.
 * 3. solve the compositing equation for alpha where the two colours differ enough. 4. guided filter along photo edges.
 * 5. blur-fusion foreground colour so old background does not tint the edge.
 */
export function matte(rgba: Uint8ClampedArray, alpha: Uint8ClampedArray, w: number, h: number, detail = 1): Matte {
  const n = w * h, bw = Math.max(2, Math.round(Math.max(w, h) / 180))
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A0 = new Float32Array(n)
  for (let i = 0; i < n; i++) { R[i] = rgba[i * 4] / 255; G[i] = rgba[i * 4 + 1] / 255; B[i] = rgba[i * 4 + 2] / 255; A0[i] = alpha[i] / 255 }
  const fg = new Uint8ClampedArray(rgba.length), out = new Uint8ClampedArray(n)
  let any = false
  for (let i = 0; i < n; i++) if (A0[i] > 0.03) { any = true; break }
  if (!any || detail <= 0) { fg.set(rgba); for (let i = 3; i < fg.length; i += 4) fg[i] = 255; out.set(alpha); return { alpha: out, fg, changed: 0 } }

  // 1) drop stray pieces: thin lines (rails, frames) and specks not part of the main subject
  const ro = Math.max(2, Math.round(Math.max(w, h) / 380))
  const bin = (a: Float32Array, t: number) => Float32Array.from(a, (v) => (v > t ? 1 : 0))
  const erode = (a: Float32Array, r: number) => blur(a, w, h, r).map((v) => (v > 0.995 ? 1 : 0))
  const dilate = (a: Float32Array, r: number) => blur(a, w, h, r).map((v) => (v > 0.005 ? 1 : 0))
  const op = dilate(erode(bin(A0, 0.12), ro), ro)
  const lab = new Int32Array(n), sizes: number[] = [0], q = new Int32Array(n)
  for (let s0 = 0; s0 < n; s0++) {
    if (!op[s0] || lab[s0]) continue
    const id = sizes.length; let qa = 0, qb = 0; q[qb++] = s0; lab[s0] = id
    while (qa < qb) {
      const p0 = q[qa++], x = p0 % w
      for (const p1 of [x > 0 ? p0 - 1 : -1, x < w - 1 ? p0 + 1 : -1, p0 - w, p0 + w]) if (p1 >= 0 && p1 < n && op[p1] && !lab[p1]) { lab[p1] = id; q[qb++] = p1 }
    }
    sizes.push(qb)
  }
  const big = Math.max(...sizes)
  if (big > 0) {
    const keep = new Float32Array(n)
    for (let i = 0; i < n; i++) if (lab[i] && sizes[lab[i]] >= big * 0.04) keep[i] = 1
    const near0 = dilate(keep, ro + Math.max(4, Math.round(Math.max(w, h) / 200))) // hair and fuzz close to the subject survive
    for (let i = 0; i < n; i++) if (!near0[i]) A0[i] = 0
    // 2) firm the inside: see-through patches well inside the subject (dark shirt on dark wall) become solid
    const inner = erode(bin(A0, 0.12), Math.max(3, Math.round(Math.max(w, h) / 120)))
    for (let i = 0; i < n; i++) if (inner[i] && A0[i] < 0.97) A0[i] = Math.max(A0[i], smooth(0, 0.35, A0[i]))
  }

  const wF = A0.map((v) => (v > 0.92 ? 1 : 0)), wB = A0.map((v) => (v < 0.08 ? 1 : 0))
  const r1 = bw * 2 + 1, r2 = bw * 12
  const Fh = [R, G, B].map((c) => localColour(c, wF, w, h, r1, r2)), Bh = [R, G, B].map((c) => localColour(c, wB, w, h, r1, r2))
  const near = blur(A0, w, h, bw)
  const band = blur(Float32Array.from(A0, (v) => (v > 0.5 ? 1 : 0)), w, h, bw * 4)
  const a1 = new Float32Array(n), unknown = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const a = A0[i]
    const u = band[i] > 0.02 && band[i] < 0.98 && ((near[i] > 0.03 && near[i] < 0.97) || (a > 0.03 && a < 0.97))
    if (!u) { a1[i] = a < 0.5 ? 0 : 1; continue }
    unknown[i] = 1
    const dr = Fh[0][i] - Bh[0][i], dg = Fh[1][i] - Bh[1][i], db = Fh[2][i] - Bh[2][i], d2 = dr * dr + dg * dg + db * db
    const est = Math.min(1, Math.max(0, ((R[i] - Bh[0][i]) * dr + (G[i] - Bh[1][i]) * dg + (B[i] - Bh[2][i]) * db) / (d2 + 1e-6)))
    const c = smooth(20 / 255, 80 / 255, Math.sqrt(d2))
    const trust = Math.pow(Math.abs(a - 0.5) * 2, 2) // sure pixels keep the model's answer
    a1[i] = trust * a + (1 - trust) * (c * est + (1 - c) * a)
  }
  const guide = Float32Array.from(R, (v, i) => 0.299 * v + 0.587 * G[i] + 0.114 * B[i])
  const a2 = guidedFilter(guide, a1, w, h, Math.max(2, bw), 1e-3)
  const af = new Float32Array(n)
  let changed = 0
  for (let i = 0; i < n; i++) {
    af[i] = unknown[i] ? Math.min(1, Math.max(0, A0[i] + detail * (a2[i] - A0[i]))) : a1[i] * detail + A0[i] * (1 - detail)
    if (Math.abs(af[i] - A0[i]) > 0.1) changed++
    out[i] = Math.round(af[i] * 255)
  }
  // solid interior: faded patches surrounded by object (pot wall, leaf mass) become opaque; real gaps (low local density) stay open
  const dens = blur(af, w, h, Math.max(3, Math.round(Math.max(w, h) / 70)))
  for (let i = 0; i < n; i++) {
    if (af[i] < 0.98 && af[i] > 0.12) af[i] = Math.max(af[i], smooth(0.62, 0.86, dens[i]) * Math.min(1, af[i] * 3))
    out[i] = Math.round(af[i] * 255)
  }
  for (let i = 0; i < n; i++) {
    const a = af[i]
    for (let k = 0; k < 3; k++) {
      const I = k === 0 ? R[i] : k === 1 ? G[i] : B[i]
      let f = I
      if (a > 0.01 && a < 0.98) { const Fk = Fh[k][i], Bk = Bh[k][i]; f = Fk + (a * (I - a * Fk - (1 - a) * Bk)) / (a * a + (1 - a) * (1 - a)) }
      fg[i * 4 + k] = Math.round(Math.min(1, Math.max(0, f)) * 255)
    }
    fg[i * 4 + 3] = 255
  }
  return { alpha: out, fg, changed }
}
