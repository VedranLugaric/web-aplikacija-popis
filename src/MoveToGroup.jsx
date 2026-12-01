import { useEffect, useState } from 'react'
import { removeGroup } from './images.js'
import { useBackToClose } from './nav.js'
import { IMAGE_BUCKET, errorText, supabase } from './supabase.js'
import Icon from './Icon.jsx'

// Premještanje osobnog popisa u grupu. Osobe s kojima je popis podijeljen,
// a nisu u odabranoj grupi, vlasnik dodaje u grupu ili ih ne dodaje (tada popis više ne vide).
export default function MoveToGroup({ list, group, members, user, onClose, onMoved, onNotice }) {
  useBackToClose(onClose)
  const [groups, setGroups] = useState(null)
  const [target, setTarget] = useState(null)
  const [add, setAdd] = useState({}) // user_id -> true (dodaj) / false (ne dodaj)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.from('groups').select('id, name, group_members(user_id)').eq('kind', 'group').order('created_at')
      .then(({ data, error }) => {
        if (error) onNotice(errorText(error))
        setGroups(data ?? [])
      })
  }, [onNotice])

  const shared = members.filter((m) => m.user_id !== user.id)
  const missing = target
    ? shared.filter((m) => !target.group_members.some((x) => x.user_id === m.user_id))
    : []
  const name = (m) => m.profiles?.display_name ?? 'Član'

  function pick(g) {
    setTarget(g)
    setAdd(Object.fromEntries(shared.map((m) => [m.user_id, true])))
  }

  async function move() {
    setBusy(true)
    const bucket = supabase.storage.from(IMAGE_BUCKET)
    const copied = []
    try {
      // Slike kopiraj u mapu grupe (putanja slike počinje id-jem grupe)
      const { data: rows, error } = await supabase.from('items').select('image_path').eq('list_id', list.id).not('image_path', 'is', null)
      if (error) throw error
      for (const { image_path } of rows) {
        const to = `${target.id}/${image_path.split('/')[1]}`
        const { error: e } = await bucket.copy(image_path, to)
        if (e && !/not.?found/i.test(e.message)) throw e
        if (!e) copied.push(to)
      }
      const addUsers = missing.filter((m) => add[m.user_id]).map((m) => m.user_id)
      const { error: me } = await supabase.rpc('move_personal_list', { lid: list.id, target: target.id, add_users: addUsers })
      if (me) throw me
    } catch (err) {
      if (copied.length) await bucket.remove(copied)
      setBusy(false)
      return onNotice(errorText(err))
    }
    // Stara osobna grupa (sada bez popisa) se briše zajedno sa starim slikama
    await removeGroup(group.id)
    onNotice(`Popis "${list.name}" je premješten u grupu "${target.name}".`)
    onMoved(target.id, list.id)
  }

  const dropped = missing.filter((m) => !add[m.user_id])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {!target ? (
          <>
            <h2>Premjesti u grupu</h2>
            <p className="hint">Popis više neće biti u "Moji popisi", nego samo u odabranoj grupi. Vidjet će ga svi članovi grupe.</p>
            {groups === null ? (
              <p className="loading">Učitavanje…</p>
            ) : groups.length === 0 ? (
              <p className="empty-small">Niste ni u jednoj grupi. Napravite grupu na početnom ekranu pod "Grupe".</p>
            ) : (
              <ul className="list">
                {groups.map((g) => (
                  <li key={g.id}>
                    <button className="group-card" onClick={() => pick(g)}>
                      <span className="group-name">{g.name}</span>
                      <Icon name="chevron-right" className="chevron" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <h2>U grupu "{target.name}"</h2>
            {missing.length === 0 ? (
              <p className="hint">
                {shared.length ? 'Svi s kojima dijelite ovaj popis već su u toj grupi.' : 'Popis će vidjeti svi članovi grupe.'}
              </p>
            ) : (
              <>
                <p className="hint">
                  {missing.length === 1 ? 'Ova osoba ima' : 'Ove osobe imaju'} pristup popisu, ali {missing.length === 1 ? 'nije' : 'nisu'} u grupi "{target.name}".
                  Odaberite za svaku želite li je dodati u grupu.
                </p>
                <ul className="members">
                  {missing.map((m) => (
                    <li key={m.user_id}>
                      <span>{name(m)}</span>
                      <span className="choice" role="radiogroup" aria-label={`Pristup za ${name(m)}`}>
                        <button
                          role="radio" aria-checked={!!add[m.user_id]}
                          className={add[m.user_id] ? 'on' : ''}
                          onClick={() => setAdd((a) => ({ ...a, [m.user_id]: true }))}
                        >Dodaj u grupu</button>
                        <button
                          role="radio" aria-checked={!add[m.user_id]}
                          className={!add[m.user_id] ? 'on off' : ''}
                          onClick={() => setAdd((a) => ({ ...a, [m.user_id]: false }))}
                        >Ne dodaj</button>
                      </span>
                    </li>
                  ))}
                </ul>
                {dropped.length > 0 && (
                  <p className="hint warn">
                    {dropped.map(name).join(', ')} više neće vidjeti ovaj popis.
                  </p>
                )}
              </>
            )}
            <div className="actions">
              <button className="primary" onClick={move} disabled={busy}>{busy ? 'Premještam…' : 'Premjesti'}</button>
              <button className="secondary" onClick={() => setTarget(null)} disabled={busy}>Natrag</button>
            </div>
          </>
        )}
        {!target && <button className="secondary menu-btn" onClick={onClose}>Zatvori</button>}
      </div>
    </div>
  )
}
