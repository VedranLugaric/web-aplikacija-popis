import { useCallback, useEffect, useMemo, useState } from 'react'
import GroupSettings from './GroupSettings.jsx'
import ItemForm from './ItemForm.jsx'
import { removeImages, useImageUrl } from './images.js'
import { randomId } from './storage.js'
import { IMAGE_BUCKET, errorText, supabase } from './supabase.js'

export default function GroupView({ groupId, user, onBack, onNotice }) {
  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [items, setItems] = useState(null)
  const [editing, setEditing] = useState(null) // null = zatvoreno, {} = nova stavka
  const [settings, setSettings] = useState(false)
  const [preview, setPreview] = useState(null)

  const upsert = useCallback(
    (row) => setItems((list) => {
      const l = list ?? []
      return l.some((i) => i.id === row.id) ? l.map((i) => (i.id === row.id ? row : i)) : [row, ...l]
    }),
    []
  )

  const load = useCallback(async () => {
    const [g, m, it] = await Promise.all([
      supabase.from('groups').select('id, name, owner_id, invite_code').eq('id', groupId).maybeSingle(),
      supabase.from('group_members').select('user_id, role, profiles(display_name)').eq('group_id', groupId),
      supabase.from('items').select('*').eq('group_id', groupId).order('created_at', { ascending: false }),
    ])
    if (!g.error && !g.data) {
      onNotice('Više niste član te grupe.')
      return onBack()
    }
    if (g.error || m.error || it.error) return onNotice(errorText(g.error || m.error || it.error))
    setGroup(g.data)
    setMembers(m.data)
    setItems(it.data)
  }, [groupId, onBack, onNotice])

  useEffect(() => {
    load()
    // Promjene drugih članova stižu uživo
    const channel = supabase
      .channel(`items-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `group_id=eq.${groupId}` }, (p) => {
        if (p.eventType === 'DELETE') setItems((l) => (l ?? []).filter((i) => i.id !== p.old.id))
        else upsert(p.new)
      })
      .subscribe()
    // Mobitel uspava karticu – osvježi kad se korisnik vrati
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [groupId, load, upsert])

  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.display_name])), [members])
  const stores = useMemo(
    () => [...new Set((items ?? []).map((i) => i.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hr')),
    [items]
  )
  const open = (items ?? []).filter((i) => !i.bought)
  const bought = (items ?? []).filter((i) => i.bought)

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
      : supabase.from('items').insert({ ...data, image_path, group_id: groupId, created_by: user.id })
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
    if (!confirm(`Obrisati sve kupljene stavke (${bought.length})?`)) return
    const ids = bought.map((i) => i.id)
    setItems((l) => l.filter((i) => !i.bought))
    const { error } = await supabase.from('items').delete().in('id', ids)
    if (error) {
      onNotice(errorText(error))
      return load()
    }
    removeImages(bought.map((i) => i.image_path))
  }

  const itemProps = { names, onToggle: toggle, onEdit: setEditing, onRemove: remove, onPreview: setPreview }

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
        <div className="sub-count">{open.length} za kupiti</div>

        {items === null ? (
          <p className="loading">Učitavanje…</p>
        ) : items.length === 0 ? (
          <p className="empty">Popis je prazan.<br />Dodajte prvu stavku gumbom +.</p>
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

      <button className="fab" onClick={() => setEditing({})} aria-label="Dodaj stavku" disabled={!group}>+</button>

      {editing && <ItemForm initial={editing} stores={stores} onSave={save} onCancel={() => setEditing(null)} />}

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
