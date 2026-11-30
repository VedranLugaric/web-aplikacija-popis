import { useEffect, useRef } from 'react'

// Navigacija preko povijesti preglednika, da gumb "natrag" na mobitelu
// vraća jedan korak: zatvori otvoreni prozor → popis → grupa → moje grupe.
// Svaki korak ima svoju dubinu: 0 = grupe, 1 = grupa, 2 = popis, +1 za otvoreni prozor.

// Povratci u povijesti su asinkroni; pamtimo na kojoj ćemo dubini završiti
// kad se izvrše svi zatraženi koraci, da se dva povratka ne zbroje krivo.
let expected = null
window.addEventListener('popstate', () => {
  if (expected !== null && depth() <= expected) expected = null
})

export const depth = () => window.history.state?.depth ?? 0
const current = () => expected ?? depth()

function goBack(steps) {
  expected = current() - steps
  window.history.go(-steps)
}

export function push(state) {
  window.history.pushState({ ...state, depth: depth() + 1 }, '')
}

export function replace(state) {
  expected = null
  window.history.replaceState(state, '')
}

// Vrati se na zadanu dubinu (npr. 0 = moje grupe); false ako nema kamo
export function goTo(target) {
  const steps = current() - target
  if (steps <= 0) return false
  goBack(steps)
  return true
}

// Komponenta bez prikaza: dok je prikazana, "natrag" zatvara prozor
export function BackClose({ onClose }) {
  useBackToClose(onClose)
  return null
}

// Prozor (donji panel, slika) koji se zatvara gumbom "natrag"
export function useBackToClose(onClose) {
  const ref = useRef(onClose)
  ref.current = onClose

  useEffect(() => {
    const myDepth = depth() + 1
    window.history.pushState({ ...window.history.state, depth: myDepth, overlay: true }, '')
    let popped = false
    const onPop = () => {
      if (depth() < myDepth) {
        popped = true
        ref.current()
      }
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      // Zatvoreno gumbom u aplikaciji – makni i taj korak iz povijesti
      if (!popped && current() >= myDepth) goBack(current() - myDepth + 1)
    }
  }, [])
}
