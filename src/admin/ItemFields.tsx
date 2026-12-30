import { CATEGORIES, CATEGORY_KEYS, type DraftDish } from '../../supabase/functions/_shared/menu.ts'

export type Fields = Pick<DraftDish, 'category' | 'section' | 'name' | 'description' | 'price' | 'price_note' | 'ingredients' | 'allergens' | 'vegetarian' | 'vegan' | 'portion' | 'portion_grams'>
export const EMPTY: Fields = { category: 'mains', section: null, name: '', description: null, price: null, price_note: null, ingredients: [], allergens: null, vegetarian: null, vegan: null, portion: null, portion_grams: null }
const words = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
export const parsePrice = (s: string): number | null => { const n = Number(s.replace(/[^\d,.]/g, '').replace(',', '.')); return s.trim() && Number.isFinite(n) && n > 0 && n < 50000 ? n : null }

/** Fälten för en rätt. Används både vid granskning av import och i menyredigeraren. */
export function ItemFields({ value: d, change }: { value: Fields; change: (patch: Partial<Fields>) => void }) {
  const text = (k: 'description' | 'price_note' | 'portion' | 'section') => ({ value: d[k] ?? '', onChange: (e: { target: { value: string } }) => change({ [k]: e.target.value || null }) })
  return <>
    <div className="main-fields">
      <input aria-label="Namn" placeholder="Namn" value={d.name} maxLength={200} onChange={(e) => change({ name: e.target.value })} />
      <input aria-label="Pris i kronor" placeholder="Pris saknas" inputMode="decimal" key={`${d.price}`} defaultValue={d.price ?? ''} onBlur={(e) => { const p = parsePrice(e.target.value); if (p !== d.price) change({ price: p }); else e.target.value = String(p ?? '') }} />
      <select aria-label="Kategori" value={d.category} onChange={(e) => change({ category: e.target.value as Fields['category'] })}>{CATEGORY_KEYS.map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}</select>
      <input aria-label="Beskrivning" placeholder="Beskrivning" {...text('description')} />
    </div>
    <details><summary className="quiet small">Kost, allergener och portion</summary><div className="form" style={{ marginTop: 10 }}>
      <div className="checks"><label className="check"><input type="checkbox" checked={d.vegetarian === true} onChange={(e) => change(e.target.checked ? { vegetarian: true } : { vegetarian: null, vegan: null })} />Vegetarisk</label><label className="check"><input type="checkbox" checked={d.vegan === true} onChange={(e) => change(e.target.checked ? { vegan: true, vegetarian: true } : { vegan: null })} />Vegansk</label></div>
      <label>Allergener, med komma<input key={`a${d.allergens}`} placeholder="Okänt" defaultValue={d.allergens?.join(', ') ?? ''} onBlur={(e) => change({ allergens: words(e.target.value).length ? words(e.target.value) : null })} /></label>
      <label>Ingredienser, med komma<input key={`i${d.ingredients}`} defaultValue={d.ingredients.join(', ')} onBlur={(e) => change({ ingredients: words(e.target.value) })} /></label>
      <label>Prisanteckning<input placeholder="Liten 145 / stor 245" {...text('price_note')} /></label><label>Portion<input {...text('portion')} /></label>
      <label>Vikt i gram<input inputMode="numeric" value={d.portion_grams ?? ''} onChange={(e) => change({ portion_grams: Math.round(Number(e.target.value.replace(/\D/g, ''))) || null })} /></label>
    </div></details>
  </>
}
