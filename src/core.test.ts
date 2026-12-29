import { describe, expect, it } from 'vitest'
import { blur, coverRect, fitMax, gradientLine, refineAlpha } from './core'

const disc = (w: number, h: number, r: number) => {
  const a = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x - w / 2, y - h / 2) < r ? 255 : 0
  return a
}
const sum = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v, 0)

describe('refineAlpha', () => {
  const a = disc(60, 60, 15)
  it('is the identity with no change', () => expect(refineAlpha(a, 60, 60, 0, 0)).toBe(a))
  it('grows and shrinks the subject', () => {
    expect(sum(refineAlpha(a, 60, 60, 4, 0))).toBeGreaterThan(sum(a))
    expect(sum(refineAlpha(a, 60, 60, -4, 0))).toBeLessThan(sum(a))
  })
  it('softens the edge without moving the area much', () => {
    const s = refineAlpha(a, 60, 60, 0, 3)
    expect(Array.from(s).some((v) => v > 0 && v < 255)).toBe(true)
    expect(Math.abs(sum(s) - sum(a)) / sum(a)).toBeLessThan(0.03)
  })
})
describe('solidify', () => {
  it('lifts see-through pixels and keeps empty ones empty', () => {
    const a = Uint8ClampedArray.from([0, 5, 78, 140, 255])
    const r = refineAlpha(a, 5, 1, 0, 0, 0.8)
    expect(r[0]).toBe(0); expect(r[1]).toBe(0); expect(r[2]).toBeGreaterThan(120); expect(r[3]).toBe(255); expect(r[4]).toBe(255)
  })
})
describe('blur', () => {
  it('keeps a flat field flat', () => {
    const f = new Float32Array(100).fill(0.5)
    blur(f, 10, 10, 3).forEach((v) => expect(v).toBeCloseTo(0.5, 5))
  })
})
describe('geometry', () => {
  it('gradient at 0 degrees runs left to right', () => {
    const [x0, y0, x1, y1] = gradientLine(200, 100, 0)
    expect([x0, y0, x1, y1]).toEqual([0, 50, 200, 50])
  })
  it('cover crops the longer side', () => {
    const r = coverRect(400, 100, 100, 100)
    expect(r.sh).toBe(100)
    expect(r.sw).toBe(100)
    expect(r.sx).toBe(150)
  })
  it('fitMax never upscales', () => {
    expect(fitMax(100, 50, 400)).toEqual([100, 50])
    expect(fitMax(4000, 2000, 2000)).toEqual([2000, 1000])
  })
})

import { applyRegion, dominantColors, floodRegion, outSize, parseColor } from './core'
describe('magic select', () => {
  // left half red, right half blue
  const w = 20, h = 10, px = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) { const right = i % w >= 10; px.set(right ? [0, 0, 255, 255] : [255, 0, 0, 255], i * 4) }
  it('picks only the clicked colour area', () => {
    const r = floodRegion(px, w, h, 2, 2, 20, true)
    expect(r.reduce((s, v) => s + v, 0)).toBe(100)
  })
  it('stays contiguous unless asked', () => {
    const p2 = px.slice(); for (let y = 0; y < h; y++) p2.set([255, 0, 0, 255], (y * w + 15) * 4) // red stripe inside the blue
    expect(floodRegion(p2, w, h, 2, 2, 20, true).reduce((s, v) => s + v, 0)).toBe(100)
    expect(floodRegion(p2, w, h, 2, 2, 20, false).reduce((s, v) => s + v, 0)).toBe(110)
  })
  it('erases and restores a region', () => {
    const a = new Uint8ClampedArray(w * h).fill(255), reg = floodRegion(px, w, h, 2, 2, 20, true)
    const e = applyRegion(a, reg, w, h, 'erase', 0)
    expect(e[0]).toBe(0); expect(e[15]).toBe(255)
    expect(applyRegion(e, reg, w, h, 'restore', 0)[0]).toBe(255)
  })
  it('restore undoes a soft removal', () => {
    const a = new Uint8ClampedArray(w * h).fill(255), reg = floodRegion(px, w, h, 2, 2, 20, true)
    const back = applyRegion(applyRegion(a, reg, w, h, 'erase', 2), reg, w, h, 'restore', 2)
    expect(Array.from(back).filter((v) => v < 200).length).toBe(0)
  })
})
describe('colours', () => {
  it('parses common forms', () => {
    expect(parseColor('#abc')).toBe('#aabbcc'); expect(parseColor('FF8800')).toBe('#ff8800')
    expect(parseColor('rgb(10, 20, 30)')).toBe('#0a141e'); expect(parseColor('255 0 0')).toBe('#ff0000')
    expect(parseColor('hsl(0, 100%, 50%)')).toBe('#ff0000'); expect(parseColor('rgb(300,0,0)')).toBeNull(); expect(parseColor('banana')).toBeNull()
  })
  it('finds both halves of a two colour picture', () => {
    const p = new Uint8ClampedArray(400); for (let i = 0; i < 100; i++) p.set(i < 50 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4)
    expect(dominantColors(p, 4).sort()).toEqual(['#0000ff', '#ff0000'])
  })
  it('sizes outputs by aspect', () => {
    expect(outSize(400, 300, 'orig', 400)).toEqual([400, 300]); expect(outSize(400, 300, '4:5', 1000)).toEqual([800, 1000]); expect(outSize(400, 300, '16:9', 1600)).toEqual([1600, 900])
  })
})

