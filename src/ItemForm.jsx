import { useState } from 'react'
import { resizeImage } from './storage.js'

const EMPTY = { name: '', description: '', quantity: '', store: '', image: null }

export default function ItemForm({ initial, stores, onSave, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial })
  const [error, setError] = useState('')

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))

  async function pickImage(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const image = await resizeImage(file)
      setForm((f) => ({ ...f, image }))
    } catch (err) {
      setError(err.message)
    }
  }

  function submit(e) {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('Naziv je obavezan')
      return
    }
    onSave({
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      quantity: form.quantity.trim(),
      store: form.store.trim(),
    })
  }

  return (
    <div className="sheet-backdrop" onClick={onCancel}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{initial?.id ? 'Uredi stavku' : 'Nova stavka'}</h2>

        <label>
          Naziv *
          <input
            value={form.name}
            onChange={(e) => { set('name')(e); setError('') }}
            placeholder="npr. Mlijeko"
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}

        <label>
          Opis
          <textarea value={form.description} onChange={set('description')} rows={2} placeholder="npr. 2,8 % m.m." />
        </label>

        <div className="row">
          <label>
            Količina
            <input value={form.quantity} onChange={set('quantity')} placeholder="npr. 2 kom" />
          </label>
          <label>
            Dućan
            <input value={form.store} onChange={set('store')} list="stores" placeholder="npr. Konzum" />
            <datalist id="stores">
              {stores.map((s) => <option key={s} value={s} />)}
            </datalist>
          </label>
        </div>

        {form.image ? (
          <div className="image-preview">
            <img src={form.image} alt="" />
            <button type="button" className="link" onClick={() => setForm((f) => ({ ...f, image: null }))}>
              Ukloni sliku
            </button>
          </div>
        ) : (
          <label className="image-btn">
            📷 Dodaj sliku
            <input type="file" accept="image/*" onChange={pickImage} hidden />
          </label>
        )}

        <div className="actions">
          <button type="button" className="secondary" onClick={onCancel}>Odustani</button>
          <button type="submit" className="primary">Spremi</button>
        </div>
      </form>
    </div>
  )
}
