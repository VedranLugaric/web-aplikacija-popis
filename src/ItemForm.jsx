import { useEffect, useRef, useState } from 'react'
import { useImageUrl } from './images.js'
import { useBackToClose } from './nav.js'
import { resizeImage } from './storage.js'
import { STORES } from './stores.js'
import { errorText } from './supabase.js'
import Icon from './Icon.jsx'
import { parsePrice, quantityNumber } from './price.js'

const OTHER = '__ostalo__'

const EMPTY = { name: '', description: '', quantity: '', store: '', price: '', due_date: '', image_path: null }

// general = općeniti popis: umjesto količine i dućana ima rok
export default function ItemForm({ initial, general, usedStores = [], onSave, onDelete, onCancel }) {
  const [form, setForm] = useState(() => {
    const f = { ...EMPTY, ...initial }
    return { ...f, description: f.description ?? '', quantity: f.quantity ?? '', store: f.store ?? '', due_date: f.due_date ?? '', price: f.price != null && f.price !== '' ? Number(f.price).toFixed(2).replace('.', ',') : '' }
  })
  // Ponuđeni dućani: poznati + oni koje je grupa već upisala na ovaj popis
  const options = [...STORES, ...usedStores.filter((s) => !STORES.includes(s)).sort((a, b) => a.localeCompare(b, 'hr'))]
  const [custom, setCustom] = useState(false) // odabrano "Ostalo" – upis naziva
  const [storeOpen, setStoreOpen] = useState(false)
  const panelRef = useRef(null)
  useEffect(() => {
    if (storeOpen) panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [storeOpen])
  function pickStore(v) {
    setCustom(v === OTHER)
    setForm((f) => ({ ...f, store: v === OTHER ? '' : v }))
    setStoreOpen(false)
  }
  const [newImage, setNewImage] = useState(null) // Blob
  const [removed, setRemoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useBackToClose(onCancel)

  const savedUrl = useImageUrl(removed ? null : form.image_path)
  const [newUrl, setNewUrl] = useState(null)
  useEffect(() => {
    if (!newImage) return setNewUrl(null)
    const u = URL.createObjectURL(newImage)
    setNewUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [newImage])
  const previewUrl = newUrl ?? savedUrl
  const hasImage = !!newImage || (!!form.image_path && !removed)

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))

  async function pickImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setNewImage(await resizeImage(file))
    } catch (err) {
      setError(err.message)
    }
  }

  function removeImage() {
    setNewImage(null)
    setRemoved(true)
  }

  async function submit(e) {
    e.preventDefault()
    if (!form.name.trim()) return setError('Naziv je obavezan')
    const price = parsePrice(form.price)
    if (!general && price === undefined) return setError('Cijena nije ispravna (npr. 2,49)')
    if (!general && quantityNumber(form.quantity) !== null && quantityNumber(form.quantity) < 1) return setError('Količina ne može biti manja od 1')
    setBusy(true)
    setError('')
    try {
      const common = { id: form.id, name: form.name.trim(), description: form.description.trim() || null }
      await onSave(
        general
          ? { ...common, due_date: form.due_date || null }
          : { ...common, quantity: form.quantity.trim() || null, store: storeName(form.store, options), price },
        { newImage, removed }
      )
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <div className="sheet-backdrop" onClick={busy ? undefined : onCancel}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{form.id ? 'Uredi stavku' : 'Nova stavka'}</h2>

        <label>
          Naziv *
          <input
            value={form.name}
            onChange={(e) => { set('name')(e); setError('') }}
            placeholder={general ? 'npr. Platiti režije' : 'npr. Mlijeko'}
            maxLength={100}
            autoFocus={!form.id}
          />
        </label>

        <label>
          Opis
          <textarea value={form.description} onChange={set('description')} rows={2} maxLength={500} placeholder={general ? 'Detalji, napomene…' : 'npr. 2,8 % m.m.'} />
        </label>

        {general && (
          <label>
            Rok
            <input type="date" value={form.due_date} onChange={set('due_date')} />
          </label>
        )}

        {!general && <div className="row">
          <label>
            Količina
            <input value={form.quantity} onChange={set('quantity')} maxLength={50} placeholder="npr. 2 kom" />
          </label>
          <label>
            Dućan
            <button
              type="button"
              className={`store-field${storeOpen ? ' open' : ''}`}
              onClick={() => setStoreOpen((o) => !o)}
              aria-expanded={storeOpen}
              aria-controls="store-panel"
            >
              <span className={form.store || custom ? '' : 'placeholder'}>{custom ? 'Ostalo…' : form.store || 'Bilo koji'}</span>
              <svg className="store-caret" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </label>
        </div>}

        {!general && storeOpen && (
          <div id="store-panel" className="store-panel" role="listbox" aria-label="Dućan" ref={panelRef}>
            {['', ...options, ...(form.store && !custom && !options.includes(form.store) ? [form.store] : []), OTHER].map((v) => {
              const selected = v === OTHER ? custom : !custom && form.store === v
              return (
                <button
                  key={v || '__bilo__'}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`store-opt${selected ? ' selected' : ''}${v === OTHER ? ' other' : ''}`}
                  onClick={() => pickStore(v)}
                >
                  {v === '' ? 'Bilo koji' : v === OTHER ? '+ Ostalo…' : v}
                </button>
              )
            })}
          </div>
        )}

        {!general && custom && (
          <label>
            Naziv dućana
            <input value={form.store} onChange={set('store')} maxLength={60} placeholder="npr. Pekara Mlinar" autoFocus />
          </label>
        )}

        {!general && (
          <label>
            Cijena po komadu (€)
            <input value={form.price} onChange={(e) => { set('price')(e); setError('') }} inputMode="decimal" maxLength={12} placeholder="npr. 2,49" />
          </label>
        )}

        {hasImage ? (
          <div className="image-preview">
            {previewUrl ? <img src={previewUrl} alt="" /> : <div className="img-placeholder" />}
            <button type="button" className="link" onClick={removeImage}>Ukloni sliku</button>
          </div>
        ) : (
          <label className="image-btn">
            <Icon name="camera" /> Dodaj sliku
            <input type="file" accept="image/*" onChange={pickImage} hidden />
          </label>
        )}

        {error && <p className="error">{error}</p>}

        {onDelete && (
          <button type="button" className="link delete-item" onClick={onDelete} disabled={busy}>Obriši stavku</button>
        )}

        <div className="actions">
          <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Odustani</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Spremanje…' : 'Spremi'}</button>
        </div>
      </form>
    </div>
  )
}

// Upisani naziv uskladi s postojećim (npr. "konzum" → "Konzum"), da filter ne dobije duplikat
function storeName(value, options) {
  const v = value.trim().replace(/\s+/g, ' ')
  if (!v) return null
  return options.find((s) => s.toLocaleLowerCase('hr') === v.toLocaleLowerCase('hr')) ?? v
}
