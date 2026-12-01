import { createPortal } from 'react-dom'
import { BackClose } from './nav.js'

// Potvrda u sredini ekrana, u dizajnu aplikacije (umjesto preglednikovog confirm)
export default function ConfirmDialog({ title, text, confirmLabel = 'Potvrdi', danger = false, busy = false, onConfirm, onCancel }) {
  return createPortal(
    <div className="dialog-backdrop" onClick={(e) => { e.stopPropagation(); onCancel() }}>
      <BackClose onClose={onCancel} />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(e) => e.stopPropagation()}>
        {danger && <div className="dialog-icon" aria-hidden="true">!</div>}
        <h2 id="dialog-title">{title}</h2>
        {text && <p>{text}</p>}
        <div className="dialog-actions">
          <button className="secondary" onClick={onCancel} disabled={busy}>Odustani</button>
          <button className={danger ? 'danger-solid' : 'primary'} onClick={onConfirm} disabled={busy} autoFocus>
            {busy ? 'Pričekajte…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
