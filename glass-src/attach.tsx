// Puts the library's GlassLayer on elements that already exist (no React app here).
// start() watches the page and keeps glass on what is on screen; stop() removes it all.
import { h, render } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'

import { GlassLayer, GLASS_CSS, type GlassOptics } from './vendor/glass-layer'
import { getGlassEngine } from './vendor/engine'

// The library's own advice: glass on the controls, plain panels. Full-width bars stay CSS frost.
const BUTTONS = [
  'button.btn', 'a.btn', '.btn-filled', '.btn2', '.header-icon-btn', '.home-ai-btn', '.efab-btn',
  '.sugg', '.send-btn', '.upload-btn', '.tool-dl', '.memory-btn', '.oe-dialog-btn', '.oe-dropdown-btn', '.pv-btn', '.save-btn', 'button.pill', 'button.chip', '.new-chat', '.pill-btn', '.chip-btn',
].join(',')
const PANELS = [
  '.chat-inputbar', '.composer', '.efab-card', '.modal-box', '.pv-box', '.tool-card', '.interactive-card',
  '.project-card', '.status-card', '[data-liquid-panel]',
].join(',')
/** The most glass on screen at once: each one costs a canvas and a picture of what is behind it. */
const MOST = 28

// GlassCard's settings (glass-card.tsx), for the panels.
const CARD_OPTICS: GlassOptics = {
  bendMode: 'radial', borderColor: '#000000', borderAlpha: 0, borderWidth: 0.95,
  outlineColor: '#000000', outlineAlpha: 0, outlineWidth: 0.1, frostMix: 1, frostEdge: 1, saturation: 1.5,
  refraction: 1, bendDepth: 0.7, bendCurve: 12, dispersion: 0, magnify: 0, light: 0, cursorLight: false, shadow: 0,
  dark: { tintColor: '#282828', tint: 0.62, borderColor: '#ffffff', borderAlpha: 0.45, outlineColor: '#000000', outlineAlpha: 0.17 },
}

type Kind = 'button' | 'panel'
type Material = 'clear' | 'tinted'

function Attach({ host, kind, material }: { host: HTMLElement; kind: Kind; material: Material }) {
  const box = useRef<HTMLDivElement>(null)
  // Layout effects run before GlassLayer's own effect, which takes the canvas's parent as the glass.
  useLayoutEffect(() => {
    const canvas = box.current?.querySelector('canvas')
    if (canvas) {
      host.prepend(canvas)
      mounted.get(host)!.canvas = canvas
    }
  }, [])
  const props =
    kind === 'panel'
      ? { material: 'clear' as const, tint: 0.7, blur: 3, swell: false, optics: CARD_OPTICS }
      : { material, pull: true }
  return h('div', { ref: box }, h(GlassLayer, props))
}

const mounted = new Map<HTMLElement, { box: HTMLDivElement; canvas?: HTMLCanvasElement }>()
const seen = new Map<HTMLElement, { kind: Kind; near: boolean }>()
let watcher: IntersectionObserver | null = null
let changes: MutationObserver | null = null
let style: HTMLStyleElement | null = null
let due = 0

/** Filled buttons stay their own colour (tinted glass), see-through ones become clear glass, text-only ones stay as they are. */
function materialOf(el: HTMLElement): Material | null {
  const s = getComputedStyle(el)
  // a picture or gradient of its own stays as it is; the themes' 160deg sheen (theme-boot.js) does not count
  if (s.backgroundImage !== 'none' && !s.backgroundImage.startsWith('linear-gradient(160deg')) return null
  const alpha = (c: string) => {
    const m = c.match(/^rgba?\(([^)]+)\)$/)
    if (!m) return c === 'transparent' ? 0 : 1
    const parts = m[1].split(/[,\s/]+/).filter(Boolean)
    return parts.length > 3 ? parseFloat(parts[3]) : 1
  }
  const fill = alpha(s.backgroundColor)
  const edge = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' && alpha(s.borderTopColor) > 0.02
  if (fill < 0.02 && !edge) return null
  return fill > 0.85 ? 'tinted' : 'clear'
}

function put(el: HTMLElement, kind: Kind) {
  if (mounted.has(el) || mounted.size >= MOST || !el.offsetWidth) return
  const s = getComputedStyle(el)
  // A canvas inside a box that scrolls would scroll away from the glass.
  if (kind === 'panel' && /(auto|scroll)/.test(s.overflowY + s.overflowX)) return
  const material = kind === 'panel' ? 'clear' : materialOf(el)
  if (!material) return
  const box = document.createElement('div')
  mounted.set(el, { box })
  el.setAttribute('data-glass-host', '')
  render(h(Attach, { host: el, kind, material }), box)
}

function take(el: HTMLElement) {
  const m = mounted.get(el)
  if (!m) return
  mounted.delete(el)
  render(null, m.box)
  m.canvas?.remove()
  el.removeAttribute('data-glass-host')
  el.removeAttribute('data-glass-ready')
}

function sweep() {
  due = 0
  if (!watcher) return
  // Gone from the page, or the page rewrote the element's contents and took the canvas with it.
  for (const [el, m] of mounted) if (!el.isConnected || (m.canvas && m.canvas.parentElement !== el)) take(el)
  for (const el of seen.keys()) {
    if (!el.isConnected) {
      watcher.unobserve(el)
      seen.delete(el)
    }
  }
  for (const [selector, kind] of [[BUTTONS, 'button'], [PANELS, 'panel']] as const) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const known = seen.get(el)
      if (known) {
        if (known.near) put(el, known.kind)
      } else {
        seen.set(el, { kind, near: false })
        watcher.observe(el)
      }
    }
  }
}

const soon = () => {
  if (!due) due = window.setTimeout(sweep, 150)
}

export function start(): boolean {
  stop()
  if (matchMedia('(prefers-reduced-transparency: reduce)').matches || !getGlassEngine()) return false
  style = document.createElement('style')
  // --glass-tint is the library's own knob. Its default on a dark page is black, which reads as a
  // solid black pill over a dark theme with little behind it.
  const dark = document.documentElement.style.colorScheme === 'dark'
  style.textContent = GLASS_CSS + (dark ? ':where([data-glass-host]){--glass-tint:#3c3c3c}' : '')
  document.head.appendChild(style)
  watcher = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement
        const known = seen.get(el)
        if (!known) continue
        known.near = e.isIntersecting
        if (e.isIntersecting) put(el, known.kind)
        else take(el)
      }
    },
    { rootMargin: '120px' },
  )
  changes = new MutationObserver((list) => {
    // Our own canvases coming and going are not news.
    if (list.some((m) => [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeName !== 'CANVAS'))) soon()
  })
  changes.observe(document.body, { childList: true, subtree: true })
  sweep()
  return true
}

export function stop() {
  clearTimeout(due)
  due = 0
  watcher?.disconnect()
  changes?.disconnect()
  watcher = changes = null
  for (const el of [...mounted.keys()]) take(el)
  seen.clear()
  style?.remove()
  style = null
}
