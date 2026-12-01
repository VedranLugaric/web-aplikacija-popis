import { useEffect, useRef } from 'react'

// Navigacija preko povijesti preglednika, da gumb "natrag" na mobitelu
// vraća jedan korak: zatvori otvoreni prozor → popis → grupa → moje grupe.
// Svaki korak ima svoju dubinu: 0 = grupe, 1 = grupa, 2 = popis, +1 za otvoreni prozor.

// Povratci u povijesti su asinkroni; pamtimo na kojoj ćemo dubini završiti
// kad se izvrše svi zatraženi koraci, da se dva povratka ne zbroje krivo.
let expected = null
let waiters = [] // koraci koji čekaju da se završi povratak u tijeku
window.addEventListener('popstate', () => {
  if (expected !== null && depth() <= expected) {
    expected = null
    const w = waiters
    waiters = []
    w.forEach((fn) => fn())
  }
})

// Izvrši odmah, ili tek kad se završi povratak koji je u tijeku
export function whenSettled(fn) {
  if (expected === null) {
    fn()
    return () => {}
  }
  waiters.push(fn)
  return () => { waiters = waiters.filter((x) => x !== fn) }
}

export const depth = () => window.history.state?.depth ?? 0
const current = () => expected ?? depth()

function goBack(steps) {
  expected = current() - steps
  window.history.go(-steps)
}

export function push(state) {
  whenSettled(() => window.history.pushState({ ...state, depth: depth() + 1 }, ''))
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
    let myDepth = null
    let popped = false
    const onPop = () => {
      if (myDepth !== null && depth() < myDepth) {
        popped = true
        ref.current()
      }
    }
    // Ako se upravo zatvara drugi prozor, novi korak dodaj tek kad on završi
    const cancel = whenSettled(() => {
      myDepth = depth() + 1
      window.history.pushState({ ...window.history.state, depth: myDepth, overlay: true }, '')
      window.addEventListener('popstate', onPop)
    })
    return () => {
      cancel()
      window.removeEventListener('popstate', onPop)
      // Zatvoreno gumbom u aplikaciji – makni i taj korak iz povijesti
      if (myDepth !== null && !popped && current() >= myDepth) goBack(current() - myDepth + 1)
    }
  }, [])
}
