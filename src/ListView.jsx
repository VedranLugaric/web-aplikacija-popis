import { useCallback, useEffect, useMemo, useState } from 'react'
import ItemForm from './ItemForm.jsx'
import { removeImages, useImageUrl } from './images.js'
import { randomId } from './storage.js'
import { IMAGE_BUCKET, errorText, supabase } from './supabase.js'

const ALL = '__svi__'
const NONE = '__bez__'

export default function ListView({ groupId, listId, user, onBack, onNotice }) {
  const [list, setList] = useState(null)
  const [names, setNames] = useState({})
  const [items, setItems] = useState(null)
  const [filter, setFilter] = useState(ALL)
  const [editing, setEditing] = useState(null) // null = zatvoreno, {} = nova stavka
  const [menu, setMenu] = useState(false)
  const [preview, setPreview] = useState(null)

  const upsert = useCallback(
    (row) => setItems((l) => {
      const list = l ?? []
      return list.some((i) => i.id === row.id) ? list.map((i) => (i.id === row.id ? row : i)) : [row, ...list]
    }),
    []
  )

  const load = useCallback(async () => {
    const [l, m, it] = await Promise.all([
      supabase.from('lists').select('id, name, group_id').eq('id', listId).maybeSingle(),
      supabase.from('group_members').select('user_id, profiles(display_name)').eq('group_id', groupId),
      supabase.from('items').select('*').eq('list_id', listId).order('created_at', { ascending: false }),
    ])
    if (!l.error && !l.data) {
      onNotice('Popis više ne postoji.')
      return onBack()
    }
    if (l.error || m.error || it.error) return onNotice(errorText(l.error || m.error || it.error))
    setList(l.data)
    setNames(Object.fromEntries(m.data.map((x) => [x.user_id, x.profiles?.display_name])))
    setItems(it.data)
  }, [groupId, listId, onBack, onNotice])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`items-${listId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` }, (p) => {
        if (p.eventType === 'DELETE') setItems((l) => (l ?? []).filter((i) => i.id !== p.old.id))
        else upsert(p.new)
      })
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [listId, load, upsert])

  // Dućani koji se pojavljuju na ovom popisu (za filter)
  const storeChips = useMemo(() => {
    const all = items ?? []
    const stores = [...new Set(all.map((i) => i.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hr'))
    const count = (fn) => all.filter((i) => !i.bought && fn(i)).length
    const chips = stores.map((s) => ({ key: s, label: s, count: count((i) => i.store === s) }))
    if (stores.length && all.some((i) => !i.store)) chips.push({ key: NONE, label: 'Bez dućana', count: count((i) => !i.store) })
    return chips
  }, [items])

  // Ako filtrirani dućan nestane s popisa, vrati na "Svi"
  useEffect(() => {
    if (filter !== ALL && !storeChips.some((c) => c.key === filter)) setFilter(ALL)
  }, [storeChips, filter])

  const visible = (items ?? []).filter((i) =>
    filter === ALL ? true : filter === NONE ? !i.store : i.store === filter
  )
  const open = visible.filter((i) => !i.bought)
  const bought = visible.filter((i) => i.bought)
  const openTotal = (items ?? []).filter((i) => !i.bought).length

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
    upsert({ ...item, bought: !item.bought })
    const { error } = await supabase.from('items').update({ bought: !item.bought }).eq('id', item.id)
    if (error) {
      upsert(item)
      onNotice(errorText(error))
    }
  }

  async function remove(item) {
    setItems((l) => l.filter((i) => i.id !== item.id))
    const { error } = await supabase.from('items').delete().eq('id', item.id)
    if (error) {
      upsert(item)
      return onNotice(errorText(error))
    }
    removeImages([item.image_path])
  }

  async function clearBought() {
    if (!confirm(`Obrisati kupljene stavke (${bought.length})?`)) return
    const ids = bought.map((i) => i.id)
    setItems((l) => l.filter((i) => !ids.includes(i.id)))
    const { error } = await supabase.from('items').delete().in('id', ids)
    if (error) {
      onNotice(errorText(error))
      return load()
    }
    removeImages(bought.map((i) => i.image_path))
  }

  async function rename() {
    setMenu(false)
    const name = prompt('Novi naziv popisa:', list.name)?.trim()
    if (!name || name === list.name) return
    const { error } = await supabase.from('lists').update({ name: name.slice(0, 60) }).eq('id', listId)
    if (error) return onNotice(errorText(error))
    setList({ ...list, name: name.slice(0, 60) })
  }

  async function deleteList() {
    setMenu(false)
    if (!confirm(`Trajno obrisati popis "${list.name}" i sve stavke na njemu? Ovo se ne može poništiti.`)) return
    const images = (items ?? []).map((i) => i.image_path)
    const { error } = await supabase.from('lists').delete().eq('id', listId)
    if (error) return onNotice(errorText(error))
    removeImages(images)
    onNotice('Popis je obrisan.')
    onBack()
  }

  const itemProps = { names, onToggle: toggle, onEdit: setEditing, onRemove: remove, onPreview: setPreview }
  const newItemDefaults = filter !== ALL && filter !== NONE ? { store: filter } : {}

  return (
    <>
      <header>
        <button className="header-btn back" onClick={onBack} aria-label="Natrag na popise">‹</button>
        <h1 className="grow">{list?.name ?? '…'}</h1>
        <button className="header-btn" onClick={() => setMenu(true)} disabled={!list} aria-label="Uredi popis">⋯</button>
      </header>

      <main>
        <div className="sub-count">{openTotal} za kupiti</div>

        {storeChips.length > 0 && (
          <div className="chips" role="group" aria-label="Filtriraj po dućanu">
            <button className={`chip${filter === ALL ? ' active' : ''}`} onClick={() => setFilter(ALL)}>Svi</button>
            {storeChips.map((c) => (
              <button key={c.key} className={`chip${filter === c.key ? ' active' : ''}`} onClick={() => setFilter(c.key)}>
                {c.label}{c.count > 0 && <span className="chip-count">{c.count}</span>}
              </button>
            ))}
          </div>
        )}

        {items === null ? (
          <p className="loading">Učitavanje…</p>
        ) : items.length === 0 ? (
          <p className="empty">Popis je prazan.<br />Dodajte prvu stavku gumbom +.</p>
        ) : visible.length === 0 ? (
          <p className="empty-small">Nema stavki za ovaj dućan.</p>
        ) : null}

        <ul className="list">
          {open.map((item) => <Item key={item.id} item={item} {...itemProps} />)}
        </ul>

        {bought.length > 0 && (
          <>
            <div className="section-title">
              <span>Kupljeno ({bought.length})</span>
              <button className="link" onClick={clearBought}>Obriši kupljeno</button>
            </div>
            <ul className="list">
              {bought.map((item) => <Item key={item.id} item={item} {...itemProps} />)}
            </ul>
          </>
        )}
      </main>

      <button className="fab" onClick={() => setEditing(newItemDefaults)} aria-label="Dodaj stavku" disabled={!list}>+</button>

      {editing && <ItemForm initial={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {menu && list && (
        <div className="sheet-backdrop" onClick={() => setMenu(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{list.name}</h2>
            <button className="secondary menu-btn" onClick={rename}>Preimenuj popis</button>
            <button className="danger menu-btn" onClick={deleteList}>Obriši popis</button>
            <button className="secondary menu-btn" onClick={() => setMenu(false)}>Zatvori</button>
          </div>
        </div>
      )}

      {preview && (
        <div className="lightbox" onClick={() => setPreview(null)}>
          <img src={preview} alt="" />
        </div>
      )}
    </>
  )
}

function Item({ item, names, onToggle, onEdit, onRemove, onPreview }) {
  const imageUrl = useImageUrl(item.image_path)
  const author = names[item.created_by]

  return (
    <li className={`item${item.bought ? ' bought' : ''}`}>
      <button
        className="check"
        onClick={() => onToggle(item)}
        aria-label={item.bought ? 'Označi kao nekupljeno' : 'Označi kao kupljeno'}
      >
        {item.bought ? '✓' : ''}
      </button>

      {item.image_path && (
        imageUrl
          ? <img className="thumb" src={imageUrl} alt="" onClick={() => onPreview(imageUrl)} />
          : <div className="thumb img-placeholder" />
      )}

      <div className="body" onClick={() => onEdit(item)}>
        <div className="name">
          {item.name}
          {item.quantity && <span className="qty">{item.quantity}</span>}
        </div>
        {item.description && <div className="desc">{item.description}</div>}
        {(item.store || author) && (
          <div className="meta">
            {item.store && <span>📍 {item.store}</span>}
            {author && <span>👤 {author}</span>}
          </div>
        )}
      </div>

      <button className="delete" onClick={() => onRemove(item)} aria-label="Obriši">✕</button>
    </li>
  )
}
