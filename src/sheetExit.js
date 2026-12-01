// Donji prozori (.sheet-backdrop) se pri zatvaranju spuste natrag dolje umjesto da samo nestanu.
// React ih ukloni odmah; ovdje se uklonjeni element na trenutak vrati, odigra izlaz i tek onda makne.
// Promatrač radi prije iscrtavanja, pa nema treptaja.
const EXIT_MS = 320

new MutationObserver((records) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const record of records) {
    for (const node of record.removedNodes) {
      if (!(node instanceof HTMLElement) || !node.classList.contains('sheet-backdrop') || node.isConnected) continue
      if (node.classList.contains('closing')) continue // naše vlastito uklanjanje nakon izlaza
      node.classList.add('closing')
      document.body.appendChild(node)
      setTimeout(() => node.remove(), EXIT_MS)
    }
  }
}).observe(document.body, { childList: true, subtree: true })
