import './handoff';
import '@fontsource-variable/inter'
import { applyRegion, matte, resolveRegion, snapAlpha, fusionFg, subjectBox, mergeCrop, coverRect, dominantColors, fitMax, floodRegion, gradientLine, outSize, parseColor, refineAlpha } from './core'
import { MEE_APPS } from './apps'
import { initContextMenu } from './ctx'
import { refineWithMatting } from './matting'
import { selectAt } from './segment'
import { birefnetMask, loadBiRefNet } from './birefnet'

type Kind = 'none' | 'color' | 'gradient' | 'image' | 'blur'
type Tool = 'move' | 'brush' | 'magic' | 'smart' | 'lasso' | 'refine' | 'pick' | 'pan'
type CT = 'color' | 'c1' | 'c2'
interface Bg { kind: Kind; color: string; c1: string; c2: string; angle: number; blur: number; img?: ImageBitmap; imgName?: string }
interface Item {
  id: number; name: string; w: number; h: number
  orig: HTMLCanvasElement; mask: HTMLCanvasElement; cut: HTMLCanvasElement; fg: HTMLCanvasElement
  raw?: Uint8ClampedArray; detail: number
  fine?: { alpha: Uint8ClampedArray; fg: Uint8ClampedArray; mw: number; mh: number } // matting-model result for the edge band, kept so the Detail slider can reapply it
  thumb: string; status: 'queued' | 'working' | 'done' | 'error'; err?: string
  bg: Bg; dx: number; dy: number; scale: number; rot: number; flip: boolean; shadow: number; aspect: string
  shift: number; soft: number; solid: number; contrast: number; decon: number
  undo: Uint8ClampedArray[]; redo: Uint8ClampedArray[]; fgUndo: (FgSnap | null)[]; fgRedo: (FgSnap | null)[]; base?: Uint8ClampedArray; palette?: string[]
}

interface FgSnap { x: number; y: number; d: ImageData } // edge colours changed by the Refine edge brush, kept so Undo can bring them back
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const val = (id: string) => $<HTMLInputElement>(id)
const touchy = matchMedia('(pointer: coarse)').matches
const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
// phones have a hard cap on total canvas memory (iOS about 384 MB), so they work on smaller copies
const MAX_SIDE = touchy ? 2200 : 3200
function toast(msg: string) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg
  document.body.append(t); setTimeout(() => t.classList.add('out'), 5200); setTimeout(() => t.remove(), 5800)
}
/** Decode a picture, with fallbacks for browsers that reject the options object or the format. */
async function decode(f: Blob): Promise<ImageBitmap> {
  try { return await createImageBitmap(f, { imageOrientation: 'from-image' }) } catch { /* older Safari */ }
  try { return await createImageBitmap(f) } catch { /* fall through to an <img> */ }
  const url = URL.createObjectURL(f)
  try {
    const im = new Image(); im.src = url; await im.decode()
    return await createImageBitmap(im)
  } finally { URL.revokeObjectURL(url) }
}
const GROUPS: [string, string[]][] = [
  ['Neutrals', ['#ffffff', '#f1f5f9', '#e2e8f0', '#94a3b8', '#475569', '#1e293b', '#0f172a', '#000000']],
  ['Soft', ['#dbeafe', '#cffafe', '#d1fae5', '#fef3c7', '#fde2e2', '#fce7f3', '#ede9fe', '#ffedd5']],
  ['Vivid', ['#2563eb', '#0891b2', '#16a34a', '#eab308', '#ea580c', '#dc2626', '#c026d3', '#7c3aed']],
  ['Earth', ['#f5ebe0', '#d6ccc2', '#c8b79e', '#a47551', '#6b4f3a', '#4a5d4a', '#8a9a7b', '#2f3e46']],
]
const GRADS: [string, string][] = [['#1e3a8a', '#38bdf8'], ['#f6d365', '#fda085'], ['#a8e6cf', '#3d84a8'], ['#232526', '#414345'], ['#e9defa', '#fbfcdb'], ['#0f2027', '#2c5364']]

const items: Item[] = []
let cur: Item | null = null
let tool: Tool = 'move', mode: 'erase' | 'restore' | 'keep' = 'erase'
let showOrig = false, nextId = 1, fmt: 'png' | 'jpg' | 'webp' = 'png', ctarget: CT = 'color'
let lasso: { x: number; y: number }[] = []
let previewOn = 'bg' // Select & Mask: look at the cutout on black, white or red while editing
let refineCv: HTMLCanvasElement | null = null // the paint of the Refine edge brush while it is being drawn
let lastLook: Pick<Item, 'bg' | 'aspect' | 'shadow'> = { bg: { kind: 'none', color: '#2563eb', c1: '#1e3a8a', c2: '#38bdf8', angle: 135, blur: 14 }, aspect: 'orig', shadow: 0 }
// ?preset=... comes from the guide pages: it only sets the starting look, everything stays editable
const PRESETS: Record<string, Partial<Pick<Item, 'aspect' | 'shadow'>> & { bg?: Partial<Bg> }> = {
  transparent: {}, passport: { aspect: '7:9', bg: { kind: 'color', color: '#ffffff' } }, product: { aspect: '1:1', shadow: 35, bg: { kind: 'color', color: '#ffffff' } },
  color: { bg: { kind: 'color', color: '#2563eb' } }, profile: { aspect: '1:1', bg: { kind: 'gradient', c1: '#cbd5e1', c2: '#e2e8f0', angle: 160 } },
  blur: { bg: { kind: 'blur', blur: 18 } }, gradient: { bg: { kind: 'gradient' } },
}
{ const pr = PRESETS[new URLSearchParams(location.search).get('preset') ?? '']; if (pr) lastLook = { bg: { ...lastLook.bg, ...pr.bg }, aspect: pr.aspect ?? lastLook.aspect, shadow: pr.shadow ?? lastLook.shadow } }
let pins: string[] = JSON.parse(localStorage.getItem('meebg-pins') ?? '[]')

const cv = $<HTMLCanvasElement>('cv'), ctx = cv.getContext('2d')!
const newCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const editing = () => tool === 'brush' || tool === 'magic' || tool === 'smart' || tool === 'lasso' || tool === 'refine' || tool === 'pick'

