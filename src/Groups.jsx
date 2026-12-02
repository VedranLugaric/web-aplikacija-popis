import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cleanOrphanImages, removeGroup } from './images.js'
import MoveToGroup from './MoveToGroup.jsx'
import { BackClose } from './nav.js'
import { errorText, onMembersChanged, supabase } from './supabase.js'
import Icon, { Mark } from './Icon.jsx'
import Account from './Account.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { LEAVE_MS, useFlipLayout, wait } from './flip.js'
import { KindFilter, KindPicker, openText, useKindFilter } from './ListKind.jsx'

const TAB_KEY = 'popis:kartica'
const TRASH_MS = 24 * 60 * 60 * 1000
const TAB_OUT_MS = 200 // koliko traje izlazak kartica prije nego uđu nove

// Početni ekran: "Moji popisi" (osobni popisi, mogu se podijeliti) i "Grupe"
export default function Groups({ user, onOpen, onOpenList, onMoved, onNotice }) {
  const [tab, setTab] = useState(() => localStorage.getItem(TAB_KEY) ?? 'popisi')
  const [profile, setProfile] = useState(null)
  const [account, setAccount] = useState(false)
  const paneRefs = { popisi: useRef(null), grupe: useRef(null) }

  useEffect(() => localStorage.setItem(TAB_KEY, tab), [tab])

  // Prijelaz među karticama: prikazane kartice izlete, zatim nove ulete na svoja mjesta.
  // Oba sadržaja ostaju učitana (skriveni se samo ne prikazuje), pa nove kartice ulaze odmah s podacima.
  const [shown, setShown] = useState(tab)
  const [phase, setPhase] = useState('') // '' | 'out' | 'in'
  const target = useRef(tab)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  function switchTab(t) {
    target.current = t
    setTab(t)
    clearTimeout(timer.current)
    if (t === shown && phase !== 'out') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(t)
    setPhase('out')
    timer.current = setTimeout(() => {
      setShown(target.current)
      setPhase('in')
    }, TAB_OUT_MS)
  }
  // Smjer: prema "Grupe" (desno) sadržaj ide ulijevo, prema "Moji popisi" udesno
  const dir = tab === 'grupe' ? 'fwd' : 'back'
  const pane = (key) => ({ ref: paneRefs[key], className: `tab-pane ${key === shown ? `${phase} ${dir}` : ''}`, hidden: key !== shown })
  useEffect(() => {
    supabase.from('profiles').select('display_name').eq('id', user.id).single()
      .then(({ data }) => setProfile(data))
  }, [user.id])

  return (
    <>
      <header>
        <h1 className="brand"><Mark /> Popisi</h1>
        {profile && (
          <button className="who" onClick={() => setAccount(true)} aria-label={`Račun: ${profile.display_name}`}>
            {profile.display_name} <Icon name="chevron-right" size={14} className="who-caret" />
          </button>
        )}
        <button className="header-btn" onClick={() => supabase.auth.signOut()}>Odjava</button>
      </header>

      <main className="split">
        <div className={`tabs${tab === 'grupe' ? ' second' : ''}`} role="tablist">
          <span className="tabs-indicator" aria-hidden="true" />
          <button role="tab" aria-selected={tab === 'popisi'} className={tab === 'popisi' ? 'active' : ''} onClick={() => switchTab('popisi')}>
            <Icon name="list" /> Moji popisi
          </button>
          <button role="tab" aria-selected={tab === 'grupe'} className={tab === 'grupe' ? 'active' : ''} onClick={() => switchTab('grupe')}>
            <Icon name="users" /> Grupe
          </button>
        </div>

        <div {...pane('popisi')}>
          <PersonalLists user={user} onOpenList={onOpenList} onMoved={onMoved} onNotice={onNotice} flipRef={paneRefs.popisi} />
        </div>
        <div {...pane('grupe')}>
          <GroupList user={user} onOpen={onOpen} onNotice={onNotice} flipRef={paneRefs.grupe} />
        </div>
      </main>

      {account && profile && (
        <Account user={user} name={profile.display_name} onClose={() => setAccount(false)} onNotice={onNotice} />
      )}
    </>
  )
}

