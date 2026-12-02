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

// Opis na kartici popisa: koliko je još otvoreno
export function openText(kind, open) {
  if (kind === 'general') return open === 0 ? 'Sve odrađeno' : `${open} za odraditi`
  return open === 0 ? 'Sve kupljeno' : `${open} za kupiti`
}
