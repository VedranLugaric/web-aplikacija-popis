// Cijene u eurima: upis "2,49" ili "2.49"; prazno = bez cijene (null), neispravno = undefined
export function parsePrice(text) {
  const t = String(text ?? '').trim().replace(/\s|€/g, '').replace(',', '.')
  if (!t) return null
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(t)) return undefined
  return Number(t)
}

const EUR = new Intl.NumberFormat('hr-HR', { style: 'currency', currency: 'EUR' })
export const formatPrice = (n) => EUR.format(n)

// Broj iz količine ("2 kom" → 2, "1,5 kg" → 1.5); bez broja = null
export function quantityNumber(q) {
  const m = String(q ?? '').replace(',', '.').match(/\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}

// Cijena je jedinična: množi se s količinom; bez količine je 1, a manje od 1 se ne računa
export const quantityOf = (q) => Math.max(1, quantityNumber(q) ?? 1)

// Zbroj u centima, da se ne nakupljaju greške zaokruživanja (0,1 + 0,2)
export const sumPrices = (items) => items.reduce((s, i) => s + Math.round(Number(i.price) * quantityOf(i.quantity) * 100), 0) / 100