import { matte } from './core'
describe('matte', () => {
  const w = 64, h = 64, px = new Uint8ClampedArray(w * h * 4), A = new Uint8ClampedArray(w * h)
  // red disc on blue; the model mask has a see-through patch inside the disc and a soft ring
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, d = Math.hypot(x - 32, y - 32), inside = d < 20
    px.set(inside ? [220, 30, 30, 255] : [20, 40, 200, 255], i * 4)
    A[i] = inside ? 255 : 0
    if (inside && x > 28 && x < 38 && y > 28 && y < 38) A[i] = 90
  }
  const m = matte(px, A, w, h, 1)
  it('solidifies a ghost patch where fore and background differ', () => expect(m.alpha[32 * w + 32]).toBeGreaterThan(220))
  it('keeps the outside empty and the inside full', () => { expect(m.alpha[2 * w + 2]).toBe(0); expect(m.alpha[32 * w + 18]).toBe(255) })
  it('returns the mask untouched at detail 0', () => expect(Array.from(matte(px, A, w, h, 0).alpha)).toEqual(Array.from(A)))
  it('cleans edge colour: a half blue half red pixel gets a red foreground', () => {
    const p2 = px.slice(), A2 = A.slice(), i = 32 * w + 12 // on the rim
    p2.set([120, 35, 115, 255], i * 4); A2[i] = 128
    const r = matte(p2, A2, w, h, 1)
    expect(r.fg[i * 4]).toBeGreaterThan(r.fg[i * 4 + 2])
  })
})

describe('matte stray pieces', () => {
  it('drops a thin line away from the subject and firms a faint interior', () => {
    const w = 120, h = 120, rgba = new Uint8ClampedArray(w * h * 4).fill(128), a = new Uint8ClampedArray(w * h)
    for (let y = 30; y < 90; y++) for (let x = 40; x < 80; x++) a[y * w + x] = 255
    for (let y = 50; y < 70; y++) for (let x = 50; x < 70; x++) a[y * w + x] = 60 // faint patch inside
    for (let x = 0; x < w; x++) a[10 * w + x] = 255 // thin rail
    const r = matte(rgba, a, w, h, 1)
    expect(r.alpha[10 * w + 5]).toBe(0)
    expect(r.alpha[60 * w + 60]).toBeGreaterThan(200)
  })
})

describe('matte attached stub', () => {
  it('cuts a long thin bar that touches the subject but keeps the subject', () => {
    const w = 160, h = 160, rgba = new Uint8ClampedArray(w * h * 4).fill(128), a = new Uint8ClampedArray(w * h)
    for (let y = 40; y < 120; y++) for (let x = 50; x < 100; x++) a[y * w + x] = 255
    for (let y = 78; y < 83; y++) for (let x = 100; x < 158; x++) a[y * w + x] = 255
    const r = matte(rgba, a, w, h, 1)
    expect(r.alpha[80 * w + 150]).toBe(0)
    expect(r.alpha[80 * w + 75]).toBeGreaterThan(240)
  })
})

