import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import GroupSettings from './GroupSettings.jsx'
import ItemForm from './ItemForm.jsx'
import MoveToGroup from './MoveToGroup.jsx'
import { cleanOrphanImages, removeImages, useImageUrl } from './images.js'
import { BackClose } from './nav.js'
import { randomId } from './storage.js'
import { IMAGE_BUCKET, errorText, supabase, announceMember, onMembersChanged } from './supabase.js'
import Icon from './Icon.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { LEAVE_MS } from './flip.js'
import { formatPrice, sumPrices } from './price.js'

const ALL = '__svi__'
const NONE = '__bez__'
const UNDO_MS = 4000
// Kupljeno se briše u ponoć: sve što je kupljeno prije današnje ponoći (baza to radi i sama)
const lastMidnight = () => new Date().setHours(0, 0, 0, 0)

const expired = (i) => i.bought && i.bought_at && new Date(i.bought_at).getTime() < lastMidnight()

// Općeniti popis: odrađeno starije od 7 dana briše se tek uz potvrdu; "Odustani" odgađa upit za 1 dan
const DAY = 864e5
const stale = (i) => i.bought && i.bought_at && Date.parse(i.bought_at) < Date.now() - 7 * DAY

const time = (t) => (t ? Date.parse(t) : 0)

// Rok stavke (općeniti popis) je datum "YYYY-MM-DD" po lokalnom kalendaru
const today = () => new Date().toLocaleDateString('sv') // sv = format YYYY-MM-DD
const formatDate = (d) => new Date(`${d}T00:00`).toLocaleDateString('hr-HR')

// Neoznačene: najnovije gore; označene na kraju, redom kako su označene
function byOrder(a, b) {
  if (a.bought !== b.bought) return a.bought ? 1 : -1
  if (a.bought) return time(b.bought_at) - time(a.bought_at) // zadnje kupljeno na vrhu košarice
  return time(b.sort_at) - time(a.sort_at)
}