// ---------- drawing ----------
function paintBg(c: CanvasRenderingContext2D, w: number, h: number, it: Item) {
  const b = it.bg
  if (b.kind === 'color') { c.fillStyle = b.color; c.fillRect(0, 0, w, h) }
  else if (b.kind === 'gradient') {
    const [x0, y0, x1, y1] = gradientLine(w, h, b.angle)
    const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, b.c1); g.addColorStop(1, b.c2)
    c.fillStyle = g; c.fillRect(0, 0, w, h)
  } else if (b.kind === 'image' && b.img) {
    const r = coverRect(b.img.width, b.img.height, w, h); c.drawImage(b.img, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h)
  } else if (b.kind === 'blur') {
    // shrink then enlarge: a blur that works on every browser, Safari included
    const k = Math.max(2, b.blur) * (w / 1000) + 1
    const s = newCanvas(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k)))
    const r = coverRect(it.w, it.h, w, h), sc = s.getContext('2d')!; sc.imageSmoothingQuality = 'high'
    sc.drawImage(it.orig, r.sx, r.sy, r.sw, r.sh, 0, 0, s.width, s.height)
    c.imageSmoothingQuality = 'high'; c.drawImage(s, 0, 0, w, h)
  }
}
/** edit = show the whole photo at its own size so brush and click positions map one to one. */
function render(c: CanvasRenderingContext2D, w: number, h: number, it: Item, o: { edit?: boolean; original?: boolean; view?: string } = {}) {
  c.clearRect(0, 0, w, h)
  if (o.original) { c.drawImage(it.orig, 0, 0, w, h); return }
  if (o.view && o.view !== 'bg') { c.fillStyle = o.view === 'black' ? '#000' : o.view === 'white' ? '#fff' : '#e11d48'; c.fillRect(0, 0, w, h) } else paintBg(c, w, h, it)
  if (it.status !== 'done') { c.drawImage(it.orig, 0, 0, w, h); return }
  const k = o.edit ? 1 : Math.min(w / it.w, h / it.h) * it.scale
  c.save()
  if (o.edit) c.translate(w / 2, h / 2)
  else { c.translate(w / 2 + it.dx * w, h / 2 + it.dy * h); c.rotate((it.rot * Math.PI) / 180); if (it.flip) c.scale(-1, 1) }
  if (!o.edit && it.shadow > 0) { c.shadowColor = `rgba(0,0,0,${0.15 + it.shadow / 160})`; c.shadowBlur = (it.shadow / 100) * 40 * (w / 1000) + 2; c.shadowOffsetY = (it.shadow / 100) * 24 * (w / 1000) }
  c.imageSmoothingQuality = 'high'
  c.drawImage(it.cut, (-it.w * k) / 2, (-it.h * k) / 2, it.w * k, it.h * k)
  c.restore()
}
function draw() {
  if (!cur) return
  const edit = editing()
  const [ow, oh] = edit ? [cur.w, cur.h] : outSize(cur.w, cur.h, cur.aspect, Math.max(cur.w, cur.h))
  const [pw, ph] = fitMax(ow, oh, 1800)
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph }
  render(ctx, pw, ph, cur, { edit, original: showOrig, view: previewOn })
  if (refineCv) { ctx.save(); ctx.globalAlpha = 0.55; ctx.drawImage(refineCv, 0, 0, pw, ph); ctx.restore() }
  if (lasso.length > 1) {
    ctx.save(); ctx.scale(pw / cur.w, ph / cur.h); ctx.beginPath(); lasso.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.lineWidth = 2.5 * (cur.w / 800); ctx.setLineDash([8 * (cur.w / 800), 6 * (cur.w / 800)]); ctx.strokeStyle = '#fff'; ctx.stroke()
    ctx.lineDashOffset = 7 * (cur.w / 800); ctx.strokeStyle = '#2563eb'; ctx.stroke(); ctx.restore()
  }
}
function layout() {
  if (!cur) return
  const v = $('view'), z = +val('zoom').value
  const [ow, oh] = editing() ? [cur.w, cur.h] : outSize(cur.w, cur.h, cur.aspect, Math.max(cur.w, cur.h))
  const k = Math.min((v.clientWidth - 28) / ow, (v.clientHeight - 28) / oh) * z
  cv.style.width = Math.max(40, ow * k) + 'px'; cv.style.height = Math.max(40, oh * k) + 'px'
}
const redraw = () => { layout(); draw() }

// ---------- mask ----------
function alphaOf(c: HTMLCanvasElement): Uint8ClampedArray {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  const a = new Uint8ClampedArray(c.width * c.height)
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]
  return a
}
function setAlpha(c: HTMLCanvasElement, a: Uint8ClampedArray) {
  const x = c.getContext('2d')!, img = x.createImageData(c.width, c.height)
  for (let i = 0; i < a.length; i++) img.data[i * 4 + 3] = a[i]
  x.putImageData(img, 0, 0)
}
function rebuildCut(it: Item) {
  const refined = refineAlpha(alphaOf(it.mask), it.w, it.h, it.shift, it.soft, it.solid / 100, it.contrast / 100)
  const tmp = newCanvas(it.w, it.h); setAlpha(tmp, refined)
  const c = it.cut.getContext('2d')!
  c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, it.w, it.h); c.drawImage(it.fg, 0, 0)
  if (it.decon > 0) { // Decontaminate: pull edge colours toward the nearby sure-foreground colour, which removes old-background tint
    const img = c.getImageData(0, 0, it.w, it.h), clean = fusionFg(img.data, refined, it.w, it.h, Math.max(2, Math.round(Math.max(it.w, it.h) / 500))), k = it.decon / 100
    for (let i = 0; i < refined.length; i++) if (refined[i] > 4 && refined[i] < 250) for (let j = 0; j < 3; j++) img.data[i * 4 + j] += (clean[i * 4 + j] - img.data[i * 4 + j]) * k
    c.putImageData(img, 0, 0)
  }
  c.globalCompositeOperation = 'destination-in'; c.drawImage(tmp, 0, 0); c.globalCompositeOperation = 'source-over'
}
function snapshot(it: Item) { it.undo.push(alphaOf(it.mask)); it.fgUndo.push(null); if (it.undo.length > 8) { it.undo.shift(); it.fgUndo.shift() } it.redo = []; it.fgRedo = [] }
function regionEdit(it: Item, region: ArrayLike<number>, m: 'erase' | 'restore' = mode === 'restore' ? 'restore' : 'erase') {
  snapshot(it); setAlpha(it.mask, applyRegion(alphaOf(it.mask), region, it.w, it.h, m, Math.max(1, Math.round(it.w / 900)))); rebuildCut(it); syncPanel(); draw()
}
let lastSmart: { it: Item; x: number; y: number; pick: number } | null = null
/** Smart click: segment the object under the click (see segment.ts) and remove or restore it. Clicking the same spot again cycles the size. */
async function smartClick(it: Item, p: { x: number; y: number }) {
  const again = lastSmart && lastSmart.it === it && Math.hypot(lastSmart.x - p.x, lastSmart.y - p.y) < it.w * 0.01
  const pick = again ? (lastSmart!.pick + 1) % 3 : 0
  busy('Finding the outline')
  const region = await selectAt(it.orig, it.w, it.h, p.x, p.y, 1, pick, () => busy('Reading the photo once, a few seconds')).catch((e) => { console.warn(e); return null })
  busy(null)
  if (!region) { toast('The selection model could not load. Check your connection once, then try again.'); return }
  if (again && it.undo.length) stepHistory('undo')
  lastSmart = { it, x: p.x, y: p.y, pick }
  regionEdit(it, region, mode === 'restore' ? 'restore' : 'erase')
}
function stepHistory(dir: 'undo' | 'redo') {
  if (!cur) return
  const from = dir === 'undo' ? cur.undo : cur.redo, to = dir === 'undo' ? cur.redo : cur.undo
  const fromF = dir === 'undo' ? cur.fgUndo : cur.fgRedo, toF = dir === 'undo' ? cur.fgRedo : cur.fgUndo
  const a = from.pop(); if (!a) return
  const f = fromF.pop() ?? null
  to.push(alphaOf(cur.mask))
  if (f) { const fc = cur.fg.getContext('2d')!, now = fc.getImageData(f.x, f.y, f.d.width, f.d.height); fc.putImageData(f.d, f.x, f.y); toF.push({ x: f.x, y: f.y, d: now }) } else toF.push(null)
  setAlpha(cur.mask, a); rebuildCut(cur); syncPanel(); draw()
}

