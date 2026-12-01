import { useState } from 'react'
import ConfirmDialog from './ConfirmDialog.jsx'
import { useBackToClose } from './nav.js'
import { IMAGE_BUCKET, appUrl, errorText, supabase } from './supabase.js'
import Icon from './Icon.jsx'

export default function GroupSettings({ group, members, user, personal = false, onClose, onChanged, onLeft, onNotice }) {
  const [code, setCode] = useState(group.invite_code)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState(null) // član koji čeka potvrdu uklanjanja
  const [leaving, setLeaving] = useState(false)
  const [ask, setAsk] = useState(null) // { title, text, label, danger, action }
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
        const text = personal ? `Dijelim s tobom popis "${group.name}"` : `Pridruži se grupi "${group.name}"`
        await navigator.share({ title: 'Popis za kupovinu', text, url: link })
        return
      } catch (err) {
        if (err.name === 'AbortError') return
      }
    }
    await navigator.clipboard.writeText(link)
    onNotice('Poveznica je kopirana.')
  }

  const regenerate = () => run(async () => {
    const { data, error } = await supabase.rpc('regenerate_invite', { gid: group.id })
    if (error) throw error
    setCode(data)
    onNotice('Nova pozivnica je spremna.')
  })

  const [edit, setEdit] = useState(() => Object.fromEntries(members.map((m) => [m.user_id, !!m.can_edit])))

  const toggleEdit = (m) => run(async () => {
    const allow = !edit[m.user_id]
    setEdit((e) => ({ ...e, [m.user_id]: allow }))
    const { error } = await supabase.rpc('set_member_can_edit', { gid: group.id, uid: m.user_id, allow })
    if (error) {
      setEdit((e) => ({ ...e, [m.user_id]: !allow }))
      throw error
    }
    onChanged()
  })

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      const input = document.createElement('textarea')
      input.value = link
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      input.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const removeMember = (m) => run(async () => {
    const { error } = await supabase.from('group_members').delete().eq('group_id', group.id).eq('user_id', m.user_id)
    if (error) throw error
    setRemoving(null)
    onNotice(`${m.profiles?.display_name ?? 'Član'} ${personal ? 'više nema pristup popisu' : 'je uklonjen iz grupe'}.`)
    onChanged()
  })

  const leave = () => run(async () => {
    const { error } = await supabase.from('group_members').delete().eq('group_id', group.id).eq('user_id', user.id)
    if (error) throw error
    onNotice(personal ? 'Popis je maknut iz vaših popisa.' : 'Izašli ste iz grupe.')
    onLeft()
  })

  const deleteGroup = () => run(async () => {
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
        <h2>{personal ? `Podijeli: ${group.name}` : group.name}</h2>

        <section>
          <h3>{personal ? 'Podijeli popis' : 'Pozovi članove'}</h3>
          <p className="hint">
            {personal
              ? 'Pošaljite poveznicu osobama s kojima želite dijeliti ovaj popis. Vidjet će samo ovaj popis. Uređivati ga mogu samo oni kojima to dopustite ispod.'
              : 'Pošaljite poveznicu osobama koje želite u grupi. Tko je otvori i prijavi se, postaje član.'}
          </p>
          <div className="invite">
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
            <button className={`secondary small copy-btn${copied ? ' done' : ''}`} onClick={copyLink} aria-live="polite">
              {copied ? <><Icon name="check" size={16} /> Kopirano</> : 'Kopiraj'}
            </button>
            <button className="primary small" onClick={share}>Podijeli</button>
          </div>
          {isOwner && <button className="text-btn" onClick={() => setAsk({ title: 'Napraviti novu poveznicu?', text: 'Stare poveznice više neće raditi. Postojeći članovi ostaju u grupi.', label: 'Napravi novu', action: regenerate })} disabled={busy}>Poništi staru i napravi novu poveznicu</button>}
        </section>

        <section>
          <h3>{personal ? `Tko vidi popis (${members.length})` : `Članovi (${members.length})`}</h3>
          <ul className="members">
            {members.map((m) => (
              <li key={m.user_id}>
                <span>
                  {m.profiles?.display_name ?? '—'}
                  {m.user_id === user.id && ' (vi)'}
                  {m.role === 'owner' && <span className="badge">vlasnik</span>}
                </span>
                <span className="member-actions">
                {personal && m.role !== 'owner' && (isOwner ? (
                  <label className="edit-toggle">
                    <span>{edit[m.user_id] ? 'Uređuje' : 'Samo gleda'}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={!!edit[m.user_id]}
                      onChange={() => toggleEdit(m)}
                      disabled={busy}
                      aria-label={`Dopusti uređivanje: ${m.profiles?.display_name ?? 'član'}`}
                    />
                    <span className="switch" aria-hidden="true" />
                  </label>
                ) : (
                  <span className="member-role">{m.can_edit ? 'uređuje' : 'samo gleda'}</span>
                ))}
                {isOwner && m.role !== 'owner' && (
                  <button className="remove-member" onClick={() => setRemoving(m)} disabled={busy}>Ukloni</button>
                )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="actions">
          {personal
            ? !isOwner && <button className="danger" onClick={() => setLeaving(true)} disabled={busy}>Makni iz mojih popisa</button>
            : isOwner
              ? <button className="danger" onClick={() => setAsk({ title: 'Trajno obrisati grupu?', text: `Grupa "${group.name}" i svi njezini popisi bit će obrisani zajedno sa slikama. Ovo se ne može poništiti.`, label: 'Obriši grupu', danger: true, action: deleteGroup })} disabled={busy}>Obriši grupu</button>
              : <button className="danger" onClick={() => setLeaving(true)} disabled={busy}>Izađi iz grupe</button>}
          <button className="secondary" onClick={onClose}>Zatvori</button>
        </div>
      </div>
      {ask && (
        <ConfirmDialog
          danger={ask.danger}
          busy={busy}
          title={ask.title}
          text={ask.text}
          confirmLabel={ask.label}
          onConfirm={() => { setAsk(null); ask.action() }}
          onCancel={() => setAsk(null)}
        />
      )}

      {leaving && (
        <ConfirmDialog
          danger
          busy={busy}
          title={personal ? 'Maknuti popis?' : 'Izaći iz grupe?'}
          text={personal
            ? `Popis "${group.name}" nestat će iz vaših popisa. Ostali ga i dalje vide.`
            : `Više nećete vidjeti grupu "${group.name}" ni njezine popise. Vratiti se možete samo preko nove poveznice.`}
          confirmLabel={personal ? 'Makni' : 'Izađi'}
          onConfirm={leave}
          onCancel={() => setLeaving(false)}
        />
      )}

      {removing && (
        <ConfirmDialog
          danger
          busy={busy}
          title={personal ? 'Maknuti pristup popisu?' : 'Ukloniti iz grupe?'}
          text={personal
            ? `${removing.profiles?.display_name ?? 'Ova osoba'} više neće vidjeti popis "${group.name}".`
            : `${removing.profiles?.display_name ?? 'Ova osoba'} više neće imati pristup grupi "${group.name}" ni njezinim popisima.`}
          confirmLabel="Ukloni"
          onConfirm={() => removeMember(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  )
}
