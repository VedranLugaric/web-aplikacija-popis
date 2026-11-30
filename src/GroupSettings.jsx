import { useState } from 'react'
import { useBackToClose } from './nav.js'
import { IMAGE_BUCKET, appUrl, errorText, supabase } from './supabase.js'

export default function GroupSettings({ group, members, user, onClose, onChanged, onLeft, onNotice }) {
  const [code, setCode] = useState(group.invite_code)
  const [busy, setBusy] = useState(false)
  useBackToClose(onClose)
  const isOwner = group.owner_id === user.id
  const link = `${appUrl()}?pozivnica=${code}`

  async function run(action) {
    setBusy(true)
    try {
      await action()
    } catch (err) {
      onNotice(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Popis za kupovinu', text: `Pridruži se grupi "${group.name}"`, url: link })
        return
      } catch (err) {
        if (err.name === 'AbortError') return
      }
    }
    await navigator.clipboard.writeText(link)
    onNotice('Poveznica je kopirana.')
  }

  const regenerate = () => run(async () => {
    if (!confirm('Napraviti novu pozivnicu? Stare poveznice više neće raditi (postojeći članovi ostaju).')) return
    const { data, error } = await supabase.rpc('regenerate_invite', { gid: group.id })
    if (error) throw error
    setCode(data)
    onNotice('Nova pozivnica je spremna.')
  })

  const removeMember = (m) => run(async () => {
    if (!confirm(`Ukloniti ${m.profiles?.display_name ?? 'člana'} iz grupe?`)) return
    const { error } = await supabase.from('group_members').delete().eq('group_id', group.id).eq('user_id', m.user_id)
    if (error) throw error
    onChanged()
  })

  const leave = () => run(async () => {
    if (!confirm(`Izaći iz grupe "${group.name}"?`)) return
    const { error } = await supabase.from('group_members').delete().eq('group_id', group.id).eq('user_id', user.id)
    if (error) throw error
    onNotice('Izašli ste iz grupe.')
    onLeft()
  })

  const deleteGroup = () => run(async () => {
    if (!confirm(`Trajno obrisati grupu "${group.name}" i cijeli njezin popis? Ovo se ne može poništiti.`)) return
    const bucket = supabase.storage.from(IMAGE_BUCKET)
    const { data: files } = await bucket.list(group.id, { limit: 1000 })
    if (files?.length) await bucket.remove(files.map((f) => `${group.id}/${f.name}`))
    const { error } = await supabase.from('groups').delete().eq('id', group.id)
    if (error) throw error
    onNotice('Grupa je obrisana.')
    onLeft()
  })

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2>{group.name}</h2>

        <section>
          <h3>Pozovi članove</h3>
          <p className="hint">Pošaljite poveznicu osobama koje želite u grupi. Tko je otvori i prijavi se, postaje član.</p>
          <div className="invite">
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
            <button className="primary small" onClick={share}>Podijeli</button>
          </div>
          {isOwner && <button className="text-btn" onClick={regenerate} disabled={busy}>Poništi staru i napravi novu poveznicu</button>}
        </section>

        <section>
          <h3>Članovi ({members.length})</h3>
          <ul className="members">
            {members.map((m) => (
              <li key={m.user_id}>
                <span>
                  {m.profiles?.display_name ?? '—'}
                  {m.user_id === user.id && ' (vi)'}
                  {m.role === 'owner' && <span className="badge">vlasnik</span>}
                </span>
                {isOwner && m.role !== 'owner' && (
                  <button className="link" onClick={() => removeMember(m)} disabled={busy}>Ukloni</button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <div className="actions">
          {isOwner
            ? <button className="danger" onClick={deleteGroup} disabled={busy}>Obriši grupu</button>
            : <button className="danger" onClick={leave} disabled={busy}>Izađi iz grupe</button>}
          <button className="secondary" onClick={onClose}>Zatvori</button>
        </div>
      </div>
    </div>
  )
}
