// MeeBG's own right-click menu: only app actions, never the browser's (reload, view source, save image...).
// Text fields keep the browser's menu so copy and paste still work. Each item just presses the matching button that is already on the page.
interface Item { label: string; run: () => void; off?: boolean; on?: boolean }
const $ = (id: string) => document.getElementById(id) as HTMLElement | null
const press = (id: string) => () => $(id)?.click()
const zoomBy = (f: number) => () => { const z = $('zoom') as HTMLInputElement; z.value = String(Math.min(8, Math.max(1, +z.value * f))); z.dispatchEvent(new Event('input')) }

function items(): (Item | null)[] {
  if (document.body.dataset.view !== 'app') return [
    { label: 'Open editor', run: press('navOpen') }, { label: 'Choose a photo', run: press('heroPick') }, { label: 'Try a sample', run: press('heroSample') }, null,
    { label: 'Sign in or your account', run: () => { location.href = '/account' } },
  ]
  const tools = [...document.querySelectorAll<HTMLButtonElement>('#tools [data-tool]')].map((b): Item => ({ label: b.textContent!.trim(), on: b.classList.contains('on'), run: () => b.click() }))
  const hasCut = !(document.getElementById('dl') as HTMLButtonElement | null)?.disabled
  return [
    { label: 'Undo', run: press('undo'), off: (document.getElementById('undo') as HTMLButtonElement).disabled }, { label: 'Redo', run: press('redo'), off: (document.getElementById('redo') as HTMLButtonElement).disabled }, null,
    ...tools, null,
    { label: 'Zoom in', run: zoomBy(1.25) }, { label: 'Zoom out', run: zoomBy(0.8) }, { label: 'Fit to screen', run: () => { const z = $('zoom') as HTMLInputElement; z.value = '1'; z.dispatchEvent(new Event('input')) } }, null,
    { label: 'Add images', run: press('add') }, { label: 'Download', run: press('dl'), off: !hasCut }, null,
    { label: 'Switch light or dark', run: press('theme') },
  ]
}

let menu: HTMLDivElement | null = null
const close = () => { menu?.remove(); menu = null }
function open(x: number, y: number) {
  close()
  const m = menu = document.createElement('div'); m.className = 'ctx'; m.setAttribute('role', 'menu')
  for (const it of items()) {
    if (!it) { const s = document.createElement('div'); s.className = 'ctxsep'; s.setAttribute('role', 'separator'); m.append(s); continue }
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = it.label; b.disabled = !!it.off; if (it.on) b.classList.add('on')
    b.onclick = () => { close(); it.run() }; m.append(b)
  }
  document.body.append(m)
  const r = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px'
  m.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
}
export function initContextMenu() {
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement
    if (t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable]')) return // keep copy and paste
    e.preventDefault(); open(e.clientX, e.clientY)
  })
  addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target as Node)) close() }, true)
  addEventListener('blur', close); addEventListener('resize', close); addEventListener('scroll', close, true)
  document.addEventListener('keydown', (e) => {
    if (!menu) return
    if (e.key === 'Escape') { e.preventDefault(); close(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault(); const bs = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = bs.indexOf(document.activeElement as HTMLButtonElement)
    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus()
  }, true)
}