export default function ListView({ groupId, listId, personal, user, onBack, onMoved, onNotice }) {
  const [list, setList] = useState(null)
  const [names, setNames] = useState({})
  const [members, setMembers] = useState([])
  const [group, setGroup] = useState(null)
  const [share, setShare] = useState(false)
  const [moving, setMoving] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [askStale, setAskStale] = useState(null) // odrađene stavke starije od 7 dana (općeniti popis)
  const [items, setItems] = useState(null)
  const [filter, setFilter] = useState(ALL) // prikazani dućan
  const [want, setWant] = useState(ALL) // odabrani dućan (stavke koje ne pripadaju prvo odigraju izlaz)
  const [going, setGoing] = useState([]) // id-evi stavki koje upravo izlaze
  const filterTimer = useRef(null)
  useEffect(() => () => clearTimeout(filterTimer.current), [])
  const [editing, setEditing] = useState(null) // null = zatvoreno, {} = nova stavka
  const [menu, setMenu] = useState(false)
  const [preview, setPreview] = useState(null)
  const [undo, setUndo] = useState(null) // stavka koja čeka brisanje

  // Brisanje čeka nekoliko sekundi da se može poništiti
  const pending = useRef(null) // { item, timer }

  const upsert = useCallback(
    (row) => setItems((l) => {
      const list = l ?? []
      return list.some((i) => i.id === row.id) ? list.map((i) => (i.id === row.id ? row : i)) : [row, ...list]
    }),
    []
  )

  const load = useCallback(async () => {
    const [l, m, it, g, s] = await Promise.all([
      supabase.from('lists').select('id, name, kind, group_id, deleted_at').eq('id', listId).maybeSingle(),
      supabase.from('group_members').select('user_id, role, can_edit, profiles(display_name)').eq('group_id', groupId),
      supabase.from('items').select('*').eq('list_id', listId).order('sort_at', { ascending: false }),
      personal ? supabase.from('groups').select('id, name, owner_id, invite_code').eq('id', groupId).maybeSingle() : { data: null },
      supabase.from('cleanup_snooze').select('until').eq('list_id', listId).maybeSingle(), // RLS: samo moja odgoda
    ])
    if (!l.error && (!l.data || l.data.deleted_at)) {
      onNotice(l.data ? 'Popis je premješten u smeće.' : 'Popis više ne postoji.')
      return onBack()
    }
    if (l.error || m.error || it.error) return onNotice(errorText(l.error || m.error || it.error))
    setList(l.data)
    setNames(Object.fromEntries(m.data.map((x) => [x.user_id, x.profiles?.display_name])))
    setMembers(m.data)
    setGroup(g.data)
    const general = l.data.kind === 'general'
    const old = general ? [] : it.data.filter(expired)
    setItems(it.data.filter((i) => !old.includes(i)))
    const snoozed = Date.parse(s.data?.until) > Date.now()
    const due = general && !snoozed ? it.data.filter(stale) : []
    setAskStale(due.length ? due : null)
    if (old.length) {
      // Baza ih briše i sama (svaki puni sat provjeri ponoć); ovdje odmah, zajedno sa slikama
      supabase.from('items').delete().in('id', old.map((i) => i.id))
        .then(({ error }) => !error && removeImages(old.map((i) => i.image_path)))
    }
    cleanOrphanImages(groupId)
  }, [groupId, listId, personal, onBack, onNotice])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`items-${listId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` }, (p) => {
        if (p.eventType === 'DELETE') setItems((l) => (l ?? []).filter((i) => i.id !== p.old.id))
        else upsert(p.new)
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, () => load())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, (p) => {
        load()
        if (p.new?.user_id !== user.id) {
          announceMember(p.new?.user_id, (n) => personal ? `${n} sada vidi ovaj popis.` : `${n} se pridružuje grupi.`, onNotice)
        }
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
  }, [groupId, listId, load, upsert, user.id, personal, onNotice])

  // Pri izlasku s popisa izvrši brisanje koje još čeka
  useEffect(() => () => flushDelete(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const hiddenId = undo?.id
  const shown = (items ?? []).filter((i) => i.id !== hiddenId).sort(byOrder)

  // Dućani koji se pojavljuju na ovom popisu (za filter)
  const storeChips = useMemo(() => {
    const stores = [...new Set(shown.map((i) => i.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hr'))
    const count = (fn) => shown.filter((i) => !i.bought && fn(i)).length
    const chips = stores.map((s) => ({ key: s, label: s, count: count((i) => i.store === s) }))
    if (stores.length && shown.some((i) => !i.store)) chips.push({ key: NONE, label: 'Bez dućana', count: count((i) => !i.store) })
    return chips
  }, [shown])

  useEffect(() => {
    const gone = (f) => f !== ALL && !storeChips.some((c) => c.key === f)
    if (gone(filter) || gone(want)) {
      clearTimeout(filterTimer.current)
      setGoing([])
      setFilter(ALL)
      setWant(ALL)
    }
  }, [storeChips, filter, want])

  const ofStore = (f) => (i) => (f === ALL ? true : f === NONE ? !i.store : i.store === f)
  const visible = shown.filter(ofStore(filter))

  function pickFilter(f) {
    clearTimeout(filterTimer.current)
    setWant(f)
    const out = visible.filter((i) => !ofStore(f)(i)).map((i) => i.id)
    setGoing(out)
    if (!out.length) return setFilter(f)
    filterTimer.current = setTimeout(() => { setGoing([]); setFilter(f) }, LEAVE_MS)
  }
  const marked = visible.filter((i) => i.bought)
  const openTotal = shown.filter((i) => !i.bought).length
  // Cijena popisa: sve stavke s upisanom cijenom; cijena košarice: samo označene
  const priced = shown.filter((i) => i.price != null)

  async function save(fields, { newImage, removed }) {
    const old = fields.id ? items.find((i) => i.id === fields.id)?.image_path ?? null : null
    let image_path = removed ? null : old
    let uploaded = null

    if (newImage) {
      uploaded = `${groupId}/${randomId()}.jpg`
      const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(uploaded, newImage, { contentType: 'image/jpeg' })
      if (error) throw error
      image_path = uploaded
    }

    const { id, ...data } = fields
    const query = id
      ? supabase.from('items').update({ ...data, image_path }).eq('id', id)
      : supabase.from('items').insert({ ...data, image_path, group_id: groupId, list_id: listId, created_by: user.id })
    const { data: row, error } = await query.select().single()
    if (error) {
      await removeImages([uploaded])
      throw error
    }
    upsert(row)
    if (old && old !== image_path) removeImages([old])
    setEditing(null)
  }

  async function toggle(item) {
    const bought = !item.bought
    // Sat mobitela može kasniti za bazom: novo kupljeno mora biti iza svih već kupljenih,
    // inače prvo sjedne na drugo mjesto pa skoči na prvo kad stigne vrijeme iz baze
    const lastBought = Math.max(0, ...(items ?? []).filter((i) => i.bought).map((i) => time(i.bought_at)))
    const now = new Date(Math.max(Date.now(), lastBought + 1)).toISOString()
    // Odmah premjesti: označeno na vrh košarice, odznačeno na kraj neoznačenih
    const lastOpen = Math.min(Date.now(), ...(items ?? []).filter((i) => !i.bought && i.id !== item.id).map((i) => time(i.sort_at)))
    upsert(bought
      ? { ...item, bought, bought_at: now }
      : { ...item, bought, bought_at: null, sort_at: new Date(lastOpen - 1).toISOString() })
    const { data, error } = await supabase.from('items').update({ bought }).eq('id', item.id).select().single()
    if (error) {
      upsert(item)
      return onNotice(errorText(error))
    }
    upsert(data)
  }

  async function reallyDelete(item) {
    const { error } = await supabase.from('items').delete().eq('id', item.id)
    if (error) return onNotice(errorText(error))
    setItems((l) => (l ?? []).filter((i) => i.id !== item.id))
    removeImages([item.image_path])
  }

  function flushDelete() {
    const p = pending.current
    if (!p) return
    clearTimeout(p.timer)
    pending.current = null
    reallyDelete(p.item)
  }

  function remove(item) {
    flushDelete()
    const timer = setTimeout(() => {
      pending.current = null
      setUndo(null)
      reallyDelete(item)
    }, UNDO_MS)
    pending.current = { item, timer }
    setUndo(item)
    setEditing(null)
  }

  function undoDelete() {
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = null
    setUndo(null)
  }

  async function clearMarked() {
    setClearing(false)
    const ids = marked.map((i) => i.id)
    setItems((l) => l.filter((i) => !ids.includes(i.id)))
    const { error } = await supabase.from('items').delete().in('id', ids)
    if (error) {
      onNotice(errorText(error))
      return load()
    }
    removeImages(marked.map((i) => i.image_path))
  }

  async function clearStale() {
    const gone = askStale
    const ids = gone.map((i) => i.id)
    setAskStale(null)
    setItems((l) => l.filter((i) => !ids.includes(i.id)))
    const { error } = await supabase.from('items').delete().in('id', ids)
    if (error) {
      onNotice(errorText(error))
      return load()
    }
    removeImages(gone.map((i) => i.image_path))
  }

  async function snoozeStale() {
    setAskStale(null)
    const { error } = await supabase.from('cleanup_snooze')
      .upsert({ user_id: user.id, list_id: listId, until: new Date(Date.now() + DAY).toISOString() })
    if (error) onNotice(errorText(error))
  }

  async function rename() {
    setMenu(false)
    const name = prompt('Novi naziv popisa:', list.name)?.trim()
    if (!name || name === list.name) return
    const { error } = await supabase.from('lists').update({ name: name.slice(0, 60) }).eq('id', listId)
    if (error) return onNotice(errorText(error))
    setList({ ...list, name: name.slice(0, 60) })
  }

  async function trashList() {
    setMenu(false)
    const { error } = await supabase.rpc('trash_list', { lid: listId })
    if (error) return onNotice(errorText(error))
    onNotice(`Popis "${list.name}" je u smeću. Možete ga vratiti u roku od 1 dana.`)
    onBack()
  }

  const listRef = useRef(null)
  useMasonry(listRef) // prije FLIP-a, da on mjeri već složene položaje
  useFlip(listRef)
  useReveal(listRef)
  useScrollSqueeze(listRef)
  const mainRef = useRef(null)
  useEdgeBounce(mainRef)

  // Osobni popis u smeće stavlja samo vlasnik; ostali ga mogu samo napustiti
  const canTrash = !personal || group?.owner_id === user.id
  // Osobni popis uređuju vlasnik i oni kojima je vlasnik to dopustio
  const me = members.find((m) => m.user_id === user.id)
  const canEdit = !personal || canTrash || !!me?.can_edit

  const general = list?.kind === 'general'

  const itemProps = { names, general, readOnly: !canEdit, onToggle: toggle, onEdit: setEditing, onRemove: remove, onPreview: setPreview }
  const newItemDefaults = want !== ALL && want !== NONE ? { store: want } : {}

  return (
    <>
      <header>
        <button className="header-btn back" onClick={onBack} aria-label="Natrag na popise"><Icon name="chevron-left" size={22} /></button>
        <h1 className="grow">{list?.name ?? '…'}</h1>
        <button className="header-btn" onClick={() => setMenu(true)} disabled={!list} aria-label="Uredi popis"><Icon name="more" size={20} /></button>
      </header>

      <main ref={mainRef}>
        <div className="sub-count"><span className="num">{openTotal}</span> {general ? 'za odraditi' : 'za kupiti'}</div>
        {!general && priced.length > 0 && (
          <div className="price-totals">
            <div><span>Cijena popisa</span><strong>{formatPrice(sumPrices(priced))}</strong></div>
            <div><span>Cijena košarice</span><strong>{formatPrice(sumPrices(priced.filter((i) => i.bought)))}</strong></div>
          </div>
        )}
        {list && !canEdit && <p className="readonly-note"><Icon name="eye" size={16} /> Ovaj popis možete samo gledati. Vlasnik vam može dopustiti uređivanje.</p>}

        {storeChips.length > 0 && (
          <div className="chips" role="group" aria-label="Filtriraj po dućanu">
            <button className={`chip${want === ALL ? ' active' : ''}`} onClick={() => pickFilter(ALL)}>Svi</button>
            {storeChips.map((c) => (
              <button key={c.key} className={`chip${want === c.key ? ' active' : ''}`} onClick={() => pickFilter(c.key)}>
                {c.label}{c.count > 0 && <span className="chip-count">{c.count}</span>}
              </button>
            ))}
          </div>
        )}

        {items === null ? (
          <p className="loading">Učitavanje…</p>
        ) : shown.length === 0 ? (
          <p className="empty">Popis je prazan.{canEdit && <><br />Dodajte prvu stavku gumbom +.</>}</p>
        ) : visible.length === 0 ? (
          <p className="empty-small fade-in">Nema stavki za ovaj dućan.</p>
        ) : null}

        <ul className={`list items-list${general ? ' general' : ''}`} ref={listRef}>
          {visible.map((item, i) => (
            <Fragment key={item.id}>
              {item.bought && !visible[i - 1]?.bought && (
                <li className={`bought-heading${marked.every((m) => going.includes(m.id)) ? ' filter-out' : ''}`} data-flip="bought-heading">
                  <h2>{general ? 'Odrađeno' : 'U košarici / kupljeno'} <span className="bought-count">{marked.length}{general ? '' : ' kom'}</span></h2>
                </li>
              )}
              <Item item={item} filteredOut={going.includes(item.id)} {...itemProps} />
            </Fragment>
          ))}
        </ul>

        {canEdit && visible.length > 0 && <p className="swipe-hint">Povucite stavku lijevo ili desno za brisanje.</p>}

        {canEdit && marked.length > 0 && (
          <button className="clear-marked" onClick={() => setClearing(true)}>Ukloni označene ({marked.length})</button>
        )}
      </main>

      {canEdit && <button className="fab" onClick={() => setEditing(newItemDefaults)} aria-label="Dodaj stavku" disabled={!list}><span aria-hidden="true">+</span><span className="fab-label">Dodaj stavku</span></button>}

      {editing && canEdit && (
        <ItemForm
          initial={editing}
          general={general}
          usedStores={[...new Set((items ?? []).map((i) => i.store).filter(Boolean))]}
          onSave={save}
          onDelete={editing.id ? () => remove(editing) : null}
          onCancel={() => setEditing(null)}
        />
      )}

      {menu && list && (
        <div className="sheet-backdrop" onClick={() => setMenu(false)}>
          <BackClose onClose={() => setMenu(false)} />
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{list.name}</h2>
            {personal && group && (
              <button className="primary menu-btn" onClick={() => { setMenu(false); setShare(true) }}>
                {canTrash ? 'Podijeli popis' : 'S kim je podijeljen'}
              </button>
            )}
            {personal && group && canTrash && (
              <button className="secondary menu-btn" onClick={() => { setMenu(false); setMoving(true) }}>Premjesti u grupu</button>
            )}
            {canEdit && <button className="secondary menu-btn" onClick={rename}>Preimenuj popis</button>}
            {canTrash && <button className="danger menu-btn" onClick={trashList}>Premjesti u smeće</button>}
            <button className="secondary menu-btn" onClick={() => setMenu(false)}>Zatvori</button>
          </div>
        </div>
      )}

      {share && group && list && (
        <GroupSettings
          personal
          group={{ ...group, name: list.name }}
          members={members}
          user={user}
          onClose={() => setShare(false)}
          onChanged={load}
          onLeft={onBack}
          onNotice={onNotice}
        />
      )}

      {moving && group && list && (
        <MoveToGroup
          list={list}
          group={group}
          members={members}
          user={user}
          onClose={() => setMoving(false)}
          onMoved={(g, l) => {
            // Prvo zatvori prozor (i njegov korak u povijesti), pa otvori popis u grupi
            flushSync(() => setMoving(false))
            onMoved(g, l)
          }}
          onNotice={onNotice}
        />
      )}

      {clearing && (
        <ConfirmDialog
          danger
          title={general ? 'Ukloniti odrađene stavke?' : 'Ukloniti kupljeno iz košarice?'}
          text={`${general ? 'Odrađene' : 'Kupljene'} stavke (${marked.length}) bit će obrisane s popisa.`}
          confirmLabel="Ukloni"
          onConfirm={clearMarked}
          onCancel={() => setClearing(false)}
        />
      )}

      {askStale && canEdit && !clearing && (
        <ConfirmDialog
          danger
          title="Ukloniti stare odrađene stavke?"
          text={`Stavke odrađene prije više od 7 dana (${askStale.length}) bit će obrisane s popisa. Ako odustanete, pitat ćemo vas ponovno za 1 dan.`}
          confirmLabel="Ukloni"
          onConfirm={clearStale}
          onCancel={snoozeStale}
        />
      )}

      {undo && (
        <div className="toast undo-toast" role="status" aria-live="polite">
          <span>Obrisano: {undo.name}</span>
          <button onClick={undoDelete}>Poništi</button>
        </div>
      )}

      {preview && (
        <div className="lightbox" onClick={() => setPreview(null)}>
          <BackClose onClose={() => setPreview(null)} />
          <img src={preview} alt="" />
        </div>
      )}
    </>
  )
}

// Glatko premještanje stavki kad se promijeni redoslijed (FLIP):
// zapamti gdje je svaka stavka bila, pa je iz stare pozicije animiraj na novu.
const MOVE_MS = 500

// Dva stupca bez rupa: svaka stavka u mreži zauzima onoliko redaka od 4 px koliko je visoka,
// pa se iduća slaže odmah ispod nje (CSS mreža sama popunjava slobodna mjesta).
const MASONRY_ROW = 4
const MASONRY_GAP = 8

function useMasonry(ref) {
  const observer = useRef(null)
  const fit = useCallback(() => {
    const ul = ref.current
    if (!ul) return
    const grid = getComputedStyle(ul).display === 'grid'
    for (const li of ul.children) {
      if (!grid) { li.style.gridRowEnd = ''; continue }
      // Vanjski razmaci (npr. iznad naslova košarice) zauzimaju mjesto u mreži, pa se broje u visinu
      const cs = getComputedStyle(li)
      const h = li.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom)
      li.style.gridRowEnd = `span ${Math.ceil((h + MASONRY_GAP) / MASONRY_ROW)}`
    }
  }, [ref])

  useEffect(() => {
    // Visina se mijenja i bez novog prikaza (učitana slika, promjena širine prozora)
    observer.current = new ResizeObserver(() => fit())
    for (const li of ref.current?.children ?? []) observer.current.observe(li)
    window.addEventListener('resize', fit)
    return () => {
      observer.current.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [fit])

  useLayoutEffect(() => {
    fit()
    const ul = ref.current
    if (ul && observer.current) for (const li of ul.children) observer.current.observe(li)
  })
}

function useFlip(ref) {
  const prev = useRef(new Map())
  useLayoutEffect(() => {
    const ul = ref.current
    if (!ul) return
    // Stavke i naslov košarice (nazubljeni rub) pomiču se zajedno
    const key = (el) => el.dataset.id || el.dataset.flip
    const rows = [...ul.children].filter(key)
    const now = new Map(rows.map((el) => [key(el), [el.offsetLeft, el.offsetTop]]))
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reduce) {
      let top = null // stavka s najvećim pomakom (označena / vraćena) ide preko svega ostalog
      for (const el of rows) {
        const before = prev.current.get(key(el))
        if (!before) continue
        const [x, y] = now.get(key(el))
        const dx = before[0] - x
        const dy = before[1] - y
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        const anim = el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: MOVE_MS, easing: "cubic-bezier(0.65, 0, 0.35, 1)" } // simetrično: jednako ubrzava i usporava
        )
        if (el.dataset.id && (!top || Math.abs(dy) > top.dy)) top = { el, anim, dy: Math.abs(dy) }
      }
      // U košaricu ili iz nje: ta stavka prelazi preko naslova košarice i ostalih stavki, ne ispod njih
      if (top) {
        const { el, anim } = top
        el.style.zIndex = '1'
        anim.onfinish = anim.oncancel = () => { el.style.zIndex = '' }
      }
    }
    prev.current = now
  })
}

// Stavke elegantno uliječu naizmjence slijeva i zdesna: odmah one vidljive pri
// otvaranju popisa, a ostale tek kad se do njih skrola.
const REVEAL_MS = 450
const REVEAL_STAGGER = 45

function useReveal(ref) {
  const seen = useRef(new Set())
  const els = useRef(new WeakSet()) // već obrađeni elementi; nov element s poznatim id-em = vraćen filtrom
  const observer = useRef(null)

  useEffect(() => () => {
    observer.current?.disconnect()
    observer.current = null
  }, [])

  useLayoutEffect(() => {
    const ul = ref.current
    if (!ul) return
    const rows = [...ul.children].filter((el) => el.dataset.id)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const play = (el, delay) => {
      el.style.opacity = ''
      const from = el.dataset.side === 'right' ? 70 : -70
      el.animate(
        [
          { opacity: 0, transform: `translateX(${from}px) scale(.97)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: REVEAL_MS, delay, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' }
      )
    }

    if (!observer.current && 'IntersectionObserver' in window) {
      observer.current = new IntersectionObserver((entries) => {
        let n = 0
        for (const e of entries) {
          if (!e.isIntersecting) continue
          observer.current.unobserve(e.target)
          play(e.target, n++ * REVEAL_STAGGER)
        }
      }, { rootMargin: '0px 0px -40px 0px' })
    }

    let n = 0
    rows.forEach((el, i) => {
      el.dataset.side = i % 2 ? 'right' : 'left'
      const id = el.dataset.id
      const fresh = !els.current.has(el)
      els.current.add(el)
      if (seen.current.has(id) && !fresh) {
        // još neotkrivena (npr. nakon ponovnog pokretanja promatrača)
        if (el.style.opacity === '0') observer.current ? observer.current.observe(el) : (el.style.opacity = '')
        return
      }
      seen.current.add(id)
      if (reduce || !observer.current) return
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight && r.bottom > 0) {
        play(el, n++ * REVEAL_STAGGER) // svaka vidljiva stavka jedna za drugom, bez gornje granice
      } else {
        el.style.opacity = '0'
        observer.current.observe(el)
      }
    })
  })
}

// Pri skrolanju se stavke u sredini ekrana malo suze, više što se brže skrola.
// Koristi se svojstvo `scale`, pa se ne sudara s animacijama na `transform`.
const SQUEEZE_MAX = 0.06 // najviše 6 % uže (dva stupca)
const SQUEEZE_MAX_PHONE = 0.1 // jedan stupac (mobitel): najviše 10 %
const SQUEEZE_SPEED = 3 // px/ms pri kojoj je suženje najveće

function useScrollSqueeze(ref) {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let lastY = window.scrollY
    let lastT = performance.now()
    let v = 0 // izglađena brzina, 0–1
    let frame = 0
    const tick = () => {
      const now = performance.now()
      const speed = Math.abs(window.scrollY - lastY) / Math.max(1, now - lastT)
      lastY = window.scrollY
      lastT = now
      v += (Math.min(speed / SQUEEZE_SPEED, 1) - v) * 0.12 // mekano prati brzinu, bez trzanja
      const mid = window.innerHeight / 2
      const ul = ref.current
      const grid = ul && getComputedStyle(ul).display === 'grid'
      const max = grid ? SQUEEZE_MAX : SQUEEZE_MAX_PHONE
      for (const li of ul?.children ?? []) {
        const r = li.getBoundingClientRect()
        const near = Math.max(0, 1 - Math.abs(r.top + r.height / 2 - mid) / mid)
        const s = 1 - max * v * near * near
        const off = s > 0.999
        li.style.scale = off ? '' : `${s} 1`
        // Dva stupca: oba se sužavaju prema sredini stranice, a ne svaki prema svojoj sredini
        const half = grid && li.offsetWidth < ul.clientWidth * 0.75
        li.style.transformOrigin = off || !half ? '' : li.offsetLeft + li.offsetWidth / 2 < ul.clientWidth / 2 ? 'right center' : 'left center'
      }
      frame = v > 0.002 || speed > 0 ? requestAnimationFrame(tick) : 0
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(tick) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [ref])
}

// Na vrhu i kraju popisa daljnje povlačenje (prstom ili kotačićem) malo odmakne
// sadržaj, a on pri puštanju odskoči natrag. Stranica sama ne odskakuje (overscroll-behavior).
const BOUNCE_MAX = 80 // px
const BOUNCE_MS = 520

function useEdgeBounce(ref) {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let pull = 0 // koliko je povučeno preko ruba (+ dolje na vrhu, − gore na kraju)
    let lastY = null
    let timer = 0
    let anim = null
    const atTop = () => window.scrollY <= 0
    const atEnd = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1
    const rubber = (d) => Math.sign(d) * BOUNCE_MAX * (1 - Math.exp(-Math.abs(d) / (BOUNCE_MAX * 2)))
    const show = () => {
      const el = ref.current
      if (!el) return
      anim?.cancel()
      el.style.translate = pull ? `0 ${rubber(pull)}px` : ''
    }
    const release = () => {
      const el = ref.current
      if (!el || !pull) return
      const from = rubber(pull)
      pull = 0
      el.style.translate = ''
      anim = el.animate([{ translate: `0 ${from}px` }, { translate: '0 0' }],
        { duration: BOUNCE_MS, easing: 'cubic-bezier(0.34, 1.5, 0.64, 1)' }) // malo preskoči pa se smiri
    }
    // Povlačenje se zbraja samo preko ruba; vraćanje prema nuli ne smije prijeći na drugu stranu
    const add = (d) => {
      if (!pull && !((d > 0 && atTop()) || (d < 0 && atEnd()))) return
      const next = pull + d
      pull = pull && Math.sign(next) !== Math.sign(pull) ? 0 : next
      show()
    }
    const onStart = (e) => { lastY = e.touches[0].clientY }
    const onMove = (e) => {
      if (lastY == null || e.touches.length > 1) return
      const y = e.touches[0].clientY
      add(y - lastY)
      lastY = y
    }
    const onEnd = () => { lastY = null; release() }
    const onWheel = (e) => {
      if (e.ctrlKey) return // zumiranje
      add(-e.deltaY * 0.5)
      clearTimeout(timer)
      timer = setTimeout(release, 140)
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
      window.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
  }, [ref])
}

const SWIPE_RATIO = 0.35 // koliko širine treba povući za brisanje

function Item({ item, filteredOut, names, general, readOnly, onToggle, onEdit, onRemove, onPreview }) {
  const imageUrl = useImageUrl(item.image_path)
  const author = names[item.created_by]
  const [dx, setDx] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const drag = useRef(null) // { x, y, id, horizontal, width }
  const moved = useRef(false)

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (readOnly || e.target.closest('button')) return
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null, width: e.currentTarget.offsetWidth }
    moved.current = false
  }

  function onPointerMove(e) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const mx = e.clientX - d.x
    const my = e.clientY - d.y
    if (d.horizontal === null) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      d.horizontal = Math.abs(mx) > Math.abs(my)
      if (!d.horizontal) return (drag.current = null) // okomito = skrolanje
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    moved.current = true
    setDx(mx)
  }

  function onPointerUp(e) {
    const d = drag.current
    drag.current = null
    if (!d || !d.horizontal) return
    if (Math.abs(dx) > d.width * SWIPE_RATIO) {
      setLeaving(true)
      setDx(Math.sign(dx) * d.width * 1.1)
      setTimeout(() => onRemove(item), 180)
    } else {
      setDx(0)
    }
  }

  function onClickBody() {
    if (moved.current) return (moved.current = false)
    if (!readOnly) onEdit(item)
  }

  const dragging = drag.current?.horizontal
  const side = dx > 0 ? 'left' : 'right'

  return (
    <li data-id={item.id} className={`swipe-row swipe-${side}${dx ? " swiping" : ""}${filteredOut ? ' filter-out' : ''}`}>
      <span className="swipe-label" aria-hidden="true">Obriši</span>
      <div
        className={`item${item.bought ? ' bought' : ''}`}
        style={{
          transform: dx ? `translateX(${dx}px)` : undefined,
          transition: dragging ? 'none' : undefined,
          opacity: leaving ? 0 : undefined,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; setDx(0) }}
      >
        <div className="body" onClick={onClickBody}>
          <div className="name">
            {item.name}
            {item.quantity && <span className="qty">{/^\d+([.,]\d+)?$/.test(item.quantity.trim()) ? `${item.quantity.trim()} kom` : item.quantity}</span>}
            {item.quantity && item.price != null && <span className="qty" aria-hidden="true">|</span>}
            {item.price != null && <span className="qty price">{formatPrice(item.price)} / kom</span>}
          </div>
          {item.description && <div className="desc">{item.description}</div>}
          {(item.store || author || item.due_date) && (
            <div className="meta">
              {item.due_date && (
                <span className={!item.bought && item.due_date < today() ? 'overdue' : undefined}>
                  <Icon name="calendar" size={14} /> do {formatDate(item.due_date)}
                </span>
              )}
              {item.store && <span><Icon name="pin" size={14} /> {item.store}</span>}
              {author && <span><Icon name="user" size={14} /> {author}</span>}
            </div>
          )}
        </div>

        {/* Slika stoji odmah lijevo od kvačice */}
        {item.image_path && (
          imageUrl
            ? <img className="thumb" src={imageUrl} alt="" width="52" height="52" onClick={() => !moved.current && onPreview(imageUrl)} />
            : <div className="thumb img-placeholder" />
        )}

        <button
          className="mark"
          onClick={() => onToggle(item)}
          disabled={readOnly}
          aria-pressed={item.bought}
          aria-label={item.bought ? `Odznači ${item.name}` : `Označi ${item.name} kao ${general ? 'odrađeno' : 'uzeto'}`}
        >
          <Icon name="check" size={20} />
        </button>
      </div>
    </li>
  )
}