// ---------- model ----------
function busy(text: string | null) { $('busy').hidden = text === null; if (text) $('busyText').textContent = text }
/** Detail refine: model mask -> colour-aware alpha and cleaned edge colours (see core.matte). Runs on at most 1536 px. */
const MATTE_CAP = +(new URLSearchParams(location.search).get('mat') ?? (touchy ? 1536 : 2048)) // working size of the colour-aware edge stage
function applyMatte(it: Item) {
  if (!it.raw) return
  const k = Math.min(1, MATTE_CAP / Math.max(it.w, it.h)), mw = Math.max(1, Math.round(it.w * k)), mh = Math.max(1, Math.round(it.h * k))
  const rawC = newCanvas(it.w, it.h); setAlpha(rawC, it.raw)
  const sc = newCanvas(mw, mh), sx = sc.getContext('2d')!; sx.imageSmoothingQuality = 'high'; sx.drawImage(it.orig, 0, 0, mw, mh)
  const ac = newCanvas(mw, mh); ac.getContext('2d')!.drawImage(rawC, 0, 0, mw, mh)
  const res = matte(sx.getImageData(0, 0, mw, mh).data, alphaOf(ac), mw, mh, it.detail / 100)
  const fgSmall = newCanvas(mw, mh); fgSmall.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(res.fg), mw, mh), 0, 0)
  const alphaSmall = newCanvas(mw, mh); setAlpha(alphaSmall, res.alpha)
  const mc = it.mask.getContext('2d')!; mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, it.w, it.h); mc.imageSmoothingQuality = 'high'; mc.drawImage(alphaSmall, 0, 0, it.w, it.h)
  if (!location.search.includes('snap=0')) { // edge snapping at the photo's own size
    const full = it.orig.getContext('2d')!.getImageData(0, 0, it.w, it.h).data
    setAlpha(it.mask, snapAlpha(full, alphaOf(it.mask), it.w, it.h, it.detail / 100))
  }
  const fg = newCanvas(it.w, it.h), fx = fg.getContext('2d')!; fx.drawImage(it.orig, 0, 0)
  if (k === 1) fx.drawImage(fgSmall, 0, 0)
  else { // clean colours only along the soft edge, keep the full resolution photo everywhere else
    const up = newCanvas(it.w, it.h), ux = up.getContext('2d')!; ux.imageSmoothingQuality = 'high'; ux.drawImage(fgSmall, 0, 0, it.w, it.h)
    const a = alphaOf(it.mask), o = fx.getImageData(0, 0, it.w, it.h), u = ux.getImageData(0, 0, it.w, it.h)
    for (let i = 0; i < a.length; i++) if (a[i] > 4 && a[i] < 250) { o.data[i * 4] = u.data[i * 4]; o.data[i * 4 + 1] = u.data[i * 4 + 1]; o.data[i * 4 + 2] = u.data[i * 4 + 2] }
    fx.putImageData(o, 0, 0)
  }
  it.fg = fg
  if (it.fine && it.detail > 0) applyFine(it)
}
/** Writes the matting model's alpha and its cleaned edge colours into the mask and foreground. */
function applyFine(it: Item) {
  const f = it.fine!, ac = newCanvas(f.mw, f.mh); setAlpha(ac, f.alpha)
  const mc = it.mask.getContext('2d')!; mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, it.w, it.h); mc.imageSmoothingQuality = 'high'; mc.drawImage(ac, 0, 0, it.w, it.h)
  const full = it.orig.getContext('2d')!.getImageData(0, 0, it.w, it.h).data
  setAlpha(it.mask, snapAlpha(full, alphaOf(it.mask), it.w, it.h, it.detail / 100))
  const fs_ = newCanvas(f.mw, f.mh); fs_.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(f.fg), f.mw, f.mh), 0, 0)
  const fx = it.fg.getContext('2d')!, up = newCanvas(it.w, it.h), ux = up.getContext('2d')!; ux.imageSmoothingQuality = 'high'; ux.drawImage(fs_, 0, 0, it.w, it.h)
  const a = alphaOf(it.mask), o = fx.getImageData(0, 0, it.w, it.h), u = ux.getImageData(0, 0, it.w, it.h)
  for (let i = 0; i < a.length; i++) if (a[i] > 4 && a[i] < 250) { o.data[i * 4] = u.data[i * 4]; o.data[i * 4 + 1] = u.data[i * 4 + 1]; o.data[i * 4 + 2] = u.data[i * 4 + 2] }
  fx.putImageData(o, 0, 0)
}
/** Hair-strand detail: the matting model re-solves the edge band of the finished mask. Off with ?vm=0, and in Fast mode. */
async function fineDetail(it: Item) {
  if (location.search.includes('vm=0') || val('model').value === 'fast' || it.detail <= 0) return
  // the matting model gains little past about 1000 px, and its cost grows with pixels
  const k = Math.min(1, +(new URLSearchParams(location.search).get('vmcap') ?? (touchy ? 1024 : 1280)) / Math.max(it.w, it.h)), mw = Math.max(1, Math.round(it.w * k)), mh = Math.max(1, Math.round(it.h * k))
  const sc = newCanvas(mw, mh), sx = sc.getContext('2d')!; sx.imageSmoothingQuality = 'high'; sx.drawImage(it.orig, 0, 0, mw, mh)
  const rgba = sx.getImageData(0, 0, mw, mh).data, ac = newCanvas(mw, mh); ac.getContext('2d')!.drawImage(it.mask, 0, 0, mw, mh)
  const r = await refineWithMatting(rgba, alphaOf(ac), mw, mh, (d, t) => busy(`Fine hair and edge detail, ${Math.min(d + 1, t)} of ${t}`))
  if (!r) return
  it.fine = { alpha: r, fg: fusionFg(rgba, r, mw, mh, Math.max(2, Math.round(Math.max(mw, mh) / 300))), mw, mh }; applyFine(it)
}
async function cutout(it: Item) {
  it.status = 'working'; renderQueue(); busy('Preparing the cutout model')
  try {
    const q = val('model').value
    let usedMax = false
    if (q === 'max') { // experimental WebGPU model: on any failure fall through to the standard path
      try {
        await loadBiRefNet((d, t) => busy(`Downloading the detail model once, ${Math.round(d / 1e6)} of ${Math.round(t / 1e6)} MB`))
        busy('Cutting out in fine detail, this takes a while'); await new Promise((r) => setTimeout(r, 30))
        it.raw = await birefnetMask(it.orig); usedMax = true
      } catch (e) { console.warn('max detail unavailable', e); busy('Max detail is not available here, using Best'); await new Promise((r) => setTimeout(r, 1200)) }
    }
    if (usedMax) {
      busy('Refining edges and colours'); await new Promise((r) => setTimeout(r, 30))
      it.fine = undefined; applyMatte(it); it.base = alphaOf(it.mask); rebuildCut(it); it.undo = []; it.redo = []; it.fgUndo = []; it.fgRedo = []; it.status = 'done'
      busy(null); renderQueue(); if (cur === it) { syncPanel(); redraw() }; return
    }
    const { removeBackground } = await import('@imgly/background-removal')
    const model = q === 'fast' ? 'isnet_quint8' : 'isnet_fp16', passes = q === 'fast' || q === 'balanced' ? 1 : 2 // best and closeup look twice
    const run = async (src: HTMLCanvasElement, label: string, mirrored = false) => {
      const blob: Blob = await new Promise((res) => src.toBlob((b) => res(b!), 'image/png'))
      const out = await removeBackground(blob, {
        publicPath: new URL('/imgly/', location.href).href, model, device: 'cpu',
        progress: (key, c, t) => busy(key.startsWith('fetch:') ? `Loading the model, ${Math.round((c / t) * 100)} percent` : label),
      })
      const bmp = await createImageBitmap(out), c = newCanvas(src.width, src.height), x = c.getContext('2d')!
      if (mirrored) { x.translate(src.width, 0); x.scale(-1, 1) } // undo the mirror
      x.drawImage(bmp, 0, 0, src.width, src.height); return alphaOf(c)
    }
    const look = (n: number) => `Cutting out the subject${passes > 1 ? `, pass ${n} of ${passes}` : ''}`
    let a = await run(it.orig, look(1))
    if (passes > 1) { // second look at the mirrored photo, averaged: the model's mistakes rarely match
      const f = newCanvas(it.w, it.h), fx = f.getContext('2d')!; fx.translate(it.w, 0); fx.scale(-1, 1); fx.drawImage(it.orig, 0, 0)
      const b = await run(f, look(2), true); a = Uint8ClampedArray.from(a, (v, i) => (v + b[i]) / 2)
    }
    if (q === 'closeup') { // opt-in: the model sees about 1024 px, so when the subject is small in the frame, look again at just the subject so it gets more of those pixels. It can misjudge hard scenes, so it is not the default
      const box = subjectBox(a, it.w, it.h)
      if (box) {
        busy('Looking closer at the subject'); await new Promise((r) => setTimeout(r, 30))
        const cc = newCanvas(box.w, box.h); cc.getContext('2d')!.drawImage(it.orig, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
        const ca = await run(cc, 'Looking closer at the subject')
        a = mergeCrop(a, ca, box, it.w, it.h)
      }
    }
    busy('Refining edges and colours'); await new Promise((r) => setTimeout(r, 30))
    it.raw = a; it.fine = undefined; applyMatte(it); await fineDetail(it)
    it.base = alphaOf(it.mask); rebuildCut(it); it.undo = []; it.redo = []; it.fgUndo = []; it.fgRedo = []; it.status = 'done'
  } catch (e) { console.error('cutout failed', e); it.status = 'error'; it.err = e instanceof Error ? e.message : String(e) }
  busy(null); renderQueue(); if (cur === it) { syncPanel(); redraw() }
}
let pumping = false
async function pump() {
  if (pumping) return; pumping = true
  for (;;) { const it = items.find((i) => i.status === 'queued'); if (!it) break; await cutout(it) }
  pumping = false
}

// ---------- items ----------
async function addFiles(files: Iterable<File | Blob>, nameFor?: string) {
  let bad = 0
  for (const f of files) {
    if (!f.type.startsWith('image/') && !/\.(heic|heif|jpe?g|png|webp|avif|gif|bmp)$/i.test((f as File).name ?? '')) { bad++; continue }
    try {
      const bmp = await decode(f)
      const [w, h] = fitMax(bmp.width, bmp.height, MAX_SIDE)
      const orig = newCanvas(w, h), oc = orig.getContext('2d')!; oc.imageSmoothingQuality = 'high'; oc.drawImage(bmp, 0, 0, w, h); bmp.close()
      const [tw, th] = fitMax(w, h, 160), t = newCanvas(tw, th); t.getContext('2d')!.drawImage(orig, 0, 0, tw, th)
      const it: Item = {
        id: nextId++, name: nameFor ?? ((f as File).name ?? '').replace(/\.[^.]+$/, '') ?? 'image', w, h, orig, fg: orig, detail: 85, mask: newCanvas(w, h), cut: newCanvas(w, h),
        thumb: t.toDataURL('image/jpeg', 0.7), status: 'queued', bg: { ...lastLook.bg }, aspect: lastLook.aspect, shadow: lastLook.shadow,
        dx: 0, dy: 0, scale: 1, rot: 0, flip: false, shift: 0, soft: 0, solid: 45, contrast: 0, decon: 0, undo: [], redo: [], fgUndo: [], fgRedo: [],
      }
      if (!it.name) it.name = 'image'
      items.push(it); if (!cur) select(it)
    } catch { bad++ }
  }
  if (bad) toast(bad === 1 ? 'That file could not be opened. Use a JPG, PNG or WebP picture (HEIC may need converting first).' : `${bad} files could not be opened. Use JPG, PNG or WebP pictures.`)
  if (items.length) go('app')
  renderQueue(); pump()
}
function select(it: Item) { cur = it; renderQueue(); syncPanel(); redraw(); photoSwatches() }
function renderQueue() {
  const q = $('queue'); q.textContent = ''
  for (const it of items) {
    const b = document.createElement('button'); b.className = 'thumb' + (it === cur ? ' on' : ''); b.title = it.name
    const im = new Image(); im.src = it.thumb; im.alt = it.name; b.append(im)
    if (it.status !== 'done') { const s = document.createElement('i'); s.textContent = it.status === 'error' ? 'Failed' : it.status === 'working' ? 'Working' : 'Waiting'; b.append(s) }
    b.onclick = () => select(it); q.append(b)
  }
}

// ---------- colour ----------
const tcolor = (it: Item) => it.bg[ctarget === 'color' ? 'color' : ctarget]
function setColor(hex: string) {
  if (!cur) return
  if (ctarget === 'color') { cur.bg.kind = 'color'; cur.bg.color = hex } else { cur.bg.kind = 'gradient'; cur.bg[ctarget] = hex }
  lastLook = { bg: { ...cur.bg }, aspect: cur.aspect, shadow: cur.shadow }; syncPanel(); draw()
}
function swatch(hex: string, onclick: () => void, small = false) {
  const b = document.createElement('button'); b.style.background = hex; b.title = hex; b.setAttribute('aria-label', hex)
  if (small) b.classList.add('small'); b.onclick = onclick; return b
}
function paintSwatches() {
  const it = cur, now = it ? tcolor(it).toLowerCase() : ''
  const fill = (id: string, list: string[]) => { const el = $(id); el.textContent = ''; list.forEach((c) => { const b = swatch(c, () => setColor(c)); if (c.toLowerCase() === now) b.classList.add('sel'); el.append(b) }) }
  fill('pins', pins); $('pinsEmpty').hidden = pins.length > 0
  fill('fromPhoto', it?.palette ?? [])
  $('pin').textContent = pins.includes(now) ? 'Unpin colour' : 'Pin colour'
}
function photoSwatches() {
  if (!cur) return
  if (!cur.palette) { const [w, h] = fitMax(cur.w, cur.h, 96), t = newCanvas(w, h), x = t.getContext('2d')!; x.drawImage(cur.orig, 0, 0, w, h); cur.palette = dominantColors(x.getImageData(0, 0, w, h).data, 8) }
  paintSwatches()
}
function buildPalette() {
  const g = $('groups')
  GROUPS.forEach(([name, list]) => {
    const t = document.createElement('div'); t.className = 'gname'; t.textContent = name
    const row = document.createElement('div'); row.className = 'sw'; list.forEach((c) => row.append(swatch(c, () => setColor(c)))); g.append(t, row)
  })
  const gp = $('gpresets')
  GRADS.forEach(([a, c]) => { const b = document.createElement('button'); b.style.background = `linear-gradient(135deg,${a},${c})`; b.title = `${a} to ${c}`; b.onclick = () => { if (!cur) return; cur.bg.kind = 'gradient'; cur.bg.c1 = a; cur.bg.c2 = c; syncPanel(); draw() }; gp.append(b) })
  const apply = () => {
    const raw = val('code').value, hex = parseColor(raw) ?? namedColor(raw)
    val('code').classList.toggle('bad', !hex && raw.trim() !== ''); if (hex) setColor(hex)
  }
  val('code').onchange = apply; val('code').onkeydown = (e) => e.key === 'Enter' && apply()
  val('native').oninput = () => setColor(val('native').value)
  $('pin').onclick = () => {
    if (!cur) return; const c = tcolor(cur).toLowerCase()
    pins = pins.includes(c) ? pins.filter((p) => p !== c) : [c, ...pins].slice(0, 24); localStorage.setItem('meebg-pins', JSON.stringify(pins)); paintSwatches()
  }
  $('pickPhoto').onclick = () => setTool('pick')
  if ('EyeDropper' in window) {
    $('eyedrop').hidden = false
    $('eyedrop').onclick = async () => { try { const r = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open(); setColor(r.sRGBHex) } catch { /* cancelled */ } }
  }
  document.querySelectorAll<HTMLElement>('#ctarget button').forEach((b) => (b.onclick = () => { ctarget = b.dataset.t as CT; syncPanel() }))
}
function namedColor(s: string): string | null { // CSS colour names, via the browser
  const x = newCanvas(1, 1).getContext('2d')!; x.fillStyle = '#010203'; x.fillStyle = s.trim()
  const v = x.fillStyle as string; return /^[a-z]+$/i.test(s.trim()) && v !== '#010203' ? v : null
}

// ---------- panel ----------
const HINTS: Record<Tool, string> = {
  move: 'Drag the subject to move it. Pinch on a phone to resize.',
  brush: 'Paint over the part you want gone, or switch to Restore to bring a part back.',
  magic: 'Click an area. Everything of a similar colour around it is removed or restored.',
  smart: 'Click an object or part and the app finds its outline. Remove or Restore decides what happens. Click the same spot again for a bigger or smaller piece. The first click loads a small model.',
  lasso: 'Draw around a part and let go. It is removed or restored. "Keep inside" removes everything outside your line.',
  refine: 'Paint along hair, fur or leaves. The edge under the paint is rebuilt from the photo\'s own colours.',
  pick: 'Click the photo to take that colour for the background.',
  pan: 'Drag to scroll when zoomed in.',
}
function syncPanel() {
  const it = cur; if (!it) return
  const k = it.bg.kind
  document.querySelectorAll<HTMLElement>('#bgkind button').forEach((b) => b.classList.toggle('on', b.dataset.k === k))
  document.querySelectorAll<HTMLElement>('.grp').forEach((g) => (g.hidden = !(g.dataset.for ?? '').split(' ').includes(k)))
  $('ctarget').hidden = k !== 'gradient'
  if (k === 'gradient' && ctarget === 'color') ctarget = 'c1'
  if (k !== 'gradient') ctarget = 'color'
  document.querySelectorAll<HTMLElement>('#ctarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === ctarget))
  const c = tcolor(it); $('curSw').style.background = c; if (document.activeElement !== val('code')) val('code').value = c; val('native').value = c; val('code').classList.remove('bad')
  val('gang').value = String(it.bg.angle); $('gangv').textContent = it.bg.angle + '°'
  val('bluramt').value = String(it.bg.blur); $('blurv').textContent = String(it.bg.blur)
  $('bgname').textContent = it.bg.imgName ?? 'No image chosen'
  val('scale').value = String(Math.round(it.scale * 100)); $('scalev').textContent = Math.round(it.scale * 100) + '%'
  val('rot').value = String(it.rot); $('rotv').textContent = it.rot + '°'
  val('sh').value = String(it.shadow); $('shv').textContent = it.shadow ? it.shadow + '%' : 'Off'
  document.querySelectorAll<HTMLElement>('#aspect button').forEach((b) => b.classList.toggle('on', b.dataset.a === it.aspect))
  val('shift').value = String(it.shift); $('shiftv').textContent = String(it.shift)
  val('soft').value = String(it.soft); $('softv').textContent = String(it.soft)
  val('detail').value = String(it.detail); $('detailv').textContent = it.detail + '%'
  val('contrast').value = String(it.contrast); $('contrastv').textContent = it.contrast ? it.contrast + '%' : 'Off'
  val('decon').value = String(it.decon); $('deconv').textContent = it.decon ? it.decon + '%' : 'Off'
  val('solid').value = String(it.solid); $('solidv').textContent = it.solid ? it.solid + '%' : 'Off'
  $<HTMLButtonElement>('undo').disabled = !it.undo.length; $<HTMLButtonElement>('redo').disabled = !it.redo.length
  $('fmtnote').textContent = it.status === 'error' ? 'This image failed: ' + it.err : fmt === 'jpg' ? 'JPG has no transparency. A transparent background is saved as white.' : fmt === 'png' ? 'PNG keeps transparency.' : 'WebP keeps transparency and is smaller.'
  $('qualv').textContent = val('qual').value + '%'
  document.querySelectorAll<HTMLElement>('#bpre button').forEach((b) => b.classList.toggle('on', b.dataset.s === val('bsize').value))
  $('bsizev').textContent = val('bsize').value; $('bhardv').textContent = val('bhard').value + '%'; $('tolv').textContent = val('tol').value
  paintSwatches()
}
function touch(fn: (it: Item) => void) { if (!cur) return; fn(cur); lastLook = { bg: { ...cur.bg }, aspect: cur.aspect, shadow: cur.shadow }; syncPanel(); redraw() }
const tab = (name: string) => {
  document.querySelectorAll<HTMLElement>('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === name))
  document.querySelectorAll<HTMLElement>('.tab').forEach((t) => (t.hidden = t.dataset.tab !== name))
}
function setTool(t: Tool) {
  tool = t
  document.querySelectorAll<HTMLElement>('#tools [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t))
  document.querySelectorAll<HTMLElement>('#opts [data-for]').forEach((e) => (e.hidden = !e.dataset.for!.split(' ').includes(t)))
  $('keepchip').hidden = t !== 'lasso'; if (t !== 'lasso' && mode === 'keep') setMode('erase') // "Keep inside" only makes sense for the lasso
  $('hintline').textContent = HINTS[t] + (editing() ? ' This view shows the whole photo.' : '')
  $('opts').classList.toggle('empty', ![...document.querySelectorAll('#opts > *:not(.hintline)')].some((e) => !(e as HTMLElement).hidden))
  cv.style.cursor = t === 'move' ? 'grab' : t === 'pan' ? 'default' : t === 'pick' ? 'crosshair' : t === 'lasso' || t === 'magic' || t === 'smart' ? 'crosshair' : 'none'
  cv.style.touchAction = t === 'pan' ? 'pan-x pan-y' : 'none'; $('cursor').style.display = 'none'; lasso = []; redraw()
}
function setMode(m: 'erase' | 'restore' | 'keep') { mode = m; document.querySelectorAll<HTMLElement>('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)) }

function build() {
  buildPalette()
  document.querySelectorAll<HTMLElement>('#bgkind button').forEach((b) => (b.onclick = () => {
    const k = b.dataset.k as Kind
    touch((it) => (it.bg.kind = k)); if (k === 'image' && !cur?.bg.img) $('bgfile').click()
  }))
  val('gang').oninput = () => touch((it) => (it.bg.angle = +val('gang').value))
  val('bluramt').oninput = () => touch((it) => (it.bg.blur = +val('bluramt').value))
  val('scale').oninput = () => touch((it) => (it.scale = +val('scale').value / 100))
  val('rot').oninput = () => touch((it) => (it.rot = +val('rot').value))
  val('sh').oninput = () => touch((it) => (it.shadow = +val('sh').value))
  $('flip').onclick = () => touch((it) => (it.flip = !it.flip))
  $('resetpos').onclick = () => touch((it) => { it.dx = it.dy = 0; it.scale = 1; it.rot = 0; it.flip = false })
  document.querySelectorAll<HTMLElement>('#aspect button').forEach((b) => (b.onclick = () => touch((it) => (it.aspect = b.dataset.a!))))
  $('bgall').onclick = () => { if (!cur) return; items.forEach((i) => { i.bg = { ...cur!.bg }; i.aspect = cur!.aspect; i.shadow = cur!.shadow }); redraw() }
  $('pickbg').onclick = () => $('bgfile').click()
  val('bgfile').onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return
    let img: ImageBitmap
    try { img = await decode(f) } catch { toast('That background picture could not be opened.'); (e.target as HTMLInputElement).value = ''; return }
    touch((it) => { it.bg.kind = 'image'; it.bg.img = img; it.bg.imgName = f.name }); (e.target as HTMLInputElement).value = ''
  }
    val('detail').onchange = async () => {
    if (!cur?.raw) return; const it = cur
    busy('Refining detail'); await new Promise((r) => setTimeout(r, 30))
    snapshot(it); it.detail = +val('detail').value; applyMatte(it); it.base = alphaOf(it.mask); rebuildCut(it); busy(null); syncPanel(); draw()
  }
  val('detail').oninput = () => ($('detailv').textContent = val('detail').value + '%')
  const edge = (k: 'shift' | 'soft' | 'solid' | 'contrast' | 'decon') => {
    let t = 0
    val(k).oninput = () => { if (!cur) return; cur[k] = +val(k).value; syncPanel(); clearTimeout(t); t = window.setTimeout(() => { if (cur) { rebuildCut(cur); draw() } }, 120) }
  }
  edge('shift'); edge('soft'); edge('solid'); edge('contrast'); edge('decon')
  document.querySelectorAll<HTMLElement>('#prev button').forEach((b) => (b.onclick = () => { previewOn = b.dataset.p!; document.querySelectorAll<HTMLElement>('#prev button').forEach((x) => x.classList.toggle('on', x === b)); draw() }))
  for (const id of ['bsize', 'bhard', 'qual', 'tol']) val(id).oninput = syncPanel
  document.querySelectorAll<HTMLElement>('#bpre button').forEach((b) => (b.onclick = () => { val('bsize').value = b.dataset.s!; syncPanel() }))
  document.querySelectorAll<HTMLElement>('[data-pick]').forEach((b) => (b.onclick = () => setTool(b.dataset.pick as Tool)))
  document.querySelectorAll<HTMLElement>('#mode button').forEach((b) => (b.onclick = () => setMode(b.dataset.m as 'erase' | 'restore' | 'keep')))
  for (const id of ['model', 'model2']) val(id).onchange = () => { val('model').value = val('model2').value = val(id).value }
  $('resetmask').onclick = () => { if (!cur?.base) return; setAlpha(cur.mask, cur.base); cur.shift = cur.soft = 0; cur.solid = 45; cur.undo = []; cur.redo = []; cur.fgUndo = []; cur.fgRedo = []; rebuildCut(cur); syncPanel(); draw() }
  $('redo-cut').onclick = () => { if (cur) { cur.status = 'queued'; cur.shift = cur.soft = 0; cur.solid = 45; renderQueue(); pump() } }
  document.querySelectorAll<HTMLElement>('#tabs button').forEach((b) => (b.onclick = () => tab(b.dataset.tab!)))
  document.querySelectorAll<HTMLElement>('#fmt button').forEach((b) => (b.onclick = () => {
    fmt = b.dataset.f as typeof fmt; document.querySelectorAll<HTMLElement>('#fmt button').forEach((x) => x.classList.toggle('on', x === b)); syncPanel()
  }))
  document.querySelectorAll<HTMLElement>('#tools [data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool as Tool)))
  $('undo').onclick = () => stepHistory('undo'); $('redo').onclick = () => stepHistory('redo')
  const o = $('orig'), set = (v: boolean) => { showOrig = v; draw() }
  o.onpointerdown = () => set(true); o.onpointerup = o.onpointerleave = o.onpointercancel = () => set(false)
  val('zoom').oninput = redraw
  $('view').addEventListener('wheel', (e) => { // Ctrl or Cmd with the wheel, and a trackpad pinch, zoom around the pointer
    if (!cur || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    const v = $('view'), r = cv.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height
    val('zoom').value = String(Math.min(8, Math.max(1, +val('zoom').value * Math.exp(-e.deltaY * 0.01)))); redraw()
    const n = cv.getBoundingClientRect(); v.scrollLeft += n.left + n.width * fx - e.clientX; v.scrollTop += n.top + n.height * fy - e.clientY
  }, { passive: false })
  $('dl').onclick = () => cur && download(cur, true)
  $('dlall').onclick = async () => { for (const it of items) if (it.status === 'done') { await download(it); await new Promise((r) => setTimeout(r, 400)) } }
  const pickFiles = () => val('file').click()
  $('add').onclick = pickFiles; $('heroPick').onclick = pickFiles
  val('file').onchange = (e) => { const t = e.target as HTMLInputElement; addFiles(Array.from(t.files ?? [])); t.value = '' }
  $('heroSample').onclick = async () => { const r = await fetch('/demo/sample.webp'); addFiles([await r.blob()], 'sample') }
  $('theme').onclick = () => theme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true)
  if ('gpu' in navigator && !touchy) $('maxopt').hidden = false // needs WebGPU and a lot of memory, so not offered on phones
  // follows the device's light or dark setting (live, if it changes) until the person picks one with the sun/moon button
  const mq = matchMedia('(prefers-color-scheme: light)'), chosen = () => localStorage.getItem('meebg-theme') as 'light' | 'dark' | null
  theme(chosen() ?? (mq.matches ? 'light' : 'dark'))
  mq.addEventListener('change', () => { if (!chosen()) theme(mq.matches ? 'light' : 'dark') })
  addEventListener('resize', redraw)
  let depth = 0; const veil = $('veil')
  addEventListener('dragenter', () => { depth++; veil.classList.add('on') })
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; veil.classList.remove('on') } })
  addEventListener('dragover', (e) => e.preventDefault())
  addEventListener('drop', (e) => { e.preventDefault(); depth = 0; veil.classList.remove('on'); addFiles(Array.from(e.dataTransfer?.files ?? [])) })
  addEventListener('paste', (e) => addFiles(Array.from(e.clipboardData?.files ?? [])))
  addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'app' || (e.target as HTMLElement).matches('input[type=text],select')) return
    const k = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); stepHistory(e.shiftKey ? 'redo' : 'undo'); return }
    const map: Record<string, Tool> = { v: 'move', b: 'brush', m: 'magic', s: 'smart', l: 'lasso', r: 'refine', i: 'pick' }
    if (map[k]) setTool(map[k]); else if (k === 'e') setMode(mode === 'erase' ? 'restore' : 'erase')
    else if (k === '[' || k === ']') { val('bsize').value = String(Math.max(5, Math.min(300, +val('bsize').value + (k === ']' ? 10 : -10)))); syncPanel() }
  })
  // MeeBuilds account: the account page leaves a small hint (name, picture) so the buttons can say who is signed in without loading Firebase here
  try { const h = JSON.parse(localStorage.getItem('meegroup-hint') ?? 'null') as { name?: string; picture?: string } | null; if (h?.name) document.querySelectorAll<HTMLElement>('[data-acct]').forEach((a) => { a.textContent = h.name!.split(' ')[0]; a.title = 'Your MeeBuilds account' }) } catch { /* bad hint */ }
  // offline use after the first visit (not in dev, and not under automated tests unless asked with ?sw=1)
  if ('serviceWorker' in navigator && !import.meta.env.DEV && (!navigator.webdriver || location.search.includes('sw=1'))) navigator.serviceWorker.register('/sw.js').catch(() => { /* private mode or blocked: the app works the same online */ })
  initContextMenu()
  // pinch or Ctrl+wheel over the picture zooms the picture, never the whole page (Safari's own pinch events are cancelled here)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) $('view').addEventListener(ev, (e) => e.preventDefault())
  // home page
  const cmp = $('cmp'), range = val('cmpRange'); range.oninput = () => cmp.style.setProperty('--p', range.value + '%')
  $('appsNav').innerHTML = MEE_APPS.map((a) => a.live
    ? `<li><a href="${a.url}" target="_blank" rel="noopener">${a.name}${a.current ? ' <span class="tag">this app</span>' : ''}<small>${a.blurb}</small></a></li>`
    : `<li><span class="off">${a.name} <span class="tag">soon</span><small>${a.blurb}</small></span></li>`).join('')
  // reveal sections as they scroll in
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.12 })
  document.querySelectorAll('.band h2, .band .sub, .cards article, .steps li, .faq details').forEach((el) => { el.classList.add('rv'); io.observe(el) })
  $('yr').textContent = String(new Date().getFullYear())
}
const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
const MOON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
// the button shows where a click takes you: a sun in dark mode (go light), a moon in light mode (go dark)
function theme(t: 'light' | 'dark', save = false) {
  document.documentElement.dataset.theme = t; if (save) localStorage.setItem('meebg-theme', t)
  const b = $('theme'); b.innerHTML = t === 'dark' ? SUN : MOON; const l = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; b.title = l; b.setAttribute('aria-label', l)
}
function go(v: 'home' | 'app') { if (location.hash !== (v === 'app' ? '#app' : '')) history.pushState(null, '', v === 'app' ? '#app' : location.pathname); view() }
function view() {
  const app = location.hash === '#app' && items.length > 0
  document.body.dataset.view = app ? 'app' : 'home'
  if (location.hash === '#app' && !app) history.replaceState(null, '', location.pathname)
  if (app) requestAnimationFrame(redraw); else scrollTo(0, 0)
}