import { resolveRegion } from './core'
describe('resolveRegion', () => {
  it('places a blurry edge where the colours say it is', () => {
    const w = 128, h = 64, rgba = new Uint8ClampedArray(w * h * 4), a = new Uint8ClampedArray(w * h), reg = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.min(1, Math.max(0, (70 - x) / 10), 1), i = y * w + x // true alpha ramps from 1 at x=60 to 0 at x=70
      rgba[i * 4] = 255 * t; rgba[i * 4 + 2] = 255 * (1 - t); rgba[i * 4 + 3] = 255
      a[i] = x < 60 ? 255 : 0; reg[i] = x >= 45 && x <= 85 ? 1 : 0
    }
    const r = resolveRegion(rgba, a, reg, w, h)!
    const at = (x: number) => r.alpha[32 * r.cw + (x - r.x0)] / 255
    expect(at(65)).toBeGreaterThan(0.3); expect(at(65)).toBeLessThan(0.7)
    expect(at(78)).toBeLessThan(0.1); expect(at(50)).toBeGreaterThan(0.9)
  })
})

import { isBanned, signInMessage } from './account-lib'
describe('MeeGroup account helpers', () => {
  it('spots banned profiles like MeeBI and MeeForms', () => {
    expect(isBanned(null)).toBe(false); expect(isBanned({ displayName: 'Asha', phone: '+91 98765 43210' })).toBe(false)
    expect(isBanned({ banned: true })).toBe(true); expect(isBanned({ displayName: ' Banned ' })).toBe(true); expect(isBanned({ phone: '+91 0000' })).toBe(true)
  })
  it('stays quiet when the sign-in window is closed', () => {
    expect(signInMessage({ code: 'auth/popup-closed-by-user' })).toBe(''); expect(signInMessage({ code: 'auth/popup-blocked' })).toMatch(/pop-ups/)
  })
})

import { subjectBox, mergeCrop } from './core'
describe('subject crop pass', () => {
  const blob = (w: number, h: number, x0: number, y0: number, x1: number, y1: number) => { const a = new Uint8ClampedArray(w * h); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 255; return a }
  it('finds a padded box around a small subject, ignoring a lone speck', () => {
    const a = blob(400, 300, 150, 100, 250, 220); a[5 * 400 + 5] = 255
    const b = subjectBox(a, 400, 300)!; expect(b.x).toBeLessThan(150); expect(b.x + b.w).toBeGreaterThan(250); expect(b.x).toBeGreaterThan(100); expect(b.y).toBeLessThan(100)
  })
  it('skips the pass when the subject fills the frame', () => { expect(subjectBox(blob(400, 300, 10, 10, 390, 290), 400, 300)).toBeNull() })
  it('puts the crop back with no seam at its border', () => {
    const full = new Uint8ClampedArray(100 * 100).fill(0), crop = new Uint8ClampedArray(40 * 40).fill(255), out = mergeCrop(full, crop, { x: 30, y: 30, w: 40, h: 40 }, 100, 100)
    expect(out[50 * 100 + 50]).toBe(255); expect(out[30 * 100 + 30]).toBe(0); expect(out[10 * 100 + 10]).toBe(0); expect(out[50 * 100 + 31]).toBeGreaterThan(0); expect(out[50 * 100 + 31]).toBeLessThan(255)
  })
})

import { trimapFromAlpha, fusionFg } from './core'
describe('matting helpers', () => {
  it('trimap has sure subject, sure background and a band', () => {
    const w = 60, h = 60, a = new Uint8ClampedArray(w * h); for (let y = 15; y < 45; y++) for (let x = 15; x < 45; x++) a[y * w + x] = 255
    const t = trimapFromAlpha(a, w, h, 3); expect(t[30 * w + 30]).toBe(255); expect(t[2 * w + 2]).toBe(0); expect(t[30 * w + 14]).toBe(128); expect(t[30 * w + 16]).toBe(128)
  })
  it('fusionFg recovers the subject colour of a half-transparent edge over a blue background', () => {
    const w = 40, h = 10, rgba = new Uint8ClampedArray(w * h * 4), al = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = x < 15 ? 1 : x < 19 ? 0.5 : 0; al[i] = a * 255; rgba[i * 4] = a * 255 + (1 - a) * 0; rgba[i * 4 + 1] = 0; rgba[i * 4 + 2] = (1 - a) * 255; rgba[i * 4 + 3] = 255 } // red subject over blue
    const out = fusionFg(rgba, al, w, h, 4), i = 5 * w + 16; expect(out[i * 4]).toBeGreaterThan(220); expect(out[i * 4 + 2]).toBeLessThan(40)
  })
})
