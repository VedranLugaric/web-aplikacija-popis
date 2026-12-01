import { useState } from 'react'
import { MIN_PASSWORD } from './Auth.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { removeGroup } from './images.js'
import { useBackToClose } from './nav.js'
import { errorText, supabase } from './supabase.js'

// Račun: promjena lozinke i brisanje računa (otvara se dodirom na ime u zaglavlju)
export default function Account({ user, name, onClose, onNotice }) {
  useBackToClose(onClose)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function changePassword(e) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Lozinka mora imati barem ${MIN_PASSWORD} znakova.`)
    if (password !== repeat) return setError('Lozinke se ne podudaraju.')
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (err) return setError(errorText(err))
    setPassword('')
    setRepeat('')
    setError('')
    onNotice('Lozinka je promijenjena.')
  }

  async function deleteAccount() {
    setBusy(true)
    // Prvo slike grupa koje nestaju s računom (baza ne briše datoteke iz spremišta)
    const { data: gone, error: e1 } = await supabase.rpc('groups_deleted_with_account')
    if (e1) {
      setBusy(false)
      return onNotice(errorText(e1))
    }
    for (const gid of gone ?? []) await removeGroup(gid)
    const { error: e2 } = await supabase.rpc('delete_account')
    if (e2) {
      setBusy(false)
      return onNotice(errorText(e2))
    }
    await supabase.auth.signOut({ scope: 'local' })
    onNotice('Račun je obrisan.')
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{name}</h2>
        <p className="hint">{user.email}</p>

        <section>
          <h3>Promjena lozinke</h3>
          <form className="form" onSubmit={changePassword}>
            <label>
              Nova lozinka
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD} required />
            </label>
            <label>
              Ponovite lozinku
              <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD} required />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="primary" disabled={busy || !password || !repeat}>{busy ? 'Pričekajte…' : 'Spremi lozinku'}</button>
          </form>
        </section>

        <section>
          <h3>Brisanje računa</h3>
          <p className="hint">
            Trajno briše vaš račun, osobne popise i grupe u kojima ste sami. Grupe koje dijelite s drugima
            ostaju njima, a vlasnik postaje član koji je najdulje u grupi.
          </p>
          <button className="danger menu-btn" onClick={() => setConfirmDelete(true)} disabled={busy}>Obriši račun</button>
        </section>

        <button className="secondary menu-btn" onClick={onClose}>Zatvori</button>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          danger
          busy={busy}
          title="Trajno obrisati račun?"
          text="Ovo se ne može poništiti. Vaši osobni popisi i grupe u kojima ste sami bit će obrisani zajedno sa slikama."
          confirmLabel="Obriši račun"
          onConfirm={deleteAccount}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  )
}
