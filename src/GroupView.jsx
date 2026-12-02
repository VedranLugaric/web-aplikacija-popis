import { useCallback, useEffect, useRef, useState } from 'react'
import GroupSettings from './GroupSettings.jsx'
import { cleanOrphanImages, removeImages } from './images.js'
import { BackClose } from './nav.js'
import { announceMember, errorText, onMembersChanged, supabase } from './supabase.js'
import Icon from './Icon.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { LEAVE_MS, useFlipLayout, wait } from './flip.js'
import { KindFilter, KindPicker, openText, useKindFilter } from './ListKind.jsx'

const TRASH_DAYS_MS = 24 * 60 * 60 * 1000

export default function GroupView({ groupId, user, onBack, onOpenList, onNotice }) {
  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [lists, setLists] = useState(null)
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState('shopping')
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState(false)
  const [trash, setTrash] = useState([])
  const [trashOpen, setTrashOpen] = useState(false)
  const [ask, setAsk] = useState(null) // { title, text, label, danger, action }
  const [leaving, setLeaving] = useState(null) // id popisa koji upravo izlazi
  const mainRef = useRef(null)
  useFlipLayout(mainRef)

  const load = useCallback(async () => {
    const [g, m, l, t] = await Promise.all([
      supabase.from('groups').select('id, name, owner_id, invite_code').eq('id', groupId).maybeSingle(),
      supabase.from('group_members').select('user_id, role, profiles(display_name)').eq('group_id', groupId),
      supabase
        .from('lists')
        .select('id, name, kind, items(count)')
        .eq('group_id', groupId)
        .eq('items.bought', false)
        .is('deleted_at', null)
        .order('created_at'),
      supabase
        .from('lists')
        .select('id, name, deleted_at, items(count)')
        .eq('group_id', groupId)
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false }),
    ])
    if (!g.error && !g.data) {
      onNotice('Više niste član te grupe.')
      return onBack()
    }
    if (g.error || m.error || l.error || t.error) return onNotice(errorText(g.error || m.error || l.error || t.error))
    setGroup(g.data)
    setMembers(m.data)
    setLists(l.data)

    // Popisi stariji od 1 dana u smeću brišu se trajno (baza to radi i sama svaki sat)
    const expired = t.data.filter((x) => Date.now() - new Date(x.deleted_at).getTime() > TRASH_DAYS_MS)
    setTrash(t.data.filter((x) => !expired.includes(x)))
    if (expired.length) purge(expired.map((x) => x.id))
    cleanOrphanImages(groupId)
  }, [groupId, onBack, onNotice])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`lists-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lists', filter: `group_id=eq.${groupId}` }, load)
      // Netko se pridružio preko poveznice – odmah ga prikaži
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, (p) => {
        load()
        if (p.new?.user_id !== user.id) announceMember(p.new?.user_id, (n) => `${n} se pridružuje grupi.`, onNotice)
      })
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    const offMembers = onMembersChanged((gid) => gid === groupId && load())
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
      offMembers()
    }
  }, [groupId, load, user.id, onNotice])

  async function purge(ids) {
    const { data: rows } = await supabase.from('items').select('image_path').in('list_id', ids).not('image_path', 'is', null)
    const { error } = await supabase.from('lists').delete().in('id', ids)
    if (!error) removeImages((rows ?? []).map((r) => r.image_path))
    return error
  }

  async function trashList(list) {
    // Kartica prvo izađe, a ostale zatim kliznu na novo mjesto
    setLeaving(list.id)
    await wait(LEAVE_MS)
    const { error } = await supabase.rpc('trash_list', { lid: list.id })
    if (error) {
      setLeaving(null)
      return onNotice(errorText(error))
    }
    onNotice(`Popis "${list.name}" je u smeću.`)
    await load()
    setLeaving(null) // da vraćeni popis opet bude vidljiv
  }

  async function restore(list) {
    const { error } = await supabase.rpc('restore_list', { lid: list.id })
    if (error) return onNotice(errorText(error))
    onNotice(`Popis "${list.name}" je vraćen.`)
    load()
  }

  async function deleteNow(list) {
    const error = await purge([list.id])
    if (error) return onNotice(errorText(error))
    load()
  }

  async function create(e) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    setBusy(true)
    const { data, error } = await supabase
      .from('lists')
      .insert({ group_id: groupId, name, kind: newKind, created_by: user.id })
      .select('id')
      .single()
    setBusy(false)
    if (error) return onNotice(errorText(error))
    setNewName('')
    setNewKind('shopping')
    onOpenList(data.id)
  }

  const filter = useKindFilter(lists)
  const shownLists = filter.shown

  return (
    <>
      <header>
        <button className="header-btn back" onClick={onBack} aria-label="Natrag na grupe"><Icon name="chevron-left" size={22} /></button>
        <h1 className="grow">{group?.name ?? '…'}</h1>
        <button className="header-btn" onClick={() => setSettings(true)} disabled={!group} aria-label="Članovi i postavke">
          <Icon name="users" /> <span className="num">{members.length || ''}</span>
        </button>
      </header>

      <main className="split" ref={mainRef}>
        {lists === null ? (
          <p className="loading">Učitavanje…</p>
        ) : lists.length === 0 ? (
          <p className="empty-small">Grupa još nema popis. Napravite prvi ispod.</p>
        ) : (
          <>
          <KindFilter lists={lists} value={filter.want} onChange={filter.change} />
          {shownLists.length === 0 && <p className="empty-small fade-in">Nema popisa ove vrste.</p>}
          <ul className="list cards enter">
            {shownLists.map((l) => {
              const open = l.items[0]?.count ?? 0
              return (
                <li key={l.id} className={`list-row${leaving === l.id || filter.leaving.includes(l.id) ? ' leaving' : ''}`} data-flip={l.id}>
                  <button className={`group-card ${l.kind}`} onClick={() => onOpenList(l.id)}>
                    <span className="group-name">{l.name}</span>
                    <span className="group-meta">{openText(l.kind, open)}</span>
                    <Icon name="chevron-right" className="chevron" />
                  </button>
                  <button className="list-delete" onClick={() => setAsk({ title: 'Premjestiti u smeće?', text: `Popis "${l.name}" možete vratiti iz smeća u roku od 1 dana.`, label: 'U smeće', action: () => trashList(l) })} aria-label={`Premjesti popis ${l.name} u smeće`}><Icon name="x" /></button>
                </li>
              )
            })}
          </ul>
          </>
        )}


        {/* Obrazac tek kad je popis učitan, da se pojavi odmah na svom mjestu i ne skače */}
        {lists !== null && (
          <form className="card form new-group" onSubmit={create} data-flip="form">
            <h2>Novi popis</h2>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Tjedna kupovina, Roštilj…" maxLength={60} />
            <KindPicker value={newKind} onChange={setNewKind} />
            <button className="primary" disabled={busy || !newName.trim()}>{busy ? 'Pričekajte…' : 'Napravi popis'}</button>
          </form>
        )}
        {/* Gumb za smeće na samom dnu stranice, ispod obrasca – samo kad u smeću nešto ima */}
        {lists !== null && trash.length > 0 && (
          <button className="trash-btn" onClick={() => setTrashOpen(true)} data-flip="trash">
            <Icon name="trash" size={18} /> Smeće {trash.length > 0 && <span className="num">{trash.length}</span>}
          </button>
        )}
      </main>

      {ask && (
        <ConfirmDialog
          danger={ask.danger}
          title={ask.title}
          text={ask.text}
          confirmLabel={ask.label}
          onConfirm={() => { setAsk(null); ask.action() }}
          onCancel={() => setAsk(null)}
        />
      )}

      {trashOpen && (
        <div className="sheet-backdrop" onClick={() => setTrashOpen(false)}>
          <BackClose onClose={() => setTrashOpen(false)} />
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Smeće</h2>
            <p className="hint">Obrisani popisi ostaju ovdje 1 dan, a zatim se trajno brišu.</p>
            {trash.length === 0 ? (
              <p className="empty-small">Smeće je prazno.</p>
            ) : (
              <ul className="members">
                {trash.map((l) => (
                  <li key={l.id}>
                    <span>
                      {l.name}
                      <span className="trash-meta">{timeLeft(l.deleted_at)}</span>
                    </span>
                    <span className="trash-actions">
                      <button className="text-btn" onClick={() => restore(l)}>Vrati</button>
                      <button className="link" onClick={() => setAsk({ title: 'Trajno obrisati popis?', text: `Popis "${l.name}" bit će obrisan zajedno sa slikama. Ovo se ne može poništiti.`, label: 'Obriši', danger: true, action: () => deleteNow(l) })}>Obriši</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button className="secondary menu-btn" onClick={() => setTrashOpen(false)}>Zatvori</button>
          </div>
        </div>
      )}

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

function timeLeft(deletedAt) {
  const ms = new Date(deletedAt).getTime() + TRASH_DAYS_MS - Date.now()
  const h = Math.max(0, Math.floor(ms / 3600000))
  return h >= 1 ? `briše se za ${h} h` : 'briše se uskoro'
}