function PersonalLists({ user, onOpenList, onMoved, onNotice, flipRef }) {
  useFlipLayout(flipRef)
  const [asking, setAsking] = useState(null) // popis koji čeka potvrdu ✕
  const [purging, setPurging] = useState(null) // popis iz smeća koji čeka trajno brisanje
  const [leaving, setLeaving] = useState(null) // id popisa koji upravo izlazi
  const [moving, setMoving] = useState(null) // { list, members }
  const [lists, setLists] = useState(null)
  const [trash, setTrash] = useState([])
  const [trashOpen, setTrashOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState('shopping')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [l, empty] = await Promise.all([
      supabase
        .from('lists')
        .select('id, name, kind, group_id, deleted_at, items(count), groups!inner(kind, owner_id, group_members(count))')
        .eq('groups.kind', 'personal')
        .eq('items.bought', false)
        .order('created_at'),
      // Moji osobni popisi koje je baza već trajno obrisala – počisti ostatke
      supabase.from('groups').select('id, lists(count)').eq('kind', 'personal').eq('owner_id', user.id),
    ])
    if (l.error) return onNotice(errorText(l.error))
    const mine = (x) => x.groups.owner_id === user.id
    const trashed = l.data.filter((x) => x.deleted_at && mine(x))
    const expired = trashed.filter((x) => Date.now() - new Date(x.deleted_at).getTime() > TRASH_MS)
    setLists(l.data.filter((x) => !x.deleted_at))
    setTrash(trashed.filter((x) => !expired.includes(x)))
    for (const x of expired) removeGroup(x.group_id)
    for (const g of empty.data ?? []) {
      if ((g.lists[0]?.count ?? 0) === 0) cleanOrphanImages(g.id).then(() => removeGroup(g.id))
    }
  }, [user.id, onNotice])

  useEffect(() => {
    load()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    const channel = onMembersJoin('home-popisi', load)
    const offMembers = onMembersChanged(load)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
      offMembers()
    }
  }, [load])

  async function create(e) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    setBusy(true)
    const { data: lid, error } = await supabase.rpc('create_personal_list', { list_name: name, list_kind: newKind })
    const row = !error && (await supabase.from('lists').select('group_id').eq('id', lid).single()).data
    setBusy(false)
    if (error || !row) return onNotice(errorText(error))
    setNewName('')
    setNewKind('shopping')
    onOpenList(row.group_id, lid)
  }

  async function remove(l) {
    setAsking(null)
    // Kartica prvo izađe, a ostale zatim kliznu na novo mjesto
    setLeaving(l.id)
    await wait(LEAVE_MS)
    const { error } = l.groups.owner_id === user.id
      ? await supabase.rpc('trash_list', { lid: l.id })
      : await supabase.from('group_members').delete().eq('group_id', l.group_id).eq('user_id', user.id)
    if (error) {
      setLeaving(null)
      return onNotice(errorText(error))
    }
    onNotice(l.groups.owner_id === user.id ? `Popis "${l.name}" je u smeću.` : `Popis "${l.name}" je maknut.`)
    await load()
    setLeaving(null) // da vraćeni popis opet bude vidljiv
  }

  // Premještanje u grupu: treba popis osoba s kojima je popis podijeljen
  async function startMove(l) {
    const { data, error } = await supabase.from('group_members').select('user_id, role, profiles(display_name)').eq('group_id', l.group_id)
    if (error) return onNotice(errorText(error))
    setMoving({ list: l, members: data })
  }

  async function restore(l) {
    const { error } = await supabase.rpc('restore_list', { lid: l.id })
    if (error) return onNotice(errorText(error))
    onNotice(`Popis "${l.name}" je vraćen.`)
    load()
  }

  async function deleteNow(l) {
    setPurging(null)
    const error = await removeGroup(l.group_id)
    if (error) return onNotice(errorText(error))
    load()
  }

  const filter = useKindFilter(lists)
  const shownLists = filter.shown

  return (
    <>
      {lists === null ? (
        <p className="loading">Učitavanje…</p>
      ) : lists.length === 0 ? (
        <p className="empty-small">Još nemate svoj popis. Napravite ga ispod – samo je vaš, a možete ga podijeliti s kim želite.</p>
      ) : (
        <>
        <KindFilter lists={lists} value={filter.want} onChange={filter.change} />
        {shownLists.length === 0 && <p className="empty-small fade-in">Nema popisa ove vrste.</p>}
        <ul className="list cards enter">
          {shownLists.map((l) => {
            const open = l.items[0]?.count ?? 0
            const people = l.groups.group_members[0]?.count ?? 1
            const mine = l.groups.owner_id === user.id
            return (
              <li key={l.id} className={`list-row${leaving === l.id || filter.leaving.includes(l.id) ? ' leaving' : ''}`} data-flip={l.id}>
                <button className={`group-card ${l.kind}`} onClick={() => onOpenList(l.group_id, l.id)}>
                  <span className="group-name">{l.name}</span>
                  <span className="group-meta">
                    {openText(l.kind, open)}
                    {!mine ? ' · podijeljen s vama' : people > 1 ? ` · podijeljen (${people - 1})` : ''}
                  </span>
                  <Icon name="chevron-right" className="chevron" />
                </button>
                {mine && (
                  <button className="list-move" onClick={() => startMove(l)} aria-label={`Premjesti popis ${l.name} u grupu`} title="Premjesti u grupu">
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                      <path d="M2 20c0-2.8 2.7-4.5 6-4.5 1.2 0 2.3.2 3.2.6M13 20c.3-2.4 2.3-4 5-4 .6 0 1.2.1 1.7.2" />
                      <path d="M18 18.5l2.5 2.5M20.5 18.5V21H18" />
                    </svg>
                  </button>
                )}
                <button
                  className="list-delete"
                  onClick={() => setAsking(l)}
                  aria-label={mine ? `Premjesti popis ${l.name} u smeće` : `Makni popis ${l.name} iz svojih popisa`}
                >
                  <Icon name="x" />
                </button>
              </li>
            )
          })}
        </ul>
        </>
      )}


      {/* Obrazac tek kad je popis učitan, da se pojavi odmah na svom mjestu i ne skače */}
      {lists !== null && (
        <form className="card form new-group" onSubmit={create} data-flip="form-popisi">
          <h2>Novi popis</h2>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Moja kupovina, Ljekarna…" maxLength={60} />
          <KindPicker value={newKind} onChange={setNewKind} />
          <button className="primary" disabled={busy || !newName.trim()}>{busy ? 'Pričekajte…' : 'Napravi popis'}</button>
        </form>
      )}
      {/* Gumb za smeće na samom dnu stranice, ispod obrasca – samo kad u smeću nešto ima */}
      {lists !== null && trash.length > 0 && (
        <button className="trash-btn" onClick={() => setTrashOpen(true)} data-flip="trash-popisi">
          <Icon name="trash" size={18} /> Smeće {trash.length > 0 && <span className="num">{trash.length}</span>}
        </button>
      )}

      {moving && (
        <MoveToGroup
          list={moving.list}
          group={{ id: moving.list.group_id }}
          members={moving.members}
          user={user}
          onClose={() => setMoving(null)}
          onMoved={(g, l) => {
            flushSync(() => setMoving(null))
            onMoved(g, l)
          }}
          onNotice={onNotice}
        />
      )}

      {asking && (
        <ConfirmDialog
          danger={asking.groups.owner_id !== user.id}
          title={asking.groups.owner_id === user.id ? 'Premjestiti u smeće?' : 'Maknuti popis?'}
          text={asking.groups.owner_id === user.id
            ? `Popis "${asking.name}" možete vratiti iz smeća u roku od 1 dana.`
            : `Popis "${asking.name}" nestat će iz vaših popisa. Ostali ga i dalje vide.`}
          confirmLabel={asking.groups.owner_id === user.id ? 'U smeće' : 'Makni'}
          onConfirm={() => remove(asking)}
          onCancel={() => setAsking(null)}
        />
      )}

      {purging && (
        <ConfirmDialog
          danger
          title="Trajno obrisati popis?"
          text={`Popis "${purging.name}" bit će obrisan zajedno sa slikama. Ovo se ne može poništiti.`}
          confirmLabel="Obriši"
          onConfirm={() => deleteNow(purging)}
          onCancel={() => setPurging(null)}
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
                      <button className="link" onClick={() => setPurging(l)}>Obriši</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button className="secondary menu-btn" onClick={() => setTrashOpen(false)}>Zatvori</button>
          </div>
        </div>
      )}
    </>
  )
}

