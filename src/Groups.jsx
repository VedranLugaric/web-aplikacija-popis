import { useEffect, useState } from 'react'
import { errorText, supabase } from './supabase.js'

export default function Groups({ user, onOpen, onNotice }) {
  const [groups, setGroups] = useState(null)
  const [profile, setProfile] = useState(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase
      .from('groups')
      .select('id, name, owner_id, group_members(count)')
      .order('created_at')
      .then(({ data, error }) => {
        if (error) setError(errorText(error))
        setGroups(data ?? [])
      })
    supabase.from('profiles').select('display_name').eq('id', user.id).single()
      .then(({ data }) => setProfile(data))
  }, [user.id])

  async function create(e) {
    e.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    const { data, error } = await supabase.rpc('create_group', { group_name: newName.trim() })
    setBusy(false)
    if (error) return setError(errorText(error))
    onNotice('Grupa je napravljena. Pozovite članove u postavkama grupe.')
    onOpen(data)
  }

  return (
    <>
      <header>
        <h1>🛒 Moje grupe</h1>
        <button className="header-btn" onClick={() => supabase.auth.signOut()}>Odjava</button>
      </header>

      <main>
        {profile && <p className="hello">Pozdrav, {profile.display_name}!</p>}
        {error && <p className="warning">{error}</p>}

        {groups === null ? (
          <p className="loading">Učitavanje…</p>
        ) : groups.length === 0 ? (
          <p className="empty-small">Još niste ni u jednoj grupi. Napravite novu ili otvorite poveznicu za poziv koju vam je netko poslao.</p>
        ) : (
          <ul className="list">
            {groups.map((g) => (
              <li key={g.id}>
                <button className="group-card" onClick={() => onOpen(g.id)}>
                  <span className="group-name">{g.name}</span>
                  <span className="group-meta">
                    {g.group_members[0]?.count ?? 1} član{plural(g.group_members[0]?.count ?? 1)}
                    {g.owner_id === user.id && ' · vlasnik'}
                  </span>
                  <span className="chevron">›</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <form className="card form new-group" onSubmit={create}>
          <h2>Nova grupa</h2>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Obitelj, Stan…" maxLength={60} />
          <button className="primary" disabled={busy || !newName.trim()}>{busy ? 'Pričekajte…' : 'Napravi grupu'}</button>
        </form>
      </main>
    </>
  )
}

export function plural(n) {
  const d = n % 10, h = n % 100
  if (d === 1 && h !== 11) return ''
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return 'a'
  return 'ova'
}