// ---------- brush, wand, lasso, move ----------
let tmpBrush: HTMLCanvasElement | null = null
function stamp(it: Item, x: number, y: number) {
  const size = +val('bsize').value * (it.w / 1000), r = Math.max(1, size / 2), hard = +val('bhard').value / 100
  const grad = (c: CanvasRenderingContext2D, cx: number, cy: number) => {
    const g = c.createRadialGradient(cx, cy, r * hard, cx, cy, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill()
  }
  const m = it.mask.getContext('2d')!, k = it.cut.getContext('2d')!
  m.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over'; grad(m, x, y); m.globalCompositeOperation = 'source-over'
  if (mode === 'erase') { k.globalCompositeOperation = 'destination-out'; grad(k, x, y); k.globalCompositeOperation = 'source-over' }
  else {
    const bx = Math.floor(x - r), by = Math.floor(y - r), bs = Math.ceil(r * 2) + 2
    tmpBrush = tmpBrush ?? newCanvas(1, 1); tmpBrush.width = bs; tmpBrush.height = bs
    const t = tmpBrush.getContext('2d')!; t.drawImage(it.orig, bx, by, bs, bs, 0, 0, bs, bs)
    t.globalCompositeOperation = 'destination-in'; grad(t, x - bx, y - by); k.drawImage(tmpBrush, bx, by)
  }
}
function stampRefine(it: Item, x: number, y: number) {
  refineCv = refineCv ?? newCanvas(it.w, it.h)
  const c = refineCv.getContext('2d')!; c.fillStyle = '#f59e0b'; c.beginPath(); c.arc(x, y, Math.max(1, (+val('bsize').value * (it.w / 1000)) / 2), 0, 7); c.fill()
}
async function finishRefine(it: Item) {
  const paint = refineCv; refineCv = null; if (!paint) return
  busy('Rebuilding the edge'); await new Promise((r) => setTimeout(r, 30))
  try {
    const rgba = it.orig.getContext('2d')!.getImageData(0, 0, it.w, it.h).data, sd = paint.getContext('2d')!.getImageData(0, 0, it.w, it.h).data
    const region = new Uint8Array(it.w * it.h); for (let i = 0; i < region.length; i++) region[i] = sd[i * 4 + 3] > 127 ? 1 : 0
    const alpha = alphaOf(it.mask), r = resolveRegion(rgba, alpha, region, it.w, it.h)
    if (r) {
      for (let y = 0; y < r.ch; y++) for (let x = 0; x < r.cw; x++) alpha[(y + r.y0) * it.w + x + r.x0] = r.alpha[y * r.cw + x]
      setAlpha(it.mask, alpha)
      const fc = it.fg.getContext('2d')!, crop = fc.getImageData(r.x0, r.y0, r.cw, r.ch)
      it.fgUndo[it.fgUndo.length - 1] = { x: r.x0, y: r.y0, d: new ImageData(new Uint8ClampedArray(crop.data), r.cw, r.ch) }
      for (let j = 0; j < r.cw * r.ch; j++) if (r.fg[j * 4 + 3]) { crop.data[j * 4] = r.fg[j * 4]; crop.data[j * 4 + 1] = r.fg[j * 4 + 1]; crop.data[j * 4 + 2] = r.fg[j * 4 + 2] }
      fc.putImageData(crop, r.x0, r.y0); rebuildCut(it)
    }
  } finally { paint.width = paint.height = 0; busy(null); syncPanel(); draw() }
}
function pointerSetup() {
  const pts = new Map<number, { x: number; y: number }>()
  let last: { x: number; y: number } | null = null, painting = false, drawingLasso = false, pinch = 0, pinchScale = 1
  let zp: { d: number; z: number; cx: number; cy: number } | null = null // two-finger zoom and pan in the editing tools
  const toImg = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cur!.w, y: ((e.clientY - r.top) / r.height) * cur!.h } }
  const cur$ = $('cursor')
  const moveCursor = (e: PointerEvent) => {
    if ((tool !== 'brush' && tool !== 'refine') || !cur) { cur$.style.display = 'none'; return }
    const px = +val('bsize').value * (cv.getBoundingClientRect().width / 1000)
    Object.assign(cur$.style, { display: e.pointerType === 'mouse' ? 'block' : 'none', width: px + 'px', height: px + 'px', left: e.clientX + 'px', top: e.clientY + 'px' })
  }
  cv.onpointerleave = () => (cur$.style.display = 'none')
  cv.onpointerdown = (e) => {
    if (!cur || cur.status !== 'done' || tool === 'pan') return
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 2 && tool !== 'move') { // a second finger turns the gesture into zoom and pan, and drops the stroke the first finger started
      if (painting || drawingLasso) { if (painting && tool !== 'pick' && cur.undo.length) { const a = cur.undo.pop()!; cur.fgUndo.pop(); setAlpha(cur.mask, a); rebuildCut(cur) } painting = false; drawingLasso = false; lasso = []; refineCv = null }
      const [a, b] = [...pts.values()]; zp = { d: Math.hypot(a.x - b.x, a.y - b.y), z: +val('zoom').value, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; draw(); return
    }
    if (tool === 'move') {
      cv.style.cursor = 'grabbing'; last = { x: e.clientX, y: e.clientY }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); pinchScale = cur.scale }
    } else if (tool === 'brush') { snapshot(cur); painting = true; const p = toImg(e); last = p; stamp(cur, p.x, p.y); draw(); syncPanel() }
    else if (tool === 'refine') { snapshot(cur); painting = true; const p = toImg(e); last = p; stampRefine(cur, p.x, p.y); draw(); syncPanel() }
    else if (tool === 'lasso') { drawingLasso = true; lasso = [toImg(e)] }
    else if (tool === 'smart') void smartClick(cur, toImg(e))
    else if (tool === 'magic') {
      const p = toImg(e), px = cur.orig.getContext('2d')!.getImageData(0, 0, cur.w, cur.h).data
      regionEdit(cur, floodRegion(px, cur.w, cur.h, p.x, p.y, +val('tol').value, val('contig').checked))
    } else if (tool === 'pick') {
      const p = toImg(e), d = cur.orig.getContext('2d')!.getImageData(Math.min(cur.w - 1, Math.max(0, Math.round(p.x))), Math.min(cur.h - 1, Math.max(0, Math.round(p.y))), 1, 1).data
      setColor('#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join(''))
    }
  }
  cv.onpointermove = (e) => {
    moveCursor(e); if (!cur) return
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (zp && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, v = $('view')
      v.scrollLeft -= cx - zp.cx; v.scrollTop -= cy - zp.cy; zp.cx = cx; zp.cy = cy
      val('zoom').value = String(Math.min(8, Math.max(1, zp.z * (d / zp.d)))); redraw(); return
    }
    if (tool === 'pick' && pts.has(e.pointerId)) { cv.onpointerdown!(e); return }
    if (tool === 'move' && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
      cur.scale = Math.min(2.5, Math.max(0.2, pinchScale * (d / pinch))); syncPanel(); draw(); return
    }
    if (tool === 'move' && pts.size === 1 && last) {
      const r = cv.getBoundingClientRect()
      cur.dx += (e.clientX - last.x) / r.width; cur.dy += (e.clientY - last.y) / r.height; last = { x: e.clientX, y: e.clientY }; draw()
    } else if (painting && last && (tool === 'brush' || tool === 'refine')) {
      const p = toImg(e), step = Math.max(0.5, +val('bsize').value * (cur.w / 1000) * 0.12)
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / step))
      for (let i = 1; i <= n; i++) (tool === 'refine' ? stampRefine : stamp)(cur, last.x + ((p.x - last.x) * i) / n, last.y + ((p.y - last.y) * i) / n)
      last = p; draw()
    } else if (drawingLasso) { const p = toImg(e), l = lasso[lasso.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > cur.w / 400) { lasso.push(p); draw() } }
  }
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId)
    if (zp) { if (pts.size < 2) zp = null; return }
    if (tool === 'move') { cv.style.cursor = 'grab'; last = pts.size === 1 ? { ...[...pts.values()][0] } : null }
    if (painting && tool === 'refine') { painting = false; if (cur) void finishRefine(cur) }
    else if (painting) { painting = false; if (cur && (cur.shift || cur.soft || cur.solid)) rebuildCut(cur); draw(); syncPanel() }
    if (drawingLasso && cur) {
      drawingLasso = false
      if (lasso.length > 2) {
        const t = newCanvas(cur.w, cur.h), x = t.getContext('2d')!; x.beginPath(); lasso.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath(); x.fill()
        const a = alphaOf(t), region = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) region[i] = a[i] > 127 ? 1 : 0
        lasso = []; if (mode === 'keep') { for (let i = 0; i < region.length; i++) region[i] ^= 1; regionEdit(cur, region, 'erase') } else regionEdit(cur, region)
      } else { lasso = []; draw() }
    }
    if (tool === 'pick' && !pts.size) setTool('move')
  }
  cv.onpointerup = cv.onpointercancel = up
}

