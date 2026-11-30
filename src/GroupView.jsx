import { useCallback, useEffect, useState } from 'react'
import GroupSettings from './GroupSettings.jsx'
import { errorText, supabase } from './supabase.js'

export default function GroupView({ groupId, user, onBack, onOpenList, onNotice }) {
  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [lists, setLists] = useState(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState(false)

  const load = useCallback(async () => {
    const [g, m, l] = await Promise.all([
      supabase.from('groups').select('id, name, owner_id, invite_code').eq('id', groupId).maybeSingle(),
      supabase.from('group_members').select('user_id, role, profiles(display_name)').eq('group_id', groupId),
      supabase
        .from('lists')
        .select('id, name, items(count)')
        .eq('group_id', groupId)
        .eq('items.bought', false)
        .order('created_at'),
    ])
    if (!g.error && !g.data) {
      onNotice('Više niste član te grupe.')
      return onBack()
    }
    if (g.error || m.error || l.error) return onNotice(errorText(g.error || m.error || l.error))
    setGroup(g.data)
    setMembers(m.data)
    setLists(l.data)
  }, [groupId, onBack, onNotice])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`lists-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lists', filter: `group_id=eq.${groupId}` }, load)
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [groupId, load])

  async function create(e) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    setBusy(true)
    const { data, error } = await supabase
      .from('lists')
      .insert({ group_id: groupId, name, created_by: user.id })
      .select('id')
      .single()
    setBusy(false)
    if (error) return onNotice(errorText(error))
    setNewName('')
    onOpenList(data.id)
  }

  return (
    <>
      <header>
        <button className="header-btn back" onClick={onBack} aria-label="Natrag na grupe">‹</button>
        <h1 className="grow">{group?.name ?? '…'}</h1>
        <button className="header-btn" onClick={() => setSettings(true)} disabled={!group} aria-label="Članovi i postavke">
          👥 {members.length || ''}
        </button>
      </header>

      <main>
        {lists === null ? (
          <p className="loading">Učitavanje…</p>
        ) : lists.length === 0 ? (
          <p className="empty-small">Grupa još nema popis. Napravite prvi ispod.</p>
        ) : (
          <ul className="list">
            {lists.map((l) => {
              const open = l.items[0]?.count ?? 0
              return (
                <li key={l.id}>
                  <button className="group-card" onClick={() => onOpenList(l.id)}>
                    <span className="group-name">{l.name}</span>
                    <span className="group-meta">{open === 0 ? 'Sve kupljeno' : `${open} za kupiti`}</span>
                    <span className="chevron">›</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        <form className="card form new-group" onSubmit={create}>
          <h2>Novi popis</h2>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Tjedna kupovina, Roštilj…" maxLength={60} />
          <button className="primary" disabled={busy || !newName.trim()}>{busy ? 'Pričekajte…' : 'Napravi popis'}</button>
        </form>
      </main>

      {settings && group && (
        <GroupSettings
          group={group}
          members={members}
          user={user}
          onClose={() => setSettings(false)}
          onChanged={load}
          onLeft={onBack}
          onNotice={onNotice}
        />
      )}
    </>
  )
}
