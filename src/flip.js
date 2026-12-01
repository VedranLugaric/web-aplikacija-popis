import { useLayoutEffect, useRef } from 'react'

// Kad se raspored promijeni (npr. popis ode u smeće), elementi s data-flip ne skoče na novo
// mjesto nego glatko kliznu iz starog. Položaji se mjere prema spremniku (position: relative),
// pa na njih ne utječu animacije ekrana. Skriveni i ljepljivi (sticky) elementi se preskaču.
const MOVE_MS = 450
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

export const LEAVE_MS = 220 // koliko traje izlazak kartice prije nego nestane s popisa
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// Položaj u rasporedu, zbrojen kroz sve roditelje: kad se roditelj pomiče animacijom (npr. lista
// izlazi pri promjeni kartice), on postane "offsetParent", ali zbroj ostaje isti, pa nema lažnog pomaka.
function layoutPos(el) {
  let x = 0
  let y = 0
  for (let e = el; e; e = e.offsetParent) {
    x += e.offsetLeft
    y += e.offsetTop
  }
  return [x, y]
}

export function useFlipLayout(ref) {
  const prev = useRef(new Map())
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const now = new Map()
    for (const el of root.querySelectorAll('[data-flip]')) {
      if (!el.offsetParent || getComputedStyle(el).position === 'sticky') continue
      now.set(el.dataset.flip, [el, ...layoutPos(el)])
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const [key, [el, x, y]] of now) {
        const before = prev.current.get(key)
        if (!before) continue
        const dx = before[1] - x
        const dy = before[2] - y
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: EASE })
      }
    }
    prev.current = now
  })
}
