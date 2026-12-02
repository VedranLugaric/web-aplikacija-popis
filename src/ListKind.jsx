// Kategorija popisa: bira se samo pri kreiranju, poslije se ne mijenja
const KINDS = [['shopping', 'Za kupovinu'], ['general', 'Općenito']]

export function KindPicker({ value, onChange }) {
  return (
    <div className="chips kind-picker" role="radiogroup" aria-label="Kategorija popisa">
      {KINDS.map(([k, label]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={`chip${value === k ? ' active' : ''}`} onClick={() => onChange(k)}>
          {label}
        </button>
      ))}
    </div>
  )
}

// Filter popisa po vrsti: označene vrste se prikazuju; obje ili nijedna = svi popisi
export function KindFilter({ lists, value, onChange }) {
  return (
    <div className="chips" role="group" aria-label="Filtriraj po vrsti popisa">
      {KINDS.map(([k, label]) => {
        const on = value.includes(k)
        const count = lists.filter((l) => l.kind === k).length
        return (
          <button key={k} type="button" aria-pressed={on} className={`chip${on ? ' active' : ''}`} onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}>
            {label}{count > 0 && <span className="chip-count">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export const ofKinds = (kinds) => (l) => kinds.length !== 1 || l.kind === kinds[0]

// Opis na kartici popisa: koliko je još otvoreno
export function openText(kind, open) {
  if (kind === 'general') return open === 0 ? 'Sve odrađeno' : `${open} za odraditi`
  return open === 0 ? 'Sve kupljeno' : `${open} za kupiti`
}