// ---------- export ----------
async function download(it: Item, share = false) {
  const long = +val('maxside').value || Math.max(it.w, it.h)
  const [w, h] = outSize(it.w, it.h, it.aspect, Math.min(long, Math.max(it.w, it.h) * (it.aspect === 'orig' ? 1 : 1)))
  const c = newCanvas(w, h), x = c.getContext('2d')!
  if (fmt === 'jpg') { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h) }
  render(x, w, h, it)
  const type = fmt === 'jpg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png'
  const blob: Blob | null = await new Promise((r) => c.toBlob((b) => r(b), type, +val('qual').value / 100))
  c.width = c.height = 0
  if (!blob) { toast('The picture is too large for this device to save. Pick a smaller "Longest side" on the Download tab.'); return }
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png' // Safari cannot write WebP and hands back PNG
  if (ext !== fmt) toast(`This browser cannot save ${fmt.toUpperCase()}, so the file is a ${ext.toUpperCase()}.`)
  const file = new File([blob], `${it.name}-meebg.${ext}`, { type: blob.type })
  if (share && iOS && navigator.canShare?.({ files: [file] })) { // iPhone: the share sheet has "Save Image"
    try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

build(); pointerSetup(); setTool('move'); setMode('erase'); view()
addEventListener('popstate', view); addEventListener('hashchange', view)
$('navOpen').onclick = (e) => { e.preventDefault(); if (items.length) go('app'); else val('file').click() }
document.querySelectorAll<HTMLAnchorElement>('a.brand').forEach((a) => (a.onclick = (e) => { e.preventDefault(); go('home') }))
// test hook, used by the headless checks
;(window as unknown as { __meebg: object }).__meebg = { get items() { return items }, get cur() { return cur }, addFiles, setSolid(v: number) { if (cur) { cur.solid = v; rebuildCut(cur) } }, setDetail(d: number) { if (!cur?.raw) return; cur.detail = d; applyMatte(cur); cur.base = alphaOf(cur.mask); rebuildCut(cur) } }
