import { useEffect, useState } from 'react'
import { useImageUrl } from './images.js'
import { useBackToClose } from './nav.js'
import { resizeImage } from './storage.js'
import { STORES } from './stores.js'
import { errorText } from './supabase.js'

const EMPTY = { name: '', description: '', quantity: '', store: '', image_path: null }

export default function ItemForm({ initial, onSave, onDelete, onCancel }) {
  const [form, setForm] = useState(() => {
    const f = { ...EMPTY, ...initial }
    return { ...f, description: f.description ?? '', quantity: f.quantity ?? '', store: f.store ?? '' }
  })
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
    setBusy(true)
    setError('')
    try {
      await onSave(
        {
          id: form.id,
          name: form.name.trim(),
          description: form.description.trim() || null,
          quantity: form.quantity.trim() || null,
          store: form.store.trim() || null,
        },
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
            placeholder="npr. Mlijeko"
            maxLength={100}
            autoFocus={!form.id}
          />
        </label>

        <label>
          Opis
          <textarea value={form.description} onChange={set('description')} rows={2} maxLength={500} placeholder="npr. 2,8 % m.m." />
        </label>

        <div className="row">
          <label>
            Količina
            <input value={form.quantity} onChange={set('quantity')} maxLength={50} placeholder="npr. 2 kom" />
          </label>
          <label>
            Dućan
            <select value={form.store} onChange={set('store')}>
              <option value="">Bilo koji</option>
              {STORES.map((s) => <option key={s} value={s}>{s}</option>)}
              {form.store && !STORES.includes(form.store) && <option value={form.store}>{form.store}</option>}
            </select>
          </label>
        </div>

        {hasImage ? (
          <div className="image-preview">
            {previewUrl ? <img src={previewUrl} alt="" /> : <div className="img-placeholder" />}
            <button type="button" className="link" onClick={removeImage}>Ukloni sliku</button>
          </div>
        ) : (
          <label className="image-btn">
            📷 Dodaj sliku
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
