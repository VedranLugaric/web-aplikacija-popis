import { useState } from 'react'
import { appUrl, errorText, supabase } from './supabase.js'
import Icon, { Mark } from './Icon.jsx'

export const MIN_PASSWORD = 8

export default function Auth({ hasInvite }) {
  const [mode, setMode] = useState('login') // login | register | reset
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  function switchTo(m) {
    setMode(m)
    setError('')
    setInfo('')
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setInfo('')

    if (mode === 'register') {
      if (!name.trim()) return setError('Upišite ime.')
      if (password.length < MIN_PASSWORD) return setError(`Lozinka mora imati barem ${MIN_PASSWORD} znakova.`)
    }

    setBusy(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: appUrl() },
        })
        if (error) throw error
        if (!data.session) {
          setInfo('Poslali smo vam e-mail za potvrdu. Otvorite poveznicu iz e-maila da biste aktivirali račun.')
          setPassword('')
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() })
        if (error) throw error
        setInfo('Ako račun postoji, poslali smo e-mail s poveznicom za novu lozinku.')
      }
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const titles = { login: 'Prijava', register: 'Novi račun', reset: 'Zaboravljena lozinka' }

  return (
    <div className="auth">
      <div className="auth-logo"><Mark size={40} /></div>
      <h1>Popis za kupovinu</h1>
      {hasInvite && <p className="notice">Pozvani ste u grupu. Prijavite se ili napravite račun da biste joj se pridružili.</p>}

      <form className="card form" onSubmit={submit}>
        <h2>{titles[mode]}</h2>

        {mode === 'register' && (
          <label>
            Ime
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} autoComplete="nickname" required />
          </label>
        )}

        <label>
          E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>

        {mode !== 'reset' && (
          <label>
            Lozinka
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? MIN_PASSWORD : undefined}
              required
            />
          </label>
        )}

        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}

        <button className="primary" disabled={busy}>
          {busy ? 'Pričekajte…' : mode === 'login' ? 'Prijavi se' : mode === 'register' ? 'Napravi račun' : 'Pošalji poveznicu'}
        </button>

        <div className="auth-links">
          {mode !== 'login' && <button type="button" className="text-btn" onClick={() => switchTo('login')}>Imam račun – prijava</button>}
          {mode !== 'register' && <button type="button" className="text-btn" onClick={() => switchTo('register')}>Napravi novi račun</button>}
          {mode === 'login' && <button type="button" className="text-btn" onClick={() => switchTo('reset')}>Zaboravljena lozinka?</button>}
        </div>
      </form>
    </div>
  )
}

export function NewPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Lozinka mora imati barem ${MIN_PASSWORD} znakova.`)
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(errorText(error))
    onDone()
  }

  return (
    <div className="auth">
      <div className="auth-logo"><Icon name="key" size={32} /></div>
      <form className="card form" onSubmit={submit}>
        <h2>Nova lozinka</h2>
        <label>
          Lozinka
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD} required autoFocus />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Pričekajte…' : 'Spremi lozinku'}</button>
      </form>
    </div>
  )
}
