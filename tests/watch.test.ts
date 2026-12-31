import { describe, expect, it } from 'vitest'
import { parseMenuText } from '../supabase/functions/_shared/menu.ts'
import { compareMenu, verdict } from '../supabase/functions/_shared/watch.ts'

// Påhittad testmeny.
const old = [['Toast Skagen', 185], ['Entrecôte', 345], ['Köttbullar', 215], ['Crème brûlée', 95]].map(([name, price], i) => ({ id: `d${i}`, name: name as string, price: price as number, price_note: null as string | null, category: 'mains' }))
const text = (p: Record<string, number | null> = {}) => old.filter((d) => p[d.name] !== null).map((d) => `${d.name}\nmed gott tillbehör\n${p[d.name] ?? d.price} kr`).join('\n')
const run = (t: string, dishes = old) => compareMenu(dishes, t, parseMenuText(t))
describe('kontroll av publicerad meny', () => {
  it('oförändrad meny bekräftas', () => { const c = run(text()); expect(c).toMatchObject({ confirmed: 4, missing: [], unclear: [], updates: [] }); expect(verdict(c, 4, 0)).toBe('same') })
  it('ett tydligt nytt pris förs in', () => { const c = run(text({ Köttbullar: 229 })); expect(c.updates).toEqual([{ id: 'd2', from: 215, to: 229 }]); expect(verdict(c, 4, 0)).toBe('updated') })
  it('ett orimligt nytt pris förs inte in', () => { const c = run(text({ Köttbullar: 890 })); expect(c.updates).toEqual([]); expect(c.unclear).toEqual(['d2']) })
  it('ett pris med flera storlekar ändras aldrig automatiskt', () => expect(run(text({ Köttbullar: 229 }), old.map((d) => ({ ...d, price_note: 'liten/stor' }))).updates).toEqual([]))
  it('en utbytt meny flaggas', () => { const c = run('Pannkakor\n95 kr\nÄrtsoppa\n120 kr\nRaggmunk\n165 kr'); expect(c.missing).toHaveLength(4); expect(verdict(c, 4, 0)).toBe('changed'); expect(verdict(c, 4, null)).toBe('same') })
})
