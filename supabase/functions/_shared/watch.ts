// Jämför en publicerad meny med det som står i källan i dag.
import { checkAgainstSource, type DraftDish, fold } from './menu.ts'

export interface Published { id: string; name: string; price: number | null; price_note: string | null; category: string }
export interface Comparison { confirmed: number; missing: string[]; unclear: string[]; updates: { id: string; from: number; to: number }[] }
const flat = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** fresh är samma källa läst på nytt. Ett pris ändras bara när rätten finns en gång, är läst utan anmärkning och ändringen är rimlig. */
export function compareMenu(dishes: Published[], text: string, fresh: DraftDish[]): Comparison {
  const source = ` ${flat(text.replace(/(\d)[ .\u00a0](\d{3})\b/g, '$1$2'))} `, out: Comparison = { confirmed: 0, missing: [], unclear: [], updates: [] }
  const count = (list: { name: string }[]) => { const m = new Map<string, number>(); for (const d of list) m.set(flat(d.name), (m.get(flat(d.name)) ?? 0) + 1); return m }
  const read = checkAgainstSource(fresh, text), freshCount = count(read), ours = count(dishes)
  for (const d of dishes) {
    const name = flat(d.name)
    if (!name) { out.unclear.push(d.id); continue }
    const at: number[] = []
    for (let i = source.indexOf(` ${name} `); i >= 0 && at.length < 20; i = source.indexOf(` ${name} `, i + 1)) at.push(i)
    if (!at.length) { out.missing.push(d.id); continue }
    if (d.price === null) { out.confirmed++; continue }
    const match = freshCount.get(name) === 1 && ours.get(name) === 1 ? read.find((x) => flat(x.name) === name) : undefined
    if (match?.price && match.price === d.price) { out.confirmed++; continue }
    if (match?.price && !d.price_note && !match.issues.length && Math.abs(match.price - d.price) / d.price <= 0.4) { out.updates.push({ id: d.id, from: d.price, to: match.price }); continue }
    const price = String(Math.floor(d.price))
    if (at.some((i) => ` ${source.slice(Math.max(0, i - 60), i + name.length + 260)} `.includes(` ${price} `))) out.confirmed++
    else out.unclear.push(d.id)
  }
  // Ändras nästan allt på en gång är det troligare att sidan har läst fel än att alla priser har bytts.
  if (out.updates.length > 8 && !out.confirmed) { out.unclear.push(...out.updates.map((u) => u.id)); out.updates = [] }
  return out
}
/** before = antal rätter som inte gick att hitta ordagrant redan när menyn lästes in, t.ex. för att namnet har rättats. */
export function verdict(c: Comparison, total: number, before: number | null): 'same' | 'updated' | 'changed' {
  const lost = c.missing.length + c.unclear.length
  if (before !== null && lost > before + Math.max(2, total * 0.08)) return 'changed'
  return c.updates.length ? 'updated' : 'same'
}
