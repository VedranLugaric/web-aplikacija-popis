import { useEffect, useMemo, useState } from 'react'
import ItemForm from './ItemForm.jsx'
import { loadItems, saveItems } from './storage.js'

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export default function App() {
  const [items, setItems] = useState(loadItems)
  const [editing, setEditing] = useState(null) // null = zatvoreno, {} = nova stavka, stavka = uređivanje
  const [warning, setWarning] = useState('')
  const [preview, setPreview] = useState(null)

  useEffect(() => {
    setWarning(saveItems(items) ? '' : 'Memorija je puna – posljednje promjene nisu spremljene. Uklonite neke slike.')
  }, [items])

  const stores = useMemo(
    () => [...new Set(items.map((i) => i.store).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hr')),
    [items]
  )

  const open = items.filter((i) => !i.bought)
  const bought = items.filter((i) => i.bought)

  function save(data) {
    if (data.id) {
      setItems((list) => list.map((i) => (i.id === data.id ? { ...i, ...data } : i)))
    } else {
      setItems((list) => [{ ...data, id: newId(), bought: false, createdAt: Date.now() }, ...list])
    }
    setEditing(null)
  }

  const toggle = (id) => setItems((list) => list.map((i) => (i.id === id ? { ...i, bought: !i.bought } : i)))
  const remove = (id) => setItems((list) => list.filter((i) => i.id !== id))
  const clearBought = () => {
    if (confirm(`Obrisati sve kupljene stavke (${bought.length})?`)) {
      setItems((list) => list.filter((i) => !i.bought))
    }
  }

  const itemProps = { onToggle: toggle, onEdit: setEditing, onRemove: remove, onPreview: setPreview }

  return (
    <div className="app">
      <header>
        <h1>🛒 Popis za kupovinu</h1>
        <span className="count">{open.length} za kupiti</span>
      </header>

      {warning && <p className="warning">{warning}</p>}

      <main>
        {items.length === 0 && (
          <p className="empty">Popis je prazan.<br />Dodajte prvu stavku gumbom +.</p>
        )}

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

      <button className="fab" onClick={() => setEditing({})} aria-label="Dodaj stavku">+</button>

      {editing && <ItemForm initial={editing} stores={stores} onSave={save} onCancel={() => setEditing(null)} />}

      {preview && (
        <div className="lightbox" onClick={() => setPreview(null)}>
          <img src={preview} alt="" />
        </div>
      )}
    </div>
  )
}

function Item({ item, onToggle, onEdit, onRemove, onPreview }) {
  return (
    <li className={`item${item.bought ? ' bought' : ''}`}>
      <button
        className="check"
        onClick={() => onToggle(item.id)}
        aria-label={item.bought ? 'Označi kao nekupljeno' : 'Označi kao kupljeno'}
      >
        {item.bought ? '✓' : ''}
      </button>

      {item.image && (
        <img className="thumb" src={item.image} alt="" onClick={() => onPreview(item.image)} />
      )}

      <div className="body" onClick={() => onEdit(item)}>
        <div className="name">
          {item.name}
          {item.quantity && <span className="qty">{item.quantity}</span>}
        </div>
        {item.description && <div className="desc">{item.description}</div>}
        {item.store && <div className="store">📍 {item.store}</div>}
      </div>

      <button className="delete" onClick={() => onRemove(item.id)} aria-label="Obriši">✕</button>
    </li>
  )
}