function GroupList({ user, onOpen, onNotice, flipRef }) {
  useFlipLayout(flipRef)
  const [groups, setGroups] = useState(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    supabase
      .from('groups')
      .select('id, name, owner_id, group_members(count)')
      .eq('kind', 'group')
      .order('created_at')
      .then(({ data, error }) => {
        if (error) onNotice(errorText(error))
        setGroups(data ?? [])
      })
  }, [onNotice])

  useEffect(() => {
    load()
    const channel = onMembersJoin('home-grupe', load)
    const offMembers = onMembersChanged(load)
    return () => {
      supabase.removeChannel(channel)
      offMembers()
    }
  }, [user.id, load])

  async function create(e) {
    e.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    const { data, error } = await supabase.rpc('create_group', { group_name: newName.trim() })
    setBusy(false)
    if (error) return onNotice(errorText(error))
    onNotice('Grupa je napravljena. Pozovite članove u postavkama grupe.')
    onOpen(data)
  }

  return (
    <>
      {groups === null ? (
        <p className="loading">Učitavanje…</p>
      ) : groups.length === 0 ? (
        <p className="empty-small">Još niste ni u jednoj grupi. U grupi svi članovi vide sve njezine popise. Napravite novu ili otvorite poveznicu za poziv.</p>
      ) : (
        <ul className="list cards enter">
          {groups.map((g) => (
            <li key={g.id} data-flip={g.id}>
              <button className="group-card" onClick={() => onOpen(g.id)}>
                <span className="group-name">{g.name}</span>
                <span className="group-meta">
                  {g.group_members[0]?.count ?? 1} član{plural(g.group_members[0]?.count ?? 1)}
                  {g.owner_id === user.id && ' · vlasnik'}
                </span>
                <Icon name="chevron-right" className="chevron" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Obrazac tek kad je popis učitan, da se pojavi odmah na svom mjestu i ne skače */}
      {groups !== null && (
        <form className="card form new-group" onSubmit={create} data-flip="form-grupe">
          <h2>Nova grupa</h2>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="npr. Obitelj, Stan…" maxLength={60} />
          <button className="primary" disabled={busy || !newName.trim()}>{busy ? 'Pričekajte…' : 'Napravi grupu'}</button>
        </form>
      )}
    </>
  )
}

// Netko je ušao u jednu od mojih grupa ili popisa (RLS šalje samo moje grupe)
function onMembersJoin(name, fn) {
  return supabase
    .channel(name)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_members' }, fn)
    .subscribe()
}

function timeLeft(deletedAt) {
  const ms = new Date(deletedAt).getTime() + TRASH_MS - Date.now()
  const h = Math.max(0, Math.floor(ms / 3600000))
  return h >= 1 ? `briše se za ${h} h` : 'briše se uskoro'
}

export function plural(n) {
  const d = n % 10, h = n % 100
  if (d === 1 && h !== 11) return ''
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return 'a'
  return 'ova'
}
